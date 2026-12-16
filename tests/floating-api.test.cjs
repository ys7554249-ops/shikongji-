const test = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./fixture.cjs');
async function setup(t) {
  const f = await start(); t.after(f.close); f.api();
  f.$('#api-float').click();
  return f;
}
const change = (f, id, value) => { f.$(id).value = value; f.$(id).dispatchEvent(new f.w.Event('change')); };
for (const engine of ['chat', 'image']) test('floating: '+engine+' preset selection follows config across refresh and manual edits', async t => {
  const f = await setup(t);
  const base = {name:'A',url:'https://test.invalid/v1',key:'test-key',model:'one'};
  const presets = [base, {...base,name:'B',model:'two'}];
  if (engine === 'chat') {
    f.w.apiPresets = presets; f.w.eval('apiPresets = window.apiPresets');
  } else f.w.imgPresets = presets;
  f.$('#api-'+engine).click();
  for (const index of ['0','1','0']) {
    change(f,'#api-preset',index);
    assert.equal(f.$('#api-preset').value,index);
    f.$('#api-close').click();f.$('#api-float').click();
    assert.equal(f.$('#api-preset').value,index);
    f.$('#api-'+(engine === 'chat' ? 'image' : 'chat')).click();f.$('#api-'+engine).click();
    assert.equal(f.$('#api-preset').value,index);
  }
  f.$('#api-model').value='custom';f.$('#api-apply').click();
  assert.equal(f.$('#api-preset').value,'');
  f.$('#api-close').click();f.$('#api-float').click();assert.equal(f.$('#api-preset').value,'');
  f.$('#api-model').value='one';f.$('#api-apply').click();assert.equal(f.$('#api-preset').value,'0');
});
test('floating: chat preset matching normalizes legacy defaults, numeric strings and zero temperature',async t=>{
  const f=await setup(t);
  const base={url:'https://test.invalid/v1',key:'test-key',model:'one'};
  f.w.apiPresets=[{...base,name:'legacy'},{...base,name:'zero',limit:'123',temp:'0',stream:false}];
  f.w.eval('apiPresets = window.apiPresets');
  f.w.applyApiConfig({...base,limit:500,temp:1,stream:true});assert.equal(f.$('#api-preset').value,'0');
  f.w.applyApiConfig(base);assert.equal(f.$('#api-preset').value,'0');
  f.w.applyApiConfig({...base,limit:123,temp:0,stream:false});assert.equal(f.$('#api-preset').value,'1');
  f.w.applyApiConfig({...base,limit:123,temp:0,stream:true});assert.equal(f.$('#api-preset').value,'');
  f.w.applyApiConfig({...base,key:'different'});assert.equal(f.$('#api-preset').value,'');
});
test('floating: persistent entry, focus, drafts and scroll survive applying config', async t => {
  const f = await setup(t);
  f.$('#appView').innerHTML = '<textarea id="draft">keep</textarea>';
  f.$('#appView').scrollTop = 42;
  f.$('#api-model').value = 'new-model'; f.$('#api-apply').click();
  assert.equal(f.w.eval('apiSettings.model'), 'new-model');
  assert.equal(f.w.apiSettings.model, 'new-model');
  assert.equal(JSON.parse(f.w.localStorage.getItem('panda_api_settings')).model, 'new-model');
  assert.equal(f.$('#draft').value, 'keep'); assert.equal(f.$('#appView').scrollTop, 42);
  f.$('#api-panel').dispatchEvent(new f.w.KeyboardEvent('keydown', {key:'Escape'}));
  assert.equal(f.$('#api-panel').hidden, true);
  assert.equal(f.$('#api-float').parentElement, f.d.body);
});
test('floating: chat and image presets preserve zero temperature and extra image fields', async t => {
  const f = await setup(t);
  f.w.apiPresets = [{name:'A',url:'https://test.invalid/v1',key:'secret',model:'a',temp:0}];
  f.w.eval('apiPresets = window.apiPresets');
  f.$('#api-chat').click(); change(f, '#api-preset', '0');
  assert.equal(f.w.apiSettings.temp, 0);
  f.w.imgPresets = [{name:'I',url:'https://test.invalid/v1',key:'image-secret',model:'i',toggle:true,size:'1536x1024',extra:123}];
  f.$('#api-image').click(); change(f, '#api-preset', '0');
  assert.equal(f.w.imgSettings.extra,123); assert.equal(f.w.imgSettings.name,undefined);
  assert.match(f.$('#api-current').textContent,/已启用/);
  assert.ok(!f.$('#api-panel').innerHTML.includes('image-secret'));
});
test('floating: model list bypasses wrappers and selected model applies explicitly', async t => {
  const f = await setup(t);
  f.w.fetch = () => {throw Error('business wrapper called')};
  f.w.network = async () => new Response(JSON.stringify({data:[{id:'one'},{id:'one'}, {id:'two'}]}));
  f.$('#api-models').click(); await f.wait(20);
  assert.equal(f.$('#api-options').options.length,3);
  change(f,'#api-options','two'); f.$('#api-apply').click();
  assert.equal(f.w.apiSettings.model,'two');
  assert.match(f.requests.at(-1).u,/\/v1\/models$/);
});
test('floating: short chat test uses snapshot, redacts key and leaves history untouched', async t => {
  const f = await setup(t); const before = f.w.localStorage.getItem('panda_contacts');
  f.w.network = async () => f.callback('5 offline-simulation');
  f.$('#api-test').click(); await f.wait(20);
  const payload = JSON.parse(f.requests.at(-1).body);
  assert.equal(payload.messages.length,1); assert.equal(payload.stream,false); assert.equal(payload.max_tokens,128);
  assert.match(f.$('#api-result').textContent,/5 \[已隐藏\]/);
  assert.equal(f.w.localStorage.getItem('panda_contacts'),before);
});
for (const action of ['cancel','close','config','timeout']) test('floating: late results isolated after '+action, async t => {
  const f = await setup(t); let resolve;
  f.w.network = () => new Promise(r => resolve=r);
  if(action==='timeout') { const timer=f.w.setTimeout; f.w.setTimeout=(fn,ms,...args)=>timer(fn,ms===30000?5:ms,...args); }
  f.$('#api-test').click(); const request=f.requests.at(-1);
  if(action==='cancel')f.$('#api-cancel').click();
  if(action==='close')f.$('#api-close').click();
  if(action==='config'){f.$('#api-model').value='other';f.$('#api-apply').click();}
  await f.wait(15);
  assert.equal(request.signal.aborted,true);
  resolve(f.callback('LATE')); await f.wait(20);
  assert.ok(!f.$('#api-result').textContent.includes('LATE'));
  assert.equal(f.$('#api-test').disabled,false);
});
test('floating: image cost confirmation, core transport and cancellation', async t => {
  const f = await setup(t);
  f.w.imgSettings={url:'https://test.invalid/v1',key:'image',model:'paint',size:'1024x1024'};
  f.$('#api-image').click(); const count=f.requests.length;
  f.$('#api-test').click(); assert.equal(f.requests.length,count);
  f.w.confirm=()=>true;
  f.w.network=async()=>new Response(JSON.stringify({data:[{b64_json:'AA=='}]}));
  f.$('#api-test').click(); await f.wait(20);
  assert.equal(f.$('#api-preview').hidden,false);
  assert.match(f.requests.at(-1).u,/images\/generations$/);
  assert.equal(JSON.parse(f.requests.at(-1).body).model,'paint');
  f.$('#api-preview').dispatchEvent(new f.w.Event('load')); await f.wait(10);
  f.w.network=()=>new Promise(()=>{});
  f.$('#api-test').click(); f.$('#api-cancel').click();
  assert.equal(f.requests.at(-1).signal.aborted,true);
});
for(const response of ['http','empty','bad']) test('floating: handles '+response+' model response',async t=>{
  const f=await setup(t);
  f.w.network=async()=>response==='http'?new Response('',{status:401}):new Response(response==='empty'?'[]':'{}');
  f.$('#api-models').click(); await f.wait(20);
  assert.match(f.$('#api-result').textContent,response==='http'?/HTTP 401/:response==='empty'?/列表为空/:/响应格式/);
  assert.equal(f.$('#api-models').disabled,false);
});
test('floating: missing config and empty model produce no requests',async t=>{
  const f=await setup(t); const count=f.requests.length;
  f.w.eval('apiSettings.url = ""'); f.$('#api-test').click();
  assert.equal(f.requests.length,count); assert.match(f.$('#api-result').textContent,/有效/);
  f.$('#api-model').value=' ';f.$('#api-apply').click(); assert.match(f.$('#api-result').textContent,/请输入/);
});
test('floating: canceled NovelAI request never retries via proxy', async t=>{
  const f=await setup(t); const controller=new f.w.AbortController(); let calls=0;
  await assert.rejects(f.w.coreFetchImage('https://novelai.net','k','m','512x512','p','',null,null,{signal:controller.signal,fetch:async()=>{calls++;controller.abort();throw Error('cancel')}}));
  assert.equal(calls,1);
});
test('floating: tab switch isolates pending model list',async t=>{
  const f=await setup(t);let resolve;
  f.w.network=()=>new Promise(r=>resolve=r);
  f.$('#api-models').click();const signal=f.requests.at(-1).signal;
  f.$('#api-image').click();resolve(new Response('[{"id":"late-model"}]'));await f.wait(20);
  assert.equal(signal.aborted,true);assert.equal(f.$('#api-options').options.length,1);
});
test('floating: settings updates appear on reopening and focus cycles inside panel',async t=>{
  const f=await setup(t);
  f.$('#api-close').click();f.w.applyApiConfig({url:'https://test.invalid',model:'fresh'});
  f.$('#api-float').click();assert.equal(f.$('#api-model').value,'fresh');
  f.$('#api-close').focus();f.$('#api-close').dispatchEvent(new f.w.KeyboardEvent('keydown',{key:'Tab',shiftKey:true,bubbles:true,cancelable:true}));
  assert.equal(f.d.activeElement.id,'api-test');
  f.$('#api-test').dispatchEvent(new f.w.KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true}));
  assert.equal(f.d.activeElement.id,'api-close');
});
test('floating: image timeout aborts and discards late preview',async t=>{
  const f=await setup(t);let resolve;
  f.w.imgSettings={url:'https://test.invalid/v1',model:'paint'};f.$('#api-image').click();f.w.confirm=()=>true;
  const timer=f.w.setTimeout;f.w.setTimeout=(fn,ms,...args)=>timer(fn,ms===120000?5:ms,...args);
  f.w.network=()=>new Promise(r=>resolve=r);f.$('#api-test').click();const signal=f.requests.at(-1).signal;
  await f.wait(15);resolve(new Response('{"data":[{"b64_json":"AA=="}]}'));await f.wait(20);
  assert.equal(signal.aborted,true);assert.equal(f.$('#api-preview').hidden,true);assert.match(f.$('#api-result').textContent,/超时/);
});
test('floating: drag clamps bounds, saves position and suppresses click',async t=>{
  const f=await setup(t);f.$('#api-close').click();const ball=f.$('#api-float');
  ball.onpointerdown({button:0,pointerId:1,clientX:10,clientY:10});
  ball.onpointermove({pointerId:1,clientX:-3000,clientY:-3000});ball.onpointerup();ball.click();
  assert.equal(f.$('#api-panel').hidden,true);
  const p=JSON.parse(f.w.localStorage.getItem('panda_api_float_position'));assert.equal(p.x,12);assert.equal(p.y,12);
  ball.onpointerdown({button:0,pointerId:2,clientX:20,clientY:20});ball.onpointerup();ball.click();
  assert.equal(f.$('#api-panel').hidden,false);
});

test('floating: visible input bars constrain default and dragged positions across page changes',async t=>{
  const f=await setup(t), ball=f.$('#api-float');
  f.$('#api-close').click();
  for(const className of ['novel-input-bar','input-bar']) {
    f.$('#appView').innerHTML=`<div class="${className}"></div>`;
    const bar=f.$('.'+className);
    bar.getBoundingClientRect=()=>({width:390,height:80,top:300,bottom:380});
    await f.wait(40);
    assert.ok(parseFloat(ball.style.top)+52<=288);
    ball.onpointerdown({button:0,pointerId:1,clientX:20,clientY:20});
    ball.onpointermove({pointerId:1,clientX:300,clientY:3000});ball.onpointerup();
    assert.equal(JSON.parse(f.w.localStorage.getItem('panda_api_float_position')).y,236);
    bar.getBoundingClientRect=()=>({width:390,height:180,top:200,bottom:380});
    bar.style.height='180px';await f.wait(40);
    assert.equal(parseFloat(ball.style.top),136);
  }
});
