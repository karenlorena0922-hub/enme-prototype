import React from 'react';
import {EnmeSheetButton} from '../../components/EnmeSheetButton';
import type {SigningCorrection} from '../useSigningCorrection';
import type {SigningDeliveryPort} from '../deliveryContext';
export function SigningCorrectionControls({correction:c,delivery,onPause,onResume,showCameraControl=true}:{showCameraControl?:boolean;correction:SigningCorrection;delivery:SigningDeliveryPort|null;onPause():void;onResume():void}){
  const phase=c.workflow.state.phase,locked=c.typedReview?c.typedSending:delivery?.state.phase!=='idle',failed=c.typedReview?c.typedPhase==='failed':delivery?.state.phase==='failed';
  return <>
    {c.repeating?<>
      {c.proposal?<><EnmeSheetButton secondary onClick={c.cancelRepeat}>Cancel correction</EnmeSheetButton><EnmeSheetButton arrow="" onClick={c.applyRepeat}>Apply correction</EnmeSheetButton></>:<>
        <EnmeSheetButton secondary onClick={c.cancelRepeat}>Cancel correction</EnmeSheetButton>
        {phase==='capturing'?<EnmeSheetButton arrow="" onClick={c.workflow.finish} disabled={c.workflow.state.frames<(c.real?8:1)}>Finish capture</EnmeSheetButton>:phase==='interpreting'?<EnmeSheetButton arrow="" disabled onClick={()=>{}}>Interpreting…</EnmeSheetButton>:<EnmeSheetButton arrow="" onClick={c.live?c.sign:onResume}>{c.live?'Try Sign Again':'Resume camera'}</EnmeSheetButton>}
        {['unable','cancelled'].includes(phase)&&<button className="repair-review__link" onClick={c.type}>Type Instead</button>}
      </>}
    </>:<>
      <EnmeSheetButton secondary disabled={locked} onClick={c.openMethods}>Correct</EnmeSheetButton>
      <EnmeSheetButton arrow="" disabled={c.editing||c.composerCommitted||locked&&!failed} onClick={!c.typedReview&&delivery?.state.phase==='failed'?()=>delivery?.retry():c.send}>{failed?'Retry Send':'Send'}</EnmeSheetButton>
    </>}
    {failed&&<p className="signing-camera__send-error" role="alert">{c.typedReview?c.typedError:delivery?.state.error}</p>}
    {!c.repeating&&showCameraControl&&<button className="signing-camera__pause-turn" onClick={c.live?onPause:onResume}>{c.live?'Pause camera':'Resume camera'}</button>}
  </>;
}
