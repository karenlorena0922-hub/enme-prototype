import { test,expect,type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';

async function invite(page:Page){
  await page.setViewportSize({width:1440,height:900});await page.goto('/?lab=testing');
  await page.getByRole('button',{name:'Start Scenario',exact:true}).click();
  await page.getByRole('button',{name:'Open Sign Language setup'}).click();await page.getByRole('button',{name:'Another person',exact:true}).click();
  const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/sessions'&&r.request().method()==='POST');
  await page.getByRole('button',{name:'Create QR code',exact:true}).click();const created=await(await response).json();
  await expect(page.locator('.display-qr__code')).toBeVisible();
  return {created,url:await page.locator('#invite-link').inputValue(),runId:await page.locator('.testing-lab').getAttribute('data-test-run')};
}
async function evidence(page:Page){return JSON.parse(await page.locator('#lab-scenario-evidence').textContent()||'[]');}
async function nativeScreens(page:Page,state:string){
  for(const [role,selector]of [['signing','.lab-device-column:not(.lab-device-column--speaking)'],['speaking','.lab-device-column--speaking']]){
    const style=await page.addStyleTag({content:`.lab-device-status{visibility:hidden!important}${selector} .lab-device{transform:none!important;position:fixed!important;top:0!important;left:0!important;z-index:9999!important}.lab-device__screen{border-radius:0!important}`});
    const screen=page.locator(selector+' .connection-screen');
    for(const img of await screen.locator('img').all())expect(await img.evaluate((i:HTMLImageElement)=>i.complete&&i.naturalWidth>0)).toBe(true);
    const size=await screen.evaluate(el=>({width:el.clientWidth,height:el.clientHeight,scrollWidth:el.scrollWidth,scrollHeight:el.scrollHeight}));
    const overflow=await screen.evaluate(el=>{const root=el.getBoundingClientRect();return Array.from(el.querySelectorAll('*')).map(n=>({name:n.className,right:n.getBoundingClientRect().right-root.left})).filter(n=>n.right>440);});
    expect(size.scrollWidth,JSON.stringify({size,overflow})).toBeLessThanOrEqual(size.width);expect(size.scrollHeight,JSON.stringify(size)).toBeLessThanOrEqual(size.height);
    await screen.screenshot({path:`evidence/${state}-${role}-react.png`});await style.evaluate(el=>el.remove());
  }
}

test('Connection: real readiness gates synchronized screens, timing, original assets and Scenario 01 completion',async({page,browser})=>{
  const held:Array<()=>void>=[];let release=false,grants=0;const ready:any[]=[];
  await page.routeWebSocket('**/api/sessions/connect?*',ws=>{const server=ws.connectToServer();server.onMessage(raw=>{
    let e:any;try{e=JSON.parse(String(raw));}catch{}
    if(e?.type==='ready')ready.push({role:e.role,peerConnected:e.peerConnected,sessionId:e.sessionId});
    if(e?.type==='ready'&&e.role==='hearing'&&!release)held.push(()=>ws.send(raw));else ws.send(raw);
  });});
  page.on('request',r=>{if(new URL(r.url()).pathname==='/api/sessions/hybrid/activate')grants++;});
  await page.addInitScript(()=>{if(navigator.mediaDevices)Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:()=>{throw Error('Media forbidden in Scenario 01');}});});
  const a=await invite(page),phone=await browser.newContext();
  try{
    const p=await phone.newPage();const localInvite=new URL(a.url);localInvite.host=new URL(page.url()).host;await p.goto(localInvite.href); // Local browser redemption; LAN/physical scanning is separate evidence.
await expect(p.getByRole('heading',{name:'Invitation validated'})).toBeVisible();
    const brand=page.getByRole('region',{name:'Speaking brand transition'});await expect(brand).toBeVisible();
    expect(await page.locator('.connection-screen').count()).toBe(0);
    await brand.evaluate(el=>{for(const animation of el.getAnimations({subtree:true}))animation.finish();});
    await expect(page.locator('.connection-screen[data-connection-phase="connecting"]')).toHaveCount(2);
    await expect.poll(()=>held.length).toBe(1);
    await page.waitForTimeout(1300);await expect(page.getByRole('heading',{name:'Connected',exact:true})).toHaveCount(0);
    expect(await evidence(page)).toHaveLength(0);await expect(page.locator('.lab-timer')).toHaveAttribute('aria-label','Task timer, running');
    await page.screenshot({path:'evidence/connecting-both-in-hub.png',fullPage:true});await nativeScreens(page,'connecting');
    release=true;held.forEach(send=>send());
    await expect(page.getByRole('heading',{name:'Connected',exact:true})).toHaveCount(2);
    await expect(page.locator('.lab-connection-status')).toHaveText('Connected');await expect(page.locator('.lab-device-status')).toHaveText(['Connected','Connected']);
    await expect(page.locator('.lab-timer')).toHaveAttribute('aria-label','Task timer, stopped');
    await expect(page.locator('#lab-start-hint')).toHaveText('Scenario 01 complete · connection confirmed.');
    await expect.poll(async()=> (await evidence(page)).length).toBe(1);
    const result=(await evidence(page))[0],elapsed=await page.locator('.lab-timer').getAttribute('data-elapsed-ms');
    expect(result.runId).toBe(a.runId);expect(result.sessionId).toBe(a.created.sessionId);expect(result.outcome).toBe('completed');expect(result.participantId).toBe('P01');
    expect(result.connection.channelsReady).toBe(true);expect(result.connection.connectingPresentationMs).toBeGreaterThanOrEqual(1090);expect(result.connection.serviceMs).toBeGreaterThan(0);expect(result.connection.artificialWaitMs).toBeGreaterThanOrEqual(0);
    expect(JSON.stringify(result)).not.toMatch(/Token|inviteUrl|Assistance|comments/);
    await expect(page.locator('.check-step-2')).toHaveCount(2);await nativeScreens(page,'connected');await page.screenshot({path:'evidence/connected-both-in-hub.png',fullPage:true});
    await page.waitForTimeout(1200);expect(await page.locator('.lab-timer').getAttribute('data-elapsed-ms')).toBe(elapsed);expect(grants).toBe(1);
    await page.getByRole('button',{name:'Back to Speaking brand'}).click();
    const replay=page.getByRole('region',{name:'Speaking brand transition'});await expect(replay).toBeVisible();
    await replay.evaluate(el=>{for(const animation of el.getAnimations({subtree:true}))animation.finish();});
    await expect(page.getByRole('heading',{name:'Connected',exact:true})).toHaveCount(2);
    expect(grants).toBe(1);expect(await evidence(page)).toHaveLength(1);expect(await page.locator('.lab-timer').getAttribute('data-elapsed-ms')).toBe(elapsed);
    expect(ready.some(e=>e.role==='hearing'&&e.peerConnected&&e.sessionId===a.created.sessionId)).toBe(true);
    const motion=await page.locator('.connection-screen__dots').count();expect(motion).toBe(0);
    await page.locator('.lab-device-column--speaking h1').focus();await page.keyboard.press('Shift+Tab');await expect(page.getByRole('button',{name:'Back to Speaking brand'})).toBeFocused();
    const responsive=[];
    for(const [width,height]of [[1920,1080],[1440,900],[1366,768]]){
      await page.setViewportSize({width,height});
      await expect.poll(async()=>await page.locator('.lab-device__screen').first().evaluate(el=>el.clientWidth)).toBe(440);
      await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollHeight>innerHeight)).toBe(false);
      const geometry=await page.locator('.lab-device__screen').evaluateAll(nodes=>nodes.map(el=>{const r=el.getBoundingClientRect();return {logicalWidth:el.clientWidth,logicalHeight:el.clientHeight,width:r.width,height:r.height,scale:r.width/440};}));
      for(const device of geometry){expect(device.logicalHeight).toBe(956);expect(device.width/device.height).toBeCloseTo(440/956,4);}
      const verticalScroll=await page.evaluate(()=>document.documentElement.scrollHeight>innerHeight);
      responsive.push({viewport:{width,height},devices:geometry,verticalScroll});await page.screenshot({path:`evidence/connected-${width}x${height}.png`,fullPage:true});
    }
    writeFileSync('evidence/scenario01-completion-proof.json',JSON.stringify({physicalDevice:false,actualWorkerEvents:ready,heldReadinessPreventedCompletion:true,singleActivation:grants===1,timerStopped:true,result,responsive},null,2));
    await page.getByRole('button',{name:'Back to QR invitation'}).click();await expect(page.locator('.display-qr')).toBeVisible();
    expect(grants).toBe(1);await page.getByRole('button',{name:'Back',exact:true}).click();
  }finally{await phone.close();}
});

test('Connection: reduced motion, cancellation and stale readiness never complete a replacement run',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  const held:Array<()=>void>=[];
  await page.routeWebSocket('**/api/sessions/connect?*',ws=>{const server=ws.connectToServer();server.onMessage(raw=>{let e:any;try{e=JSON.parse(String(raw));}catch{}if(e?.type==='ready'&&e.role==='hearing')held.push(()=>{try{ws.send(raw);}catch{}});else ws.send(raw);});});
  const a=await invite(page);await page.request.post('/api/sessions/redeem',{data:{inviteToken:a.created.inviteToken,hybrid:true}});
  await expect(page.locator('.connection-screen')).toHaveCount(2);
  for(const el of await page.locator('.connection-screen__content,.connection-screen__dots img').all())expect(await el.evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
  await page.waitForTimeout(1300);expect(await evidence(page)).toHaveLength(0);
  await page.locator('.lab-device-column--speaking').getByRole('button',{name:'Cancel',exact:true}).click();
  await expect(page.getByRole('region',{name:'Signing Participant Home'})).toBeVisible();await expect(page.locator('.lab-timer')).toHaveAttribute('aria-label','Task timer, stopped');
  expect((await evidence(page))[0].outcome).toBe('cancelled');
  await page.getByRole('button',{name:'Start Scenario',exact:true}).click();expect(await page.locator('.testing-lab').getAttribute('data-test-run')).not.toBe(a.runId);
  held.forEach(send=>send());await page.waitForTimeout(300);await expect(page.getByRole('heading',{name:'Connected',exact:true})).toHaveCount(0);
  await expect(page.locator('.lab-device-column--speaking .lab-device__logo')).toBeVisible();
  expect((await evidence(page)).filter((r:any)=>r.outcome==='completed')).toHaveLength(0);
  await expect.poll(()=>page.evaluate(()=>performance.getEntriesByName('enme.invitation.cleanup').some(e=>(e as PerformanceMeasure).detail.outcome==='ended'))).toBe(true);
});

test('Connection: interruption withdraws both success screens, reconnect preserves the grant and completed task',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});let grants=0,readyCount=0,release=false;const held:Array<()=>void>=[];let disconnect:()=>void=()=>{};
  await page.addInitScript(()=>{const Native=window.WebSocket;(window as any).__scenarioSockets=[];window.WebSocket=class extends Native{constructor(url:string|URL,protocols?:string|string[]){super(url,protocols);(window as any).__scenarioSockets.push(this);}};});
  page.on('request',r=>{if(new URL(r.url()).pathname==='/api/sessions/hybrid/activate')grants++;});
  await page.routeWebSocket('**/api/sessions/connect?*',ws=>{const server=ws.connectToServer();server.onMessage(raw=>{let e:any;try{e=JSON.parse(String(raw));}catch{}
    if(e?.type==='ready'&&e.role==='hearing'){readyCount++;if(readyCount===1)disconnect=()=>{server.close({code:1001,reason:'Transport interruption test'});ws.close({code:1001,reason:'Transport interruption test'});};}
    if(e?.type==='ready'&&e.role==='hearing'&&readyCount>1&&!release)held.push(()=>ws.send(raw));else ws.send(raw);
  });});
  const a=await invite(page);await page.request.post('/api/sessions/redeem',{data:{inviteToken:a.created.inviteToken,hybrid:true}});
  await expect(page.getByRole('heading',{name:'Connected',exact:true})).toHaveCount(2);
  const stopped=await page.locator('.lab-timer').getAttribute('data-elapsed-ms');
  disconnect();
  await expect(page.locator('.connection-screen[data-connection-phase="connecting"]')).toHaveCount(2);await expect(page.locator('.lab-connection-status')).toHaveText('Reconnecting');
  await expect.poll(()=>held.length,{message:`Hearing reconnect should return ready; seen ${readyCount}`}).toBe(1);await page.waitForTimeout(1300);await expect(page.getByRole('heading',{name:'Connected',exact:true})).toHaveCount(0);
  release=true;held.forEach(send=>send());await expect(page.getByRole('heading',{name:'Connected',exact:true})).toHaveCount(2);
  expect(grants).toBe(1);expect(await evidence(page)).toHaveLength(1);expect(await page.locator('.lab-timer').getAttribute('data-elapsed-ms')).toBe(stopped);
  await page.evaluate(()=>{const s=(window as any).__scenarioSockets.find((s:WebSocket)=>new URL(s.url).pathname==='/api/sessions/connect');s.send(JSON.stringify({type:'end'}));});
  await expect(page.getByRole('heading',{name:'Session ended',exact:true})).toHaveCount(2);await expect(page.locator('.lab-connection-status')).toHaveText('Session ended');
  expect(await evidence(page)).toHaveLength(1);
});
