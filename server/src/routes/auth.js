import express from 'express';
import bcrypt from 'bcrypt';
import nodemailer from 'nodemailer';
import {OAuth2Client} from 'google-auth-library';
import {User} from '../models/User.js';
import {OtpSession} from '../models/OtpSession.js';
import {generateUserId} from '../utils/ids.js';
import {createHashedOtp,verifyOtp} from '../utils/otp.js';
import {signToken,authRequired} from '../middleware/auth.js';
import {otpLimiter} from '../middleware/otpRateLimit.js';
const router=express.Router();
const emailOf=v=>typeof v==='string'?v.trim().toLowerCase():'';
const publicUser=u=>({userId:u.userId,fullName:u.fullName,email:u.email,phone:u.phone,isVerified:u.isVerified,createdAt:u.createdAt,points:u.points||0,rating:u.rating||0,reviewCount:u.reviewCount||0});
async function sendCode(user){
 const {SMTP_HOST,SMTP_PORT,SMTP_USER,SMTP_PASS,SMTP_FROM}=process.env;
 const {code,otpHash}=await createHashedOtp();
 if(!SMTP_HOST||!SMTP_USER||!SMTP_PASS||!SMTP_FROM){if(process.env.NODE_ENV==='production'||process.env.VERCEL)throw new Error('SMTP configuration missing');console.info('Local verification code:',code);}
 else {const port=Number(SMTP_PORT||587);await nodemailer.createTransport({host:SMTP_HOST,port,secure:port===465,requireTLS:port!==465,auth:{user:SMTP_USER,pass:SMTP_PASS},connectionTimeout:8000,socketTimeout:10000}).sendMail({from:SMTP_FROM,to:user.email,subject:'Rebound verification code',text:'Your verification code is '+code+'. It expires in ten minutes. Do not share this code.'});}
 await OtpSession.updateMany({user:user._id,purpose:'signup',consumed:false},{$set:{consumed:true}});
 await OtpSession.create({user:user._id,purpose:'signup',otpHash,expiresAt:new Date(Date.now()+600000)});
}
router.post('/signup',otpLimiter,async(req,res)=>{
 try{const {fullName,password,phone}=req.body;const email=emailOf(req.body.email);
 if(typeof fullName!=='string'||!fullName.trim()||fullName.length>100||!/^\S+@\S+\.\S+$/.test(email)||email.length>254||typeof password!=='string'||password.length<8||Buffer.byteLength(password)>72||typeof phone!=='string'||phone.length>30)return res.status(400).json({message:'Enter valid details and a password of at least eight characters'});
 if(await User.exists({email}))return res.status(409).json({message:'Email already registered. Sign in to continue.'});
 if((process.env.NODE_ENV==='production'||process.env.VERCEL)&&(!process.env.JWT_SECRET||process.env.JWT_SECRET.length<32))return res.status(503).json({message:'Account service temporarily unavailable. Please contact support.'});
 const user=await User.create({userId:generateUserId(),fullName:fullName.trim(),email,passwordHash:await bcrypt.hash(password,10),phone,authProvider:'email',isVerified:false});
 try{await sendCode(user);}catch(e){console.error('Verification delivery failed');return res.status(201).json({token:signToken(user),user:publicUser(user),deliveryPending:true});}
 return res.status(201).json({token:signToken(user),user:publicUser(user)});
 }catch(e){return res.status(e.code===11000?409:500).json({message:e.code===11000?'Email already registered':'Signup failed'});}
});
router.post('/login',otpLimiter,async(req,res)=>{
 try{const email=emailOf(req.body.email),{password}=req.body;if(typeof password!=='string'||Buffer.byteLength(password)>72)return res.status(401).json({message:'Invalid credentials'});
 const user=await User.findOne({email});if(!user?.passwordHash||!await bcrypt.compare(password,user.passwordHash))return res.status(401).json({message:'Invalid credentials'});
 res.json({token:signToken(user),user:publicUser(user)});}catch(e){res.status(500).json({message:'Login failed'});}
});
router.post('/google',otpLimiter,async(req,res)=>{
 try{if(!process.env.GOOGLE_CLIENT_ID)return res.status(503).json({message:'Google sign-in is not configured'});
 if(typeof req.body.idToken!=='string')return res.status(400).json({message:'Missing credential'});
 const ticket=await new OAuth2Client(process.env.GOOGLE_CLIENT_ID).verifyIdToken({idToken:req.body.idToken,audience:process.env.GOOGLE_CLIENT_ID});const payload=ticket.getPayload();
 if(!payload?.email_verified||!payload.email)return res.status(401).json({message:'Google email is not verified'});
 const email=emailOf(payload.email);let user=await User.findOne({email});
 if(user&&user.authProvider!=='google')return res.status(409).json({message:'Use your existing email and password'});
 if(!user)user=await User.create({userId:generateUserId(),fullName:payload.name||'Rebound member',email,authProvider:'google',isVerified:true});
 if(!user.isVerified){user.isVerified=true;await user.save();}
 res.json({token:signToken(user),user:publicUser(user)});
 }catch(e){res.status(401).json({message:'Google sign-in failed'});}
});
router.post('/guest',(_req,res)=>res.status(410).json({message:'Browse the public map without an account'}));
router.post('/resend-otp',authRequired,otpLimiter,async(req,res)=>{try{if(req.user.isVerified)return res.status(400).json({message:'Email already verified'});await sendCode(req.user);res.json({message:'Verification email sent'});}catch(e){res.status(503).json({message:'Email delivery unavailable. Try again later.'});}});
router.post('/verify-otp',authRequired,otpLimiter,async(req,res)=>{
 try{const {otp}=req.body,user=req.user;if(user.isVerified)return res.json({isVerified:true,user:publicUser(user)});
 if(typeof otp!=='string'||!/^\d{6}$/.test(otp))return res.status(400).json({message:'Enter a six-digit code'});
 const session=await OtpSession.findOne({user:user._id,purpose:'signup',consumed:false,expiresAt:{$gt:new Date()}}).sort({createdAt:-1});
 if(!session||!await verifyOtp(otp,session.otpHash))return res.status(400).json({message:'Invalid or expired code'});
 const consumed=await OtpSession.findOneAndUpdate({_id:session._id,consumed:false,expiresAt:{$gt:new Date()}},{$set:{consumed:true}});
 if(!consumed)return res.status(409).json({message:'Code already used'});
 user.isVerified=true;await user.save();res.json({message:'Email verified',isVerified:true,user:publicUser(user)});
 }catch(e){res.status(500).json({message:'Verification failed'});}
});
router.get('/me',authRequired,(req,res)=>res.json({user:publicUser(req.user)}));
export default router;
