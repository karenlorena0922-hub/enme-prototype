import {createContext,useContext,useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {ParticipantActivity,ActivityRole} from '../model/participantActivity';
import type {SigningPreparationRun} from './preparationContract';
import {ActivityHub,type ActivitySnapshot} from './ActivityHub';
import type {SessionChannels} from './sessionChannels';
export const ActivityContext=createContext<{hub:ActivityHub;value:ActivitySnapshot}|null>(null);
export function useActivityScope(run:SigningPreparationRun|undefined,sessionId:string|null,channels:SessionChannels,ended:boolean){
 const [value,setValue]=useState<ActivitySnapshot>({runId:null,deaf:null,hearing:null}),[hub]=useState(()=>new ActivityHub(channels,setValue));
 useLayoutEffect(()=>hub.configure(run,sessionId,ended),[run?.runId,sessionId,ended,hub]);
 useEffect(()=>{const heartbeat=setInterval(()=>{if(document.visibilityState!=='hidden')hub.refresh();},2000);return()=>{clearInterval(heartbeat);hub.dispose();};},[hub]);
 return {hub,value:value.runId===run?.runId?value:{runId:run?.runId??null,deaf:null,hearing:null}};
}
export function usePeerActivity(viewer:ActivityRole){return useContext(ActivityContext)?.value[viewer==='deaf'?'hearing':'deaf']??null;}
export function useParticipantActivity(run:SigningPreparationRun,role:ActivityRole,activity:ParticipantActivity|null){
 const hub=useContext(ActivityContext)?.hub;
 useEffect(()=>{
  if(!hub)return;
  const visible=()=>hub.report(run.runId,role,document.visibilityState==='hidden'?null:activity);
  const stop=()=>hub.report(run.runId,role,null);visible();
  document.addEventListener('visibilitychange',visible);window.addEventListener('pagehide',stop);
  return()=>{stop();document.removeEventListener('visibilitychange',visible);window.removeEventListener('pagehide',stop);};
 },[hub,run.runId,role,activity]);
}
/** Input events only; the timeout ends a typing signal, never invents activity or success. */
export function useTypingActivity(){
 const [typing,setTyping]=useState(false),timer=useRef<ReturnType<typeof setTimeout>>();
 const stop=()=>{clearTimeout(timer.current);setTyping(false);};
 useEffect(()=>()=>clearTimeout(timer.current),[]);
 return {typing,onInput:()=>{clearTimeout(timer.current);setTyping(true);timer.current=setTimeout(()=>setTyping(false),1800);},onBlur:stop};
}
