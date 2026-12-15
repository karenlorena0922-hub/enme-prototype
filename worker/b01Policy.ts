export interface B01Attempt {turnId:string;attemptId:string;cancelled?:boolean;receivedAt?:number;completed?:boolean;packetSha256?:string;sourceContext?:string;inferenceDevice?:'CPU'|'GPU';inferenceModel?:'How2Sign'|'OpenASL'|'WLASL'}
export function b01CompletionAllowed(attempts:readonly B01Attempt[],input:B01Attempt,now:number):boolean{
 const current=attempts[attempts.length-1];
 return !!current&&current.turnId===input.turnId&&current.attemptId===input.attemptId&&!current.cancelled&&!current.completed&&
  typeof current.receivedAt==='number'&&now>=current.receivedAt&&now-current.receivedAt<=180000&&
  current.packetSha256===input.packetSha256&&current.sourceContext===input.sourceContext&&(current.inferenceDevice??'CPU')===(input.inferenceDevice??'CPU')&&(current.inferenceModel??'How2Sign')===(input.inferenceModel??'How2Sign')&&!!current.packetSha256;
}
