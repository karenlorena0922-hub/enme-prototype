export const scenarios = [
  { id: 'connection', number: '01', title: 'Establish Connection', icon: 'qr-code', description: 'Create and join a conversation using two devices.' },
  { id: 'signing', number: '02', title: 'Signing Conversation', icon: 'message-square', description: 'Communicate through signing, review the interpretation, and deliver a message.' },
  { id: 'signing-correction', number: '03', title: 'Signing Correction', icon: 'pencil', description: 'Resolve an uncertain or incorrect interpretation.' },
  { id: 'speaking', number: '04', title: 'Speaking Conversation & Correction', icon: 'mic', description: 'Respond using voice, review the transcription, and correct it when necessary.' }
] as const;
export type ScenarioId = typeof scenarios[number]['id'];
