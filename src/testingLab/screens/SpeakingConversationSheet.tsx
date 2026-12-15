import {useTextParticipant} from '../textConversation';
import React,{useCallback,useEffect,useRef} from 'react';
import type {SpeakingConversationController} from '../useSpeakingConversation';
import {useConversationOverlay} from './useConversationOverlay';
import {EnmeSheetButton} from '../../components/EnmeSheetButton';
import {AudioTranscriptionCard} from './AudioTranscriptionCard';
import './signing-correction.css';
export function SpeakingConversationSheet({voice:v}:{voice:SpeakingConversationController}){
 const composer=useTextParticipant('hearing');
 const type=()=>{if(composer){v.markCorrection('TYPE_INSTEAD');v.close();composer.edit({original:v.draft?.text??'',selection:v.draft?.target??undefined,commit:v.commitTyped});}else v.type();};
 const surface=useRef<HTMLElement>(null),action=useRef(v.close);action.current=v.close;
 const close=useCallback(()=>action.current(),[]),overlay=useConversationOverlay(surface,close);
 const permission=v.sheet==='permission',methods=v.sheet==='methods',repeat=v.sheet==='repeat';
 useEffect(()=>{const previous=document.activeElement as HTMLElement|null;return()=>{requestAnimationFrame(()=>{if(!document.activeElement?.closest('.shared-text-composer')&&previous?.isConnected&&!previous.closest('[inert]'))previous.focus({preventScroll:true});});};},[]);
 useEffect(()=>{surface.current?.querySelector<HTMLElement>('input,textarea,[data-sheet-autofocus]')?.focus({preventScroll:true});},[v.sheet]);
 const title=permission?'Enable your microphone':methods?'Correct The Segment':repeat?'Repeat the correction':v.sheet==='edit'?'Review your message':'Type the correction';
 return <div className={'repair-sheet speaking-sheet'+(overlay.closing?' is-closing':'')+(permission?' is-permission':'')}>
  <div className="repair-sheet__backdrop" onClick={overlay.dismiss} aria-hidden="true"/>
  <section ref={surface} className="repair-sheet__surface" role="dialog" aria-modal="true" aria-labelledby="speaking-sheet-title" aria-describedby="speaking-sheet-description" data-figma-node={permission?undefined:methods?'1086:11266':repeat?'1089:5234':'1089:4994'}>
   <div className="repair-sheet__handle" role="button" tabIndex={0} aria-label="Dismiss speaking dialog" onClick={overlay.dismiss}><span/></div>
   <div className="repair-sheet__content">
    {permission&&<img src="/assets/speaking-conversation/mic.svg" alt="" width="19.72" height="30.7"/>}
    <h2 id="speaking-sheet-title">{title}</h2>
    <p id="speaking-sheet-description">{permission?(v.mode==='MOCK'?'MOCK uses scripted text. Your microphone will stay off.':'Your browser manages speech recognition and may send audio to its speech provider. Enme does not record or store raw audio. Review your text before sending.')+(v.controlled?' For this usability test, the prototype may simulate recognition errors.':'' ):methods?'Choose how to correct this part.':repeat?'Repeat only the selected word or phrase. Apply returns to the complete message for review.':v.sheet==='edit'?'Read and edit the complete message. Nothing is sent until you choose Send.':'Replace only the highlighted word. The rest of your message stays unchanged.'}</p>
    {permission?<div className="repair-sheet__actions"><EnmeSheetButton secondary onClick={overlay.dismiss}>Not now</EnmeSheetButton><EnmeSheetButton autoFocusTarget arrow="" onClick={v.allow}>{v.mode==='MOCK'?'Use MOCK fixture':'Allow microphone'}</EnmeSheetButton></div>:methods?<><div className="repair-sheet__actions"><EnmeSheetButton secondary autoFocusTarget onClick={v.repeat}>Repeat</EnmeSheetButton><EnmeSheetButton arrow="" onClick={type}>Type Instead</EnmeSheetButton></div><button className="repair-review__link" onClick={v.close}>Looks Correct</button><button className="repair-review__link" onClick={overlay.dismiss}>Cancel</button></>:<>
     {repeat?<>{v.mode==='MOCK'&&<p className="speaking-conversation__provenance">MOCK · scripted replacement; microphone off.</p>}<AudioTranscriptionCard voice={v} repeat/></>:<><label className="sr-only" htmlFor="speech-replacement">{v.sheet==='edit'?'Full message':'Replacement word'}</label><textarea id="speech-replacement" value={v.replacement} maxLength={2000} onChange={e=>v.setReplacement(e.target.value)}/></>}
     {v.error&&<p role="alert">{v.error}</p>}
     {repeat&&!v.active&&<button className="repair-review__link" onClick={type}>Type Instead</button>}
     <div className="repair-sheet__actions"><EnmeSheetButton secondary onClick={overlay.dismiss}>Cancel</EnmeSheetButton><EnmeSheetButton arrow="" onClick={v.apply} disabled={v.active}>Apply correction</EnmeSheetButton></div>
    </>}
   </div>
  </section>
 </div>;
}
