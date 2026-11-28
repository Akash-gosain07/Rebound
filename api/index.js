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
  try {
    if(!modules) modules=Promise.all([import('../server/src/app.js'),import('../server/src/config/db.js')]).catch(e=>{modules=null;throw e;});
    const [{default:app},{connectDB}]=await modules;
    if(!connectionPromise) connectionPromise=connectDB().catch(e=>{connectionPromise=null;throw e;});
    await connectionPromise;
    return app(req,res);
  } catch(e) {
    console.error('Rebound API initialization:',e.name,e.code||'');
    if(!res.headersSent)return res.status(503).json({message:'Rebound API or database unavailable. Please try again later.'});
  }
}
module.exports=handler;
module.exports.restorePath=restorePath;
