// Vercel's rewrite targets this concrete Node function rather than a dynamic filename.
let modules, connectionPromise;
function restorePath(req) {
  const url = new URL(req.url || '/', 'http://localhost');
  const routedPath = url.searchParams.get('__rb_path');
  url.searchParams.delete('__rb_path');
  if ((url.pathname === '/api/index' || url.pathname === '/api/index.js') && routedPath !== null) {
    const segments = routedPath.split('/').filter(Boolean);
    if (segments.some(s => s === '.' || s === '..' || /[?#\\]/.test(s))) throw new Error('Invalid API path');
    url.pathname = '/api/' + segments.map(encodeURIComponent).join('/');
  }
  req.url = url.pathname + url.search;
}
async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  try { restorePath(req); } catch (_) { return res.status(400).json({message:'Invalid API path'}); }
  const pathname=new URL(req.url,'http://localhost').pathname;
  let app, connectDB;
  try {
    if(!modules) modules=Promise.all([import('../server/src/app.js'),import('../server/src/config/db.js')]).catch(e=>{modules=null;throw e;});
    const loaded=await modules;
    app=loaded[0].default;
    connectDB=loaded[1].connectDB;
  } catch(e) {
    console.error('Rebound server module initialization:',e);
    return res.status(503).json({message:'Server startup failed. Please check Vercel function logs.',code:'SERVER_STARTUP_FAILED'});
  }
  try {
    if(!connectionPromise) connectionPromise=connectDB().catch(e=>{connectionPromise=null;throw e;});
    await connectionPromise;
  } catch(e) {
    const code=e.code==='DB_CONFIG_MISSING'?'DB_CONFIG_MISSING':e.code==='DB_CONFIG_INVALID'?'DB_CONFIG_INVALID':e.code===18||e.code===8000?'DB_AUTH_FAILED':'DB_CONNECTION_FAILED';
    console.error('Rebound MongoDB connection:',code,e.name);
    const messages={DB_CONFIG_MISSING:'Database configuration is missing. Configure MONGO_URI in Vercel.',DB_CONFIG_INVALID:'Database connection string is invalid.',DB_AUTH_FAILED:'Database authentication failed.',DB_CONNECTION_FAILED:'Database connection failed. Please check MongoDB Atlas access and credentials.'};
    return res.status(503).json({message:messages[code],code,...(pathname==='/api/health'?{app:'rebound',status:'unavailable',database:'disconnected'}:{})});
  }
  return app(req,res);
}
module.exports=handler;
module.exports.restorePath=restorePath;
