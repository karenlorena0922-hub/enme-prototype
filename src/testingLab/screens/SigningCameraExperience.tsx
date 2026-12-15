import type {SigningCorrection} from '../useSigningCorrection';
import {SigningCorrectionPanel} from './SigningCorrectionPanel';
import {SigningCorrectionControls} from './SigningCorrectionControls';
import React,{useContext,type RefObject} from 'react';
import {SigningDeliveryContext} from '../deliveryContext';
import {SigningSentCard} from './SigningSentCard';
import {EnmeSheetButton} from '../../components/EnmeSheetButton';
import {CameraPreviewSurface} from './CameraPreviewSurface';
import type {LocalCameraPhase} from '../useLocalCameraPreview';
import type {PositioningState} from '../../model/positioningVisibility';
import {PositioningIndicators} from './PositioningIndicators';
import {CameraTrackingOverlay} from './CameraTrackingOverlay';
import {SigningInterpretationPanel} from './SigningInterpretationPanel';
import {ConversationHistoryBox} from './ConversationHistoryBox';
import {SigningFollowUpControls} from './SigningFollowUpControls';
import type {useSigningCapture} from '../useSigningCapture';
import './signing-camera.css';
import './signing-camera-motion.css';
import './signing-follow-up.css';

type Props={followUp?:boolean;correction?:SigningCorrection;workflow:ReturnType<typeof useSigningCapture>;phase:LocalCameraPhase;reason:string|null;setVideo(node:HTMLVideoElement|null):void;video:RefObject<HTMLVideoElement|null>;onRetry():void;onPause():void;onBack():void;positioning:PositioningState;onRetryPositioning():void;awaitingPermission?:boolean};
export function SigningCameraExperience({followUp=false,correction,workflow,phase,reason,setVideo,video,onRetry,onPause,onBack,positioning,onRetryPositioning,awaitingPermission=false}:Props){
  const delivery=useContext(SigningDeliveryContext);
  const review=correction?.enabled&&correction.model&&(!['ready','capturing','interpreting'].includes(workflow.state.phase)||correction.repeating)?correction:null;
  const repair=review&&(review.dedicatedReview||review.repeating||review.method!=='ACCEPT_ORIGINAL')?review:null;
  const deliveryPhase=delivery?.state.phase??'idle',sent=!delivery?.state.preparingCapture&&['provisioning','sending','accepted','delivered'].includes(deliveryPhase);
  const capturingNow=workflow.state.phase==='capturing';
  const compact=!capturingNow&&(followUp||sent||workflow.state.phase==='complete'||!!review);
  const sendable=!correction?.enabled&&workflow.state.phase==='complete'&&(workflow.state.result?.status==='MOCK'||workflow.state.result?.status==='REAL')&&deliveryPhase==='idle'&&!!delivery;
  const waiting=phase==='requesting'||phase==='warming',live=phase==='live',turn=workflow.state.phase!=='ready',capturing=workflow.state.phase==='capturing',interpreting=workflow.state.phase==='interpreting';
  const cameraPreview=<CameraPreviewSurface compact={compact} signing={capturing} concealed={awaitingPermission} phase={phase} reason={reason} setVideo={setVideo}>
      {live&&!awaitingPermission&&<CameraTrackingOverlay video={video} state={positioning} compact={compact}/>}
      {(capturing||sent&&live)&&<span className="signing-camera__live-capture" data-figma-node="34:323" aria-label={capturing?'Capturing signing frames':'Live camera preview; not recording'}><img src="/assets/signing-interpretation/recording.svg" width="24" height="24" alt=""/>Live</span>}
    </CameraPreviewSurface>;
  return <div className={'signing-camera'+(followUp?' is-follow-up':'')+(turn?' is-turn':'')+(sent?' is-sent':'')+(repair?' is-repair':'')+(repair?' has-review':'')+(review&&!review.repeating?' has-review-actions':'')+(compact?' is-reviewed':'')} data-camera-layout={capturing?'active':compact?'compact':'ready'} data-camera-phase={phase} data-signing-phase={workflow.state.phase} data-delivery-phase={deliveryPhase} data-interpretation-mode={workflow.state.mode} data-follow-up={followUp||undefined}>
    {awaitingPermission?<div className="signing-preparation__loading-title" aria-hidden="true"><span/><img src="/assets/signing-generating/dots-1.svg" width="48" height="48" alt=""/></div>:<h1 tabIndex={-1} className="signing-camera__title">{live?'Ready to sign':phase==='blocked'?'Camera unavailable':phase==='paused'?'Camera paused':phase==='idle'?'Camera is off':'Preparing camera'}</h1>}
    <div className="signing-camera__interpretation-slot">{sent&&delivery?<SigningSentCard state={delivery.state} provenance={workflow.state.mode==='REAL'?`${workflow.state.interpretationModel??'How2Sign'} · ${workflow.state.interpretationModel==='WLASL'?'isolated label':'experimental translation'} · authenticated delivery`:undefined}/>:repair?<SigningCorrectionPanel correction={repair}/>: (turn||followUp)&&<SigningInterpretationPanel state={workflow.state} followUp={followUp} reviewText={review?.model?.draft}/>}</div>
    <ConversationHistoryBox viewer="deaf" cameraExpanded={!compact} cameraPreview={cameraPreview} cameraControls={live||review||sent?<button type="button" disabled={waiting} onClick={live?onPause:onRetry}>{live?'Pause camera':'Resume camera'}</button>:undefined}/>
    {!awaitingPermission&&<div className="signing-camera__controls">
      {review?<SigningCorrectionControls correction={review} delivery={delivery} showCameraControl={!followUp} onPause={onPause} onResume={onRetry}/>:followUp?<SigningFollowUpControls workflow={workflow} phase={phase} onEnable={onRetry}/>:turn?<>
        {capturing||interpreting?<EnmeSheetButton secondary onClick={workflow.cancel}>Cancel {capturing?'capture':'interpretation'}</EnmeSheetButton>:workflow.state.phase==='complete'?<EnmeSheetButton secondary onClick={()=>{}} disabled><span className="signing-turn__repeat"><img src="/assets/signing-interpretation/refresh.svg" width="24" height="24" alt=""/>Sign again</span></EnmeSheetButton>:<EnmeSheetButton secondary onClick={workflow.reset}>Back to camera</EnmeSheetButton>}
        {capturing?<EnmeSheetButton onClick={workflow.finish} arrow="" disabled={workflow.state.frames<(workflow.state.mode==='REAL'?8:1)}>Finish capture</EnmeSheetButton>:<EnmeSheetButton onClick={()=>{if(deliveryPhase==='failed')delivery?.retry();else if(sendable&&workflow.state.result)delivery?.send(workflow.state.result);}} arrow="" disabled={!sendable&&deliveryPhase!=='failed'}>{deliveryPhase==='failed'?'Retry Send':'Send'}</EnmeSheetButton>}
        {deliveryPhase==='failed'&&<p className="signing-camera__send-error" role="alert">{delivery?.state.error}</p>}
        {!capturing&&!interpreting&&<button type="button" className="signing-camera__pause-turn" onClick={live?onPause:onRetry}>{live?'Pause camera':'Resume camera'}</button>}
      </>:<>
        <EnmeSheetButton secondary onClick={live?onPause:onBack}>{live?'Pause camera':waiting?'Not now':'Back'}</EnmeSheetButton>
        <EnmeSheetButton onClick={live?()=>workflow.start():onRetry} arrow="" disabled={waiting}>{live?'Start signing':phase==='paused'?'Resume camera':waiting?'Waiting…':phase==='idle'?'Start camera':'Retry camera'}</EnmeSheetButton>
      </>}
    </div>}
    {workflow.state.mode==='MOCK'&&!awaitingPermission&&<p className="signing-camera__simulation">Scripted demo · not ASL recognition</p>}
    <div className="signing-camera__feedback">{awaitingPermission?<div className="signing-preparation__skeletons signing-camera__consent-skeletons" aria-hidden="true">{[153,174,114].map(width=><div key={width}><img src="/assets/signing-preparation/spinner.svg" width="48" height="48" alt=""/><span style={{width}}/></div>)}</div>:<>
      <PositioningIndicators suspended={workflow.state.mode==='REAL'&&(capturing||interpreting)} state={positioning} onRetry={onRetryPositioning}/>
      {live&&<p className="signing-camera__capture-mode">{workflow.state.mode==='MOCK'?'MOCK interpretation · scripted text. Camera and positioning are real.':`${workflow.state.interpretationModel??'How2Sign'} · ${workflow.state.interpretationModel==='WLASL'?'isolated-sign recognition, not sentence translation':'experimental continuous translation'}. Positioning pauses during capture and inference.`}</p>}
    </>}</div>
  </div>;
}
