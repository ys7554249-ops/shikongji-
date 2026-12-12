const test = require('node:test');
const assert = require('node:assert/strict');
const { start, role, callback, wait } = require('./fixture.cjs');

async function setup(t) {
  const f = await start();
  t.after(f.close);
  f.api();
  const A = role('A'), B = role('B');
  f.w.sessions = [A, B];
  let cameraRequests = 0;
  const getUserMedia = async options => {
    if (options?.video) cameraRequests++;
    return { getTracks: () => [] };
  };
  Object.defineProperty(f.w.navigator, 'mediaDevices', { value: { getUserMedia } });
  t.after(() => assert.equal(cameraRequests, 0, '语音通话不应请求摄像头'));
  f.enter('A');
  return { ...f, A, B };
}

function checkCall({ w, $ }, active) {
  assert.equal(w.eval('currentMode') === 'call', active, '脚本中的通话模式');
  assert.equal(w.currentMode === 'call', active, '窗口中的通话模式');
  assert.equal(!!$('#callOverlay.active'), active, '通话界面');
  if (active) assert.ok($('#toggleMicBtn'), '缺少麦克风按钮');
}

async function until(ready, message) {
  for (let i = 0; !ready() && i < 100; i++) await wait(10);
  assert.ok(ready(), message);
}

function requestText(f) {
  const { model, messages } = JSON.parse(f.requests.at(-1).body);
  assert.ok(model && Array.isArray(messages), '请求应包含模型和消息数组');
  return JSON.stringify(messages);
}

test('A 发言后立即挂断，迟到的回复不进入 A 历史或 B 的字幕和通话记录', async t => {
  const f = await setup(t);
  const { w, $, A, B } = f;
  w.startCall();
  checkCall(f, true);
  let reply;
  w.network = () => new Promise(resolve => { reply = resolve; });
  $('#callInput').value = '甲的口信';
  const pending = w.sendCallMsg();
  await until(() => reply, '未收到 A 的请求');
  assert.match(requestText(f), /甲的口信/);
  w.endCall();
  checkCall(f, false);
  const saved = JSON.stringify(A.history);
  assert.equal(saved.match(/甲的口信/g)?.length, 1, '短通话也应保存一次发言');
  w.endCall();
  assert.equal(JSON.stringify(A.history), saved, '重复挂断不应再写入记录');
  f.enter('B');
  w.startCall();
  checkCall(f, true);
  reply(callback('甲的迟到回复'));
  await pending;
  await wait(0);
  const fromA = /甲的口信|甲的迟到回复/;
  assert.doesNotMatch($('#captionText').textContent, fromA);
  // 用 B 下一轮的实际请求检查通话上下文，无需读取内部缓存。
  w.network = async () => callback('乙的答复');
  $('#callInput').value = '乙的留言';
  await w.sendCallMsg();
  assert.match(requestText(f), /乙的留言/);
  assert.doesNotMatch(requestText(f), fromA);
  w.endCall();
  assert.match(JSON.stringify(B.history), /乙的留言/);
  assert.doesNotMatch(JSON.stringify(B.history), fromA);
  assert.doesNotMatch(JSON.stringify(A.history), /甲的迟到回复/);
});

test('挂断后才合成好的回复不再播放', async t => {
  const { w, $ } = await setup(t);
  let finishTTS, plays = 0;
  w.localStorage.setItem('panda_tts_settings', JSON.stringify({
    toggle: true, url: 'https://test.invalid/tts', key: 'mock', voice: 'mock',
  }));
  w.coreFetchTTS = () => new Promise(resolve => { finishTTS = resolve; });
  w.Audio = class {
    async play() { plays++; }
    pause() {}
  };
  w.network = async () => callback('听得清楚');
  w.startCall();
  $('#callInput').value = '能听见吗';
  const pending = w.sendCallMsg();
  await until(() => finishTTS, '未发起语音合成');
  w.endCall();
  finishTTS('data:audio/mpeg;base64,SUQz');
  await pending;
  await wait(0);
  assert.equal(plays, 0);
});

for (const accept of [true, false]) {
  test(accept ? '接听来电进入通话' : '拒接来电关闭提示且不进入通话', async t => {
    const f = await setup(t);
    f.w.showIncomingCall();
    assert.ok(f.$('#incomingOverlay.active'));
    if (accept) f.w.acceptCall();
    else f.w.declineCall();
    assert.equal(f.$('#incomingOverlay.active'), null);
    checkCall(f, accept);
    if (accept) f.w.endCall();
  });
}

test('全局返回结束通话并关闭麦克风，识别结束后不再重启', async t => {
  const f = await setup(t);
  const { w } = f;
  let starts = 0, stops = 0;
  w.SpeechRecognition = class {
    start() { starts++; this.onstart?.(); }
    stop() { stops++; this.onend?.(); }
    abort() { this.stop(); }
  };
  w.startCall();
  w.toggleCallMic();
  assert.equal(starts, 1);
  w.handleGlobalBack();
  await wait(350);
  checkCall(f, false);
  assert.ok(stops > 0, '未停止语音识别');
  assert.equal(starts, 1, '挂断后重启了语音识别');
});

test('拒绝收音后不循环请求权限，仍可用键盘通话，短通话保存一次', async t=>{
  const {w,$,A,requests}=await setup(t);
  let starts=0;
  w.SpeechRecognition=class {
    start(){ starts++; this.onerror?.({error:'not-allowed'});this.onend?.(); }
    abort(){}
  };
  w.startCall();assert.equal(starts,0);$('#toggleMicBtn').click();
  assert.equal(starts,1);assert.equal($('#toggleMicBtn').getAttribute('aria-pressed'),'false');
  assert.match($('#captionSpeaker').textContent,/未获授权/);
  $('#callInput').value='文字仍然能用';await w.sendCallMsg();
  assert.equal(requests.length,1);assert.match($('#captionText').textContent,/离线模拟回复/);
  w.endCall();w.endCall();assert.equal(A.history.filter(m=>m.callRecord).length,1);
});

test('收音中止后忽略迟到识别，仅发送一次确认的整句',async t=>{
  const {w,$,requests,enter}=await setup(t);
  let last;
  w.SpeechRecognition=class {start(){ last=this.onresult;this.onstart?.(); } abort(){} };
  const result=(text,final)=>({results:[Object.assign([{transcript:text}],{isFinal:final})]});
  w.startCall();w.toggleCallMic();last(result('你好',false));assert.equal(requests.length,0);
  last(result('你好呀',true));last(result('重复',true));await wait(50);
  assert.equal(requests.length,1);assert.match($('#captionText').textContent,/你好呀/);
  w.toggleCallMic();enter('B');last(result('别写到另一通',true));
  assert.equal(requests.length,1);assert.equal($('#callOverlay.active'),null);
});

test('转到后台中止麦克风，后台才到的回复只显示字幕，不合成、不播放',async t=>{
  const {w,$,d}=await setup(t);
  let hidden=false, stopped=0, voices=0;
  Object.defineProperty(d,'hidden',{configurable:true,get:()=>hidden});
  const background=on=>{hidden=on;d.dispatchEvent(new w.Event('visibilitychange'));};
  w.SpeechRecognition=class {start(){this.onstart?.();} abort(){stopped++;}};
  w.localStorage.setItem('panda_tts_settings',JSON.stringify({toggle:true,url:'https://test.invalid/tts'}));
  w.coreFetchTTS=async()=>{voices++;return 'mock:sound';};
  w.startCall();w.toggleCallMic();background(true);
  assert.equal(stopped,1);assert.equal($('#toggleMicBtn').getAttribute('aria-pressed'),'false');
  background(false);
  const late=Promise.withResolvers();w.network=()=>late.promise;
  $('#callInput').value='我暂时离开一下';const p=w.sendCallMsg();
  background(true);late.resolve(callback('等你回来'));await p;
  assert.equal(voices,0);assert.match($('#captionText').textContent,/等你回来/);
  background(false);w.endCall();
});

test('键盘收展时跟随可见高度，挂断后解绑',async t=>{
  const {w,$}=await setup(t);
  const vv=new w.EventTarget();Object.assign(vv,{offsetTop:0,height:815});
  Object.defineProperty(w,'visualViewport',{value:vv,configurable:true});
  w.startCall();vv.height=364;vv.dispatchEvent(new w.Event('resize'));
  assert.equal($('#callOverlay').style.height,'364px');assert.ok($('#callOverlay.sk-short'));
  vv.height=815;vv.dispatchEvent(new w.Event('resize'));assert.equal($('#callOverlay.sk-short'),null);
  w.endCall();vv.height=420;vv.dispatchEvent(new w.Event('resize'));
  assert.notEqual($('#callOverlay').style.height,'420px');
});
