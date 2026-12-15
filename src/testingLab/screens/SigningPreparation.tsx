import {useTextBridge} from '../textConversation';
import React, {useCallback,useContext,useEffect,useRef,useState} from 'react';
import {SigningDeliveryContext} from '../deliveryContext';
import type {SigningPreparationProps} from '../preparationContract';
import {usePreparationResources} from '../usePreparationResources';
import {useLocalCameraPreview} from '../useLocalCameraPreview';
import {SigningCameraExperience} from './SigningCameraExperience';
import {CameraPermissionOverlay} from './CameraPermissionOverlay';
import {useSigningCorrection} from '../useSigningCorrection';
import {SigningCorrectionSheet} from './SigningCorrectionSheet';
import {useSigningCapture} from '../useSigningCapture';
import {usePositioning} from '../../positioning/usePositioning';
import {PreparationHeader} from './PreparationHeader';
import {GetReadyOverlay} from './GetReadyOverlay';
import {EndPreparationOverlay} from './EndPreparationOverlay';
import {EnmeSheetButton} from '../../components/EnmeSheetButton';
import {canResumeCamera} from '../cameraPermission';
import {InferenceConsent} from './InferenceConsent';
import {useParticipantActivity,useTypingActivity} from '../activityContext';
import './signing-preparation.css';
import './signing-preparation-motion.css';

export function SigningPreparation({run,onCancel,onEvent,onEnd,endRequest=0,conversationActive=true}:SigningPreparationProps&{conversationActive?:boolean}){
  const delivery=useContext(SigningDeliveryContext);
  const {state,retry}=usePreparationResources(run.runId,onEvent);
  const camera=useLocalCameraPreview(run,onEvent);
  const [screen,setScreen]=useState<'preparation'|'consent'|'camera'>(run.followUp?'camera':'preparation');
  const permissionEpoch=useRef(0),replyIntent=useRef({runId:run.runId,pending:!!run.autoStartSigning&&run.interpretationMode!=='REAL'});
  if(replyIntent.current.runId!==run.runId)replyIntent.current={runId:run.runId,pending:!!run.autoStartSigning&&run.interpretationMode!=='REAL'};
  const stopReplyIntent=()=>{replyIntent.current.pending=false;};
  const resumeCamera=useCallback(()=>{
    const ticket=++permissionEpoch.current;
    void canResumeCamera().then(granted=>{
      if(ticket!==permissionEpoch.current||document.visibilityState==='hidden')return;
      if(granted){setScreen('camera');camera.start();}else setScreen('consent');
    });
  },[camera.start]);
  useEffect(()=>{
    if(run.followUp&&conversationActive&&(camera.phase==='idle'||replyIntent.current.pending&&['paused','blocked'].includes(camera.phase)))resumeCamera();
    const invalidate=()=>{permissionEpoch.current++;};
    const visibility=()=>{if(document.visibilityState==='hidden'){stopReplyIntent();invalidate();}};
    const pageHidden=()=>{stopReplyIntent();invalidate();};
    document.addEventListener('visibilitychange',visibility);window.addEventListener('pagehide',pageHidden);
    return()=>{invalidate();document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',pageHidden);};
  },[run.runId,run.followUp,conversationActive]);
  const signing=useSigningCapture(run,run.interpretationMode??'MOCK',camera.video,conversationActive&&camera.phase==='live'&&screen==='camera',onEvent,delivery,run.sourceContext);
  useEffect(()=>{
    if(!conversationActive||!replyIntent.current.pending||replyIntent.current.runId!==run.runId||document.visibilityState==='hidden'||camera.phase!=='live'||screen!=='camera'||signing.state.phase!=='ready')return;
    // Reply now is the explicit capture action. Consume it once, only after a genuine first frame.
    replyIntent.current.pending=false;void signing.start();
  },[run.runId,conversationActive,camera.phase,screen,signing.state.phase]);
  const correction=useSigningCorrection(run,signing,delivery,camera.phase==='live',onEvent);
  const positioning=usePositioning(camera.video,conversationActive&&camera.phase==='live'&&screen==='camera'&&!(signing.state.mode==='REAL'&&['capturing','interpreting'].includes(signing.state.phase)));
  useEffect(()=>{
    if(positioning.state.phase==='idle')return;
    onEvent({runId:run.runId,phase:positioning.state.phase==='running'?'tracking-ready':positioning.state.phase==='loading'?'tracking-loading':'tracking-unavailable',attemptId:camera.attemptId,resourceMs:null,presentationMs:0,at:Date.now()});
  },[positioning.state.phase,run.runId,camera.attemptId,onEvent]);
  const [textEntry,setTextEntry]=useState(false),[confirm,setConfirm]=useState(false),base=useRef<HTMLDivElement>(null);
  const typing=useTypingActivity();
  useTextBridge('deaf',()=>{if(!conversationActive||confirm)return;stopReplyIntent();permissionEpoch.current++;if(correction.repeating&&!correction.proposal)correction.cancelRepeat();else if(['capturing','interpreting'].includes(signing.state.phase))signing.cancel();signing.dismissInference();if(correction.sheet)correction.dismiss();if(screen!=='camera'){camera.stop();setTextEntry(true);setScreen('camera');}});
  useParticipantActivity(run,'deaf',!conversationActive||confirm||signing.state.preparingOwner||delivery?.state.phase!=='idle'?null:typing.typing&&correction.sheet==='type'?'Typing':signing.state.phase==='capturing'&&camera.phase==='live'?'Signing':signing.state.phase==='interpreting'?'Interpreting':signing.state.phase==='complete'&&!!signing.state.result||!!correction.model?'Reviewing':null);
  const cameraStep=screen!=='preparation',ready=state?.phase==='ready'&&!cameraStep,dialog=ready||screen==='consent'||confirm||!!correction.sheet||signing.consentOpen;
  const cancel=useCallback(()=>{permissionEpoch.current++;signing.cancel();camera.stop();onCancel();},[camera.stop,onCancel,signing.cancel]);
  const backToInstructions=useCallback(()=>{stopReplyIntent();permissionEpoch.current++;signing.cancel();camera.stop();setScreen(run.followUp?'camera':'preparation');},[camera.stop,signing.cancel,run.followUp]);
  const cameraScreen=useCallback(()=>{setTextEntry(false);setScreen('camera');},[]);
  const requestEnd=()=>{stopReplyIntent();permissionEpoch.current++;setConfirm(true);};
  useEffect(()=>{if(endRequest){stopReplyIntent();permissionEpoch.current++;setConfirm(true);}},[endRequest]);
  useEffect(()=>{if(!conversationActive)return;base.current?.toggleAttribute('inert',dialog);if(!dialog&&!document.activeElement?.closest('.shared-text-composer'))base.current?.querySelector<HTMLButtonElement>('button')?.focus({preventScroll:true});},[dialog,conversationActive]);
  const understood=()=>{setScreen('consent');if(state)onEvent({...state,phase:'camera-consent',at:Date.now()});};
  useEffect(()=>{const back=(e:KeyboardEvent)=>{if(!conversationActive)return;if(e.altKey&&e.key==='ArrowLeft'){e.preventDefault();if(!confirm)cancel();}else if(e.key==='Escape'&&!dialog&&!e.defaultPrevented){e.preventDefault();cancel();}};document.addEventListener('keydown',back);return()=>document.removeEventListener('keydown',back);},[cancel,dialog,confirm,conversationActive]);
  return <section hidden={!conversationActive} aria-hidden={!conversationActive||undefined} onInput={typing.onInput} onBlurCapture={typing.onBlur} className="signing-preparation" data-preparation-context={delivery?.state.mode==='authenticated'?'authenticated':run.context} aria-label={cameraStep?'Signing camera experience':'Signing preparation'} data-figma-node={run.followUp?'594:4672':delivery&&['provisioning','sending','accepted','delivered'].includes(delivery.state.phase)?(correction.dedicatedReview?'811:7804':'586:4260'):correction.dedicatedReview&&cameraStep?(correction.repeating?'1293:5060':correction.model?.screen==='D2H-10'?'746:2911':correction.model?'746:3021':'811:8829'):!cameraStep?'284:2048':signing.state.phase==='ready'?'230:5054':signing.state.phase==='capturing'?'178:4289':'287:2133'}>
    <div ref={base} className="signing-preparation__base" aria-hidden={dialog||undefined}>
      <PreparationHeader camera={cameraStep} onEnd={requestEnd}/>
      {cameraStep?<SigningCameraExperience followUp={run.followUp} correction={correction} workflow={signing} video={camera.video} positioning={positioning.state} onRetryPositioning={positioning.retry} awaitingPermission={screen==='consent'} phase={camera.phase} reason={camera.reason} setVideo={camera.setVideo} onRetry={run.followUp||textEntry?resumeCamera:camera.start} onPause={()=>{stopReplyIntent();camera.stop();}} onBack={backToInstructions}/>:<>
      <div className="signing-preparation__loading-title" aria-hidden="true"><span/><img src="/assets/signing-generating/dots-1.svg" width="48" height="48" alt=""/></div>
      <div className="signing-preparation__camera-space" aria-label="Camera off. Instruction resources are being prepared. No detection is running."/>
      <div className={'signing-preparation__skeletons'+(state?.phase==='loading'?' is-loading':'')} aria-hidden="true">{[153,174,114].map(width=><div key={width}><img src="/assets/signing-preparation/spinner.svg" width="48" height="48" alt=""/><span style={{width}}/></div>)}</div>
      {state?.phase==='error'&&<div className="signing-preparation__error" role="alert"><p>Couldn’t load the signing instructions. Camera is off.</p><EnmeSheetButton secondary onClick={retry}>Retry</EnmeSheetButton></div>}
      </>}
    </div>
    {!cameraStep&&<p className="sr-only" role="status">{ready?'Signing instructions ready. Camera is off; no detection is running.':state?.resourceMs!=null?'Instruction assets loaded. Opening signing instructions. Camera is off; no detection is running.':'Preparing signing instruction images and fonts. Camera is off; no detection is running.'}</p>}
    {ready&&!confirm&&<GetReadyOverlay onCancel={cancel} onUnderstood={understood}/>}
    {screen==='consent'&&!confirm&&<CameraPermissionOverlay phase={camera.phase} onAllow={camera.start} onStop={camera.stop} onCancel={backToInstructions} onComplete={cameraScreen}/>}
    {correction.sheet&&!confirm&&<SigningCorrectionSheet correction={correction}/>}
    {signing.consentOpen&&!confirm&&<InferenceConsent model={run.interpretationModel} onAllow={signing.allowInference} onCancel={signing.dismissInference}/>}
    {confirm&&<EndPreparationOverlay simulated={run.context==='simulated'&&!delivery?.state.mode} onDismiss={()=>setConfirm(false)} onEnd={async()=>{signing.cancel('SESSION_TERMINATED');camera.stop();delivery?.audio.stop();if(onEnd)await onEnd();else if(delivery?.state.mode)await delivery.end();onCancel();}}/>}
  </section>;
}
