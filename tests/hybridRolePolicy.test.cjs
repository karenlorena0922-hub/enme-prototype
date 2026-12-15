const {test}=require('node:test');
const assert=require('node:assert/strict');
const {hybridGrantDecision}=require('../.test-build/worker/hybridRolePolicy.js');
const now=1_000_000;
const record={sessionId:'session-A',hybridRunId:'run-A',redeemedAt:now-100,hybridRedemption:true,createdAt:now-1000,lastActivityAt:now-100};
const request={sessionId:'session-A',runId:'run-A',activationId:'activation-A'};
test('hybrid Speaking requires authenticated owner and committed hybrid redemption',()=>{
  assert.equal(hybridGrantDecision(record,request,true,now),'grant');
  assert.equal(hybridGrantDecision(record,request,false,now),'forbidden_role');
  assert.equal(hybridGrantDecision({...record,redeemedAt:null},request,true,now),'invitation_not_validated');
  assert.equal(hybridGrantDecision({...record,hybridRedemption:false},request,true,now),'invitation_not_validated');
});
test('hybrid Speaking rejects unrelated sessions, stale runs and ordinary sessions',()=>{
  assert.equal(hybridGrantDecision(record,{...request,sessionId:'session-B'},true,now),'invalid_activation');
  assert.equal(hybridGrantDecision(record,{...request,runId:'run-B'},true,now),'stale_run');
  assert.equal(hybridGrantDecision({...record,hybridRunId:null},request,true,now),'stale_run');
});
test('hybrid Speaking replays one activation identity and refuses a second grant',()=>{
  const granted={...record,hybridGrantRequestId:'activation-A'};
  assert.equal(hybridGrantDecision(granted,request,true,now),'replay');
  assert.equal(hybridGrantDecision(granted,{...request,activationId:'activation-B'},true,now),'role_already_granted');
});
test('hybrid Speaking rejects cancelled and expired sessions',()=>{
  assert.equal(hybridGrantDecision(null,request,true,now),'session_ended');
  assert.equal(hybridGrantDecision(record,request,true,now+1_800_000),'session_expired');
});
