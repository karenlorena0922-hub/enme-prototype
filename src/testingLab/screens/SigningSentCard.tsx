import React from 'react';
import type {DeliveryState} from '../SigningDelivery';
import './signing-delivery.css';
export function SigningSentCard({state,provenance,recipient='Speaking'}:{state:DeliveryState;provenance?:string;recipient?:string}){
  const accepted=state.phase==='accepted'||state.phase==='delivered';
  return <div className="signing-sent" data-figma-node="586:4418"><div className="signing-sent__card" role="status"><p>{accepted?'Sent':state.phase==='provisioning'?'Preparing delivery…':'Sending…'}</p>{accepted&&<img src="/assets/connection/check.svg" width="24" height="24" alt=""/>}</div><p className="signing-sent__detail">{state.phase==='delivered'?`Delivered · ${recipient} receipt confirmed`:accepted?`Server accepted · awaiting ${recipient} receipt`:'Waiting for authenticated session confirmation'}</p><p className="signing-sent__mode">{provenance??'MOCK interpretation · authenticated delivery'}</p></div>;
}
