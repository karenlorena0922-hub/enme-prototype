const {test}=require('node:test');const assert=require('node:assert/strict');
const {speechDraft,correctSpeech}=require('../.test-build/model/speakingDraft.js');
const {injectControlledSpeechError}=require('../.test-build/model/controlledSpeechError.js');
test('Controlled speech changes one eligible word in the actual sentence and preserves genuine original',()=>{
 const original='I would like a medium cappuccino with oat milk, please.';
 const source=speechDraft('run','attempt','REAL',original),result=injectControlledSpeechError(source);
 assert.equal(result.text,'I would like a small cappuccino with oat milk, please.');assert.equal(result.original,original);assert.equal(source.text,original);
 assert.equal(result.text.slice(result.target.start,result.target.end),'small');assert.equal(result.mode,'REAL');assert.equal(result.controlledError.kind,'CONTROLLED_RECOGNITION_ERROR');assert.ok(Object.isFrozen(result));
});
test('No eligible word yields no generated replacement sentence; word boundaries are respected',()=>{
 for(const text of ['Zebra!','The coffeeshop is nearby.','Thanks.'])assert.equal(injectControlledSpeechError(speechDraft('r','a','REAL',text)),null);
});
test('Casing, punctuation, multiple eligible words and original offsets remain coherent',()=>{
 const value=injectControlledSpeechError(speechDraft('r','a','REAL','COFFEE, with hot water!'));assert.equal(value.text,'TEA, with hot water!');assert.deepEqual(value.target,{start:0,end:3});
 assert.equal(injectControlledSpeechError(speechDraft('r','a','REAL','Water, please.')).text,'Juice, please.');
});
test('Mock/typed input, existing manipulations and human-corrected drafts cannot be injected',()=>{
 for(const mode of ['MOCK','USER_TYPED'])assert.equal(injectControlledSpeechError(speechDraft('r','a',mode,'medium coffee')),null);
 const modified=injectControlledSpeechError(speechDraft('r','a','REAL','medium coffee'));assert.equal(injectControlledSpeechError(modified),null);
 const corrected=correctSpeech(modified,'medium','REPEAT');assert.equal(corrected.text,'medium coffee');assert.equal(corrected.original,'medium coffee');assert.equal(injectControlledSpeechError(corrected),null);
});
test('Substitution never silently truncates the participant message',()=>{
 const text='tea '+ 'x'.repeat(1996);assert.equal(text.length,2000);assert.equal(injectControlledSpeechError(speechDraft('r','a','REAL',text)),null);
});
