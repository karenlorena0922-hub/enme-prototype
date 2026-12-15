import React from 'react';
import {EnmeSheetButton} from '../../components/EnmeSheetButton';
import type {PositioningState,Visibility} from '../../model/positioningVisibility';
import './positioning-indicators.css';

const status=(value:Visibility)=>value==='visible'?'Visible':value==='recent'?'Seen recently':value==='out-of-view'?'Not in view':value==='checking'?'Checking…':'Not verified';
export function PositioningIndicators({state,onRetry,suspended=false}:{state:PositioningState;onRetry():void;suspended?:boolean}){
  if(suspended)return <p className="signing-camera__limitation" role="status">Positioning is paused during capture and interpretation. Your camera preview stays live.</p>;
  const rows:[string,Visibility,string][]=[['Detecting Face',state.face,'178:4302'],['Detecting hands',state.hands,'181:4451'],['Positioning',state.upperBody,'181:4459']];
  return <>
    <p className="signing-camera__limitation" role="status">{state.reason==='NO_FRESH_PREVIEW_FRAMES'?'Positioning paused: the camera image stopped updating. Pause and resume the camera.':state.phase==='unavailable'?'Positioning detection unavailable. Camera preview still works; no recording or sign recognition.':state.phase==='loading'?'Preparing local positioning detection.':state.phase==='running'?'Local positioning — no sign recognition.':'Positioning is off while the camera is stopped.'}</p>
    <div className="positioning-indicators" aria-label="Local positioning feedback" aria-live="polite" aria-atomic="true" data-positioning-phase={state.phase} data-positioning-frames={state.frames} data-processing-ms={Math.round(state.averageMs)} data-init-ms={Math.round(state.initMs)}>
      {rows.map(([label,value,node])=>{const seen=value==='visible'||value==='recent';return <div className="positioning-indicators__row" data-figma-node={node} data-visibility={value} key={label}>
        <span className={'positioning-indicators__symbol'+(seen?' is-seen':'')} aria-hidden="true" data-figma-node={seen?'232:5208':undefined}><img src={seen?'/assets/connection/check.svg':'/assets/signing-preparation/spinner.svg'} width={seen?24:48} height={seen?24:48} alt=""/></span>
        <p>{label}<span>{label==='Positioning'?'Upper body · ':''}{label==='Detecting hands'&&value==='visible'?`${state.handCount} ${state.handCount===1?'hand':'hands'} visible`:status(value)}</span></p>
      </div>;})}
    </div>
    {state.phase==='unavailable'&&<EnmeSheetButton secondary onClick={onRetry} arrow="">Retry positioning</EnmeSheetButton>}
  </>;
}
