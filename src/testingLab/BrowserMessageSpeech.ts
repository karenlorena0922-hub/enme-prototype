export type SpeechState='idle'|'queued'|'playing'|'failed'|'unavailable';
/** Same browser synthesis parameters as the existing participant adapter; never opens media. */
export class BrowserMessageSpeech {
  state:SpeechState='idle';muted=false;private generation=0;private listeners=new Set<()=>void>();
  private sessionId:string|null=null;private received=new Set<string>();private startTimer:ReturnType<typeof setTimeout>|null=null;
  listen(fn:()=>void){this.listeners.add(fn);return()=>{this.listeners.delete(fn);};}
  private update(state:SpeechState){this.state=state;for(const fn of this.listeners)fn();}
  setMuted(muted:boolean){this.muted=muted;if(muted)this.stop();else this.update(this.state);}
  receive(sessionId:string,messageId:string,text:string){
    if(this.sessionId!==sessionId){this.stop();this.sessionId=sessionId;this.received.clear();this.muted=false;}
    if(this.received.has(messageId))return;this.received.add(messageId);
    if(!this.muted)this.play(text);
  }
  play(text:string){
    if(this.muted||!text.trim())return;
    if(!('speechSynthesis'in window)||typeof SpeechSynthesisUtterance==='undefined'){this.update('unavailable');return;}
    this.stop();const ticket=++this.generation;
    try{const utterance=new SpeechSynthesisUtterance(text);utterance.lang='en-US';utterance.rate=.92;
      const clear=()=>{if(this.startTimer)clearTimeout(this.startTimer);this.startTimer=null;};
      utterance.onstart=()=>{if(ticket===this.generation){clear();this.update('playing');}};
      utterance.onend=()=>{if(ticket===this.generation){clear();this.update('idle');}};
      utterance.onerror=()=>{if(ticket===this.generation){clear();this.update('failed');}};
      this.update('queued');this.startTimer=setTimeout(()=>{if(ticket===this.generation){this.stop();this.update('failed');}},5000);window.speechSynthesis.speak(utterance);
    }catch{this.stop();this.update('failed');}
  }
  stop(){this.generation++;if(this.startTimer)clearTimeout(this.startTimer);this.startTimer=null;if('speechSynthesis'in window)window.speechSynthesis.cancel();this.update('idle');}
}
