import mongoose from 'mongoose';

let pending;
export async function connectDB(){
 const uri=(process.env.MONGO_URI||process.env.MONGODB_URI||'').trim();
 if(!uri)throw Object.assign(new Error('MongoDB environment variable missing'),{code:'DB_CONFIG_MISSING'});
 if(!/^mongodb(?:\+srv)?:\/\//i.test(uri))throw Object.assign(new Error('Invalid MongoDB connection scheme'),{code:'DB_CONFIG_INVALID'});
 if(mongoose.connection.readyState===1)return mongoose.connection;
 if(!pending)pending=mongoose.connect(uri,{serverSelectionTimeoutMS:8000,connectTimeoutMS:8000,maxPoolSize:10,minPoolSize:0}).finally(()=>{pending=null;});
 await pending;
 return mongoose.connection;
}
