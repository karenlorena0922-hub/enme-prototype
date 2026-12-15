export type InterpretationModel='How2Sign'|'OpenASL'|'WLASL';
export const MODEL_CHECKPOINTS:Record<InterpretationModel,string>={How2Sign:'1bfd5f3312f04e4736f0a52f4ef9535916e6de9676a2a0d00c708748683fb00d',OpenASL:'f836ea66bc837bbe6ed717a4b9bece87875f03ef96d4bf1092ca3dd767982798',WLASL:'c809000c022e26a08e6dd199bd894b5f0b758d2aa581bd51ebf005a562c7ff48'};
export const modelProvider=(model:InterpretationModel,device:'CPU'|'GPU')=>model==='How2Sign'?(device==='GPU'?'enme-unisign-cuda-b04':'enme-unisign-cpu-b01'):model==='OpenASL'?'enme-unisign-openasl-gpu-b09':'enme-unisign-wlasl-gpu-b09';
export const modelDescription=(model:InterpretationModel)=>model==='WLASL'?'WLASL · isolated-sign recognition':model+' · continuous ASL translation';
