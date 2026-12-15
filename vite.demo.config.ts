import base from './vite.config';
export default {...base,server:{...base.server,proxy:{'/api':{target:`http://127.0.0.1:${process.env.ENME_DEMO_WORKER_PORT || '8792'}`,ws:true,changeOrigin:false}}}};
