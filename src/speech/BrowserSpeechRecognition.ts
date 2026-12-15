export type RecognitionPhase='idle'|'requesting'|'listening'|'finalizing'|'review'|'error'|'cancelled';
export interface RecognitionSnapshot {phase:RecognitionPhase;finalText:string;interimText:string;audioActive:boolean;speechActive:boolean;error:string|null}
export interface RecognitionResult {isFinal:boolean;0:{transcript:string}}
export interface RecognitionEngine {
 lang:string;continuous:boolean;interimResults:boolean;maxAlternatives?:number;
 start():void;stop():void;abort():void;
 onstart:(()=>void)|null;onaudiostart:(()=>void)|null;onaudioend:(()=>void)|null;
 onspeechstart:(()=>void)|null;onspeechend:(()=>void)|null;onsoundstart:(()=>void)|null;onsoundend:(()=>void)|null;
 onresult:((event:{results:ArrayLike<RecognitionResult>})=>void)|null;
 onerror:((event:{error:string})=>void)|null;onend:(()=>void)|null;onnomatch:(()=>void)|null;
}
const empty=():RecognitionSnapshot=>({phase:'idle',finalText:'',interimText:'',audioActive:false,speechActive:false,error:null});
export function browserRecognitionFactory():RecognitionEngine|null {
 const host=window as Window&{SpeechRecognition?:new()=>RecognitionEngine;webkitSpeechRecognition?:new()=>RecognitionEngine};
 const Constructor=host.SpeechRecognition??host.webkitSpeechRecognition;return Constructor?new Constructor():null;
}
/** Extracted from SpeakingComposer's Web Speech boundary; events, never presentation timers, produce text. */
export class BrowserSpeechRecognition {
 private value=empty();private engine:RecognitionEngine|null=null;private epoch=0;private timer:ReturnType<typeof setTimeout>|null=null;private disposed=false;private restartRequested=false;
 constructor(private changed:(snapshot:RecognitionSnapshot)=>void,private factory:()=>RecognitionEngine|null=browserRecognitionFactory,private timeoutMs=15000){}
 snapshot(){return this.value;}
 private update(patch:Partial<RecognitionSnapshot>){if(this.disposed)return;this.value={...this.value,...patch};this.changed(this.value);}
 private detach(){this.restartRequested=false;this.epoch++;if(this.timer)clearTimeout(this.timer);this.timer=null;const e=this.engine;this.engine=null;if(e){e.onstart=e.onaudiostart=e.onaudioend=e.onspeechstart=e.onspeechend=e.onsoundstart=e.onsoundend=e.onend=e.onnomatch=null;e.onresult=e.onerror=null;}return e;}
 private fail(reason:string){const e=this.detach();try{e?.abort();}catch{}this.update({phase:'error',audioActive:false,speechActive:false,interimText:'',error:reason});}
 private watch(ms=this.timeoutMs,reason='no-speech'){if(this.timer)clearTimeout(this.timer);this.timer=setTimeout(()=>this.fail(reason),ms);}
 start(prefix=''){
  if(this.disposed||['requesting','listening','finalizing'].includes(this.value.phase))return;
  const previous=this.detach();try{previous?.abort();}catch{}
  let e:RecognitionEngine|null;try{e=this.factory();}catch{this.fail('unavailable');return;}
  if(!e){this.update({...empty(),phase:'error',error:'unsupported'});return;}
  prefix=prefix.trim();let hasNewFinal=false;
  this.engine=e;const ticket=this.epoch,valid=()=>!this.disposed&&ticket===this.epoch&&this.engine===e;
  e.lang='en-US';e.continuous=false;e.interimResults=true;e.maxAlternatives=1;
  e.onstart=()=>{if(!valid()||this.value.phase==='finalizing')return;this.update({phase:'listening'});this.watch();};
  e.onaudiostart=()=>{if(valid()&&this.value.phase!=='finalizing'){this.update({phase:'listening',audioActive:true});this.watch();}};
  e.onaudioend=()=>{if(!valid())return;this.update({audioActive:false,speechActive:false});if(this.value.phase==='listening'){this.update({phase:'finalizing'});this.watch(5000,'stop-timeout');}};
  e.onspeechstart=()=>{if(valid()&&this.value.phase!=='finalizing'){this.update({speechActive:true});this.watch();}};
  e.onspeechend=()=>{if(valid())this.update({speechActive:false});};
  e.onsoundstart=()=>{if(valid()&&this.value.phase!=='finalizing')this.watch();};
  e.onsoundend=()=>{};
  e.onresult=event=>{
   if(!valid()||this.restartRequested)return;const finals:string[]=[],interim:string[]=[];
   for(let i=0;i<event.results.length;i++){const r=event.results[i],text=r[0]?.transcript?.trim();if(text)(r.isFinal?finals:interim).push(text);}
   const combined=[prefix,finals.join(' ')].filter(Boolean).join(' ');if(combined.length>2000){this.fail('text-too-long');return;}hasNewFinal=finals.length>0;this.update({finalText:combined,interimText:interim.join(' ').slice(0,2000)});
   if(this.value.phase!=='finalizing')this.watch();
  };
  e.onerror=event=>{if(valid()&&!(this.restartRequested&&event.error==='aborted'))this.fail(event.error||'recognition-error');};
  e.onnomatch=()=>{if(valid())this.fail('no-match');};
  e.onend=()=>{if(!valid())return;const restart=this.restartRequested,text=this.value.finalText,unfinished=!!this.value.interimText.trim();this.detach();if(restart){this.update(empty());this.start();return;}const complete=hasNewFinal&&!!text.trim()&&!unfinished;this.update({phase:complete?'review':'error',error:complete?null:unfinished?'incomplete-result':'no-speech',interimText:'',audioActive:false,speechActive:false});};
  this.update({...empty(),phase:'requesting',finalText:prefix});this.watch(10000,'start-timeout');
  try{e.start();}catch{this.fail('start-failed');}
 }
 stop(){if(!this.engine||!['listening','requesting'].includes(this.value.phase))return;this.update({phase:'finalizing',audioActive:false,speechActive:false});this.watch(5000,'stop-timeout');try{this.engine.stop();}catch{this.fail('stop-failed');}}
 /** A fresh explicit attempt waits for the old recognizer's real end event. */
 restart(){if(this.disposed)return;if(!this.engine){this.start();return;}if(this.restartRequested)return;this.restartRequested=true;this.update({...empty(),phase:'finalizing'});this.watch(5000,'restart-timeout');try{this.engine.abort();}catch{this.fail('restart-failed');}}
 cancel(){const e=this.detach();try{e?.abort();}catch{}this.update({...empty(),phase:'cancelled'});}
 dispose(){this.disposed=true;const e=this.detach();try{e?.abort();}catch{}this.value=empty();}
}
