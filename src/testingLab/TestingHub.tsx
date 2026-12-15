import {nextParticipantId,taskVariation,type TaskVariation} from './taskVariations';
import {readJournal} from './researchJournal';
import React, { useCallback, useRef, useState } from 'react';
import { localRunId } from './hybridInvitation';
import type { HybridSessionStatus } from './useHybridInvitation';
import { LabIcon, LabSidebar, ScenarioSelection, TestSetup } from './LabParts';
import type { ScenarioId } from './scenarios';
import { useScenarioTask } from './useScenarioTask';
import type { ConnectionProgress } from './useConnectionPresentation';
import type {PreparationEvent,SigningPreparationRun} from './preparationContract';
import {REAL_INTEGRATION,type InterpretationMode} from '../interpretation/signingModes';
import {modelDescription,type InterpretationModel} from '../interpretation/experimentalModels';
import {ResearchJournalPanel} from './ResearchJournalPanel';
import type {DeliveryState} from './SigningDelivery';
import './tokens.css';
import './components.css';
import './layout.css';
import './viewport.css';
import './motion.css';
export function TestingHub() {
  const experimentalModels=import.meta.env.VITE_B09_EXPERIMENTAL_MODELS==='1';
  const [interpretationModel,setInterpretationModel]=useState<InterpretationModel>('How2Sign');
  const [selected, setSelected] = useState<ScenarioId>('connection');
  const [participant, setParticipant] = useState(()=>nextParticipantId(readJournal().results));
  const [mode, setMode] = useState('Usability Test');
  const [interpretationMode,setInterpretationMode]=useState<InterpretationMode>('MOCK');
  const [inferenceDevice,setInferenceDevice]=useState<'CPU'|'GPU'>('CPU');
  const [sourceContext,setSourceContext]=useState<'LIVE_SIGNER'|'OPTICAL_REPLAY'|'RECORDED_REFERENCE'>('LIVE_SIGNER');
  const [speakingVariation,setSpeakingVariation]=useState<TaskVariation>('speaking-correct');
  const [speechMode,setSpeechMode]=useState<'REAL'|'REAL_CONTROLLED'|'MOCK'>('REAL');
  const replyRef=useRef<SigningPreparationRun|null>(null);
  const [correctionFixture,setCorrectionFixture]=useState<'segment'|'whole'>('segment');
  const [homeStarted, setHomeStarted] = useState(false);
  const [homeAction, setHomeAction] = useState('');
  const [runId,setRunId]=useState('');
  const runRef=useRef('');
  const [hybrid,setHybrid]=useState<HybridSessionStatus|null>(null);
  const scenarioTask=useScenarioTask();
  const [signingRun,setSigningRun]=useState<SigningPreparationRun|null>(null);
  const signingRef=useRef<SigningPreparationRun|null>(null);signingRef.current=signingRun;
  const [preparationStatus,setPreparationStatus]=useState<PreparationEvent|null>(null);
  const [deliveryStatus,setDeliveryStatus]=useState<DeliveryState|null>(null);
  const onDeliveryStatus=useCallback((id:string,state:DeliveryState)=>{
    const activeRun=replyRef.current??signingRef.current;
    if(!activeRun)return;
    if(id!==activeRun.runId&&!(state.ended&&state.sessionId===activeRun.sessionId))return;
    setDeliveryStatus(state);
    if(state.ended){scenarioTask.finish(activeRun.runId,'cancelled');replyRef.current=null;signingRef.current=null;setSigningRun(null);setPreparationStatus(null);setHomeAction('Conversation ended. Camera, microphone and playback stopped.');return;}
    if(state.phase!=='idle')scenarioTask.checkpoint({runId:id,phase:('delivery-'+state.phase) as PreparationEvent['phase'],attemptId:'delivery-'+id,resourceMs:null,presentationMs:0,at:Date.now(),...(activeRun.scenario==='speaking'?{recognitionMode:state.received?.interpretationMode??activeRun.speechMode??'REAL'}:{interpretationMode:activeRun.interpretationMode??'MOCK'})});
  },[scenarioTask.checkpoint,scenarioTask.finish]);
  const startButton=useRef<HTMLButtonElement>(null);
  const [connection,setConnection]=useState<ConnectionProgress|null>(null);
  const onSessionStatus=useCallback((status:HybridSessionStatus)=>{if(status.runId===runRef.current){setHybrid(status);if(status.state==='ended'||status.state==='expired'){
    scenarioTask.finish(status.runId,'cancelled');const preparation=signingRef.current;
    if(preparation?.context==='authenticated'&&preparation.sessionId===status.sessionId){scenarioTask.finish(preparation.runId,'cancelled');if(replyRef.current?.sessionId===preparation.sessionId){scenarioTask.finish(replyRef.current.runId,'cancelled');replyRef.current=null;}signingRef.current=null;setSigningRun(null);setHomeAction('The conversation ended. Signing stopped and camera access was released.');}
  }}},[scenarioTask.finish]);
  const onPreparationEvent=useCallback((event:PreparationEvent)=>{if(event.runId!==(replyRef.current??signingRef.current)?.runId)return;setPreparationStatus(event);scenarioTask.checkpoint(event);},[scenarioTask.checkpoint,scenarioTask.finish]);
  const cancelPreparation=useCallback(()=>{const run=replyRef.current??signingRef.current;replyRef.current=null;if(!run)return;scenarioTask.finish(run.runId,'cancelled');signingRef.current=null;setSigningRun(null);setPreparationStatus(null);setHomeAction('Signing preparation stopped. Camera and microphone remain off.');requestAnimationFrame(()=>startButton.current?.focus({preventScroll:true}));},[scenarioTask.finish]);
  const onConnectionProgress=useCallback((event:ConnectionProgress)=>{if(event.runId===runRef.current){setConnection(event);scenarioTask.progress(event);
    const preparation=signingRef.current;
    if((event.phase==='ended'||event.phase==='error')&&preparation?.context==='authenticated'&&preparation.sessionId===event.sessionId){scenarioTask.finish(preparation.runId,'cancelled');signingRef.current=null;setSigningRun(null);setHomeAction('The conversation is unavailable. Signing stopped and camera access was released.');}
  }},[scenarioTask.progress,scenarioTask.finish]);
  const onStartReply=useCallback((run:SigningPreparationRun)=>{replyRef.current=run;setSelected(run.scenario??'signing');setDeliveryStatus(null);setPreparationStatus(null);scenarioTask.start(run.runId,participant.trim(),mode,{taskVariation:taskVariation(run.scenario??'signing',speakingVariation),scenario:run.scenario??'signing',...(run.scenario==='speaking'?{speechCondition:run.speechErrorInjection?'REAL_CONTROLLED_ERROR' as const:run.speechMode==='MOCK'?'MOCK_SCRIPTED' as const:'REAL_BROWSER' as const}:{}),context:'authenticated',sessionId:run.sessionId});},[participant,mode,speakingVariation,scenarioTask.start]);
  const seconds=Math.floor((scenarioTask.task?.elapsed??0)/1000),timer=`${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
  const reusable=connection?.phase==='connected'&&connection.channelsReady&&hybrid?.state==='redeemed'&&hybrid.channelReady===true&&hybrid.peerConnected===true;
  const connectionLabel=signingRun&&deliveryStatus?.mode==='authenticated'?(deliveryStatus.phase==='failed'?'Delivery unconfirmed':!deliveryStatus.channelsReady?'Connecting test session':'Authenticated session'):signingRun?.context==='simulated'?'Simulated context · no live session':hybrid?.state==='ended'?'Session ended':reusable?'Connected':connection?.phase==='connecting'?(connection.interrupted?'Reconnecting':'Connecting'):connection?.phase==='error'?'Connection unavailable':hybrid?.state === 'redeemed' ? 'Invitation redeemed' : hybrid?.state === 'waiting' ? 'Waiting for scan' : hybrid?.state === 'expired' ? 'Invitation expired' : 'Devices not connected';
  const preparationHint=preparationStatus?.phase.startsWith('speech-')?'Private speech draft. Review and correct it before explicit Send.':preparationStatus?.phase.startsWith('correction-')?'Private MOCK correction. Review the complete message; only explicit Send shares it.':preparationStatus?.phase==='sign-capturing'?'Capturing one private camera turn. Finish or cancel explicitly.':preparationStatus?.phase==='sign-interpreting'?(preparationStatus.interpretationMode==='REAL'?`Experimental local ${preparationStatus.inferenceDevice??'CPU'} processing. The draft remains private.`:'MOCK scripted interpretation; camera images are not recognized.'):preparationStatus?.phase==='sign-complete'?'Private draft ready for review. Nothing was sent.':preparationStatus?.phase==='sign-cancelled'?'Capture cancelled. No interpretation was sent.':preparationStatus?.phase==='sign-unable'?'Unable to interpret. Return to the camera to retry.':preparationStatus?.phase==='tracking-ready'?'Local positioning is active. Landmark visibility does not measure ASL accuracy.':preparationStatus?.phase==='tracking-loading'?'Preparing local CPU positioning. Camera preview stays on this laptop.':preparationStatus?.phase==='tracking-unavailable'?'Positioning is unavailable. Camera preview still works; retry positioning.':preparationStatus?.phase==='camera-consent'?'Camera is off. Allow camera requests video only. Positioning starts after the preview opens; no ASL recognition.':preparationStatus?.phase==='camera-first-frame'?'Local video available. Preparing local positioning; no recording or ASL recognition.':preparationStatus?.phase==='camera-requested'?'Camera permission requested. Video only; preview stays on this laptop.':preparationStatus?.phase==='camera-granted'?'Camera permission granted. Waiting for the first video frame.':preparationStatus?.phase==='camera-denied'?'Camera access denied. Allow camera access in browser settings and retry.':preparationStatus?.phase==='camera-unavailable'?'Camera unavailable. Check the camera and retry.':preparationStatus?.phase==='camera-paused'?'Camera stopped. Resume requires an explicit action.':preparationStatus?.phase==='ready'?'Instructions ready. Understood opens the camera permission explanation.':preparationStatus?.phase==='error'?'Instruction resources could not load. Retry or leave preparation.':preparationStatus?.resourceMs!=null?'Instruction assets are loaded. Opening the instructions; camera remains off.':'Loading instruction assets and fonts. Camera and detection are off.';
  const taskHint=(selected==='signing'||selected==='signing-correction'||selected==='speaking')?(signingRun?(deliveryStatus?.phase==='delivered'?`Scenario ${selected==='speaking'?'04':selected==='signing-correction'?'03':'02'} complete · recipient receipt confirmed.`:deliveryStatus?.phase==='accepted'?'Server accepted. Waiting for the Speaking recipient receipt.':deliveryStatus?.phase==='sending'?'Sending the explicitly reviewed draft.':deliveryStatus?.phase==='provisioning'?'Preparing an isolated authenticated researcher session; no QR scan required.':deliveryStatus?.phase==='failed'?'Delivery unconfirmed. The draft is preserved; Retry Send uses the same identity.':preparationHint):`Scenario ${selected==='signing-correction'?'03':'02'} reuses a connected conversation or opens an explicitly simulated test context. Camera starts only after Allow camera.`):scenarioTask.task?.scenario==='connection'&&scenarioTask.task.result?.outcome==='completed'?'Scenario 01 complete · connection confirmed.':scenarioTask.task?.result?.outcome==='cancelled'?'Scenario stopped. Start a new test to retry.':'Scenario 01 starts with Signing and completes after both channels are confirmed.';
  const startScenario=()=>{
    const id=localRunId();replyRef.current=null;setHomeAction('');setPreparationStatus(null);setDeliveryStatus(null);
    if((selected==='signing'||selected==='signing-correction'||selected==='speaking')){
      const context:SigningPreparationRun={runId:id,context:reusable?'authenticated':'simulated',sessionId:reusable?hybrid!.sessionId:null,interpretationMode:selected==='signing-correction'?'MOCK':interpretationMode,scenario:selected,correctionFixture,speechMode:speechMode==='MOCK'?'MOCK':'REAL',speechErrorInjection:selected==='speaking'&&speakingVariation==='speaking-correction'&&speechMode==='REAL_CONTROLLED',sourceContext,inferenceDevice,interpretationModel};
      signingRef.current=context;setSigningRun(context);scenarioTask.start(id,participant.trim(),mode,{taskVariation:taskVariation(selected,speakingVariation),scenario:selected,...(selected==='speaking'?{speechCondition:context.speechErrorInjection?'REAL_CONTROLLED_ERROR' as const:context.speechMode==='MOCK'?'MOCK_SCRIPTED' as const:'REAL_BROWSER' as const}:{}),context:context.context,sessionId:context.sessionId});
      if(!reusable){runRef.current='';setRunId('');setHomeStarted(false);setHybrid(null);setConnection(null);}return;
    }
    signingRef.current=null;setSigningRun(null);runRef.current=id;setRunId(id);setHybrid(null);setConnection(null);scenarioTask.start(id,participant.trim(),mode,{taskVariation:'connection',scenario:'connection',context:'session-setup',sessionId:null});setHomeStarted(true);
  };
  const selectScenario=(id:ScenarioId)=>{
    replyRef.current=null;if(scenarioTask.task)scenarioTask.finish(scenarioTask.task.runId,'cancelled');signingRef.current=null;setSigningRun(null);setPreparationStatus(null);setSelected(id);setHomeAction('');
    if(!reusable||id!=='connection'&&id!=='signing'&&id!=='signing-correction'&&id!=='speaking'){runRef.current='';setRunId('');setConnection(null);setHybrid(null);setHomeStarted(false);}
  };
  return <div className="testing-lab" data-test-run={runId} data-active-task-run={scenarioTask.task?.runId} data-scenario={selected}><LabSidebar /><main className="lab-main">
    <header className="lab-header"><span className="lab-label">Usability Testing Lab</span></header>
    <div className="lab-workbench"><TestSetup signingHome={homeStarted} runId={runId} onSessionStatus={onSessionStatus} redemption={hybrid} onConnectionProgress={onConnectionProgress} onStartReply={onStartReply} onDelivery={scenarioTask.delivered} onDeliveryStatus={onDeliveryStatus} preparation={signingRun?{run:signingRun,onCancel:cancelPreparation,onEvent:onPreparationEvent}:undefined}/><aside className="lab-panel lab-researcher" aria-label="Researcher controls"><ScenarioSelection selected={selected} onSelect={selectScenario}/>
    <section className="lab-session" aria-labelledby="lab-session-title"><h2 id="lab-session-title"><LabIcon name="qr-code" />Test Session</h2>
      <div className="lab-session__controls"><div className="lab-session__identity"><label htmlFor="lab-participant">Participant ID<input id="lab-participant" autoComplete="off" spellCheck={false} maxLength={24} value={participant} onChange={e=>setParticipant(e.target.value)} aria-describedby="lab-id-hint" /></label><label htmlFor="lab-mode">Test Mode<select aria-label="Test Mode" id="lab-mode" value={mode} onChange={e=>setMode(e.target.value)}><option>Usability Test</option><option>Researcher Preview</option></select></label></div>
        {selected==='signing'&&<label htmlFor="lab-interpretation-mode">Interpretation mode{interpretationMode==='REAL'?` · ${inferenceDevice}`:''}<select id="lab-interpretation-mode" value={interpretationMode==='MOCK'?'MOCK':interpretationModel==='OpenASL'?'REAL_OPENASL':interpretationModel==='WLASL'?'REAL_WLASL':inferenceDevice==='GPU'?'REAL_GPU':'REAL'} disabled={!!signingRun} onChange={e=>{setInterpretationMode(e.target.value==='MOCK'?'MOCK':'REAL');setInferenceDevice(['REAL_GPU','REAL_OPENASL','REAL_WLASL'].includes(e.target.value)?'GPU':'CPU');setInterpretationModel(e.target.value==='REAL_OPENASL'?'OpenASL':e.target.value==='REAL_WLASL'?'WLASL':'How2Sign');}}><option value="MOCK">MOCK · scripted</option><option value="REAL" disabled>REAL ASL · not included in this demo</option><option value="REAL_GPU" disabled>{experimentalModels?'How2Sign · continuous translation · GPU':'REAL · experimental local GPU'}</option>{experimentalModels&&<><option value="REAL_OPENASL" disabled>OpenASL · continuous translation · experimental GPU</option><option value="REAL_WLASL" disabled>WLASL · isolated-sign recognition · experimental GPU</option></>}</select></label>}{selected==='signing'&&interpretationMode==='REAL'&&<label>Capture source<select aria-label="Capture source" value={sourceContext} disabled={!!signingRun} onChange={e=>setSourceContext(e.target.value as typeof sourceContext)}><option value="LIVE_SIGNER">Live signer · experimental</option><option value="OPTICAL_REPLAY">Optical replay</option><option value="RECORDED_REFERENCE">Recorded reference · supervised</option></select></label>}{selected==='speaking'&&<label>Task variation<select aria-label="Speaking task variation" disabled={!!signingRun} value={speakingVariation} onChange={e=>{setSpeakingVariation(e.target.value as TaskVariation);if(e.target.value!=='speaking-correction'&&speechMode==='REAL_CONTROLLED')setSpeechMode('REAL');}}><option value="speaking-correct">Correct transcription</option><option value="speaking-correction">Correction</option></select></label>}{selected==='speaking'&&<label>Speech recognition<select aria-label="Speech recognition mode" disabled={!!signingRun} value={replyRef.current?'REAL':speechMode} onChange={e=>setSpeechMode(e.target.value as 'REAL'|'REAL_CONTROLLED'|'MOCK')}><option value="REAL">{speakingVariation==="speaking-correction"?"REAL — Browser speech":"REAL · browser speech"}</option>{speakingVariation==="speaking-correction"&&<option value="REAL_CONTROLLED">REAL — Controlled recognition error</option>}<option value="MOCK">{speakingVariation==="speaking-correction"?"MOCK — Scripted correction":"MOCK · uncertainty fixture"}</option></select></label>}{selected==='signing-correction'&&<label>Sign Again fixture<select aria-label="Sign Again fixture" disabled={!!signingRun} value={correctionFixture} onChange={e=>setCorrectionFixture(e.target.value as 'segment'|'whole')}><option value="segment">MOCK · highlighted part</option><option value="whole">MOCK · whole message</option></select></label>}<div className="lab-session__connection"><span>Connection Status</span><span className="lab-connection-status" aria-live="polite"><LabIcon name={connectionLabel==='Connected'?'check':'unplug'} />{connectionLabel}</span></div>
      </div><div className="lab-session__hints"><span id="lab-id-hint">Use an anonymous ID only.</span><span id="lab-start-hint" role="status">{taskHint}</span>{(selected==='signing'||selected==='signing-correction')&&<span>{(selected==='signing-correction'||interpretationMode==='MOCK')?'Scripted text; camera and positioning remain real. Mode is locked for the current run.':experimentalModels?modelDescription(interpretationModel)+(inferenceDevice==='GPU'?' · provisional visual gate; no verified ASL accuracy.':' · legacy CPU path; no experimental visual gate.'):REAL_INTEGRATION.reason}</span>}{selected==='speaking'&&<span data-speech-provider-disclosure>{(replyRef.current?replyRef.current.speechErrorInjection:signingRun?signingRun.speechErrorInjection:speechMode==="REAL_CONTROLLED"&&speakingVariation==="speaking-correction")&&"Controlled recognition error · one deliberate word substitution after genuine final recognition; not measured AI uncertainty. "}{(replyRef.current?.speechMode??signingRun?.speechMode??speechMode)==='MOCK'?'MOCK · scripted speech fixture; microphone off.':'REAL · browser-provider speech recognition · en-US. Processing may use the browser provider’s servers.'}</span>}</div>
    </section>
    <ResearchJournalPanel key={scenarioTask.task?.runId??'none'} runId={scenarioTask.task?.runId??''} results={scenarioTask.history}/>
    {homeAction && <p role="status" className="lab-session__hints">{homeAction}</p>}
    <div className="lab-run-controls"><div className="lab-timer" aria-label={`Task timer, ${!scenarioTask.task?'not started':scenarioTask.task.result?'stopped':'running'}`} data-elapsed-ms={Math.round(scenarioTask.task?.elapsed??0)}><LabIcon name="timer" /><span>{timer}</span></div><button ref={startButton} className="lab-start" type="button" disabled={!participant.trim()} aria-describedby="lab-start-hint" onClick={startScenario}><LabIcon name="play" />Start Scenario</button></div>
    <script type="application/json" id="lab-scenario-evidence">{JSON.stringify(scenarioTask.history)}</script>
    <script type="application/json" id="lab-active-task-evidence">{JSON.stringify(scenarioTask.task)}</script>
    </aside></div>
  </main></div>;
}





