import app from '../server/src/app.js';
import {connectDB} from '../server/src/config/db.js';
let connectionPromise;
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 try{if(!connectionPromise)connectionPromise=connectDB().catch(e=>{connectionPromise=null;throw e;});await connectionPromise;return app(req,res);}
 catch(e){console.error('API database initialization failed:',e.name,e.code||'');return res.status(503).json({message:'Database service unavailable. Please try again later.'});}
}
