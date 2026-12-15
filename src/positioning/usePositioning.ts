import {useEffect,useState,type RefObject} from 'react';
import {idlePositioning,newVisibility,updateVisibility,type PositioningState} from '../model/positioningVisibility';

/** Only the existing preview element is sampled. No media request, recording, storage or upload. */
export function usePositioning(video:RefObject<HTMLVideoElement|null>,enabled:boolean){
  const [state,setState]=useState<PositioningState>(idlePositioning),[revision,setRevision]=useState(0);
  useEffect(()=>{
    if(!enabled){setState(idlePositioning());return;}
    let disposed=false,worker:Worker|null=null,timer:ReturnType<typeof setTimeout>,watchdog:ReturnType<typeof setTimeout>,id=0,frames=0,total=0,initMs=0;
    let face=newVisibility(),hands=newVisibility(),upperBody=newVisibility(),lastVideoTime=-1,lastFreshFrame=performance.now();
    const stop=()=>{disposed=true;clearTimeout(timer);clearTimeout(watchdog);worker?.terminate();worker=null;};
    const unavailable=(reason:string)=>{if(disposed)return;stop();setState({...idlePositioning(),phase:'unavailable',reason});};
    const hidden=(event:Event)=>{if(event.type==='pagehide'||document.visibilityState==='hidden'){stop();setState(idlePositioning());}};
    const frame=async()=>{
      const node=video.current;
      if(disposed||document.visibilityState==='hidden')return;
      if(!node||node.readyState<2||!node.videoWidth){unavailable('NO_PREVIEW_FRAMES');return;}
      if(node.currentTime===lastVideoTime){
        if(performance.now()-lastFreshFrame>2000)unavailable('NO_FRESH_PREVIEW_FRAMES');else timer=setTimeout(()=>void frame(),150);
        return;
      }
      lastVideoTime=node.currentTime;lastFreshFrame=performance.now();
      let bitmap:ImageBitmap|undefined;
      try{
        const width=Math.min(640,node.videoWidth),height=Math.round(node.videoHeight*width/node.videoWidth);
        bitmap=await createImageBitmap(node,{resizeWidth:width,resizeHeight:height,resizeQuality:'low'});
        if(disposed){bitmap.close();return;}
        watchdog=setTimeout(()=>unavailable('DETECTOR_RESULT_TIMEOUT'),5000);
        worker!.postMessage({type:'frame',id:++id,timestamp:performance.now(),bitmap},[bitmap]);
      }catch{bitmap?.close();unavailable('FRAME_PROCESSING_UNAVAILABLE');}
    };
    setState({...idlePositioning(),phase:'loading'});
    if(typeof Worker==='undefined'||typeof createImageBitmap!=='function'||typeof OffscreenCanvas==='undefined'){unavailable('BROWSER_UNSUPPORTED');return stop;}
    try{
      // Classic worker permits the pinned MediaPipe WASM loader's importScripts call.
      worker=new Worker('/assets/positioning/worker.js');
      watchdog=setTimeout(()=>unavailable('DETECTOR_INITIALIZATION_TIMEOUT'),30000);
      worker.onmessage=({data})=>{
        if(disposed)return;
        if(data.type==='error'){unavailable(data.reason);return;}
        if(data.type==='ready'){clearTimeout(watchdog);initMs=data.initMs;void frame();return;}
        if(data.type!=='result'||data.id!==id)return;
        clearTimeout(watchdog);const now=performance.now();frames++;total+=data.processingMs;
        face=updateVisibility(face,data.face===true,now);hands=updateVisibility(hands,data.handCount>0,now);upperBody=updateVisibility(upperBody,data.upperBody===true,now);
        setState({phase:'running',face:face.value,hands:hands.value,upperBody:upperBody.value,handCount:data.handCount,boxes:data.boxes,frames,processingMs:data.processingMs,averageMs:total/frames,initMs});
        // No queue: at most one 640px frame in flight, adaptive CPU duty cycle, capped below 7Hz.
        timer=setTimeout(()=>void frame(),Math.max(150,data.processingMs*1.5));
      };
      worker.onerror=()=>unavailable('DETECTOR_WORKER_FAILED');worker.postMessage({type:'init'});
    }catch{unavailable('DETECTOR_WORKER_UNAVAILABLE');}
    document.addEventListener('visibilitychange',hidden);window.addEventListener('pagehide',hidden);
    return()=>{stop();document.removeEventListener('visibilitychange',hidden);window.removeEventListener('pagehide',hidden);};
  },[enabled,revision,video]);
  // Never expose previously positive feedback during the render preceding effect cleanup.
  return {state:enabled?state:idlePositioning(),retry:()=>setRevision(n=>n+1)};
}
