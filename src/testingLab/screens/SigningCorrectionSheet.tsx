import {useTextParticipant} from '../textConversation';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import type {SigningCorrection} from '../useSigningCorrection';
import {EnmeSheetButton} from '../../components/EnmeSheetButton';
import {useConversationOverlay} from './useConversationOverlay';
import './signing-correction.css';
import './signing-correction-motion.css';
export function SigningCorrectionSheet({correction:c}:{correction:SigningCorrection}){
  const [entered,setEntered]=useState(false);const composer=useTextParticipant('deaf');
  const type=()=>{if(c.feedbackEnabled)c.type();else if(composer&&c.model){c.dismiss();composer.edit({original:c.model.draft,selection:c.model.uncertainSpan??undefined,commit:c.applyComposerCorrection});}else c.type();};
  const typing=c.sheet==='type',whole=c.real||!c.model?.uncertainSpan,sheet=useRef<HTMLElement>(null),[text,setText]=useState(whole?c.model?.draft??'':''),[error,setError]=useState('');
  const dismissAction=useRef(()=>{});dismissAction.current=()=>{if(typing)c.cancelType();else c.dismiss();};
  const dismiss=useCallback(()=>dismissAction.current(),[]);
  const {closing,dismiss:close,drag,dragging,handleProps}=useConversationOverlay(sheet,dismiss);
  useEffect(()=>{const previous=document.activeElement as HTMLElement|null;return()=>{requestAnimationFrame(()=>{if(!document.activeElement?.closest('.shared-text-composer')&&previous?.isConnected&&!previous.closest('[inert]'))previous.focus({preventScroll:true});});};},[]);
  useEffect(()=>{sheet.current?.querySelector<HTMLElement>(typing?'input':'[data-sheet-autofocus]:not(:disabled)')?.focus({preventScroll:true});},[typing]);
  const apply=()=>{if(!text.trim()){setError('Enter the intended word or phrase.');return;}c.applyType(text);};
  return <div className={'repair-sheet'+(closing?' is-closing':'')}>
    <div className="repair-sheet__backdrop" onClick={close} aria-hidden="true"/>
    <section ref={sheet} className={'repair-sheet__surface'+(dragging?' is-dragging':'')+(entered?' is-entered':'')} style={{'--sheet-drag':`${drag}px`} as React.CSSProperties} onAnimationEnd={e=>{if(e.animationName==='repair-sheet-enter')setEntered(true);}} role="dialog" aria-modal="true" aria-labelledby="repair-sheet-title" aria-describedby={typing?'repair-sheet-description':undefined} data-figma-node={typing?'811:7610':'755:3048'}>
      <div className="repair-sheet__handle" {...handleProps} onPointerDown={e=>{setEntered(true);handleProps.onPointerDown(e);}} role="button" tabIndex={0} aria-label="Dismiss correction" onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();close();}}}><span/></div>
      <div className="repair-sheet__content"><h2 id="repair-sheet-title">{typing?'Type the correction':'How would you like to correct it?'}</h2>{typing&&<p id="repair-sheet-description">{whole?'Review and edit the complete message. The original interpretation is preserved.':'Replace only the highlighted word. The rest of your message stays unchanged.'}</p>}
        {typing?<><label className="sr-only" htmlFor="repair-replacement">{whole?'Full message':`Replacement for ${c.model?.uncertainSegment}`}</label><input id="repair-replacement" value={text} maxLength={500} autoComplete="off" aria-invalid={!!error} aria-describedby={error?'repair-input-error':'repair-sheet-description'} onChange={e=>{setText(e.target.value);setError('');}} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();apply();}}}/>{error&&<p id="repair-input-error" role="alert">{error}</p>}<div className="repair-sheet__actions"><EnmeSheetButton secondary onClick={close}>Cancel</EnmeSheetButton><EnmeSheetButton onClick={apply} arrow="">Apply correction</EnmeSheetButton></div></>:<><div className="repair-sheet__actions"><EnmeSheetButton secondary autoFocusTarget disabled={!c.live} onClick={c.sign}><span className="signing-turn__repeat"><img src="/assets/signing-interpretation/refresh.svg" width="24" height="24" alt=""/>Sign again</span></EnmeSheetButton><EnmeSheetButton autoFocusTarget={!c.live} onClick={type} arrow=""><span className="signing-turn__repeat"><img src="/assets/signing-correction/keyboard.svg" width="20" height="20" alt=""/>Type instead</span></EnmeSheetButton></div>{!c.live&&<p>Resume the camera to Sign Again, or Type Instead.</p>}<button type="button" className="repair-review__link" onClick={close}>Cancel</button></>}
      </div>
    </section>
  </div>;
}
