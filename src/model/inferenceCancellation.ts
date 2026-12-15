export const INFERENCE_CANCEL_REASONS=['USER_CANCEL','PAGE_HIDDEN','PAGE_UNLOADED','SESSION_TERMINATED','SCENARIO_REPLACED','ATTEMPT_REPLACED','CAMERA_STOPPED','TIMEOUT','TRANSPORT_FAILURE','SERVICE_SHUTDOWN'] as const;
export type InferenceCancelReason=typeof INFERENCE_CANCEL_REASONS[number];
export const inferenceCancelReason=(value:unknown,fallback:InferenceCancelReason='TRANSPORT_FAILURE'):InferenceCancelReason=>INFERENCE_CANCEL_REASONS.includes(value as InferenceCancelReason)?value as InferenceCancelReason:fallback;
