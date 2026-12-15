import React,{useCallback,useEffect,useRef,useState} from 'react';
import {EnmeSheetButton} from '../../components/EnmeSheetButton';
import type {LocalCameraPhase} from '../useLocalCameraPreview';
import {useConversationOverlay} from './useConversationOverlay';
import './camera-permission-overlay.css';

/** Figma instance 255:5235. Opening this dialog never requests a media device. */
export function CameraPermissionOverlay({phase,onAllow,onStop,onCancel,onComplete}:{phase:LocalCameraPhase;onAllow():void;onStop():void;onCancel():void;onComplete():void}){
  const sheet=useRef<HTMLElement>(null),complete=useRef(false),requesting=useRef(false),canceling=useRef(false);
  const [activated,setActivated]=useState(false);
  const finish=useCallback(()=>{if(complete.current)onComplete();else onCancel();},[onComplete,onCancel]);
  const beforeDismiss=useCallback(()=>{if(!complete.current&&!canceling.current){canceling.current=true;onStop();}return true;},[onStop]);
  const {closing,dismiss}=useConversationOverlay(sheet,finish,beforeDismiss,300);
  const pending=phase==='requesting'||phase==='warming';
  useEffect(()=>{sheet.current?.querySelector<HTMLButtonElement>('[data-sheet-autofocus]')?.focus({preventScroll:true});},[]);
  useEffect(()=>{if(activated&&!canceling.current&&(phase==='live'||phase==='blocked')){complete.current=true;dismiss();}},[phase,activated,dismiss]);
  // A previously hidden pending request may be stopped by the existing controller.
  useEffect(()=>{if(phase==='paused'){requesting.current=false;setActivated(false);}},[phase]);
  useEffect(()=>{if(pending)sheet.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({preventScroll:true});},[pending]);
  const allow=()=>{if(closing||requesting.current||pending)return;requesting.current=true;setActivated(true);onAllow();};
  return <div className={'camera-permission'+(closing?' is-closing':'')}>
    <div className="camera-permission__backdrop" aria-hidden="true" onClick={()=>{if(!complete.current)dismiss();}}/>
    <div className="camera-permission__positioner">
      <section ref={sheet} className="camera-permission__card" role="dialog" aria-modal="true" aria-labelledby="camera-permission-title" aria-describedby="camera-permission-detail camera-permission-privacy" aria-busy={pending} data-figma-node="255:5235">
        <span className="camera-permission__icon"><img src="/assets/signing-camera/camera.svg" width="24" height="24" alt=""/></span>
        <h2 id="camera-permission-title">Enable your camera</h2>
        <p id="camera-permission-detail">enme uses your camera to recognize your signs</p>
        <p id="camera-permission-privacy">your camera preview stays on your device</p>
        <div className="camera-permission__actions">
          <EnmeSheetButton secondary onClick={dismiss} disabled={closing}>Not now</EnmeSheetButton>
          <EnmeSheetButton onClick={allow} arrow="" autoFocusTarget disabled={pending||closing}>Allow camera</EnmeSheetButton>
        </div>
        <span className="sr-only" role="status">{pending?'Waiting for camera permission and a first video frame. Video only; recognition is not active.':'Camera is off. Allow camera requests video access only; recognition is not active.'}</span>
      </section>
    </div>
  </div>;
}
