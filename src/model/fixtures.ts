/** UX demonstration data only. No empirical inference, probabilities, or live delivery. */
export interface MockFixture {
  id: 'clean' | 'uncertain' | 'whole' | 'ambiguous' | 'repair' | 'repair-whole' | 'follow-up-1' | 'follow-up-2'; source: 'mock'; draft: string;
  uncertainSegment: string | null; repeatedPhrase: string;
  repeatedScope: 'segment' | 'whole' | 'ambiguous';
  repeatedSegmentText?: string; repeatedWholeText?: string;
  partials: string[]; description: string;
}
export function conversationFixture(turn:number):MockFixture['id'] {return (['clean','follow-up-1','follow-up-2'] as const)[(Math.max(1,Math.floor(turn)||1)-1)%3];}
const sentence = 'I would like an iced coffee with oat milk.';
const shared = { source: 'mock' as const, draft: sentence,
  repeatedPhrase: 'almond milk', repeatedScope: 'segment' as const,
  partials: ['I would like an', 'I would like an iced coffee', 'I would like an iced coffee with'] };
export const MOCK_FIXTURES: Record<MockFixture['id'], MockFixture> = {
  'follow-up-1': {...shared,id:'follow-up-1',draft:'That’s all I want. How much is it?',uncertainSegment:null,partials:['That’s all I want.','That’s all I want. How much'],description:'Scripted café follow-up; not recognized signs.'},
  'follow-up-2': {...shared,id:'follow-up-2',draft:'Thank you.',uncertainSegment:null,partials:['Thank','Thank you.'],description:'Scripted café closing; not recognized signs.'},
  repair: {source:'mock',id:'repair',draft:'I would like a small cappuccino with oat milk, please.',uncertainSegment:'small',repeatedPhrase:'medium',repeatedScope:'segment',partials:['I would like a','I would like a small cappuccino'],description:'D-REPAIR scripted uncertain size; no semantic recognition.'},
  'repair-whole': {source:'mock',id:'repair-whole',draft:'I would like a small cappuccino with oat milk, please.',uncertainSegment:'small',repeatedPhrase:'I would like a medium cappuccino with oat milk, please.',repeatedScope:'whole',partials:['I would like a','I would like a medium cappuccino'],description:'D-REPAIR scripted whole-message repeat; scope is a fixture, not detection.'},
  clean: { ...shared, id: 'clean', uncertainSegment: null,
    description: 'A: complete clear interpretation → explicit Send → local MOCK ACK.' },
  uncertain: { ...shared, id: 'uncertain', uncertainSegment: 'oat milk',
    description: 'B: MOCK uncertainty in oat milk → accept or correct → Verify + Send.' },
  whole: { ...shared, id: 'whole', uncertainSegment: 'oat milk',
    repeatedPhrase: 'I would like a hot tea.', repeatedScope: 'whole',
    description: 'C: MOCK whole-message Sign Again replaces the entire proposal after review.' },
  ambiguous: { source: 'mock', id: 'ambiguous', draft: 'No milk, please.',
    uncertainSegment: 'milk', repeatedPhrase: 'No milk, please.', repeatedScope: 'ambiguous',
    repeatedSegmentText: 'oat milk', repeatedWholeText: 'No milk, please.',
    partials: ['No', 'No milk'], description: 'D: MOCK ambiguous correction scope requires inline clarification.' }
};
