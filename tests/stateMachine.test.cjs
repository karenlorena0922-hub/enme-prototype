const {test}=require('node:test');
const assert=require('node:assert/strict');
const {initialModel,reduceUi,canSend,resignPreview}=require('../.test-build/model/stateMachine.js');
const {MOCK_FIXTURES}=require('../.test-build/model/fixtures.js');
const {createMockFinalResult,createMockSignAgainResult,mockSourceForFixture,mockSourceForResign}=
 require('../.test-build/interpretation/mockProvider.js');
const go=(m,e)=>reduceUi(m,e);
const scopeFor=(m)=>({sessionId:'unit-session',turnId:String(m.turnId),attemptId:'unit-attempt-'+m.turnId,role:'DEAF'});
const startCapture=(m)=>go(m,{type:'START_CAPTURE',scope:scopeFor(m),source:mockSourceForFixture(MOCK_FIXTURES[m.fixtureId])});
const complete=(id='clean')=>{
 let m=initialModel(id);
 const fixture=MOCK_FIXTURES[id];
 const scope=scopeFor(m);
 m=startCapture(m);
 for(const text of MOCK_FIXTURES[id].partials)m=go(m,{type:'MOCK_PARTIAL',turnId:m.turnId,text});
 return go(m,{type:'PROVIDER_FINAL',binding:scope,ingress:'LOCAL_MOCK',result:createMockFinalResult(scope,fixture)});
};
const repair=(route)=>{
 let m=go(complete('uncertain'),{type:'CORRECT_UNCERTAIN'});
 return go(m,{type:route});
};
const startResign=(m,suffix='1')=>go(m,{type:'START_RESIGN',
 binding:{...m.activeScope,attemptId:`unit-resign-${m.turnId}-${suffix}`},
 source:mockSourceForResign(MOCK_FIXTURES[m.fixtureId])});
const finishResign=(m,proposal)=>go(m,{type:'MOCK_RESIGN_RESULT',
 binding:m.resignAttemptScope,
 result:createMockSignAgainResult(m.resignAttemptScope,MOCK_FIXTURES[m.fixtureId],proposal),
 scope:proposal.scope,segmentText:proposal.segmentText,wholeText:proposal.wholeText});
const ack=(m)=>{m=go(m,{type:'SEND_REQUESTED'});
 m=go(m,{type:'SERVER_ACCEPTED',turnId:m.turnId,requestId:m.pendingRequestId});
 return go(m,{type:'MOCK_ACK',turnId:m.turnId,requestId:m.pendingRequestId})};
test('Ready is empty and cannot send, receive ACK, or expose drafts as history',()=>{
 const m=initialModel();assert.equal(m.screen,'D2H-01');assert.equal(m.draft,'');assert.equal(canSend(m),false);
 assert.deepEqual(m.history,[]);assert.equal(go(m,{type:'MOCK_ACK',turnId:1,requestId:1}),m);
});
test('Continuous capture passes D2H-02 and D2H-03, without confirmation',()=>{
 let m=startCapture(initialModel());assert.equal(m.screen,'D2H-02');
 m=go(m,{type:'MOCK_PARTIAL',turnId:m.turnId,text:'I would like an'});assert.equal(m.screen,'D2H-03');
 assert.equal(m.draft,'I would like an');assert.equal(m.confirmed,null);assert.equal(canSend(m),false);
});
test('Scenario A completes on D2H-04 and permits explicit Send, without D2H-10',()=>{
 const m=complete();assert.equal(m.screen,'D2H-04');assert.equal(canSend(m),true);assert.equal(m.corrected,false);
});
test('Clear result remains private until Send and matching local ACK',()=>{
 let m=complete();assert.equal(m.confirmed,null);assert.deepEqual(m.history,[]);
 m=go(m,{type:'SEND_REQUESTED'});assert.equal(m.screen,'D2H-04');assert.equal(m.confirmed,null);
 assert.equal(go(m,{type:'MOCK_ACK',turnId:m.turnId,requestId:m.pendingRequestId}),m);
 m=go(m,{type:'SERVER_ACCEPTED',turnId:m.turnId,requestId:m.pendingRequestId});
 assert.equal(m.serverAccepted,true);assert.equal(m.confirmed,null);assert.deepEqual(m.history,[]);
 m=go(m,{type:'MOCK_ACK',turnId:m.turnId,requestId:m.pendingRequestId});
 assert.equal(m.screen,'D2H-11');assert.equal(m.confirmed,MOCK_FIXTURES.clean.draft);assert.equal(m.history.length,1);
});
test('Duplicate Send and ACK deliver exactly one history entry',()=>{
 let m=go(complete(),{type:'SEND_REQUESTED'});const requestId=m.pendingRequestId;
 m=go(m,{type:'SEND_REQUESTED'});assert.equal(m.pendingRequestId,requestId);assert.equal(canSend(m),false);
 m=go(m,{type:'SERVER_ACCEPTED',turnId:m.turnId,requestId});
 m=go(m,{type:'MOCK_ACK',turnId:m.turnId,requestId});
 m=go(m,{type:'MOCK_ACK',turnId:m.turnId,requestId});assert.equal(m.sendCount,1);assert.equal(m.history.length,1);
});
test('Failure retains draft and retry rejects old request ACK',()=>{
 let m=go(complete(),{type:'SEND_REQUESTED'});const old=m.pendingRequestId;
 m=go(m,{type:'MOCK_FAILURE',turnId:m.turnId,requestId:old});assert.equal(m.screen,'D2H-04');assert.equal(m.sendCount,0);
 m=go(m,{type:'SEND_REQUESTED'});assert.notEqual(m.pendingRequestId,old);
 assert.equal(go(m,{type:'MOCK_ACK',turnId:m.turnId,requestId:old}),m);
 m=go(m,{type:'SERVER_ACCEPTED',turnId:m.turnId,requestId:m.pendingRequestId});
 m=go(m,{type:'MOCK_ACK',turnId:m.turnId,requestId:m.pendingRequestId});assert.equal(m.sendCount,1);
});
test('Canceled capture ignores every old partial/completion',()=>{
 let m=startCapture(initialModel());const turn=m.turnId;
 m=go(m,{type:'CANCEL_CAPTURE'});assert.equal(m.screen,'D2H-01');
 assert.equal(go(m,{type:'MOCK_PARTIAL',turnId:turn,text:'stale'}),m);
 assert.equal(go(m,{type:'MOCK_COMPLETE',turnId:turn}),m);
});
test('Reset and restart cannot interrupt a pending or server-accepted send',()=>{
 let m=go(complete(),{type:'SEND_REQUESTED'});
 assert.equal(go(m,{type:'RESTART'}),m);
 assert.equal(go(m,{type:'RESET_FIXTURE',fixtureId:'uncertain'}),m);
 m=go(m,{type:'SERVER_ACCEPTED',turnId:m.turnId,requestId:m.pendingRequestId});
 assert.equal(go(m,{type:'RESTART'}),m);
 assert.equal(go(m,{type:'RESET_FIXTURE',fixtureId:'uncertain'}),m);
 assert.equal(m.serverAccepted,true);assert.equal(m.sending,true);
});
test('Safe restart still invalidates earlier turn events',()=>{
 let m=complete();const oldTurn=m.turnId;
 m=go(m,{type:'RESTART'});assert.equal(m.screen,'D2H-01');assert.equal(m.turnId,oldTurn+1);
 assert.equal(go(m,{type:'MOCK_COMPLETE',turnId:oldTurn}),m);
 m=go(m,{type:'RESET_FIXTURE',fixtureId:'uncertain'});
 assert.equal(m.fixtureId,'uncertain');assert.equal(m.turnId,oldTurn+2);
});
test('Scenario B localizes oat milk and blocks Send',()=>{
 const m=complete('uncertain');assert.equal(m.screen,'D2H-05');assert.equal(m.uncertainSegment,'oat milk');
 assert.equal(m.draft.slice(m.uncertainSpan.start,m.uncertainSpan.end),'oat milk');
 assert.equal(go(m,{type:'SEND_REQUESTED'}),m);
});
test('Looks correct enters full review without falsely claiming a correction',()=>{
 const m=go(complete('uncertain'),{type:'ACCEPT_UNCERTAIN'});
 assert.equal(m.screen,'D2H-10');assert.equal(m.corrected,false);assert.equal(m.reviewReason,'uncertainty-accepted');
 assert.equal(canSend(m),true);assert.equal(m.confirmed,null);
});
test('Exactly two correction routes are active; retired D2H-08 cannot be entered',()=>{
 for(const [route,screen] of [['SIGN_CORRECTION','D2H-07'],['TYPE_CORRECTION','D2H-09']]){
  const m=repair(route);assert.equal(m.screen,screen);assert.equal(canSend(m),false);assert.equal(m.confirmed,null);
 }
 const m=go(complete('uncertain'),{type:'CORRECT_UNCERTAIN'});
 assert.equal(go(m,{type:'CHOOSE_CORRECTION'}),m);
 assert.equal(go(m,{type:'SELECT_ALTERNATIVE',text:'whole milk'}),m);
});
test('Segment Sign Again remains a proposal until full-message review',()=>{
 let m=startResign(repair('SIGN_CORRECTION'));
 assert.equal(go(m,{type:'APPLY_RESIGN'}),m);
 m=finishResign(m,{text:'almond milk',scope:'segment'});
 assert.equal(m.screen,'D2H-07');assert.equal(m.draft,MOCK_FIXTURES.uncertain.draft);
 assert.equal(resignPreview(m,'segment'),'I would like an iced coffee with almond milk.');
 assert.equal(m.originalInterpretation,MOCK_FIXTURES.uncertain.draft);
 m=go(m,{type:'APPLY_RESIGN'});
 assert.equal(m.screen,'D2H-10');assert.equal(m.draft,'I would like an iced coffee with almond milk.');
 assert.equal(m.originalInterpretation,MOCK_FIXTURES.uncertain.draft);
 assert.equal(m.corrected,true);assert.equal(m.confirmed,null);assert.equal(canSend(m),true);
});
test('Whole-message Sign Again replaces full proposal without upfront scope selection',()=>{
 let m=go(complete('whole'),{type:'CORRECT_UNCERTAIN'});
 m=go(m,{type:'SIGN_CORRECTION'});assert.equal(m.screen,'D2H-07');assert.equal(m.resignScope,null);
 m=startResign(m);
 m=finishResign(m,{text:MOCK_FIXTURES.whole.repeatedPhrase,scope:'whole'});
 assert.equal(m.resignScope,'whole');assert.equal(m.resignScopeAmbiguous,false);
 assert.equal(resignPreview(m,'whole'),'I would like a hot tea.');
 m=go(m,{type:'APPLY_RESIGN'});
 assert.equal(m.screen,'D2H-10');assert.equal(m.draft,'I would like a hot tea.');
 assert.equal(m.originalInterpretation,MOCK_FIXTURES.whole.draft);
});
test('Ambiguous Sign Again requires inline scope clarification with two coherent previews',()=>{
 let m=go(complete('ambiguous'),{type:'CORRECT_UNCERTAIN'});
 m=go(m,{type:'SIGN_CORRECTION'});m=startResign(m);
 m=finishResign(m,{text:'No milk, please.',scope:'ambiguous',
  segmentText:'oat milk',wholeText:'No milk, please.'});
 assert.equal(m.resignScopeAmbiguous,true);assert.equal(m.resignScope,null);
 assert.equal(resignPreview(m,'segment'),'No oat milk, please.');
 assert.equal(resignPreview(m,'whole'),'No milk, please.');
 assert.equal(go(m,{type:'APPLY_RESIGN'}),m);
 m=go(m,{type:'RESOLVE_RESIGN_SCOPE',scope:'segment'});
 assert.equal(m.resignScope,'segment');m=go(m,{type:'APPLY_RESIGN'});
 assert.equal(m.screen,'D2H-10');assert.equal(m.draft,'No oat milk, please.');
 assert.equal(m.originalInterpretation,'No milk, please.');
});
test('Incomplete ambiguous MOCK result cannot create a correction',()=>{
 let m=go(complete('ambiguous'),{type:'CORRECT_UNCERTAIN'});
 m=startResign(go(m,{type:'SIGN_CORRECTION'}));
 m=finishResign(m,{text:'No milk, please.',scope:'ambiguous'});
 assert.equal(m.resignCandidate,null);assert.equal(m.screen,'D2H-07');assert.ok(m.lastError);
 assert.equal(go(m,{type:'APPLY_RESIGN'}),m);
});
test('Failed repeat preserves context and permits retry or fallback',()=>{
 let m=startResign(repair('SIGN_CORRECTION'));
 m=finishResign(m,{text:null,scope:'segment'});assert.equal(m.screen,'D2H-07');
 assert.equal(m.draft,MOCK_FIXTURES.uncertain.draft);assert.ok(m.lastError);assert.equal(m.resigning,false);
 assert.equal(startResign(m,'2').resigning,true);
 assert.equal(go(m,{type:'BACK_TO_CORRECTION'}).screen,'D2H-06');
});
test('Repeat canceled to another method ignores stale result',()=>{
 let m=startResign(repair('SIGN_CORRECTION'));
 const binding=m.resignAttemptScope;
 const result=createMockSignAgainResult(binding,MOCK_FIXTURES[m.fixtureId],{text:'almond milk',scope:'segment'});
 m=go(m,{type:'BACK_TO_CORRECTION'});m=go(m,{type:'TYPE_CORRECTION'});
 assert.equal(go(m,{type:'MOCK_RESIGN_RESULT',binding,result,scope:'segment'}),m);
});
test('Type Instead preserves every accepted word and requires full review',()=>{
 const m=go(repair('TYPE_CORRECTION'),{type:'APPLY_SEGMENT_CORRECTION',text:'almond milk'});
 assert.equal(m.draft,'I would like an iced coffee with almond milk.');assert.equal(m.screen,'D2H-10');
 assert.equal(m.originalInterpretation,MOCK_FIXTURES.uncertain.draft);
 assert.equal(m.reviewedRevision,m.revision);assert.equal(m.confirmed,null);
});
test('Empty correction is rejected; same text does not claim Correction applied',()=>{
 let m=repair('TYPE_CORRECTION');m=go(m,{type:'APPLY_SEGMENT_CORRECTION',text:'  '});
 assert.equal(m.screen,'D2H-09');assert.equal(canSend(m),false);assert.ok(m.lastError);
 m=go(m,{type:'APPLY_SEGMENT_CORRECTION',text:'oat milk'});assert.equal(m.corrected,false);
});
test('Targeted replacement changes one span even when phrase occurs twice',()=>{
 let m=repair('TYPE_CORRECTION');m={...m,draft:m.draft+' Please use oat milk for the second drink.'};
 m=go(m,{type:'APPLY_SEGMENT_CORRECTION',text:'almond milk'});
 assert.equal(m.draft,'I would like an iced coffee with almond milk. Please use oat milk for the second drink.');
});
test('Invalid target span is rejected instead of modifying another occurrence',()=>{
 const m={...repair('TYPE_CORRECTION'),uncertainSpan:{start:0,end:8}};
 const n=go(m,{type:'APPLY_SEGMENT_CORRECTION',text:'almond milk'});assert.equal(n.screen,'D2H-09');assert.ok(n.lastError);assert.equal(n.draft,m.draft);
});
test('Edit changed text forces D2H-10; no-change save and cancel preserve direct route',()=>{
 for(const event of [{type:'CANCEL_EDIT'},{type:'SAVE_EDIT',text:MOCK_FIXTURES.clean.draft}]){
  const m=go(go(complete(),{type:'OPEN_EDIT'}),event);assert.equal(m.screen,'D2H-04');assert.equal(m.corrected,false);
 }
 const m=go(go(complete(),{type:'OPEN_EDIT'}),{type:'SAVE_EDIT',text:'Hot coffee, please.'});
 assert.equal(m.screen,'D2H-10');assert.equal(m.corrected,true);assert.equal(m.confirmed,null);
 assert.equal(m.originalInterpretation,MOCK_FIXTURES.clean.draft);
});
test('Returning an edited draft to its original removes the change marker',()=>{
 let m=go(go(complete(),{type:'OPEN_EDIT'}),{type:'SAVE_EDIT',text:'Hot coffee, please.'});
 m=go(m,{type:'OPEN_EDIT'});m=go(m,{type:'SAVE_EDIT',text:MOCK_FIXTURES.clean.draft});
 assert.equal(m.originalInterpretation,MOCK_FIXTURES.clean.draft);
 assert.equal(m.corrected,false);assert.equal(m.screen,'D2H-10');
});
test('Editing invalidates send eligibility and rejects empty full draft',()=>{
 let m=go(go(complete('uncertain'),{type:'ACCEPT_UNCERTAIN'}),{type:'OPEN_EDIT'});
 assert.equal(canSend(m),false);m=go(m,{type:'SAVE_EDIT',text:' '});assert.equal(m.editOpen,true);assert.ok(m.lastError);
 m=go(m,{type:'CANCEL_EDIT'});assert.equal(m.screen,'D2H-10');assert.equal(canSend(m),true);
});
test('Bottom composer always reviews, even when text is identical; never sends',()=>{
 for(const text of ['Can I have matcha?',MOCK_FIXTURES.clean.draft]){
  const m=go(complete(),{type:'COMPOSE_DRAFT',text});assert.equal(m.screen,'D2H-10');assert.equal(m.sendCount,0);assert.equal(m.confirmed,null);
 }
 const m=go(initialModel(),{type:'COMPOSE_DRAFT',text:'Can I have matcha?'});
 assert.equal(m.screen,'D2H-10');assert.equal(m.corrected,false);
});
test('All pre-review states reject Send and ACK; confirmation only follows guarded Send',()=>{
 const states=[initialModel(),startCapture(initialModel()),complete('uncertain'),
  go(complete('uncertain'),{type:'CORRECT_UNCERTAIN'}),repair('SIGN_CORRECTION'),repair('TYPE_CORRECTION')];
 for(const m of states){assert.equal(canSend(m),false);assert.equal(go(m,{type:'SEND_REQUESTED'}),m);
  assert.equal(go(m,{type:'MOCK_ACK',turnId:m.turnId,requestId:1}),m);assert.deepEqual(m.history,[]);}
});
test('Stale reviewed revision cannot Send; no draft edits during pending ACK',()=>{
 const m=go(complete('uncertain'),{type:'ACCEPT_UNCERTAIN'});assert.equal(canSend({...m,revision:m.revision+1}),false);
 const pending=go(m,{type:'SEND_REQUESTED'});assert.equal(go(pending,{type:'OPEN_EDIT'}),pending);
 assert.equal(go(pending,{type:'COMPOSE_DRAFT',text:'changed'}),pending);
});
test('Next D2H turn keeps sent-only history but clears the new draft and confirmation',()=>{
 let m=ack(complete());m=go(m,{type:'NEXT_TURN'});assert.equal(m.screen,'D2H-01');assert.equal(m.draft,'');
 assert.equal(m.confirmed,null);assert.equal(m.history.length,1);assert.equal(m.sendCount,1);
 m=startCapture(m);m=go(m,{type:'MOCK_PARTIAL',turnId:m.turnId,text:'new unsent draft'});
 assert.equal(m.history.length,1);assert.notEqual(m.history[0].text,m.draft);
});
test('Ending while Send is pending cancels ACK and never appends a message',()=>{
 let m=go(complete(),{type:'SEND_REQUESTED'});const turnId=m.turnId,requestId=m.pendingRequestId;
 m=go(m,{type:'END_CONVERSATION'});assert.equal(m.ended,true);
 assert.equal(go(m,{type:'MOCK_ACK',turnId,requestId}),m);assert.deepEqual(m.history,[]);assert.equal(canSend(m),false);
 assert.equal(m.draft,'');assert.equal(m.originalInterpretation,null);assert.equal(m.pendingRequestId,null);
 assert.equal(go(m,{type:'RESTART'}),m);assert.equal(go(m,{type:'RESET_FIXTURE',fixtureId:'uncertain'}),m);
});
test('End clears already delivered local text and all correction candidates',()=>{
 let m=ack(complete());assert.equal(m.history.length,1);assert.ok(m.confirmed);
 m=go(m,{type:'END_CONVERSATION'});
 assert.equal(m.ended,true);assert.equal(m.draft,'');assert.equal(m.confirmed,null);
 assert.equal(m.originalInterpretation,null);assert.deepEqual(m.history,[]);
 assert.equal(m.resignCandidate,null);assert.equal(m.resignScope,null);
 assert.equal(m.sending,false);assert.equal(m.serverAccepted,false);assert.equal(m.sendCount,0);
});
test('Server acceptance is not recipient receipt, and post-acceptance failure cannot mint a duplicate',()=>{
 let m=go(complete(),{type:'SEND_REQUESTED'});
 const turnId=m.turnId,requestId=m.pendingRequestId;
 m=go(m,{type:'SERVER_ACCEPTED',turnId,requestId});
 assert.equal(m.serverAccepted,true);assert.equal(m.confirmed,null);assert.deepEqual(m.history,[]);
 m=go(m,{type:'MOCK_FAILURE',turnId,requestId});
 assert.equal(m.sending,true);assert.equal(m.pendingRequestId,requestId);
 assert.equal(go(m,{type:'SEND_REQUESTED'}),m);
 assert.equal(go(m,{type:'MOCK_ACK',turnId,requestId:requestId+1}),m);
 m=go(m,{type:'MOCK_ACK',turnId,requestId});
 assert.equal(m.screen,'D2H-11');assert.equal(m.history.length,1);
});
