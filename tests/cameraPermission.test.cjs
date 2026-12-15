const {test}=require('node:test');const assert=require('node:assert/strict');
function fresh(){const path=require.resolve('../.test-build/testingLab/cameraPermission.js');delete require.cache[path];return require(path);}
test('camera permission: unknown access does not imply a grant',async()=>{const p=fresh();assert.equal(await p.canResumeCamera(undefined),false);});
test('camera permission: browser granted access can resume without another app dialog',async()=>{const p=fresh();assert.equal(await p.canResumeCamera({query:async()=>({state:'granted'})}),true);});
test('camera permission: actual prompt/denied overrides an earlier observed stream grant',async()=>{const p=fresh();p.recordCameraPermission();for(const state of ['prompt','denied'])assert.equal(await p.canResumeCamera({query:async()=>({state})}),false);});
test('camera permission: unsupported query uses only a previously verified page-lifetime grant',async()=>{const p=fresh(),unsupported={query:async()=>{throw Error('unsupported');}};assert.equal(await p.canResumeCamera(unsupported),false);p.recordCameraPermission();assert.equal(await p.canResumeCamera(unsupported),true);});
