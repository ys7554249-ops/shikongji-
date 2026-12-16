const test = require('node:test');
const assert = require('node:assert/strict');
const {start, role, msg, wait, callback} = require('./fixture.cjs');

const range = (n, mode = 'chat', first = 1) =>
  Array.from({length:n}, (_, i) => msg(`记录${i+first}号`, mode));
const texts = s => Array.from(s.history, m => m.content);
async function prepare(t, rows) {
  const f = await start();
  t.after(() => { f.close(); assert.deepEqual(f.errors, []); });
  const a = role('A', rows, '手写约定');
  const b = role('B', [msg('B的记录')]);
  f.w.sessions = [a, b];
  f.enter('A');
  return {...f, a, b};
}
function delayNext(w) {
  const {promise,resolve} = Promise.withResolvers();
  w.network = () => promise;
  return text => resolve(callback(text));
}

test('自动摘要保留并发消息和手写记忆，进度与原文可重开，第二批不跳号', async t => {
  const {w, a, api, requests, db, $} = await prepare(t, range(61));
  api(50);
  const finish = delayNext(w);
  const p = w.autoCompressMemory('A');
  w.pushMsg(msg('记录62号', 'novel'));
  assert.equal(requests.length,1);
  assert.match(requests[0].body, /记录41号/);
  assert.doesNotMatch(requests[0].body, /记录42号/);
  finish('第一批摘要'); await p;
  assert.equal(a.memory,'手写约定');
  assert.equal(a.autoMemory, '第一批摘要');
  assert.deepEqual(texts(a), range(62).map(m=>m.content));
  w.doSummary();
  assert.equal($('#autoMemoryText').textContent, '第一批摘要');
  await wait(750);
  const later=await start(db);
  t.after(later.close);
  const saved=later.w.sessions.find(s=>s.id==='A');
  assert.equal(saved.autoMemory, '第一批摘要');
  assert.equal(saved.history.length,62);
  assert.equal(saved.memoryThrough, saved.history[40].logId);
  await later.w.autoCompressMemory('A');
  assert.equal(later.requests.length,0);
  saved.history.push(...range(40, 'chat',63));
  await later.w.autoCompressMemory('A');
  const body=later.requests.at(-1).body;
  assert.match(body,/第一批摘要/);
  assert.match(body,/记录42号/);
  assert.match(body,/线下 玩家: 记录62号/);
  assert.doesNotMatch(body,/记录41号/);
});

test('线下历史保留引号高亮和无气泡正文，仅玩家显示头像', async t => {
  const {w, $, all} = await prepare(t, [
    msg('他说：“等我。”\nShe said, "Stay here."\n[旁白: 他轻轻点头。', 'novel', 'other'),
    msg('我回答：\'好的。\'', 'novel', 'me'),
  ]);
  w.enterNovelMode();
  assert.equal(all('#novelBox .novel-entry > .novel-prose').length, 2);
  assert.equal($('#novelBox .novel-entry:not(.me) img'), null);
  assert.equal(all('#novelBox .me .novel-player-avatar').length, 1);
  assert.equal($('#novelBox .novel-msg-name, #novelBox .msg-bubble, #novelBox .ts-me-bubble, #novelBox .ts-other-bubble'), null);
  for (const prose of all('#novelBox .novel-prose')) {
    const style = w.getComputedStyle(prose);
    assert.equal(style.textAlign, 'left');
    assert.equal(style.width, '100%');
    assert.notEqual(style.maxWidth, '75%');
  }
  assert.match($('#novelBox .novel-prose').textContent, /“等我。”/);
  assert.match($('#novelBox .novel-prose').textContent, /"Stay here\."/);
  assert.match(all('#novelBox .novel-dialogue').map(el => el.textContent).join(' '), /“等我。”/);
  assert.match(all('#novelBox .novel-dialogue').map(el => el.textContent).join(' '), /"Stay here\."/);
  assert.match(all('#novelBox .novel-dialogue').map(el => el.textContent).join(' '), /'好的。'/);
  assert.equal($('#novelBox .novel-para.narr').textContent, '他轻轻点头。');
  assert.equal($('#novelBox .novel-para.narr').classList.contains('narr'), true);
});

test('线下流式预览使用无头像姓名气泡的正文DOM并处理引号高亮', async t => {
  const {w, $, a, api, wait} = await prepare(t, [msg('开场', 'novel', 'me')]);
  api();
  let release;
  w.network = async () => new Response(new ReadableStream({
    start(controller) {
      release = () => controller.close();
      controller.enqueue(new TextEncoder().encode('data: ' + JSON.stringify({choices: [{delta: {content: '叙述中有"对白"'}}]}) + '\n\n'));
    },
  }), {headers: {'content-type': 'text/event-stream'}});
  w.enterNovelMode();
  const place = $('.sk-place').textContent;
  const pending = w.triggerCharReply();
  let preview;
  for (let i = 0; i < 50 && !preview; i++) {
    await wait(10);
    preview = $('.novel-stream-row');
  }
  assert.ok(preview, '流式预览应挂载到剧场');
  assert.equal($('.sk-place').textContent, place);
  assert.equal($('.sk-scene-info strong').textContent, '对方正在输入...');
  assert.equal(preview.querySelector('.novel-prose').textContent, '叙述中有"对白"');
  assert.equal(preview.querySelectorAll('.novel-dialogue').length, 1);
  assert.equal(preview.querySelectorAll('.msg-ava,.novel-msg-name,.msg-bubble,.ts-me-bubble,.ts-other-bubble').length, 0);
  release();
  await pending;
  assert.equal($('.sk-place').textContent, place);
  assert.equal($('.sk-scene-info strong').textContent, a.name);
  assert.equal($('.novel-stream-row'), null);
  assert.equal(a.history.at(-1).content, '叙述中有"对白"');
});

test('正文菜单支持长按和右键，CG点击只打开大图，气泡装饰仅用于线上', async t => {
  const {w, $, all, a, wait} = await prepare(t, [
    msg('线上文本', 'chat', 'other'), msg('线下文本', 'novel', 'other'),
    {...msg('https://test.invalid/cg.png', 'novel', 'other'), type: 'img'},
  ]);
  w.themeSettings.bubbleOtherDecos = [{type: 'emoji', char: '*', size: 24}];
  w.antiGreenEngine();
  await new Promise(resolve => w.requestAnimationFrame(resolve));
  w.applyBubbleDecos();
  assert.ok($('#chatBox .msg-bubble.ts-other-bubble .ts-bubble-deco'));
  assert.equal(all('#chatBox .msg-ava').length, 1);
  w.enterNovelMode();
  w.antiGreenEngine();
  await new Promise(resolve => w.requestAnimationFrame(resolve));
  w.applyBubbleDecos();
  assert.equal($('#novelBox .ts-bubble-deco, #novelBox .ts-other-bubble'), null);
  const prose = $('#novelBox .novel-prose');
  prose.dispatchEvent(new w.MouseEvent('pointerdown', {bubbles: true, button: 0}));
  await wait(600);
  assert.ok($('#msgMenu.active'));
  $('#msgMenu').classList.remove('active');
  prose.dispatchEvent(new w.MouseEvent('contextmenu', {bubbles: true, cancelable: true}));
  assert.ok($('#msgMenu.active'));
  $('#msgMenu').classList.remove('active');
  $('#novelBox .novel-cg-img').click();
  assert.ok($('#pgGlobalGallery.active'));
  assert.equal($('#pgMainImg').src, 'https://test.invalid/cg.png');
  assert.equal($('#msgMenu.active'), null);
  a.novelBg = 'https://test.invalid/wallpaper.png';
  w.enterNovelMode();
  assert.match($('.novel-container').style.backgroundImage, /wallpaper\.png/);
});

test('空白、接口出错、截断、旧请求中的原文被删都不覆盖，可重试', async t => {
  const {w,a,api}=await prepare(t,range(31));
  a.autoMemory='旧摘要'; a.isCompressing=true;api(20);
  for (const response of [callback('  '),Response.json({error:{message:'离线'}}),
    Response.json({choices:[{finish_reason:'length',message:{content:'不完整'}}]})]) {
    w.network=async()=>response;
    await w.autoCompressMemory('A');
    assert.equal(a.memoryThrough,undefined);
    assert.equal(a.autoMemory,'旧摘要');
    assert.equal(a.history.length,31);
    assert.equal(a.memory,'手写约定');
  }
  const finish=delayNext(w);
  const p=w.autoCompressMemory('A');
  a.history.shift();
  finish('过期摘要');await p;
  assert.equal(a.autoMemory,'旧摘要');
  a.history.push(msg('新消息'));
  w.network=async()=>callback('有效摘要');
  await w.autoCompressMemory('A');
  assert.equal(a.autoMemory,'有效摘要');
  assert.equal(a.history.length,31);
});

test('自动摘要期间重载不会保存锁，旧存档中的锁也不阻塞新摘要', async t => {
  const {w,a,b,db,api}=await prepare(t,range(30));
  api(20); b.isCompressing=true;
  delayNext(w); w.pushMsg(msg('第31条'));
  await wait(750);
  assert.equal(a.isCompressing,undefined);
  const q=await start(db); t.after(q.close);
  for (const s of q.w.sessions) assert.equal(s.isCompressing,undefined);
  await q.w.autoCompressMemory('A');
  assert.equal(q.requests.length,1);
  assert.equal(q.w.sessions.find(s=>s.id==='A').history.length,31);
});

test('提炼与手动编辑同时进行，保存后编辑和结果均保留', async t => {
  const {w,$,api,a}=await prepare(t,range(2));api();
  w.doSummary(); const finish=delayNext(w);
  const p=w.triggerManualSummary();
  $('#memoryPanelText').value='正在编辑';
  finish('新提炼'); await p;
  assert.match($('#memoryPanelText').value,/正在编辑[\s\S]*新提炼/);
  assert.match(a.memory,/手写约定[\s\S]*新提炼/);
  w.saveMemoryPanel();
  assert.match(a.memory,/正在编辑[\s\S]*新提炼/);
  w.openEditChar();assert.equal($('#charMemory').value,a.memory);
  $('#charMemory').value='资料页修改'; w.saveCharSettings();
  assert.equal(a.memory,'资料页修改');
});

for (const mode of ['chat','novel']) {
  test(`${mode} 31条触发自动提炼，删除第13条且保留第24条`, async t=>{
    const {w,$,api,a}=await prepare(t,range(30,mode)); api(20);
    if (mode==='novel') w.enterNovelMode();
    w.network=async()=>callback('已总结');
    w.pushMsg(msg('记录31号',mode));
    await wait(75);
    assert.equal(a.autoMemory,'已总结');
    const row=$('.msg-row[data-index="12"]');
    assert.match(row.textContent,/记录13号/);
    row.querySelector(mode==='novel' ? '.novel-prose' : '.msg-bubble').click();
    if (mode==='chat') await w.menuAction('delete');
    else {
      $('#msgMenu button[onclick*="toggleBatchDeleteMode"]').click();
      row.click(); await w.confirmBatchDelete();
    }
    assert.equal(a.history.length,30);
    assert.ok(!texts(a).includes('记录13号'));
    assert.ok(texts(a).includes('记录24号'));
  });
  test(`${mode} 翻页和重绘保留勾选，确认期间索引改变也只删除原目标`,async t=>{
    const {w,$,a,all}=await prepare(t,range(40,mode));
    if(mode==='novel')w.enterNovelMode();
    w.toggleBatchDeleteMode();
    $('.msg-row[data-index="30"]').click();
    if(mode==='novel')w.loadMoreNovelHistory(); else w.loadMoreHistory();
    assert.equal(all('.msg-row').length,40);
    assert.ok($('.msg-row[data-index="30"] .msg-checkbox').checked);
    $('.msg-row[data-index="3"]').click();
    assert.equal($('#batchCount').innerText,'2');
    w.pandaConfirm=async()=>{a.history.shift();return true};
    await w.confirmBatchDelete();
    assert.deepEqual(texts(a),range(40).map(m=>m.content).filter((_,i)=>![0,3,30].includes(i)));
  });
  test(`${mode} 重回和清空仅操作本模式，取消无副作用`,async t=>{
    const rows=[msg('线上提问'),msg('线上答复','chat','other'),msg('线下提问','novel'),msg('线下答复','novel','other')];
    if (mode==='novel') rows.unshift(...rows.splice(2));
    const {w,a}=await prepare(t,rows);
    if (mode==='novel') w.enterNovelMode();
    const calls=[];w.triggerCharReply=()=>calls.push([w.currentSessionId,w.eval('currentMode')]);
    await w.reReply();
    assert.deepEqual(calls,[['A',mode]]);
    assert.deepEqual(texts(a),[rows[0].content,rows[2].content,rows[3].content]);
    let tip;
    w.pandaConfirm=async text=>{tip=text;return false}; await w.clearChat();
    assert.match(tip,mode==='chat'?/微信/:/线下/);
    assert.equal(a.history.length,3);
    w.pandaConfirm=async()=>true; await w.clearChat();
    assert.deepEqual(texts(a),[rows[2].content,rows[3].content]);
    assert.equal(a.memory,'手写约定');
  });
}

test('先显示线上历史，确认时切换角色不会删错人',async t=>{
  const {w,all,a,b,enter}=await prepare(t,[msg('甲'),msg('乙'),...range(32,'novel')]);
  assert.equal(all('#chatBox .msg-row').length,2);
  w.openMsgOptions(0);w.pandaConfirm=async()=>{enter('B');return true};
  await w.menuAction('delete');
  assert.equal(a.history.length,34);assert.deepEqual(texts(b),['B的记录']);
});

test('确认期间原消息已经移除，不能误删后面一条',async t=>{
  const {w,a}=await prepare(t,range(4));
  w.openMsgOptions(1);w.pandaConfirm=async()=>{a.history.splice(1,1);return true};
  await w.menuAction('delete');
  assert.deepEqual(texts(a),['记录1号','记录3号','记录4号']);
});

test('清空后原请求才返回，不能恢复已清空的正文或心声', async t=>{
  const {w,a,api}=await prepare(t,[msg('旧问题'),msg('线下保留','novel')]);
  api();
  const finish=delayNext(w);
  const pending=w.triggerCharReply();
  await w.clearChat();
  finish('迟到的回复\n[状态心声: 旧心声]');
  await pending; await wait(1300);
  assert.deepEqual(texts(a),['线下保留']);
});

test('引用后切换角色，延迟追问和礼物提示不会转给下一位',async t=>{
  const {w,$,a,api,enter,requests}=await prepare(t,[msg('原消息','chat','other')]);
  api(); w.openMsgOptions(0); w.doQuoteAction();
  $('#msgIn').value='我的引用';w.sendText();
  assert.match(a.history.at(-1).content,/我的引用/);
  w.queueChatHint(a,'A专属礼物'); enter('B');
  await wait(620);assert.equal(requests.length,0);
  await w.triggerCharReply();assert.doesNotMatch(requests.at(-1).body,/A专属礼物|我的引用/);
  enter('A');await w.triggerCharReply();assert.match(requests.at(-1).body,/A专属礼物/);
});

test('图片生成中删除占位符，迟到的结果不会重新出现', async t=>{
  const {w,a,api}=await prepare(t,[msg('测试图','novel')]);api();w.enterNovelMode();
  const job=Promise.withResolvers();w.coreFetchImage=()=>job.promise;
  w.localStorage.setItem('panda_img_settings',JSON.stringify({toggle:true}));
  const p=w.generateAndSendImage(a,'test',undefined,w.eval("ChatLog.capture(sessions[0],'novel')"));
  assert.equal(a.history[1].mode,'novel');w.openMsgOptions(1);
  await w.menuAction('delete'); job.resolve('模拟图片');await p;
  assert.deepEqual(texts(a),['测试图']);
});
