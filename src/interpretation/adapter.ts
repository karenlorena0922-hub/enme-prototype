import type { MockFixture } from '../model/fixtures';

export interface SignAgainProposal {
  text: string | null;
  scope: 'segment' | 'whole' | 'ambiguous';
  segmentText?: string;
  wholeText?: string;
}

/** Future REAL input must implement a separate, reviewed adapter. */
export interface InterpretationAdapter {
  readonly kind: 'MOCK';
  startCapture(fixture: MockFixture, onPartial: (text: string) => void, onComplete: () => void): () => void;
  startSignAgain(fixture: MockFixture, fail: boolean, onResult: (result: SignAgainProposal) => void): () => void;
}
