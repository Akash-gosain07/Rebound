export function errorHandler(err,req,res,next){
 if(res.headersSent)return next(err);
 const status=err.code==='LIMIT_FILE_SIZE'?413:err.status||500;
 console.error('API error:',err.name,err.code||status);
 res.status(status).json({message:status===413?'Choose a photo smaller than 3 MB':status>=500?'Internal server error':err.message});
}
