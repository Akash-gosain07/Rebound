import express from 'express';
import {authRequired} from '../middleware/auth.js';
import {ChatMessage} from '../models/ChatMessage.js';
import {Match} from '../models/Match.js';
const router=express.Router();
router.use('/:matchId',authRequired,async(req,res,next)=>{
 try{const match=await Match.findOne({matchId:req.params.matchId});if(!match)return res.status(404).json({message:'Match not found'});if(![String(match.owner),String(match.finder)].includes(String(req.user._id)))return res.status(403).json({message:'Not a participant'});if(match.status==='RECOVERED')return res.status(410).json({message:'Recovery chat is closed'});req.match=match;next();}catch(e){next(e);}
});
router.get('/:matchId',async(req,res,next)=>{try{const messages=await ChatMessage.find({match:req.match._id}).sort({createdAt:-1}).limit(100).populate('sender','userId fullName');res.json({messages:messages.reverse()});}catch(e){next(e);}});
router.post('/:matchId',async(req,res,next)=>{try{const text=typeof req.body.text==='string'?req.body.text.trim():'';if(!text||text.length>1000)return res.status(400).json({message:'Enter 1–1000 characters'});const message=await ChatMessage.create({match:req.match._id,item:req.match.item,sender:req.user._id,text});await message.populate('sender','userId fullName');res.status(201).json({message});}catch(e){next(e);}});
export default router;
