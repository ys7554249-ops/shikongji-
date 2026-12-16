const test = require('node:test');
const assert = require('node:assert/strict');
const {start} = require('./fixture.cjs');
const cfg = {url:'https://test.invalid/v1',key:'mock-secret',model:'paint',size:'512x512'};
async function setup(t) { const f=await start(); t.after(f.close); f.w.applyImgConfig(cfg); return f; }
function generate(f, response, options={}) {
  return f.w.coreFetchImage(cfg.url,cfg.key,cfg.model,cfg.size,'leaf','',null,null,{fetch:async()=>response,...options});
}
test('image: base64, inline and chat image responses',async t=>{
  const f=await setup(t);
  for(const body of [{data:[{b64_json:'AA=='}]},{data:[{b64_json:'data:image/png;base64,AA=='}]},{choices:[{message:{content:[{type:'image_url',image_url:{url:'data:image/png;base64,AA=='}}]}}]},{candidates:[{content:{parts:[{inlineData:{mimeType:'image/png',data:'AA=='}}]}}]}]) {
    assert.equal(await generate(f,new Response(JSON.stringify(body))),'data:image/png;base64,AA==');
  }
  let endpoint, payload;
  await f.w.coreFetchImage(cfg.url+'/chat/completions',cfg.key,cfg.model,cfg.size,'leaf','',null,null,{fetch:async(u,o)=>{endpoint=u;payload=JSON.parse(o.body);return new Response('{"data":[{"b64_json":"AA=="}]}');}});
  assert.equal(endpoint,cfg.url+'/chat/completions');assert.equal(payload.messages[0].content,'leaf');
});
test('image: explicit errors survive and credentials are redacted',async t=>{
  const f=await setup(t);
  for(const response of [new Response(JSON.stringify({error:{message:'quota exhausted mock-secret Bearer abc'}}),{status:429}),new Response('gateway unavailable mock-secret',{status:502})]) {
    await assert.rejects(generate(f,response),e=>/429|502/.test(e.message)&& !/mock-secret|Bearer abc/.test(e.message));
  }
  await assert.rejects(generate(f,new Response('{"choices":[{"message":{"content":"model does not support images"}}]}')),/model does not support images/);
});
test('image: timeout covers ignored abort and response body',async t=>{
  const f=await setup(t);
  await assert.rejects(generate(f,null,{timeoutMs:5,fetch:()=>new Promise(()=>{})}),/超时/);
  await assert.rejects(generate(f,{text:()=>new Promise(()=>{})},{timeoutMs:5}),/超时/);
});
test('image: NovelAI JSON errors and ZIP directory entries are handled',async t=>{
  const f=await setup(t);
  const call=response=>f.w.coreFetchImage('https://novelai.net',cfg.key,'nai','512x512','leaf','',null,null,{fetch:async()=>response});
  await assert.rejects(call(new Response('{"message":"upstream unavailable mock-secret"}',{status:503})),/upstream unavailable \[已隐藏\]/);
  f.w.JSZip={loadAsync:async()=>({files:{folder:{dir:true,name:'folder/'},image:{dir:false,name:'folder/image.png',async:async()=>'AA=='}}})};
  assert.equal(await call(new Response('mock zip')),'data:image/png;base64,AA==');
});
test('image: floating load failure and server detail visible',async t=>{
  const f=await setup(t);f.w.confirm=()=>true;f.$('#api-float').click();f.$('#api-image').click();
  f.w.network=async()=>new Response('{"error":{"message":"quota exhausted mock-secret"}}',{status:429});
  f.$('#api-test').click();await f.wait(20);
  assert.match(f.$('#api-result').textContent,/quota exhausted \[已隐藏\]/);
  f.w.network=async()=>new Response('{"data":[{"url":"https://test.invalid/broken.png"}]}');
  f.$('#api-test').click();await f.wait(20);f.$('#api-preview').dispatchEvent(new f.w.Event('error'));await f.wait(10);
  assert.match(f.$('#api-result').textContent,/图片加载失败/);assert.equal(f.$('#api-test').disabled,false);
});
test('image: applying config synchronizes mounted settings before save',async t=>{
  const f=await setup(t);f.$('#appView').innerHTML='<input id="imgModelInput" value="old">';
  f.w.applyImgConfig({...cfg,model:'new'});f.w.saveAllEngines();
  assert.equal(f.w.imgSettings.model,'new');assert.equal(JSON.parse(f.w.localStorage.getItem('panda_img_settings')).model,'new');
});
test('image: failed preset persistence rolls back and reports failure only',async t=>{
  const f=await setup(t);const alerts=[];f.w.alert=text=>alerts.push(text);f.w.pandaPrompt=async()=> 'mock preset';
  const original=f.w.Storage.prototype.setItem;
  f.w.Storage.prototype.setItem=function(key,value){if(key==='panda_img_presets')throw new Error('quota');return original.call(this,key,value);};
  const count=f.w.imgPresets.length;
  await f.w.saveImgPreset();
  assert.equal(f.w.imgPresets.length,count);assert.equal(alerts.length,1);assert.match(alerts[0],/保存失败/);
});
