/** Extension contracts only. Increment 01 has no service adapters. */
export interface DeviceConnectionAdapter {
  pair(): Promise<void>;
  subscribe(listener: (state: { signing: boolean; speaking: boolean }) => void): () => void;
  disconnect(): Promise<void>;
}
export interface TestingDataAdapter {
  record(observation: { participantId: string; scenarioId: string; elapsedMs: number;
    taskCompletion: string; assistanceRequired: string; errorsAndRecovery: string;
    systemStatusComprehension: string; comments: string }): Promise<void>;
  exportCsv(): Promise<Blob>;
}
export interface ScenarioAdapter { initialize(scenarioId: string): Promise<void>; start(): Promise<void>; cancel(): Promise<void> }
