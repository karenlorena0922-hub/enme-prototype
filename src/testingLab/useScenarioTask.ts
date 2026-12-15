import type {SpeechCondition} from '../model/controlledSpeechError';
import type {TaskVariation} from './taskVariations';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ConnectionProgress } from './useConnectionPresentation';
import type {PreparationEvent} from './preparationContract';
import type {DeliveryEvidence} from './SigningDelivery';
import {readJournal,writeResults} from './researchJournal';

type TaskContext='session-setup'|'authenticated'|'simulated';
interface TaskOptions {taskVariation?:TaskVariation;speechCondition?:SpeechCondition;scenario:'connection'|'signing'|'signing-correction'|'speaking';context:TaskContext;sessionId:string|null}

export interface ScenarioResult {
  runId:string; participantId:string; mode:string; taskVariation?:TaskVariation;speechCondition?:SpeechCondition; scenario:'connection'|'signing'|'signing-correction'|'speaking'; outcome:'completed'|'cancelled';context:TaskContext;
  sessionId:string|null; startedAt:number; finishedAt:number; taskMs:number;
  connection:ConnectionProgress|null;
  preparationEvents:PreparationEvent[];
  delivery?:DeliveryEvidence;
}
interface Task extends TaskOptions {runId:string;participantId:string;mode:string;startedAt:number;start:number;elapsed:number;result:ScenarioResult|null;preparationEvents:PreparationEvent[]}
/** Anonymous, in-memory task evidence. No credentials or subjective observations are collected. */
export function useScenarioTask() {
  const [task,setTask]=useState<Task|null>(null);
  const current=useRef<Task|null>(null);
  const [history,setHistory]=useState<ScenarioResult[]>(()=>readJournal().results);
  const finish=useCallback((runId:string,outcome:ScenarioResult['outcome'],connection:ConnectionProgress|null=null,delivery?:DeliveryEvidence)=>{
    const value=current.current;if(!value||value.runId!==runId||value.result)return;
    const elapsed=performance.now()-value.start;
    const result:ScenarioResult={runId,participantId:value.participantId,mode:value.mode,scenario:value.scenario,...(value.speechCondition?{speechCondition:value.speechCondition}:{}),...(value.taskVariation?{taskVariation:value.taskVariation}:{}),context:connection?.channelsReady?'authenticated':value.context,outcome,sessionId:connection?.sessionId??value.sessionId,startedAt:value.startedAt,finishedAt:Date.now(),taskMs:elapsed,connection,preparationEvents:value.preparationEvents};
    if(delivery){result.context='authenticated';result.sessionId=delivery.sessionId;result.delivery=delivery;}
    const next={...value,context:result.context,sessionId:result.sessionId,elapsed,result};current.current=next;setTask(next);setHistory(items=>{const updated=[...items,result];writeResults(updated);return updated;});
    performance.measure((value.scenario==='connection'?'enme.scenario01.':value.scenario==='signing-correction'?'enme.scenario03.':value.scenario==='speaking'?'enme.scenario04.':'enme.scenario02.')+outcome,{start:value.start,end:performance.now(),detail:result});
  },[]);
  const start=useCallback((runId:string,participantId:string,mode:string,options:TaskOptions={scenario:'connection',context:'session-setup',sessionId:null})=>{
    if(current.current)finish(current.current.runId,'cancelled');
    const next={...options,runId,participantId,mode,startedAt:Date.now(),start:performance.now(),elapsed:0,result:null,preparationEvents:[]};current.current=next;setTask(next);
  },[finish]);
  useEffect(()=>{
    if(!task||task.result)return;
    const timer=setInterval(()=>{const value=current.current;if(value&&!value.result){const next={...value,elapsed:performance.now()-value.start};current.current=next;setTask(next);}},250);
    return()=>clearInterval(timer);
  },[task?.runId,task?.result]);
  const progress=useCallback((event:ConnectionProgress)=>{
    if(current.current?.scenario!=='connection')return;
    if(event.phase==='connected'&&event.channelsReady)finish(event.runId,'completed',event);
    if(event.phase==='ended'||event.phase==='error')finish(event.runId,'cancelled',event);
  },[finish]);
  const checkpoint=useCallback((event:PreparationEvent)=>{
    const value=current.current;if(!value||value.runId!==event.runId||value.scenario==='connection'||value.result)return;
    if(value.preparationEvents.some(e=>e.attemptId===event.attemptId&&e.phase===event.phase))return;
    const next={...value,elapsed:performance.now()-value.start,preparationEvents:[...value.preparationEvents,event]};current.current=next;setTask(next);
  },[]);
  const delivered=useCallback((event:DeliveryEvidence)=>{if(current.current?.runId===event.runId&&current.current.scenario!=='connection'&&event.acknowledgment==='recipient-receipt')finish(event.runId,'completed',null,event);},[finish]);
  return {task,history,start,finish,progress,checkpoint,delivered};
}
