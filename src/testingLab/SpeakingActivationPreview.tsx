import React,{useContext} from 'react';
import {SigningDeliveryContext} from './deliveryContext';
import {SpeakingIncomingMessage} from './screens/SpeakingIncomingMessage';
import { SpeakingBrandTransition } from './screens/SpeakingBrandTransition';
import { useSpeakingActivation, type HybridOwner } from './useSpeakingActivation';
import { useConnectionPresentation, type ConnectionProgress } from './useConnectionPresentation';
import { ConnectionScreen } from './screens/ConnectionScreen';
import {SpeakingPreparationWaiting} from './screens/SpeakingPreparationWaiting';

export function SpeakingActivationPreview({owner,signerReady,onProgress,onCancel,preparationWaiting}:{owner:HybridOwner;signerReady:boolean;onProgress(event:ConnectionProgress):void;onCancel():void;preparationWaiting?:{onEnd():void}}){
  const delivery=useContext(SigningDeliveryContext);
  const activation=useSpeakingActivation(owner);
  const {phase,finishBrand,restartBrand,interrupted}=useConnectionPresentation(owner,activation,signerReady,onProgress);
  if(phase==='ended'||phase==='error')return <ConnectionScreen speaking phase={phase} onBack={onCancel} onCancel={onCancel}/>;
  if(!activation.authorized)return <div className="speaking-authorization" role="status">{activation.state==='error'?'Speaking is unavailable for this session. Start a new test to retry.':'Preparing Speaking…'}</div>;
  if(phase==='brand')return <SpeakingBrandTransition activation={activation} onComplete={finishBrand} />;
  if(phase==='connected'&&preparationWaiting)return delivery?.state.received?<SpeakingIncomingMessage onEnd={preparationWaiting.onEnd}/>:<SpeakingPreparationWaiting simulated={false} onEnd={preparationWaiting.onEnd}/>;
  return <ConnectionScreen speaking phase={phase} interrupted={interrupted} onBack={restartBrand} onCancel={onCancel}/>;
}
