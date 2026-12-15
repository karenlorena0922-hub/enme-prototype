const {test}=require('node:test');const assert=require('node:assert/strict');
const {ActivityGate,validActivityCommand,ACTIVITY_LEASE_MS}=require('../.test-build/model/participantActivity.js');
const {ActivityHub}=require('../.test-build/testingLab/ActivityHub.js');
const {SessionChannels}=require('../.test-build/testingLab/sessionChannels.js');
const command=(activity='Signing',sequence=1,activityId='run1')=>({type:'activity',activity,activityId,sequence});
test('activity protocol permits only role-appropriate metadata, never draft/media or New message',()=>{
 for(const activity of ['Signing','Typing','Interpreting','Reviewing',null])assert.equal(validActivityCommand(command(activity),'deaf'),true);
 for(const activity of ['Speaking','Typing','Interpreting','Reviewing',null])assert.equal(validActivityCommand(command(activity),'hearing'),true);
 for(const bad of [command('New message'),command('Preparing a message…'),command('Speaking'),{...command(),text:'private'},{...command(),frames:[]},command('Signing',0),command('Signing',1,'bad.id')])assert.equal(validActivityCommand(bad,'deaf'),false);
});
test('activity gate rejects stale sequences, bounds lease, and cannot resurrect an explicitly sent turn',()=>{
 const g=new ActivityGate();assert.equal(g.accept('deaf',command(),100).expiresAt,100+ACTIVITY_LEASE_MS);assert.equal(g.accept('deaf',command('Reviewing',1),101),null);
 assert.equal(g.clear('deaf',200,true).activity,null);assert.equal(g.accept('deaf',command('Signing',2),201),null);assert.equal(g.accept('deaf',command('Signing',3,'newrun'),202).activity,'Signing');
});
function hubSetup(context='authenticated'){
 global.WebSocket={OPEN:1};const channels=new SessionChannels(),sent=[],updates=[];
 const socket=()=>({readyState:1,send(raw){sent.push(JSON.parse(raw));}}),deaf=socket(),hearing=socket();channels.bind('s','deaf',deaf);channels.bind('s','hearing',hearing);
 const hub=new ActivityHub(channels,s=>updates.push(s));hub.configure({runId:'run1',context,sessionId:context==='authenticated'?'s':null},context==='authenticated'?'s':null,false);
 return {hub,channels,sent,updates,deaf,hearing,publish(event,session='s'){channels.publish(session,'hearing',hearing,event);},last(){return updates.at(-1);}};
}
test('authenticated activity waits for server relay, rejects stale/private metadata and clears on actual message',()=>{
 const x=hubSetup();try{
  x.hub.report('run1','deaf','Signing');assert.equal(x.last().deaf,null);assert.equal(x.sent[0].activity,'Signing');
  const event={...command(),type:'peer_activity',role:'deaf',expiresAt:Date.now()+5000};x.publish(event);assert.equal(x.last().deaf.activity,'Signing');
  x.publish({...event,activityId:'oldrun',sequence:10});assert.equal(x.last().deaf.activityId,'run1');
  x.publish({...event,activity:'New message',sequence:11});assert.equal(x.last().deaf.activity,'Signing');
  x.publish({...event,activity:null,sequence:2});assert.equal(x.last().deaf,null);x.publish(event);assert.equal(x.last().deaf,null);
  x.publish({...event,sequence:3});x.publish({type:'message',messageId:'m',text:'committed'});x.hub.complete('run1','deaf');assert.equal(x.last().deaf,null);x.publish({...event,sequence:4});assert.equal(x.last().deaf,null);
 }finally{x.hub.dispose();}
});
test('replayed historical messages do not complete or suppress a current activity scope',()=>{const x=hubSetup();try{x.hub.report('run1','deaf','Reviewing');x.publish({type:'message',messageId:'old',text:'historical'});x.hub.refresh();assert.equal(x.sent.at(-1).activity,'Reviewing');x.publish({...command('Reviewing',x.sent.at(-1).sequence),type:'peer_activity',role:'deaf',expiresAt:Date.now()+5000});assert.equal(x.last().deaf.activity,'Reviewing');}finally{x.hub.dispose();}});
test('local simulated context uses genuine reported state and cannot carry activity into another run or ended session',()=>{
 const x=hubSetup('simulated');try{x.hub.report('run1','deaf','Reviewing');assert.equal(x.last().deaf.activity,'Reviewing');assert.equal(x.sent.length,0);x.hub.configure({runId:'run2',context:'simulated',sessionId:null},null,false);x.hub.report('run1','deaf','Signing');assert.equal(x.last().deaf,null);x.hub.configure({runId:'run2',context:'simulated',sessionId:null},null,true);x.hub.report('run2','hearing','Speaking');assert.equal(x.last().hearing,null);}finally{x.hub.dispose();}
});
test('lost channel clears activity and lease expiry removes a stale signal',t=>{
 t.mock.timers.enable({apis:['setTimeout','Date'],now:1000});const x=hubSetup();try{x.publish({...command(),type:'peer_activity',role:'deaf',expiresAt:1500});assert.equal(x.last().deaf.activity,'Signing');t.mock.timers.tick(501);assert.equal(x.last().deaf,null);x.publish({...command('Signing',2),type:'peer_activity',role:'deaf',expiresAt:3000});x.channels.unbind('s','deaf',x.deaf);assert.equal(x.last().deaf,null);}finally{x.hub.dispose();t.mock.timers.reset();}
});


test('explicit text editing starts a new activity scope after each committed typed turn without reviving old capture activity',()=>{const x=hubSetup();try{const ids=[];for(let i=0;i<3;i++){x.hub.beginText('run1','deaf');x.hub.report('run1','deaf','Typing');const event=x.sent.at(-1);assert.match(event.activityId,/^run1-text-/);ids.push(event.activityId);x.publish({...event,type:'peer_activity',role:'deaf',expiresAt:Date.now()+5000});assert.equal(x.last().deaf.activity,'Typing');x.hub.complete('run1','deaf');x.hub.report('run1','deaf','Signing');assert.equal(x.last().deaf,null);}assert.equal(new Set(ids).size,3);}finally{x.hub.dispose();}});
