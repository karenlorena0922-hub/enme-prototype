import {useCallback,useEffect,useRef,useState} from 'react';
import {BrowserCameraCapture,type CameraSnapshot} from '../capture/cameraCapture';
import {localRunId} from './hybridInvitation';
import type {CameraCheckpoint,PreparationEvent,SigningPreparationRun} from './preparationContract';
import {recordCameraPermission} from './cameraPermission';

export type LocalCameraPhase='idle'|'requesting'|'warming'|'live'|'paused'|'blocked';
/** Existing lifecycle controller, used ONLY for local preview. No frame extraction or detector is created. */
export function useLocalCameraPreview(run:SigningPreparationRun,onEvent:(event:PreparationEvent)=>void){
  const video=useRef<HTMLVideoElement|null>(null),stream=useRef<MediaStream|null>(null);
  const controller=useRef<BrowserCameraCapture|null>(null),mounted=useRef(true),events=useRef(onEvent);events.current=onEvent;
  const attempt=useRef({id:'',start:0}),generation=useRef(0),frameSeen=useRef(false);
  const unbind=useRef<()=>void>(()=>{}),frameWait=useRef<ReturnType<typeof setTimeout>>();
  const [snapshot,setSnapshot]=useState<CameraSnapshot|null>(null),[firstFrame,setFirstFrame]=useState(false),[previewError,setPreviewError]=useState('');
  const emit=(phase:CameraCheckpoint,reason?:string)=>{
    if(!mounted.current||!attempt.current.id)return;
    events.current({runId:run.runId,phase,attemptId:attempt.current.id,resourceMs:null,presentationMs:0,cameraElapsedMs:performance.now()-attempt.current.start,cameraReason:reason,at:Date.now()});
  };
  const emitRef=useRef(emit);emitRef.current=emit;
  const fail=(reason:string)=>{
    if(!mounted.current)return;
    controller.current?.stop();setPreviewError(reason);emitRef.current('camera-unavailable',reason);
  };
  const bind=(node:HTMLVideoElement,media:MediaStream)=>{
    unbind.current();const ticket=++generation.current;
    node.muted=true;node.playsInline=true;node.srcObject=media;
    let callback:number|undefined;
    const valid=()=>mounted.current&&ticket===generation.current&&video.current===node&&stream.current===media;
    const ready=()=>{
      if(!valid()||frameSeen.current||node.readyState<2||!node.videoWidth||!node.videoHeight)return;
      frameSeen.current=true;clearTimeout(frameWait.current);setFirstFrame(true);emitRef.current('camera-first-frame');
    };
    const inspect=()=>{
      if(!valid()||frameSeen.current)return;
      if(typeof node.requestVideoFrameCallback==='function'){
        if(callback===undefined)callback=node.requestVideoFrameCallback(()=>{callback=undefined;ready();});
      }else ready();
    };
    const failed=()=>{if(valid())fail('PREVIEW_FAILED');};
    node.addEventListener('loadeddata',inspect);node.addEventListener('playing',inspect);node.addEventListener('error',failed);
    unbind.current=()=>{node.removeEventListener('loadeddata',inspect);node.removeEventListener('playing',inspect);node.removeEventListener('error',failed);if(callback!==undefined&&node.cancelVideoFrameCallback)node.cancelVideoFrameCallback(callback);};
    clearTimeout(frameWait.current);frameWait.current=setTimeout(()=>{if(valid()&&!frameSeen.current)fail('NO_VIDEO_FRAMES');},10000);
    void node.play().then(inspect).catch(error=>{if(valid()&&(error as DOMException)?.name!=='AbortError')fail('PREVIEW_FAILED');});
  };
  const bindRef=useRef(bind);bindRef.current=bind;
  if(!controller.current)controller.current=new BrowserCameraCapture(undefined,{setStream:media=>{
    unbind.current();generation.current++;clearTimeout(frameWait.current);stream.current=media;frameSeen.current=false;
    if(mounted.current)setFirstFrame(false);
    if(video.current){video.current.srcObject=null;if(media)bindRef.current(video.current,media);}
  }},value=>{
    if(!mounted.current)return;setSnapshot(value);
    if(value.state==='REQUESTING_PERMISSION')emitRef.current('camera-requested');
    if(value.state==='ACTIVE'){recordCameraPermission();emitRef.current('camera-granted');}
    if(value.state==='STOPPED')emitRef.current('camera-paused',value.reason??undefined);
    if(value.state==='ERROR')emitRef.current(value.reason==='PERMISSION_DENIED'?'camera-denied':'camera-unavailable',value.reason??undefined);
  });
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;controller.current?.dispose();unbind.current();clearTimeout(frameWait.current);};},[]);
  const setVideo=useCallback((node:HTMLVideoElement|null)=>{
    unbind.current();generation.current++;clearTimeout(frameWait.current);
    if(video.current&&video.current!==node)video.current.srcObject=null;
    video.current=node;if(node&&stream.current)bindRef.current(node,stream.current);
  },[]);
  const start=useCallback(()=>{
    const state=controller.current!.snapshot().state;if(state==='ACTIVE'||state==='REQUESTING_PERMISSION')return;
    attempt.current={id:localRunId(),start:performance.now()};setPreviewError('');setFirstFrame(false);frameSeen.current=false;
    // A preview scope satisfies the existing controller contract; no signing turn or recording is started.
    void controller.current!.startFromUserGesture({sessionId:run.sessionId??run.runId,turnId:'1',attemptId:attempt.current.id});
  },[run.runId,run.sessionId]);
  const stop=useCallback(()=>{controller.current?.stop();},[]);
  const phase:LocalCameraPhase=previewError||snapshot?.state==='ERROR'?'blocked':snapshot?.state==='ACTIVE'?(firstFrame?'live':'warming'):snapshot?.state==='REQUESTING_PERMISSION'?'requesting':snapshot?.state==='STOPPED'?'paused':'idle';
  return {phase,reason:previewError||snapshot?.reason||null,firstFrame,setVideo,start,stop,video,attemptId:attempt.current.id};
}
