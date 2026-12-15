import {useLayoutEffect,type RefObject} from 'react';

/** Clip the visible picture itself, retaining contain/cover geometry and the same video node. */
export function useVideoPictureClip(host:RefObject<HTMLDivElement|null>,video:RefObject<HTMLVideoElement|null>,live:boolean,compact:boolean){
  useLayoutEffect(()=>{
    const frame=host.current,media=video.current;if(!frame||!media||!live)return;
    const measure=()=>{
      if(!media.videoWidth||!media.videoHeight)return;
      const width=frame.clientWidth,height=frame.clientHeight,cover=getComputedStyle(media).objectFit==='cover';
      const scale=Math.min(width/media.videoWidth,height/media.videoHeight);
      const x=cover?0:Math.max(0,(width-media.videoWidth*scale)/2);
      const y=cover?0:Math.max(0,(height-media.videoHeight*scale)/2);
      media.style.clipPath=`inset(${y}px ${x}px round ${getComputedStyle(frame).borderTopLeftRadius})`;
    };
    const observer=new ResizeObserver(measure);observer.observe(frame);media.addEventListener('resize',measure);media.addEventListener('loadedmetadata',measure);measure();
    return()=>{observer.disconnect();media.removeEventListener('resize',measure);media.removeEventListener('loadedmetadata',measure);media.style.removeProperty('clip-path');};
  },[host,video,live,compact]);
}
