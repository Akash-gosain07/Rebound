import app from '../server/src/app.js';
import {connectDB} from '../server/src/config/db.js';
let connectionPromise;
export default async function handler(req,res){
 try{if(!connectionPromise)connectionPromise=connectDB().catch(e=>{connectionPromise=null;throw e;});await connectionPromise;return app(req,res);}
 catch(e){console.error('API initialization failed:',e.message);return res.status(503).json({message:'Service temporarily unavailable'});}
}
