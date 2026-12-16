const test = require('node:test');
const assert = require('node:assert/strict');
const {start, role, msg} = require('./fixture.cjs');

test('novel image wrappers are removed from replies and rendered prose', async t => {
  const f = await start(); t.after(f.close); f.api();
  const s = role('image-prose', [msg('继续', 'novel')]);
  f.w.sessions = [s]; f.enter(s.id); f.w.enterNovelMode();
  f.w.applyImgConfig({toggle:true});
  const prompts = [];
  f.w.generateAndSendImage = async (_s, prompt) => { prompts.push(prompt); };
  const prose = '他轻声说：“等你。”';
  const wrappers = [
    '[IMAGE: soft light]',
    '\\[IMAGE: soft light\\]',
    '`[IMAGE: soft light]`',
    '```\n[IMAGE: soft light]\n```',
    '```text\n\\[IMAGE: soft light\\]\n```',
  ];
  for (const wrapper of wrappers) {
    const raw = prose + '\n' + wrapper;
    f.w.network = async () => f.callback(raw);
    const before = s.history.length;
    await f.w.triggerCharReply();
    assert.deepEqual(s.history.slice(before).map(m => m.content), [prose], raw);
    assert.equal(prompts.at(-1), 'soft light', raw);
    assert.equal(f.w.novelParagraphHtml(raw), f.w.novelParagraphHtml(prose), raw);
  }
  assert.equal(prompts.length, wrappers.length);
});

test('novel image cleanup preserves prose punctuation and unrelated Markdown', async t => {
  const f = await start(); t.after(f.close);
  for (const text of ['、\n\\\n/\n。', '路径 C:\\books\\story，甲、乙。', '`正文`\n```text\n正文\n```', '![风景](https://example.test/a.png)']) {
    const box = f.d.createElement('div'); box.innerHTML = f.w.novelParagraphHtml(text);
    assert.deepEqual([...box.children].map(p => p.textContent), text.split('\n'));
  }
});
