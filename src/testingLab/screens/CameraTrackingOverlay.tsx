import React,{useEffect,useRef,useState,type RefObject} from 'react';
import {projectBox,type PositioningState} from '../../model/positioningVisibility';
import './camera-tracking-overlay.css';

const Corners=()=> <>{['tl','tr','bl','br'].map(corner=><i key={corner} className={'camera-tracking__corner '+corner}/>)}</>;
/** Original Figma Maximize SVG quadrants; no new vector paths or landmark arrays. */
export function CameraTrackingOverlay({video,state,compact=false}:{video:RefObject<HTMLVideoElement|null>;state:PositioningState;compact?:boolean}){
  const host=useRef<HTMLDivElement>(null),[size,setSize]=useState({width:0,height:0,videoWidth:0,videoHeight:0});
  useEffect(()=>{
    const node=host.current,media=video.current;if(!node||!media)return;
    const measure=()=>setSize({width:node.clientWidth,height:node.clientHeight,videoWidth:media.videoWidth,videoHeight:media.videoHeight});
    const observer=new ResizeObserver(measure);observer.observe(node);media.addEventListener('resize',measure);measure();
    return()=>{observer.disconnect();media.removeEventListener('resize',measure);};
  },[video]);
  if(!size.videoWidth||!size.videoHeight)return <div ref={host} className="camera-tracking" aria-hidden="true"/>;
  const scale=Math.min(size.width/size.videoWidth,size.height/size.videoHeight),imageWidth=compact?size.width:size.videoWidth*scale,imageHeight=compact?size.height:size.videoHeight*scale;
  const current=state.phase==='running'?(state.boxes??[]).filter(box=>box.kind==='face'?(state.face==='visible'||state.face==='recent'):(state.hands==='visible'||state.hands==='recent')):[];
  return <div ref={host} className="camera-tracking" aria-hidden="true">
    <span className="camera-tracking__guide" style={{left:(size.width-imageWidth)/2+12,top:(size.height-imageHeight)/2+12,width:Math.max(0,imageWidth-24),height:Math.max(0,imageHeight-24)}}><Corners/></span>
    {current.map(box=>{const rect=projectBox(box,size.width,size.height,size.videoWidth,size.videoHeight,compact?'cover':'contain');return <span key={box.id} className="camera-tracking__box" data-tracking-kind={box.kind} style={{transform:`translate(${rect.x}px,${rect.y}px)`,width:rect.width,height:rect.height}}><Corners/></span>;})}
  </div>;
}
