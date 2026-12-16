const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { start, wait, msg, role } = require('./fixture.cjs');
const keys = ['rose', 'sea', 'latte', 'matcha', 'lilac', 'apricot', 'fog', 'night'];
const key = 'panda_theme_settings';

async function open(t, db) {
  const f = await start(db);
  t.after(() => { f.close(); assert.deepEqual(f.errors, []); });
  await wait(175);
  return f;
}

test('八套主题可点击，自动记住选择，切换不修改联系人、照片和纪念日', async t => {
  const {w, $, all, d, db} = await open(t);
  assert.equal(d.documentElement.dataset.letter, 'rose');
  w.sessions = [role('T', [msg('原消息')], '原记忆')];
  const snapshot = JSON.stringify(w.sessions);
  const photo='data:image/png;base64,example';
  await w.DeskDB.put('panda_desk_photo',photo);
  await w.DeskDB.put('panda_desk_anni_name','一起旅行');
  await w.renderDesktopWidgets();
  w.openApp('ThemeStore');
  assert.deepEqual(all('.letter-tile').map(b=>b.dataset.look),keys);
  for (const k of keys) {
    $(`[data-look="${k}"]`).click();
    assert.equal(d.documentElement.dataset.letter,k);
    assert.equal($('.letter-tile[aria-pressed=true]').dataset.look,k);
    assert.equal(JSON.parse(w.localStorage.getItem(key)).letterStyle,k);
    assert.ok(w.localStorage.getItem(key).length < 2500);
    assert.equal($('#bentoPhotoImg').src,photo);
    assert.equal($('.dday-sub').textContent,'一起旅行');
    assert.equal(JSON.stringify(w.sessions),snapshot);
  }
  await wait(180);
  const next=await open(t, db);
  assert.equal(next.w.themeSettings.letterStyle,'night');
  assert.equal(next.d.documentElement.dataset.letter,'night');
  assert.equal(next.$('meta[name=theme-color]').content,'#161C2F');
});

test('旧主题保留原样，连续换装后可恢复，个人 CSS 不被放入导出备份',async t=>{
  const {w,db}=await open(t);
  const custom={customCSS:'body { color:#abcdef; }',customBubbleCSS:'.msg-bubble { opacity:.93 }',bubbleMeBg:'#123456',iconStyle:'circle',globalFont:'KaiTi',radius:9};
  w.localStorage.setItem(key,JSON.stringify(custom));
  await wait(160);
  const f=await open(t,db);
  f.w.openApp('ThemeStore');
  assert.equal(f.w.themeSettings.letterStyle,'personal');
  assert.equal(f.$('#letter-theme-css').media,'not all');
  f.$('[data-look=lilac]').click();f.$('[data-look=sea]').click();
  assert.equal(f.w.themeSettings.customCSS,'');
  let exported;
  f.w.URL.createObjectURL=blob=>{exported=blob;return 'blob:offline';};
  f.w.URL.revokeObjectURL=()=>{};
  f.w.HTMLAnchorElement.prototype.click=()=>{};
  await f.w.exportThemeData();
  const data=await new Promise(resolve=>{
    const r=new f.w.FileReader();r.onload=()=>resolve(JSON.parse(r.result));r.readAsText(exported);
  });
  assert.equal(data.themeSettings.letterStyle,'sea');
  assert.equal(data.themeSettings.letterBackup,undefined);
  assert.ok(!JSON.stringify(data).includes(custom.customCSS));
  f.$('.letter-meta button').click();
  for(const [k,v] of Object.entries(custom)) assert.equal(f.w.themeSettings[k],v);
  assert.equal(f.d.documentElement.dataset.letter,undefined);
  assert.equal(f.$('#letter-theme-css').media,'not all');
});

test('角色默认头像跨页面一致，10款可选，取消和完成行为独立',async t=>{
  const {w,$,all,enter}=await open(t);
  const a=role('A',[msg('聊聊','chat','other'),msg('见面','novel','other')]);
  a.avatar='https://api.dicebear.com/7.x/initials/svg?seed=A';
  const b=role('B');b.avatar='https://test.invalid/portrait.jpg';
  w.sessions=[a,b];w.openApp('Chat');
  const before=$('.chat-card-avt').src;
  assert.match(before,/^data:image\/svg\+xml;base64,/);
  assert.equal(all('.chat-card-avt')[1].src,b.avatar);
  enter('A'); assert.equal($('#chatBox .msg-ava').src,before);
  w.openEditChar();assert.equal(all('.lf-grid button').length,10);
  $('.lf-grid button[aria-pressed=false]').click();
  assert.notEqual($('#charAvatarPrev').src,before);
  w.closeModal('editCharModal');w.openEditChar();
  assert.equal($('#charAvatarPrev').src,before);
  $('.lf-grid button[aria-pressed=false]').click();
  const chosen=$('#charAvatarPrev').src;
  w.saveCharSettings();assert.equal(a.avatar,chosen);
  assert.equal($('#chatBox .msg-ava').src,chosen);
  w.enterNovelMode(); assert.equal($('#novelBox .novel-entry:not(.me) img'),null);
  assert.equal($('.sk-scene-inner img').src,chosen);
  assert.equal($('#novelBox .novel-prose').textContent,'见面');
  assert.equal(b.avatar,'https://test.invalid/portrait.jpg');
});

test('剧场玩家头像优先马甲、其次本人、最后 player，回复按钮实际调用',async t=>{
  const {w,$,enter,api,wait,requests}=await open(t);
  const a=role('A',[msg('玩家正文','novel','me'),msg('角色正文','novel','other')]);
  a.userPersonaId='persona';w.sessions=[a];
  w.localStorage.setItem('panda_persona',JSON.stringify([{id:'persona',avatar:'https://test.invalid/persona.png'}]));
  w.mySettings.avatar='https://test.invalid/me.png';
  enter('A');w.enterNovelMode();
  assert.equal($('#novelBox .novel-player-avatar').src,'https://test.invalid/persona.png');
  w.localStorage.setItem('panda_persona','[]');w.renderNovelContent();
  assert.equal($('#novelBox .novel-player-avatar').src,'https://test.invalid/me.png');
  w.mySettings.avatar='';w.renderNovelContent();
  assert.equal($('#novelBox .novel-player-avatar').src,w.eval("LetterFaces.get('', 'player')"));
  const avatar=$('#novelBox .novel-player-avatar');avatar.src='https://test.invalid/broken';avatar.dispatchEvent(new w.Event('error'));
  assert.equal(avatar.src,w.eval("LetterFaces.get('', 'player')"));
  assert.equal($('#novelBox .novel-entry:not(.me) img'),null);
  assert.equal($('.novel-advance').textContent,'回复');
  assert.equal($('button[onclick="sendNovelMsg()"]').textContent,'发送');
  api();$('.novel-advance').click();
  for(let i=0;i<100&&!a.history.some(m=>m.content==='离线模拟回复');i++)await wait(20);
  assert.ok(requests.some(r=>r.u.includes('/chat/completions')));
  assert.ok(a.history.some(m=>m.content==='离线模拟回复'));
});

test('网页开机可跳过，系统清单使用本地图标与正确尺寸的 PNG',async t=>{
  const {$}=await open(t);
  $('#pandaBoot')?.click();await wait(520);assert.equal($('#pandaBoot'),null);
  const m=require('../manifest.json');
  assert.equal(m.start_url,'.');assert.equal(m.display,'standalone');
  assert.ok(m.icons.some(i=>i.purpose==='maskable'));
  assert.doesNotMatch(JSON.stringify(m),/dicebear/i);
  for (const i of m.icons) {
    if (i.type==='image/png') {
      const p=Buffer.from(i.src.split(',')[1],'base64');
      assert.equal(`${p.readUInt32BE(16)}x${p.readUInt32BE(20)}`,i.sizes);
    } else assert.ok(fs.existsSync(path.join(__dirname,'..',i.src)));
  }
});
