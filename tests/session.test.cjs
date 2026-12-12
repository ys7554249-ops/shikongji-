const test = require('node:test');
const assert = require('node:assert/strict');
const { start, role, msg, callback, wait } = require('./fixture.cjs');

async function setup(t, mode = 'chat', memory = '甲原记忆') {
  const f = await start();
  t.after(f.close);
  f.api();
  const A = role('A', [msg('甲的提问', mode === 'novel' ? 'novel' : 'chat')], memory);
  const B = role('B', [msg('乙的提问')], '乙原记忆');
  f.w.sessions = [A, B];
  if (mode !== 'chronos') {
    // 旧存档首次渲染会分配消息 ID。此后对比整条记录，包括 ID 是否保持不变。
    f.enter('B');
    f.enter('A');
    if (mode === 'novel') f.w.enterNovelMode();
    assert.equal(f.w.eval('currentMode'), mode);
  }
  return { ...f, A, B };
}

const contents = req => JSON.parse(req.body).messages.map(m => m.content).join('\n');

// 等请求真正到达 fixture 后再切换页面，最后放行响应。
async function send(f, action, answer, during = () => {}) {
  let release;
  f.w.network = () => new Promise(resolve => { release = resolve; });
  const pending = action();
  for (let i = 0; !release && i < 100; i++) await wait(10);
  assert.ok(release, '未发出模拟请求');
  const text = contents(f.requests.at(-1));
  during(text);
  release(callback(answer));
  await pending;
  return text;
}

for (const [mode, title] of [
  ['novel', '线下请求中切到 B：正文仍属 A 且保留 novel，B 的历史、标题和下一轮上下文不串线'],
  ['chat', '线上请求中切到 B：正文和延时心声都归 A，不改变 B 的历史和标题'],
]) test(title, async t => {
  const f = await setup(t, mode);
  const { A, B, w, $, enter } = f;
  const initial = structuredClone(B.history);
  const header = () => $('.wx-header span').innerText.trim();
  const online = mode === 'chat';
  const answer = online ? '甲的正文\n[状态心声: 甲的心声]' : '甲的正文';
  await send(f, () => w.triggerCharReply(), answer, text => {
    assert.ok(text.includes('甲的提问'));
    enter('B');
    assert.equal(header(), B.name);
  });
  if (online) await wait(900); // 心声比正文晚 800ms 入库
  const replies = A.history.slice(1).map(({ side, type, mode, content }) => ({ side, type, mode, content }));
  const expected = [msg('甲的正文', mode, 'other')];
  if (online) expected.push({ ...msg('甲的心声', mode, 'other'), type: 'mind' });
  const actual = { A回复: replies, B历史: structuredClone(B.history), B标题: header() };
  const wanted = { A回复: expected, B历史: initial, B标题: B.name };
  if (!online) {
    const next = await send(f, () => w.triggerCharReply(), '收到');
    assert.ok(next.includes('乙的提问'), '下一轮应使用 B 的历史');
    actual.B请求夹带 = [A.name, '甲的提问', '甲的正文', '甲原记忆'].filter(s => next.includes(s));
    wanted.B请求夹带 = [];
  }
  assert.deepEqual(actual, wanted);
});

test('A 撤回后在 1.5 秒内切到 B，不向 B 发起追问', async t => {
  const { w, enter, requests, A, B } = await setup(t);
  const initial = structuredClone(B.history);
  const first = requests.length;
  w.network = async () => callback('撤回后的追问');
  w.openMsgOptions(0);
  w.menuAction('revoke');
  assert.ok(A.history[0].sys, 'A 的消息应已撤回');
  enter('B');
  await wait(1700);
  const toB = requests.slice(first).map(contents).some(s => s.includes(B.name) || s.includes('乙的提问'));
  assert.deepEqual({ 向B请求: toB, B历史: B.history }, { 向B请求: false, B历史: initial });
});

test('手动提炼中关闭 A 面板再打开 B：只给 A 追加摘要，保存 B 也不污染原记忆', async t => {
  const f = await setup(t);
  const { w, $, enter, A, B } = f;
  const panel = () => $('#memoryPanelModal.active #memoryPanelText').value;
  w.doSummary();
  assert.equal(panel(), '甲原记忆');
  await send(f, () => w.triggerManualSummary(), '甲的摘要', text => {
    assert.ok(text.includes('甲的提问'));
    $('#memoryPanelModal').click();
    assert.equal($('#memoryPanelModal.active'), null);
    enter('B');
    w.doSummary();
    assert.equal(panel(), '乙原记忆');
  });
  const before = { 面板: panel(), B记忆: B.memory, A记忆: A.memory };
  w.saveMemoryPanel();
  assert.deepEqual({
    面板: before.面板, B记忆: before.B记忆, 保存后: B.memory,
    A追加: /^甲原记忆[\s\S]*甲的摘要/.test(before.A记忆),
    A混入乙: before.A记忆.includes('乙原记忆'),
  }, { 面板: '乙原记忆', B记忆: '乙原记忆', 保存后: '乙原记忆', A追加: true, A混入乙: false });
  assert.equal(A.memory, before.A记忆);
});

test('Chronos 读档 A 发送后退出并读取 B，迟到的回复不进入 B 的历史或画面', async t => {
  const f = await setup(t, 'chronos');
  const { w, $ } = f;
  w.openApp('TimeMachine');
  w.tmSaves = w.sessions.map(({ id, name }) => ({
    id, charId: id, charName: name, history: [
      { role: 'system', content: '时空枢纽·绝对人设法则' + id },
      { role: 'assistant', content: id + '开场' },
    ],
  }));
  w.tmLoadGame('A');
  $('#tmInput').value = '甲的时空提问';
  const state = () => ({ 角色: w.tmSelectedId, 历史: structuredClone(w.tmHistory), 画面: $('#tmChatLog').textContent });
  let before;
  await send(f, () => w.tmSendMsg(), '甲的时空回复', text => {
    assert.ok(text.includes('A开场') && text.includes('甲的时空提问'));
    w.tmExitAndInjectDream();
    w.tmLoadGame('B');
    before = state();
    assert.equal(before.角色, 'B');
    assert.ok(before.画面.includes('B开场'));
  });
  assert.deepEqual(state(), before);
});

for (const [mode, label] of [['chat', '线上'], ['novel', '线下']]) {
  test(`${label}实际请求同时包含长记忆的开头和末尾`, async t => {
    const f = await setup(t, mode, '青梅之约' + '春'.repeat(2400) + '白雪之誓');
    const text = await send(f, () => f.w.triggerCharReply(), '收到');
    assert.deepEqual({ 开头: text.includes('青梅之约'), 末尾: text.includes('白雪之誓') },
      { 开头: true, 末尾: true });
  });
}
