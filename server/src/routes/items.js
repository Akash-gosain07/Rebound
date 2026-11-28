import express from 'express';
import { Item } from '../models/Item.js';
import { authRequired } from '../middleware/auth.js';
import multer from 'multer';
import {v2 as cloudinary} from 'cloudinary';
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:3*1024*1024},fileFilter:(req,file,cb)=>{if(!/^image\/(jpeg|png|webp|gif)$/.test(file.mimetype))return cb(Object.assign(new Error('Choose a JPG, PNG, WEBP or GIF image'),{status:400}));cb(null,true);}});
async function storePhoto(file){
 if(!file)return null;
 const {CLOUDINARY_CLOUD_NAME:cloud_name,CLOUDINARY_API_KEY:api_key,CLOUDINARY_API_SECRET:api_secret}=process.env;
 if(!cloud_name||!api_key||!api_secret)throw Object.assign(new Error('Photo storage is not configured'),{status:503});
 cloudinary.config({cloud_name,api_key,api_secret});
 return new Promise((resolve,reject)=>cloudinary.uploader.upload_stream({folder:'rebound/items',resource_type:'image'},(err,result)=>err?reject(err):resolve(result.secure_url)).end(file.buffer));
}
import { generateItemId } from '../services/idService.js';

const router = express.Router();

router.post('/', authRequired, (req,res,next)=>req.user.isVerified?next():res.status(403).json({message:'Verify your email before posting'}), upload.single('photo'), async (req, res) => {
  try {
    const { type, title, category, description, location: locationStr } = req.body;

    // Parse location from JSON string
    let location;
    try {
      location = JSON.parse(locationStr);
    } catch (e) {
      return res.status(400).json({ message: 'Invalid location format' });
    }

    if (!type || !title || !category || !location || !location.coordinates) {
      return res.status(400).json({ message: 'Missing required fields' });
    }

    const coords=location.coordinates;
    if(!['lost','found'].includes(String(type).toLowerCase())||!Array.isArray(coords)||coords.length!==2||!coords.every(Number.isFinite)||Math.abs(coords[0])>180||Math.abs(coords[1])>90||typeof title!=='string'||!title.trim()||title.length>120||typeof category!=='string'||category.length>80||(description&&(typeof description!=='string'||description.length>2000)))return res.status(400).json({message:'Invalid report details'});
    const photoUrl=await storePhoto(req.file);
    const item = await Item.create({
      itemId: generateItemId(category?.toUpperCase() || 'ITEM'),
      type: type.toLowerCase(),
      title,
      category,
      description,
      photoUrl,
      photos:photoUrl?[photoUrl]:[],
      location: {
        type: 'Point',
        coordinates: location.coordinates,
        address: typeof location.address==='string'?location.address.slice(0,200):'Location not specified',
      },
      reportedBy: req.user._id, // Updated from postedBy
    });

    return res.status(201).json({ item });
  } catch (err) {
    console.error(err);
    return res.status(err.status||500).json({message:err.status?err.message:'Failed to create item'});
  }
});

// Public list items endpoint - STRICTLY filtered
router.get('/', async (req, res) => {
  try {
    const { type, radius = 5000, lat, lng, category, q } = req.query;
    const query = {
      status: 'ACTIVE', // Only show active items
      claimedBy: null   // Only show unclaimed items
    };

    if(type&&['lost','found'].includes(String(type).toLowerCase()))query.type={$in:[String(type).toLowerCase(),String(type).toUpperCase()]};
    if (typeof category==='string' && category !== 'all') query.category = category;
    if(typeof q==='string'&&q.trim())query.title={$regex:q.slice(0,120).replace(/[.*+?^$(){}|[\]\\]/g,'\\$&'),$options:'i'};

    if(lat!==undefined&&lng!==undefined){
      if(!Number.isFinite(Number(lat))||!Number.isFinite(Number(lng))||Math.abs(Number(lat))>90||Math.abs(Number(lng))>180||!Number.isFinite(Number(radius)))return res.status(400).json({message:'Invalid coordinates'});
      query['location'] = {
        $near: {
          $geometry: { type: 'Point', coordinates: [parseFloat(lng), parseFloat(lat)] },
          $maxDistance:Math.max(100,Math.min(50000,Math.round(Number(radius)))),
        },
      };
    }

    const items = await Item.find(query).limit(100).sort({ createdAt: -1 });
    return res.json({ items });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Failed to fetch items' });
  }
});

// Get items reported by the current user
router.get('/reported', authRequired, async (req, res) => {
  try {
    const items = await Item.find({ reportedBy: req.user._id }).sort({ createdAt: -1 });
    return res.json({ items });
  } catch (err) {
    return res.status(500).json({ message: 'Failed to fetch reported items' });
  }
});

// Get items claimed by the current user
router.get('/claimed', authRequired, async (req, res) => {
  try {
    const items = await Item.find({ claimedBy: req.user._id }).sort({ createdAt: -1 });
    return res.json({ items });
  } catch (err) {
    return res.status(500).json({ message: 'Failed to fetch claimed items' });
  }
});

// Allow public read of a single item
router.get('/:id', async (req, res) => {
  try {
    const item = await Item.findById(req.params.id).populate('reportedBy', 'userId fullName isVerified');
    if (!item) return res.status(404).json({ message: 'Item not found' });
    return res.json({ item });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Failed to fetch item' });
  }
});

router.patch('/:id', authRequired, async (req, res) => {
  try {
    const item = await Item.findById(req.params.id);
    if (!item) return res.status(404).json({ message: 'Item not found' });

    // Strict ownership check
    if (!item.reportedBy.equals(req.user._id)) {
      return res.status(403).json({ message: 'Forbidden: You do not own this item' });
    }

    const { title, category, description } = req.body;
    if (title) item.title = title;
    if (category) item.category = category;
    if (description) item.description = description;
    await item.save();
    return res.json({ item });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Failed to update item' });
  }
});

router.delete('/:id', authRequired, async (req, res) => {
  try {
    const item = await Item.findById(req.params.id);
    if (!item) return res.status(404).json({ message: 'Item not found' });

    // Strict ownership check
    if (!item.reportedBy.equals(req.user._id)) {
      return res.status(403).json({ message: 'Forbidden: You do not own this item' });
    }

    await item.deleteOne();
    return res.json({ message: 'Deleted' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Failed to delete item' });
  }
});

export default router;
