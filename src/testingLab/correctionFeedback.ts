import type {UiModel} from '../model/stateMachine';
export type CorrectedSpan={start:number;end:number};
/** Only a known targeted replacement with unchanged surrounding text gets a span. */
export function appliedCorrectionSpan(before:Pick<UiModel,'draft'|'uncertainSpan'>,after:string,scope:'segment'|'whole'|null):CorrectedSpan|null{
 if(scope!=='segment'||!before.uncertainSpan||after===before.draft)return null;
 const {start,end}=before.uncertainSpan,prefix=before.draft.slice(0,start),suffix=before.draft.slice(end);
 if(!after.startsWith(prefix)||!after.endsWith(suffix))return null;
 const replacementEnd=after.length-suffix.length;
 return replacementEnd>start?{start,end:replacementEnd}:null;
}
