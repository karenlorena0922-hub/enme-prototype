export type LocalInferenceDevice='CPU'|'GPU';
export const localProviderId=(device:LocalInferenceDevice)=>device==='GPU'?'enme-unisign-cuda-b04':'enme-unisign-cpu-b01';
export const localExecutionDevice=(device:LocalInferenceDevice)=>device==='GPU'?'CUDA':'CPU';
export const localDeviceFlag=(device:LocalInferenceDevice)=>device==='GPU'?'CUDA_EXECUTION':'CPU_ONLY';
