const {test}=require('node:test');
const assert=require('node:assert/strict');
const {BoundedFrameCapture}=require('../.test-build/capture/boundedFrameCapture.js');
const {interpretSigning}=require('../.test-build/interpretation/signingModes.js');
const {submitLocalCapture}=require('../.test-build/capture/transport.js');
const scope={sessionId:'test_session',turnId:'1',attemptId:'attempt_1',role:'DEAF'};
function setup(policy='STRICT'){
  let now=100,requests=0,stops=0,emit,timer;
  const track=new EventTarget();track.readyState='live';track.stop=()=>stops++;
  const stream={getVideoTracks:()=>[track],getAudioTracks:()=>[]};
  const env={monotonicNowMs:()=>now,getUserMedia:()=>{requests++;throw Error('Second stream forbidden');}};
  const source={start:(s,callback)=>{assert.equal(s,stream);emit=callback;},stop:()=>{}};
  const capture=new BoundedFrameCapture(env,null,source,undefined,undefined,{set:cb=>{timer=cb;return 1;},clear:()=>{}},policy);
  return {capture,stream,track,frame:(i,extra={})=>{now+=40;emit({sourceFrameIndex:i,timestampMonotonicMs:now,widthPx:640,heightPx:480,jpeg:new Blob(['jpeg'],{type:'image/jpeg'}),...extra});},advance:ms=>{now+=ms;},limits:()=>timer(),stats:()=>({requests,stops})};
}
test('borrowed capture owns no camera tracks, transfers ordered frames only once',async()=>{
  const x=setup();await x.capture.startFromExistingStream(scope,x.stream);x.frame(7);x.frame(8);x.capture.stop();
  const result=x.capture.takeCompletedCapture();assert.equal(result.frames.length,2);assert.deepEqual(result.frames.map(f=>f.frameIndex),[0,1]);assert.equal(x.capture.takeCompletedCapture(),null);x.capture.dispose();assert.deepEqual(x.stats(),{requests:0,stops:0});
});
test('borrowed capture rejects source gaps without fabricating contiguous video',async()=>{
  const x=setup();await x.capture.startFromExistingStream(scope,x.stream);x.frame(1);x.frame(3);assert.equal(x.capture.snapshot().reason,'SOURCE_FRAME_GAP');assert.equal(x.capture.snapshot().retainedFrameCount,0);assert.equal(x.capture.takeCompletedCapture(),null);x.capture.dispose();assert.equal(x.stats().stops,0);
});
test('ended borrowed camera discards footage and ignores late frames',async()=>{
  const x=setup();await x.capture.startFromExistingStream(scope,x.stream);x.frame(1);x.track.dispatchEvent(new Event('ended'));x.frame(2);assert.equal(x.capture.snapshot().state,'STOPPED');assert.equal(x.capture.snapshot().retainedFrameCount,0);x.capture.dispose();
});
test('bounded duration stops capture rather than inventing service success',async()=>{
  const x=setup();await x.capture.startFromExistingStream(scope,x.stream);x.frame(1);x.limits();assert.equal(x.capture.takeCompletedCapture().stopReason,'DURATION_LIMIT');assert.deepEqual(x.stats(),{requests:0,stops:0});x.capture.dispose();
});
test('MOCK returns disclosed fixture with separately measured presentation time',async()=>{
  const outcome=await interpretSigning('MOCK',scope,new AbortController().signal);assert.equal(outcome.result.status,'MOCK');assert.equal(outcome.result.source.modality,'SYNTHETIC_FIXTURE');assert.equal(outcome.result.originalPrediction,'I would like an iced coffee with oat milk.');assert.ok(outcome.presentationMs>=1100);assert.ok(outcome.adapterMs<outcome.presentationMs);
});
test('REAL never falls back to a MOCK result',async()=>{await assert.rejects(interpretSigning('REAL',scope,new AbortController().signal),/REAL_ADAPTER_UNAVAILABLE/);});
test('cancelling MOCK presentation rejects and prevents late private result',async()=>{const abort=new AbortController();const pending=interpretSigning('MOCK',scope,abort.signal);abort.abort();await assert.rejects(pending,{name:'AbortError'});});
test('MOCK observes actual increasing frames with gaps, preserves source indices and reports skipped frames',async()=>{
 const x=setup('MOCK_OBSERVATION');await x.capture.startFromExistingStream(scope,x.stream);x.frame(1,{readbackEncodeMs:4});x.frame(4,{readbackEncodeMs:9});x.frame(9,{readbackEncodeMs:5});x.capture.stop();const result=x.capture.takeCompletedCapture();assert.deepEqual(result.frames.map(f=>f.sourceFrameIndex),[1,4,9]);assert.equal(result.frames.length,3);assert.equal(result.diagnostics.skippedSourceFrames,6);assert.equal(result.diagnostics.observedFrames,3);assert.equal(result.diagnostics.readbackEncodeMaxMs,9);assert.equal(result.continuityPolicy,'MOCK_OBSERVATION');x.capture.dispose();assert.equal(x.stats().stops,0);
});
test('MOCK observations cannot be uploaded to either REAL model provider',async()=>{
 const x=setup('MOCK_OBSERVATION');await x.capture.startFromExistingStream(scope,x.stream);x.frame(1);x.frame(3);x.capture.stop();const capture=x.capture.takeCompletedCapture();for(const provider of ['UNISIGN_POSE','SIGN_BRIDGE_RGB'])await assert.rejects(submitLocalCapture('unused',capture,undefined,provider),/MOCK_CAPTURE_NOT_MODEL_INPUT/);x.capture.dispose();
});
test('MOCK still rejects repeated indices, backward clocks and invalid JPEG frames',async()=>{
 for(const invalid of [{index:1},{index:2,extra:{timestampMonotonicMs:140}},{index:2,extra:{jpeg:new Blob([],{type:'image/jpeg'})}}]){const x=setup('MOCK_OBSERVATION');await x.capture.startFromExistingStream(scope,x.stream);x.frame(1);x.frame(invalid.index,invalid.extra);assert.equal(x.capture.snapshot().state,'ERROR');assert.equal(x.capture.takeCompletedCapture(),null);x.capture.dispose();}
});
test('MOCK cannot complete empty or stalled capture despite its relaxed continuity',async()=>{
 const empty=setup('MOCK_OBSERVATION');await empty.capture.startFromExistingStream(scope,empty.stream);empty.capture.stop();assert.equal(empty.capture.snapshot().reason,'NO_FRAMES');empty.capture.dispose();const stalled=setup('MOCK_OBSERVATION');await stalled.capture.startFromExistingStream(scope,stalled.stream);stalled.frame(1);stalled.advance(2100);stalled.capture.stop();assert.equal(stalled.capture.snapshot().reason,'NO_FRESH_FRAMES');assert.equal(stalled.capture.takeCompletedCapture(),null);stalled.capture.dispose();
});
