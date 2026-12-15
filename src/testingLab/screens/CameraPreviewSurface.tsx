import React,{useCallback,useRef} from 'react';
import {useVideoPictureClip} from './useVideoPictureClip';
import type {LocalCameraPhase} from '../useLocalCameraPreview';
export function cameraProblem(reason:string|null){
  switch(reason){
    case 'PERMISSION_DENIED':return 'Camera permission was denied. Allow camera access in the browser’s site settings, then retry.';
    case 'DEVICE_NOT_FOUND':return 'No camera was found. Connect a camera, then retry.';
    case 'DEVICE_UNAVAILABLE':return 'The camera is unavailable or in use by another app. Close that app, then retry.';
    case 'INSECURE_CONTEXT':return 'Open Enme on localhost or a secure connection to use the camera.';
    case 'MEDIA_DEVICES_UNAVAILABLE':return 'This browser cannot access a camera. Open Enme in a supported desktop browser.';
    case 'DEVICE_ENDED':return 'The camera disconnected. Reconnect it, then retry.';
    case 'NO_VIDEO_FRAMES':return 'The camera opened but no video frames arrived. Check the device and retry.';
    default:return 'The camera preview could not start. Check the device and browser settings, then retry.';
  }
}
export function CameraPreviewSurface({phase,reason,setVideo,children,concealed=false,signing=false,compact=false}:{phase:LocalCameraPhase;reason:string|null;setVideo(node:HTMLVideoElement|null):void;children?:React.ReactNode;concealed?:boolean;signing?:boolean;compact?:boolean}){
  const live=phase==='live',blocked=phase==='blocked',paused=phase==='paused';
  const host=useRef<HTMLDivElement>(null),video=useRef<HTMLVideoElement|null>(null);
  const bindVideo=useCallback((node:HTMLVideoElement|null)=>{video.current=node;setVideo(node);},[setVideo]);
  useVideoPictureClip(host,video,live&&!concealed,compact);
  const variant=blocked?'34:340':paused?'34:331':signing?'34:323':'34:315';
  return <div ref={host} className={'signing-camera__viewport'+(live&&!concealed?' is-live':'')} data-figma-node="34:349" data-figma-variant={variant} data-camera-phase={phase}>
    <video ref={bindVideo} className="signing-camera__video" autoPlay muted playsInline aria-label="Private local Signing camera preview" aria-hidden={!live||concealed} data-first-frame={live}/>
    {!live&&!concealed&&<div className="signing-camera__placeholder" data-figma-node={variant} role={blocked?'alert':'status'}>
      <span className="signing-camera__glyph"><img src={`/assets/signing-camera/${blocked||paused?'camera-off':'camera'}.svg`} width="24" height="24" alt=""/></span>
      <h2>{blocked?'Camera access needed':paused?'Your camera is paused':phase==='idle'?'Camera is off':phase==='warming'?'Opening camera preview':'Camera permission requested'}</h2>
      <p>{blocked?cameraProblem(reason):paused||phase==='idle'?'Camera is off. Resume explicitly when you are ready.':phase==='warming'?'Waiting for the camera’s first video frame.':'Allow video access in your browser. Microphone access is not requested.'}</p>
      <p className="signing-camera__privacy">Private local preview · no recording or recognition</p>
    </div>}
    {children}
  </div>;
}
