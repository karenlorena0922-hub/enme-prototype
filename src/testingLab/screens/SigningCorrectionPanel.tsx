import React from 'react';
import type {SigningCorrection} from '../useSigningCorrection';
import './signing-correction.css';
import './signing-correction-motion.css';
export function SigningCorrectionPanel({correction:c}:{correction:SigningCorrection}){
  const m=c.model!;
  const busy=c.repeating&&['capturing','interpreting'].includes(c.workflow.state.phase),failed=c.repeating&&['unable','cancelled'].includes(c.workflow.state.phase);
  const uncertain=!!m.uncertainSpan&&m.screen!=='D2H-10';
  const text=c.proposal??m.draft,span=m.uncertainSpan,applied=c.appliedFeedback;
  return <div className={'repair-review'+(uncertain?' has-uncertainty':'')} data-figma-node={c.repeating?'1293:5060':uncertain?'746:3021':'746:2911'}>
    <div className="signing-turn__status repair-review__status" role="status"><span>{busy?(c.real?(c.workflow.state.phase==='interpreting'?'Interpreting':'Signing in progress'):'Sign this part again'):failed?'Unable to interpret':c.proposal?'Review correction':'Review message'}</span>{uncertain&&!busy&&<img src="/assets/signing-correction/alert.svg" alt=""/>}</div>
    <div className="repair-review__card">
      <span className={'repair-review__provenance'+(!c.real?' sr-only':'')}>{c.composerCommitted||c.typedReview&&!c.repeating?'Typed correction · original interpretation preserved':c.real?'REAL · experimental local Uni-Sign':'MOCK · scripted interpretation'}</span>
      <p key={text} className="repair-review__message" aria-live="polite">{uncertain&&!c.proposal&&span?<>{text.slice(0,span.start)}<button type="button" className="repair-review__target" aria-label={`Correct uncertain segment: ${text.slice(span.start,span.end)}`} onClick={c.openMethods}>{text.slice(span.start,span.end)}</button>{text.slice(span.end)}</>:applied?.span?<>{text.slice(0,applied.span.start)}<span className="repair-review__corrected">{text.slice(applied.span.start,applied.span.end)}</span>{text.slice(applied.span.end)}</>:text}</p>
      {applied&&<p className="repair-review__updated" role="status"><span className="repair-review__updated-check" aria-hidden="true"/>Message updated</p>}
      {c.repeating&&<p className="repair-review__hint">{c.proposal?`${c.real?'Experimental':'MOCK'} ${m.resignScope==='whole'?'whole-message':'highlighted-part'} proposal. Original unchanged until Apply.`:busy?'A new private capture. Your previous message is unchanged.':'Your previous message is intact. Retry or Type Instead.'}</p>}
    </div>
    {c.proposal&&<details className="repair-review__original"><summary>Original interpretation</summary><p>{m.originalInterpretation}</p></details>}
    {failed&&<p className="repair-review__error" role="alert">{c.workflow.state.reason==='NO_FRAMES'?'No camera frames arrived. Check the camera and retry.':'The capture did not complete. Your previous draft is preserved.'}</p>}
  </div>;
}
