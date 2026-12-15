const {test}=require('node:test');const assert=require('node:assert/strict');
const {createMockFinalResult,createMockSignAgainResult}=require('../.test-build/interpretation/mockProvider.js');
const {MOCK_FIXTURES}=require('../.test-build/model/fixtures.js');
const {reduceUi,resignPreview}=require('../.test-build/model/stateMachine.js');
const {startCorrectionReview,proposedRepeat,approveCorrection,validateCorrectionApproval}=require('../.test-build/model/signingCorrection.js');
const scope={sessionId:'session',turnId:'1',attemptId:'first',role:'DEAF'};
const initial=(id='repair')=>startCorrectionReview(createMockFinalResult(scope,MOCK_FIXTURES[id]));

test('clean review reuses full-message edit and preserves original provider provenance until explicit approval',()=>{
 const m=initial('clean'),original=m.providerResult;
 assert.equal(m.screen,'D2H-10');assert.equal(m.uncertainSpan,null);
 const editing=reduceUi(m,{type:'OPEN_EDIT'});
 assert.throws(()=>approveCorrection('run',editing,'TYPE_INSTEAD','whole'));
 assert.equal(reduceUi(editing,{type:'CANCEL_EDIT'}).draft,m.draft);
 const corrected=reduceUi(editing,{type:'SAVE_EDIT',text:'A reviewed correction.'});
 assert.equal(corrected.providerResult,original);assert.equal(corrected.originalInterpretation,m.draft);
 const approval=approveCorrection('run',corrected,'TYPE_INSTEAD','whole');
 assert.equal(approval.text,'A reviewed correction.');validateCorrectionApproval(approval,original,'run');
 assert.equal(m.draft,original.originalPrediction);
});
test('repair preserves frozen original and authorizes explicit Send despite unresolved uncertainty',()=>{
 const m=initial();assert.equal(m.screen,'D2H-05');assert.equal(m.uncertainSegment,'small');assert.equal(Object.isFrozen(m.providerResult),true);
 const approval=approveCorrection('run',m,'ACCEPT_ORIGINAL',null);assert.equal(approval.text,m.draft);validateCorrectionApproval(approval,m.providerResult,'run');
 assert.throws(()=>validateCorrectionApproval({...approval},m.providerResult,'run'));assert.throws(()=>validateCorrectionApproval(approval,m.providerResult,'different'));
 assert.throws(()=>approveCorrection('run',{...m,screen:'D2H-03'},'ACCEPT_ORIGINAL',null));
});
test('typing replaces exact selected span only and requires full review before commit',()=>{
 let m=initial();const original=m.providerResult;m=reduceUi(m,{type:'CORRECT_UNCERTAIN'});m=reduceUi(m,{type:'TYPE_CORRECTION'});
 assert.throws(()=>approveCorrection('run',m,'TYPE_INSTEAD','segment'));
 assert.equal(reduceUi(m,{type:'APPLY_SEGMENT_CORRECTION',text:'  '}).screen,'D2H-09');
 m=reduceUi(m,{type:'APPLY_SEGMENT_CORRECTION',text:'medium'});assert.equal(m.draft,'I would like a medium cappuccino with oat milk, please.');assert.equal(m.providerResult,original);assert.equal(m.originalInterpretation,original.originalPrediction);assert.equal(m.screen,'D2H-10');
 const approval=approveCorrection('run',m,'TYPE_INSTEAD','segment');assert.equal(approval.method,'TYPE_INSTEAD');assert.equal(approval.text,m.draft);
});
for(const id of ['repair','repair-whole'])test(`Sign Again ${id}: separate capture, proposed full review, explicit Apply, immutable original`,()=>{
 let m=initial(id);const draft=m.draft,original=m.providerResult;m=reduceUi(reduceUi(m,{type:'CORRECT_UNCERTAIN'}),{type:'SIGN_CORRECTION'});
 const fixture=MOCK_FIXTURES[id],result=createMockSignAgainResult({...scope,attemptId:'repeat'},fixture,{text:fixture.repeatedPhrase,scope:fixture.repeatedScope});
 m=proposedRepeat(m,result);assert.equal(m.draft,draft);assert.equal(m.providerResult,original);assert.equal(resignPreview(m,m.resignScope),'I would like a medium cappuccino with oat milk, please.');
 assert.throws(()=>approveCorrection('run',m,'SIGN_AGAIN',m.resignScope));
 m=reduceUi(m,{type:'APPLY_RESIGN'});const approval=approveCorrection('run',m,'SIGN_AGAIN',fixture.repeatedScope);assert.equal(approval.replacementAttemptId,'repeat');assert.equal(m.originalInterpretation,draft);assert.equal(original.originalPrediction,draft);
});
test('unrelated/stale repeat is rejected; empty repeat preserves original and offers recovery',()=>{
 const m=reduceUi(reduceUi(initial(),{type:'CORRECT_UNCERTAIN'}),{type:'SIGN_CORRECTION'}),fixture=MOCK_FIXTURES.repair;
 const empty=createMockSignAgainResult({...scope,attemptId:'empty'},fixture,{text:null,scope:'segment'});const failed=proposedRepeat(m,empty);assert.equal(failed.draft,m.draft);assert.equal(failed.resignCandidate,null);assert.ok(failed.lastError);
 const stale=createMockSignAgainResult({...scope,sessionId:'another',attemptId:'late'},fixture,{text:'medium',scope:'segment'});assert.throws(()=>proposedRepeat(m,stale));
 const cancelled=reduceUi(m,{type:'BACK_TO_CORRECTION'});assert.equal(proposedRepeat(cancelled,empty).draft,m.draft);
});
test('repair Send rejects stale review revision and active editing',()=>{
 let m=initial();m=reduceUi(m,{type:'ACCEPT_UNCERTAIN'});assert.throws(()=>approveCorrection('run',{...m,revision:m.revision+1},'ACCEPT_ORIGINAL',null));assert.throws(()=>approveCorrection('run',{...m,editOpen:true},'ACCEPT_ORIGINAL',null));
});
