import type {SpeechDraft} from './speakingDraft';

export type SpeechCondition='REAL_BROWSER'|'REAL_CONTROLLED_ERROR'|'MOCK_SCRIPTED';
export const CONTROLLED_ERROR_POLICY='LEXICAL_SUBSTITUTION_V1';
const alternatives:Readonly<Record<string,string>>=Object.freeze({medium:'small',small:'large',large:'small',hot:'cold',cold:'hot',iced:'hot',cappuccino:'latte',latte:'cappuccino',coffee:'tea',tea:'coffee',water:'juice',one:'two',two:'three',three:'two',today:'tomorrow',tomorrow:'today'});

/** A private, explicit test manipulation; never a confidence estimate or recognizer result. */
export function injectControlledSpeechError(draft:SpeechDraft):SpeechDraft|null {
 if(draft.mode!=='REAL'||draft.method!=='NONE'||draft.revision!==0||draft.controlledError)return null;
 for(const match of draft.text.matchAll(/\b[a-z]+\b/gi)){
  const word=match[0],alternative=alternatives[word.toLowerCase()];if(!alternative)continue;
  const replacement=word===word.toUpperCase()?alternative.toUpperCase():word[0]===word[0].toUpperCase()?alternative[0].toUpperCase()+alternative.slice(1):alternative;
  const start=match.index!,text=draft.text.slice(0,start)+replacement+draft.text.slice(start+word.length);
  if(text.length>2000)continue;
  return Object.freeze({...draft,text,target:Object.freeze({start,end:start+replacement.length}),controlledError:Object.freeze({kind:'CONTROLLED_RECOGNITION_ERROR' as const,policy:CONTROLLED_ERROR_POLICY})});
 }
 return null;
}
