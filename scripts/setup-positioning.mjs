/** Download only the small official positioning resources; never ASL translator weights. */
import {readFile,writeFile,mkdir,copyFile,rename,unlink} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');process.chdir(root);
const manifest=JSON.parse(await readFile('scripts/positioning-assets.json','utf8'));
const base='public/assets/positioning';const digest=b=>createHash('sha256').update(b).digest('hex');
for(const item of manifest.files){
 const out=path.join(base,item.path);await mkdir(path.dirname(out),{recursive:true});
 try{const data=await readFile(out);if(data.length===item.bytes&&digest(data)===item.sha256){console.log('Verified',item.path);continue;}}catch{}
 let bytes;
 if(item.path.startsWith('models/')){
  const spec=manifest.models.find(x=>x.path===item.path);
  console.log('Downloading official local positioning model:',path.basename(out));
  const response=await fetch(spec.url,{signal:AbortSignal.timeout(120000)});
  if(!response.ok)throw Error(`Positioning download failed: HTTP ${response.status}`);
  const advertised=Number(response.headers.get('content-length')||0);
  if(advertised>item.bytes)throw Error('Unexpected positioning model size.');
  const chunks=[];let size=0;for await(const c of response.body){size+=c.length;if(size>item.bytes)throw Error('Oversized positioning download.');chunks.push(c);}bytes=Buffer.concat(chunks);
 }else bytes=await readFile(path.join('node_modules/@mediapipe/tasks-vision',item.path));
 if(bytes.length!==item.bytes||digest(bytes)!==item.sha256)throw Error(`Integrity verification failed: ${item.path}. No model was installed.`);
 const temp=out+'.download';await writeFile(temp,bytes);await rename(temp,out);
 console.log('Installed and SHA-256 verified',item.path);
}
console.log('Local camera positioning is ready. These resources track visibility, not ASL meaning.');
