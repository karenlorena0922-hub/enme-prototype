/** Local, model-free demo launcher. No cloud account or inference service is started. */
import {spawn} from 'node:child_process';
import {mkdir,readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {createServer} from 'node:net';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
process.chdir(root);
const args=process.argv.slice(2),lan=args.includes('--lan');
function option(name,fallback){const at=args.indexOf(name);return at<0?fallback:args[at+1];}
const port=Number(option('--port','5175')),workerPort=Number(option('--worker-port','8792'));
if(![port,workerPort].every(n=>Number.isInteger(n)&&n>=1024&&n<=65535)||port===workerPort)throw Error('Use two different ports between 1024 and 65535.');
let origin=option('--origin',`http://127.0.0.1:${port}`);
if(lan&&!args.includes('--origin'))throw Error('For physical-phone QR scanning, supply --origin http://YOUR-LAPTOP-LAN-IP:'+port);
const url=new URL(origin);
const privateHost=/^(192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/;
if(url.protocol!=='http:'||Number(url.port)!==port||url.pathname!=='/'||url.search||url.hash||url.username||url.password||!(lan?privateHost.test(url.hostname):['127.0.0.1','localhost'].includes(url.hostname)))throw Error('Use a matching HTTP loopback origin, or private LAN IPv4 origin with --lan.');
origin=url.origin;
for(const p of [port,workerPort])await new Promise((resolve,reject)=>{const s=createServer();s.once('error',()=>reject(Error(`Port ${p} is already in use. Stop that server or choose --port / --worker-port.`)));s.listen(p,'127.0.0.1',()=>s.close(resolve));});
const manifest=JSON.parse(await readFile('scripts/positioning-assets.json','utf8'));
const missing=manifest.files.filter(x=>!existsSync(path.join('public/assets/positioning',x.path)));
if(missing.length)throw Error('Positioning assets are missing. Run npm run setup:positioning before npm start.');
if(!existsSync('dist/index.html'))throw Error('Run npm run build once before npm start.');
await mkdir('.local-config',{recursive:true});await mkdir('evidence',{recursive:true});
const env={...process.env,VITE_HYBRID_ORIGIN:origin,VITE_B09_EXPERIMENTAL_MODELS:'0',B09_EXPERIMENTAL_MODELS:'0'};
for(const key of ['B01_LOCAL_SECRET','B02_REFERENCE_ENABLED','F7_LOCAL_SECRET','F7_RGB_PROVIDER_ENABLED','CLOUDFLARE_API_TOKEN','CLOUDFLARE_ACCOUNT_ID'])delete env[key];
let stopping=false,failed=false;const children=[];
function launch(file,argv){const c=spawn(process.execPath,[file,...argv],{cwd:root,env,windowsHide:true,stdio:'inherit'});children.push(c);c.once('error',e=>{failed=true;console.error(e.message);void stop();});c.once('exit',code=>{if(!stopping){failed=code!==0;void stop();}});return c;}
async function stop(){if(stopping)return;stopping=true;await Promise.all(children.map(c=>new Promise(resolve=>{if(!c.pid||c.exitCode!==null)return resolve();if(process.platform==='win32'){const k=spawn('taskkill',['/PID',String(c.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});k.once('exit',resolve);k.once('error',resolve);}else{c.once('exit',resolve);c.kill('SIGTERM');}})));process.exitCode=failed?1:0;}
for(const s of ['SIGINT','SIGTERM'])process.on(s,()=>void stop());
launch('node_modules/wrangler/bin/wrangler.js',['dev','--local','--ip','127.0.0.1','--port',String(workerPort),'--config','wrangler.jsonc','--persist-to','.local-config/demo-state']);
// Only expose the frontend once the actual local session service is ready.
let workerReady=false;const deadline=Date.now()+90000;
while(!workerReady&&!stopping&&Date.now()<deadline){
 try{const response=await fetch(`http://127.0.0.1:${workerPort}/api/health`,{signal:AbortSignal.timeout(1000)});workerReady=response.ok&&(await response.json()).ok===true;}catch{}
 if(!workerReady)await new Promise(resolve=>setTimeout(resolve,250));
}
if(!workerReady){failed=true;await stop();throw Error('Local session Worker did not become ready.');}
// This Vite config always proxies to the selected loopback-only session Worker.
env.ENME_DEMO_WORKER_PORT=String(workerPort);
launch('node_modules/vite/bin/vite.js',['--config','vite.demo.config.ts','--host',lan?'0.0.0.0':'127.0.0.1','--port',String(port),'--strictPort']);
console.log(`\nEnme: http://127.0.0.1:${port}/?lab=testing\nQR origin: ${origin}\nSigning interpretation is MOCK/scripted. Session delivery is real/local. No ASL model runs. Stop both servers with Ctrl+C.\n`);
