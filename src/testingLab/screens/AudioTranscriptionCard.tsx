import React from 'react';
import type {SpeakingConversationController} from '../useSpeakingConversation';
import {speechError} from './speechError';
import './speaking-conversation.css';
import './speaking-conversation-motion.css';
export function AudioTranscriptionCard({voice:v,repeat=false,locked=false}:{voice:SpeakingConversationController;repeat?:boolean;locked?:boolean}){
 const active=v.active&&(repeat||v.sheet!=='repeat');
 const failed=v.capture.phase==='error',review=!failed&&!active&&!!v.draft;
 const final=failed?(repeat?'':v.capture.finalText||v.draft?.text||''):active?v.capture.finalText:repeat?v.replacement:v.draft?.text??v.preservedCapture?.finalText??'',interim=active?v.capture.interimText:!v.draft?v.preservedCapture?.interimText??'':'',target=!repeat&&!active&&!failed?v.draft?.target:null;
 const micActive=v.mode==='REAL'&&v.capture.audioActive&&active;
 return <div className={'audio-transcription'+(micActive?' is-active':'')+(repeat?' is-compact':'')+(v.capture.speechActive&&active?' has-speech':'')+(failed&&final?' has-preserved-text':'')} data-figma-node="925:665" data-recognition-phase={v.capture.phase}>
   <img className="audio-transcription__surface" src={repeat?'/assets/speaking-conversation/card-compact.svg':'/assets/speaking-conversation/card-utterance.svg'} width={repeat?320:416} height={repeat?227:321} alt=""/>
   <span className="audio-transcription__label">{repeat?'Repeat the word that needs to be corrected':failed?'':v.capture.phase==='requesting'?'Opening microphone':v.capture.phase==='finalizing'?'Finishing transcription':active?'Listening…':!active&&!review&&!v.preservedCapture?'Tap the microphone to speak':v.draft?.mode==='USER_TYPED'?'Typed message':''}</span>
   {failed&&<div className="audio-transcription__error" role="alert"><p>{v.capture.error==='controlled-no-eligible-word'?'Try another sentence.':'We didn’t catch that.'}</p><span>{speechError(v.capture.error)}</span></div>}
   <p className="audio-transcription__text" data-figma-node="953:633"><span className="audio-transcription__final">{target?<>{final.slice(0,target.start)}<button className="repair-review__target" onClick={()=>v.setSheet('methods')} aria-label={`${v.draft?.controlledError?"Correct highlighted word":"Correct uncertain word"}: ${final.slice(target.start,target.end)}`}>{final.slice(target.start,target.end)}</button>{final.slice(target.end)}</>:final}</span>{interim&&<span className="audio-transcription__interim">{final?' ':''}{interim}</span>}</p>
   {target&&<button className="audio-transcription__hint" onClick={()=>v.setSheet('methods')}>Choose how to correct the segment</button>}
   <div className="audio-transcription__waves" aria-hidden="true">{['lavender','mint','aqua'].map(n=><img key={n} src={`/assets/speaking-conversation/wave-${n}.svg`} width="450" height="110" alt=""/>)}</div>
   <button className="audio-transcription__mic" type="button" aria-label={v.active?'Stop microphone':repeat?'Repeat word':review?'Continue speaking':'Start microphone'} disabled={locked||v.capture.phase==='requesting'||v.capture.phase==='finalizing'} aria-pressed={micActive} onClick={v.active?v.stop:()=>v.begin(repeat?'repeat':'message')} data-figma-node="851:583">
     {(!repeat||micActive)&&<><img className="audio-transcription__pulse audio-transcription__pulse--outer" src="/assets/speaking-conversation/pulse-outer.svg" alt=""/><img className="audio-transcription__pulse audio-transcription__pulse--inner" src="/assets/speaking-conversation/pulse-inner.svg" alt=""/></>}
     <img className="audio-transcription__glass" src="/assets/speaking-conversation/mic-glass.svg" width="70.08" height="70.08" alt=""/><img className="audio-transcription__glyph" src="/assets/speaking-conversation/mic.svg" width="19.72" height="30.7" alt=""/>
   </button>
 </div>;
}
