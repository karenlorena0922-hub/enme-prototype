const test=require('node:test');const assert=require('node:assert/strict');
const {newVisibility,updateVisibility,projectBox}=require('../.test-build/model/positioningVisibility.js');
test('Positioning: time alone and negative samples never establish visibility',()=>{
 let s=newVisibility();for(const t of [0,1000,10000])s=updateVisibility(s,false,t);assert.equal(s.value,'out-of-view');assert.equal(s.confirmed,false);
});
test('Positioning: requires repeated actual positives, not a fixture timer',()=>{
 let s=updateVisibility(newVisibility(),true,0);assert.equal(s.value,'checking');s=updateVisibility(s,true,200);assert.equal(s.value,'visible');
});
test('Positioning: short occlusion labels recent evidence; sustained loss removes check',()=>{
 let s=updateVisibility(updateVisibility(newVisibility(),true,0),true,200);s=updateVisibility(s,false,500);assert.equal(s.value,'recent');s=updateVisibility(s,false,1500);assert.equal(s.value,'out-of-view');assert.equal(s.confirmed,false);
});
test('Positioning: natural hand motion recovers during grace; fresh lifecycle has no stale success',()=>{
 let s=updateVisibility(updateVisibility(newVisibility(),true,0),true,200);s=updateVisibility(s,false,400);s=updateVisibility(s,true,700);assert.equal(s.value,'visible');assert.equal(newVisibility().value,'unknown');
});
test('Positioning: tracking rectangles account for mirror and horizontal video letterboxing',()=>{
 const r=projectBox({id:'face',kind:'face',x:.2,y:.25,width:.1,height:.2},416,332,640,480);
 for(const [key,value] of Object.entries({x:291.2,y:88,width:41.6,height:62.4}))assert.ok(Math.abs(r[key]-value)<.00001,key);
});
test('Positioning: portrait video tracking uses the visible picture instead of the whole container',()=>{
 const r=projectBox({id:'hand-Left',kind:'hand',x:0,y:0,width:1,height:1},416,332,640,960);
 assert.equal(r.y,0);assert.equal(r.height,332);assert.ok(r.x>90);assert.ok(r.width<230);
});
test('Positioning: compact portrait preview accounts for cover crop and mirror',()=>{
 const r=projectBox({id:'face',kind:'face',x:.25,y:.25,width:.25,height:.5},216,305,640,480,'cover');
 assert.equal(r.x,108);assert.equal(r.y,76.25);assert.ok(Math.abs(r.width-101.6666666667)<.00001);assert.equal(r.height,152.5);
});
