import React from 'react';
import './participant-introduction.css';

/** Presentation only. Existing session/navigation conditions own entry and exit. */
export function ParticipantIntroduction({speaking=false}:{speaking?:boolean}){
 const role=speaking?'Speaking':'Signing';
 return <section className={'lab-device__placeholder participant-introduction'+(speaking?' participant-introduction--speaking':'')} aria-label={`${role} participant introduction`}>
  <div className="participant-introduction__composition">
   <img className="lab-device__logo participant-introduction__logo" src="/assets/signing-home/central-logo.svg" width="126" height="146.362" alt="enme"/>
   <h3 className="participant-introduction__role" aria-label={`${role} Participant`}>{role}<br/>Participant</h3>
   <p className="participant-introduction__language">{speaking?'Spoken English':'American Sign Language (ASL)'}</p>
  </div>
 </section>;
}
