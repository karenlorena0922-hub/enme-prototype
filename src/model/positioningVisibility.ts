/** Visibility evidence is independent of signing, interpretation and session readiness. */
export type Visibility='unknown'|'checking'|'visible'|'recent'|'out-of-view';
export interface VisibilityMemory {value:Visibility;lastSeen:number;positives:number;confirmed:boolean}
export const newVisibility=():VisibilityMemory=>({value:'unknown',lastSeen:-Infinity,positives:0,confirmed:false});
/** Two real positive samples establish visibility; a 1.2s grace labels recent evidence explicitly. */
export function updateVisibility(previous:VisibilityMemory,present:boolean,now:number):VisibilityMemory{
  if(present){const positives=previous.positives+1,confirmed=previous.confirmed||positives>=2;return {value:confirmed?'visible':'checking',lastSeen:now,positives,confirmed};}
  if(previous.confirmed&&now-previous.lastSeen<=1200)return {...previous,value:'recent',positives:0};
  return {value:'out-of-view',lastSeen:previous.lastSeen,positives:0,confirmed:false};
}
export interface PositioningState {
  phase:'idle'|'loading'|'running'|'unavailable';face:Visibility;hands:Visibility;upperBody:Visibility;handCount:number;
  frames:number;processingMs:number;averageMs:number;initMs:number;reason?:string;boxes:PositioningBox[];
}
export interface PositioningBox {id:string;kind:'face'|'hand';x:number;y:number;width:number;height:number}
export const idlePositioning=():PositioningState=>({phase:'idle',face:'unknown',hands:'unknown',upperBody:'unknown',handCount:0,frames:0,processingMs:0,averageMs:0,initMs:0,boxes:[]});
/** Matches object-fit:contain plus the preview's horizontal mirror, including letterboxing. */
export function projectBox(box:PositioningBox,viewWidth:number,viewHeight:number,videoWidth:number,videoHeight:number,fit:'contain'|'cover'='contain'){
  const scale=(fit==='cover'?Math.max:Math.min)(viewWidth/videoWidth,viewHeight/videoHeight),width=videoWidth*scale,height=videoHeight*scale;
  return {x:(viewWidth-width)/2+(1-box.x-box.width)*width,y:(viewHeight-height)/2+box.y*height,width:box.width*width,height:box.height*height};
}
