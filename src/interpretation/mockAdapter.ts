import type { InterpretationAdapter, SignAgainProposal } from './adapter';

/** Deterministic timed text only: no camera, recording, model, or uncertainty score. */
export const mockInterpretationAdapter: InterpretationAdapter = {
  kind: 'MOCK',
  startCapture(fixture, onPartial, onComplete) {
    const timers = fixture.partials.map((text, index) =>
      window.setTimeout(() => onPartial(text), 1000 + index * 850));
    timers.push(window.setTimeout(onComplete, 3800));
    return () => timers.forEach(window.clearTimeout);
  },
  startSignAgain(fixture, fail, onResult) {
    const timer = window.setTimeout(() => {
      const result: SignAgainProposal = {
        text: fail ? null : fixture.repeatedPhrase,
        scope: fixture.repeatedScope
      };
      if (!fail && fixture.repeatedScope === 'ambiguous') {
        result.segmentText = fixture.repeatedSegmentText;
        result.wholeText = fixture.repeatedWholeText;
      }
      onResult(result);
    }, 1500);
    return () => window.clearTimeout(timer);
  }
};
