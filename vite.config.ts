import { defineConfig } from 'vite';
export default defineConfig({ base: './', plugins:[{name:'enme-lan-session-boundary',configureServer(server){
  server.middlewares.use((req,res,next)=>{
    const remote=req.socket.remoteAddress || '';
    const local=['127.0.0.1','::1','::ffff:127.0.0.1'].includes(remote);
    let path:string;
    try{path=decodeURIComponent(new URL(req.url || '/', 'http://local').pathname);}catch{res.statusCode=400;res.end('Invalid path.');return;}
    const allowed=['/api/health','/api/sessions','/api/sessions/redeem','/api/sessions/connect'];
    if(!local && ((path.startsWith('/api/')&&!allowed.includes(path)) || path.startsWith('/evidence/'))) {
      res.statusCode=403;res.end('This route is not exposed to the local network.');return;
    }
    res.setHeader('Referrer-Policy','no-referrer');next();
  });
}}], server: { host: '127.0.0.1', port: 5173, strictPort: true,
  fs:{deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/.dev.vars*','**/.local-config/**','**/.wrangler/**','**/service/**']},
  proxy: { '/api': { target: 'http://127.0.0.1:8787', ws: true, changeOrigin: false } }
}, build: { outDir: 'dist' } });
