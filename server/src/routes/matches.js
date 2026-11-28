import express from 'express';
import { Match } from '../models/Match.js';
import { User } from '../models/User.js';
import { Item } from '../models/Item.js';
import { Feedback } from '../models/Feedback.js';
import { OtpSession } from '../models/OtpSession.js';
import { authRequired } from '../middleware/auth.js';
import { generateMatchId } from '../utils/ids.js';
import { createHashedOtp, verifyOtp } from '../utils/otp.js';
import { otpLimiter } from '../middleware/otpRateLimit.js';
import * as trackingService from '../services/trackingService.js';
import * as otpService from '../services/otpService.js';
import * as meetupService from '../services/meetupService.js';

const router = express.Router();
router.use('/:matchId',(req,res,next)=>{
 if(['my','active'].includes(req.params.matchId))return next();
 return authRequired(req,res,async()=>{try{const match=await Match.findOne({matchId:req.params.matchId}).select('owner finder');if(!match)return res.status(404).json({message:'Match not found'});if(![String(match.owner),String(match.finder)].includes(String(req.user._id)))return res.status(403).json({message:'Not a participant'});next();}catch(e){next(e);}});
});

router.post('/', authRequired, async (req, res) => {
  try {
    if(!req.user.isVerified)return res.status(403).json({message:'Verify your email before claiming items'});
    const { itemId } = req.body;
    const item = await Item.findById(itemId);
    if (!item) return res.status(404).json({ message: 'Item not found' });

    if(String(item.reportedBy)===String(req.user._id))return res.status(400).json({message:'You cannot claim your own report'});
    if(item.status!=='ACTIVE')return res.status(409).json({message:'Report is no longer active'});
    const prior=await Match.findOne({item:item._id,$or:[{owner:req.user._id},{finder:req.user._id}],status:{$ne:'RECOVERED'}});
    if(prior)return res.json({match:prior});
    // Infer roles: for a found item, viewer is owner; for lost item, viewer is finder
    const owner = item.type.toLowerCase() === 'found' ? req.user._id : item.reportedBy;
    const finder = item.type.toLowerCase() === 'found' ? item.reportedBy : req.user._id;

    // Ensure we have valid coordinates for meetLocation
    const itemLat = item.location?.coordinates?.[1];
    const itemLng = item.location?.coordinates?.[0];

    const match = await Match.create({
      matchId: generateMatchId(),
      item: item._id,
      owner,
      finder,
      status: 'REQUESTED',
      meetLocation: {
        label: 'Not yet agreed',
        lat: (itemLat && !isNaN(itemLat)) ? itemLat : 20.2961,
        lng: (itemLng && !isNaN(itemLng)) ? itemLng : 85.8245,
      },
      meetWindow: {
        start: new Date(Date.now() + 30 * 60 * 1000),
        end: new Date(Date.now() + 90 * 60 * 1000),
      },
      statusHistory: [{
        status: 'REQUESTED',
        changedBy: req.user._id,
        note: 'Match created'
      }]
    });

    return res.status(201).json({ match });
  } catch (err) {
    console.error('Failed to create match:', err);
    console.error('Error details:', err.message);
    console.error('Item ID:', req.body.itemId);
    if (err.errors) {
      console.error('Validation errors:', JSON.stringify(err.errors, null, 2));
    }
    return res.status(500).json({ message: 'Failed to create match', error: err.message });
  }
});

router.get('/my', authRequired, async (req, res) => {
  try {
    const userId = req.user._id;
    const matches = await Match.find({
      $or: [{ owner: userId }, { finder: userId }],
    })
      .populate('item')
      .sort({ createdAt: -1 });
    return res.json({ matches });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Failed to fetch matches' });
  }
});

// Get active meetups
router.get('/active', authRequired, async (req, res) => {
  try {
    const meetups = await meetupService.getActiveMeetups(req.user._id.toString());
    return res.json({ meetups });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Failed to fetch active meetups' });
  }
});

router.get('/:matchId', authRequired, async (req, res) => {
  try {
    const match = await Match.findOne({ matchId: req.params.matchId }).populate('item').populate('owner finder','userId fullName isVerified points rating');
    if (!match) return res.status(404).json({ message: 'Match not found' });

    // STRICT DATA ISOLATION: Ensure requestor is part of the match
    const userId = req.user._id.toString();
    const ownerId = match.owner._id.toString();
    const finderId = match.finder._id.toString();

    if (userId !== ownerId && userId !== finderId) {
      return res.status(403).json({ message: 'Unauthorized: You are not part of this match' });
    }

    const myRole = userId === ownerId ? 'OWNER' : 'FINDER';

    const safeMatch=match.toObject();
    if(safeMatch.ownerOTP)delete safeMatch.ownerOTP.code;
    if(safeMatch.finderOTP)delete safeMatch.finderOTP.code;
    return res.json({match:safeMatch,myRole});
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Failed to fetch match' });
  }
});

// Location change endpoints
router.post('/:matchId/location/change', authRequired, async (req, res) => {
  try {
    const { location } = req.body;
    const match = await Match.findOne({ matchId: req.params.matchId });
    if (!match) return res.status(404).json({ message: 'Match not found' });

    const result = await meetupService.requestLocationChange(
      match._id,
      req.user._id.toString(),
      location
    );
    return res.json({ meetLocation: result });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: err.message || 'Failed to request location change' });
  }
});

router.post('/:matchId/location/approve/:requestIndex', authRequired, async (req, res) => {
  try {
    const match = await Match.findOne({ matchId: req.params.matchId });
    if (!match) return res.status(404).json({ message: 'Match not found' });

    const result = await meetupService.approveLocationChange(
      match._id,
      req.user._id.toString(),
      parseInt(req.params.requestIndex)
    );
    return res.json({ meetLocation: result });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: err.message || 'Failed to approve location change' });
  }
});

router.post('/:matchId/location/reject/:requestIndex', authRequired, async (req, res) => {
  try {
    const match = await Match.findOne({ matchId: req.params.matchId });
    if (!match) return res.status(404).json({ message: 'Match not found' });

    const result = await meetupService.rejectLocationChange(
      match._id,
      req.user._id.toString(),
      parseInt(req.params.requestIndex)
    );
    return res.json({ meetLocation: result });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: err.message || 'Failed to reject location change' });
  }
});

// Tracking endpoints
router.post('/:matchId/tracking/start', authRequired, async (req, res) => {
  try {
    const match = await Match.findOne({ matchId: req.params.matchId });
    if (!match) return res.status(404).json({ message: 'Match not found' });

    const session = await trackingService.startTracking(match._id, req.user._id.toString());
    return res.json({ session });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: err.message || 'Failed to start tracking' });
  }
});

router.post('/:matchId/tracking/update', authRequired, async (req, res) => {
  try {
    const { location } = req.body;
    const match = await Match.findOne({ matchId: req.params.matchId });
    if (!match) return res.status(404).json({ message: 'Match not found' });

    const result = await trackingService.updateLocation(
      match._id,
      req.user._id.toString(),
      location
    );
    return res.json(result);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: err.message || 'Failed to update location' });
  }
});

router.get('/:matchId/tracking/status', authRequired, async (req, res) => {
  try {
    const match = await Match.findOne({ matchId: req.params.matchId });
    if (!match) return res.status(404).json({ message: 'Match not found' });

    const status = await trackingService.getTrackingStatus(match._id, req.user._id.toString());
    return res.json(status);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: err.message || 'Failed to get tracking status' });
  }
});

router.post('/:matchId/tracking/stop', authRequired, async (req, res) => {
  try {
    const match = await Match.findOne({ matchId: req.params.matchId });
    if (!match) return res.status(404).json({ message: 'Match not found' });

    const result = await trackingService.stopTracking(match._id, req.user._id.toString());
    return res.json(result);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: err.message || 'Failed to stop tracking' });
  }
});

// Enhanced OTP endpoints
router.post('/:matchId/otp/generate', authRequired, otpLimiter, async (req, res) => {
  try {
    const match = await Match.findOne({ matchId: req.params.matchId });
    if (!match) return res.status(404).json({ message: 'Match not found' });

    const result = await otpService.generateOTPPair(match._id, req.user._id.toString());
    return res.json(result);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: err.message || 'Failed to generate OTPs' });
  }
});

router.post('/:matchId/otp/verify', authRequired, otpLimiter, async (req, res) => {
  try {
    const { otp } = req.body;
    const match = await Match.findOne({ matchId: req.params.matchId });
    if (!match) return res.status(404).json({ message: 'Match not found' });

    const result = await otpService.verifyCrossOTP(match._id, req.user._id.toString(), otp);
    return res.json(result);
  } catch (err) {
    console.error(err);
    return res.status(400).json({ message: err.message || 'Failed to verify OTP' });
  }
});

router.get('/:matchId/otp/status', authRequired, async (req, res) => {
  try {
    const match = await Match.findOne({ matchId: req.params.matchId });
    if (!match) return res.status(404).json({ message: 'Match not found' });

    const status = await otpService.getOTPStatus(match._id, req.user._id.toString());
    return res.json(status);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: err.message || 'Failed to get OTP status' });
  }
});

// Legacy OTP endpoints (keeping for backward compatibility)
// Legacy dual-OTP routes retired; use owner-generated code and finder verification.
router.post('/:matchId/recovered', authRequired, async (req, res) => {
  try {
    const match = await Match.findOne({ matchId: req.params.matchId }).populate('item');
    if (!match) return res.status(404).json({ message: 'Match not found' });
    if (String(match.owner)!==String(req.user._id) && String(match.finder)!==String(req.user._id)) return res.status(403).json({message:'Not a participant'});
    if (match.status !== 'VERIFIED') {
      return res.status(400).json({ message: 'Match not verified yet' });
    }

    // Mark match as recovered
    match.status = 'RECOVERED';
    match.statusHistory.push({
      status: 'RECOVERED',
      changedBy: req.user._id,
      note: 'Item marked as recovered'
    });

    // AWARD POINTS: Only credit points if they haven't been credited yet
    if (!match.pointsCredited) {
      await User.findByIdAndUpdate(match.finder, { $inc: { points: 10 } });
      match.pointsCredited = true;
    }

    await match.save();

    // Mark the item as recovered so it doesn't appear on the map anymore
    if (match.item) {
      await Item.findByIdAndUpdate(match.item._id, {
        status: 'CLAIMED', // Use CLAIMED to indicate it's been taken
        claimedBy: match.owner
      });
    }

    return res.json({ message: 'Marked as recovered', match });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Failed to mark as recovered' });
  }
});

// --- Safe Meetup & Help Desk Endpoints ---

// 1. Suggest Safe Locations (Midpoint)
router.post('/:matchId/location/suggest', authRequired, async (req,res)=>{
 try{
  const match=await Match.findOne({matchId:req.params.matchId}).populate('item');
  if(!match)return res.status(404).json({message:'Match not found'});
  const [lng,lat]=match.item?.location?.coordinates||[];
  if(!Number.isFinite(lat)||!Number.isFinite(lng))return res.json({safeLocations:[]});
  const points=JSON.parse(process.env.PUBLIC_MEETUP_POINTS||'[]');
  const safeLocations=points.filter(p=>typeof p.label==='string'&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&Math.abs(p.lat-lat)<0.05&&Math.abs(p.lng-lng)<0.05).map(p=>({label:p.label,lat:p.lat,lng:p.lng,address:p.address||'',type:'SAFE_POINT'}));
  res.json({safeLocations});
 }catch(e){res.status(503).json({message:'Public meetup directory unavailable; select a public place on the map'});}
});

// 2. Select Location (Finder selects)
router.post('/:matchId/location/select', authRequired, async (req, res) => {
  try {
    const { location } = req.body;
    if(!location||typeof location.label!=='string'||!location.label.trim()||location.label.length>160||!Number.isFinite(location.lat)||!Number.isFinite(location.lng)||Math.abs(location.lat)>90||Math.abs(location.lng)>180)return res.status(400).json({message:'Select a valid public meetup location'});
    const match = await Match.findOne({ matchId: req.params.matchId });
    if (!match) return res.status(404).json({ message: 'Match not found' });

    if(String(match.finder)!==String(req.user._id)||match.status!=='REQUESTED'||match.meetLocation.isLocked)return res.status(409).json({message:'Only the finder may propose an unlocked meetup'});
    // Update meetLocation
    match.meetLocation = {
      ...match.meetLocation,
      label: location.label,
      lat: location.lat,
      lng: location.lng,
      preferredTiming: location.preferredTiming,
      type: 'SAFE_POINT',
      suggestedBy: req.user._id,
      isLocked: false // Pending owner confirmation
    };

    // Reset approvals
    match.meetLocation.approvedBy = [req.user._id];

    await match.save();
    return res.json({ match });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Failed to select location' });
  }
});

// 3. Confirm/Lock Location (Owner confirms)
router.post('/:matchId/location/lock', authRequired, async (req, res) => {
  try {
    const match = await Match.findOne({ matchId: req.params.matchId });
    if (!match) return res.status(404).json({ message: 'Match not found' });

    if (match.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only the owner can confirm the final location' });
    }

    if(match.status!=='REQUESTED'||!match.meetLocation.suggestedBy||String(match.meetLocation.suggestedBy)!==String(match.finder))return res.status(409).json({message:'Wait for a finder proposal'});
    match.meetLocation.isLocked = true;
    if (!match.meetLocation.approvedBy.includes(req.user._id)) {
      match.meetLocation.approvedBy.push(req.user._id);
    }

    await match.save();
    return res.json({ match });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Failed to lock location' });
  }
});

// 4. Hand Over to Help Desk (Finder action)
// Help-desk custody requires an independent verified staff account. Until enrolled, do not represent it as available.
router.post(['/:matchId/handover/help-desk','/:matchId/verify/help-desk-claim','/:matchId/otp/help-desk/generate'],authRequired,(_req,res)=>res.status(503).json({message:'Verified help-desk handover is not available. Arrange a public direct handover instead.'}));

router.post('/:matchId/feedback', authRequired, async (req, res) => {
  try {
    const { rating, comment } = req.body;
    const match = await Match.findOne({ matchId: req.params.matchId });
    if (!match) return res.status(404).json({ message: 'Match not found' });
    if (match.status !== 'RECOVERED') {
      return res.status(400).json({ message: 'Can only submit feedback for recovered items' });
    }

    const userId = req.user._id.toString();
    const isOwner = match.owner.toString() === userId;
    const isFinder = match.finder.toString() === userId;

    if (!isOwner && !isFinder) return res.status(403).json({ message: 'Unauthorized' });

    const targetUserId = isOwner ? match.finder : match.owner;

    // Check if feedback already submitted
    if ((isOwner && match.ownerFeedback?.submittedAt) || (isFinder && match.finderFeedback?.submittedAt)) {
      return res.status(400).json({ message: 'Feedback already submitted' });
    }

    // Save to match
    const feedbackData = { rating, comment, submittedAt: new Date() };
    if (isOwner) match.ownerFeedback = feedbackData;
    else match.finderFeedback = feedbackData;
    await match.save();

    // Create Feedback document (triggers rating update via post-save hook)
    await Feedback.create({
      match: match._id,
      from: req.user._id,
      to: targetUserId,
      rating,
      comment
    });

    return res.json({ message: 'Feedback submitted successfully' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Failed to submit feedback' });
  }
});

export default router;

