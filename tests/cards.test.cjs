const test=require('node:test');
const assert=require('node:assert/strict');
const { start, role, msg, wait }=require('./fixture.cjs');

async function page(t,rows=[],db) {
  const f=await start(db);
  t.after(()=>{f.close();assert.deepEqual(f.errors,[]);});
  const s=role('test',rows); f.w.sessions=[s];
  await wait(160);
  return {...f,s};
}
function change(w,el,value) {
  el.value=value;
  el.dispatchEvent(new w.Event('input',{bubbles:true}));
}

test('卡片逐项调色、重开、预览、跟随主题及 CSS 范围',async t=>{
  const {w,d,$,all,db}=await page(t);
  w.openApp('ThemeStore');$('[data-tab=cards]').click();
  assert.ok($('#tsPanel-cards.active'));
  const keys=['packet','transfer','voice','gift','music','story','call'];
  for(const k of keys){
    $(`[data-kind=${k}]`).click();assert.ok($(`#skCardPreview .sk-${k}`),k);
  }
  assert.equal(all('[data-kind]').length,7);
  $('[data-kind=voice]').click();change(w,$('#skRound'),'6');
  $('[data-kind=transfer]').click();change(w,$('#skBg'),'#314369');change(w,$('#skInk'),'#ffeeaa');
  assert.equal(d.documentElement.style.getPropertyValue('--sk-transfer-bg'),'#314369');
  assert.equal(d.documentElement.style.getPropertyValue('--sk-voice-radius'),'6px');
  $('#skExample').click();$('#skSaveCss').click();
  assert.match($('#sk-card-overrides').textContent,/#chatBox .sk-transfer/);
  const css=w.themeSettings.cardKit.css;
  $('#skCardCSS').value='body { display:none; }';$('#skSaveCss').click();
  assert.equal(w.themeSettings.cardKit.css,css);
  const before=d.documentElement.style.getPropertyValue('--sk-packet-bg');
  $('[data-look=matcha]').click();
  assert.notEqual(d.documentElement.style.getPropertyValue('--sk-packet-bg'),before);
  assert.equal(d.documentElement.style.getPropertyValue('--sk-transfer-bg'),'#314369');
  await wait(100);
  const next=await page(t,[],db);
  next.w.openApp('ThemeStore');next.$('[data-tab=cards]').click();next.$('[data-kind=transfer]').click();
  assert.equal(next.$('#skBg').value,'#314369');assert.equal(next.$('#skInk').value,'#ffeeaa');
  assert.equal(next.$('#skCardCSS').value,css);
  next.$('#skCardReset').click();assert.equal(next.w.themeSettings.cardKit.transfer,undefined);
  assert.equal(next.w.themeSettings.cardKit.voice.radius,6);
  next.$('#skCardCSS').value='';next.$('#skSaveCss').click();assert.equal(next.$('#sk-card-overrides').textContent,'');
});

test('转账状态和金额正确，点击领取不重复入账，退还与自己发的不可再领',async t=>{
  const transfer={type:'redpacket',content:'12.30',side:'other'};
  const {w,enter,$,all,s}=await page(t,[transfer,{...transfer,side:'me'},{...transfer,isRefunded:true},msg('[微信转账: 8.80]','chat','other')]);
  w.mySettings.balance=0;enter('test');
  assert.equal(all('#chatBox .sk-transfer').length,4);
  const first=$('.sk-transfer');assert.match(first.textContent,/12.30/);
  first.click();first.click();w.receiveRedPacket(0);assert.equal(w.mySettings.balance,12.3);
  assert.match($('.sk-transfer').textContent,/已领取/);
  w.receiveRedPacket(1);w.receiveRedPacket(2);assert.equal(w.mySettings.balance,12.3);
  assert.match(all('.sk-transfer')[2].textContent,/已退还/);
  all('.sk-transfer')[3].click();assert.equal(w.mySettings.balance,21.1);
  assert.equal(s.history[3].isReceived,true);
});

test('群红包能进详情、能领取，已领不重复入账，多选不触发领取',async t=>{
  const rp={id:'rp123',type:'group_rp',side:'other',title:'给你的小幸运',rpType:'lucky',count:2,splits:[1.5,2],records:[],grabbedBy:[]};
  const {w,enter,$,s}=await page(t,[rp]);s.type='group';s.members=[];w.mySettings.balance=0;enter('test');
  w.toggleBatchDeleteMode();$('.sk-packet').click();assert.equal(w.mySettings.balance,0);w.cancelBatchDelete();
  $('.sk-packet').click();assert.equal(w.mySettings.balance,1.5);assert.equal(rp.records.length,1);
  assert.match($('.sk-packet').textContent,/已领取/);$('.sk-packet').click();assert.equal(w.mySettings.balance,1.5);
});

test('播放与文字分开；停止、切换、播放失败和无音频消息都可用',async t=>{
  const v={type:'voice',side:'other',content:'一会儿见',translation:'See you',text:'11',audio:'mock:1'};
  const {w,enter,$,all}=await page(t,[v,{...v,audio:'mock:2'},{...v,audio:''}]);
  const audios=[];
  w.Audio=class {constructor(src){this.src=src;audios.push(this)} async play(){} pause(){this.stopped=true}};
  enter('test');
  const [one,two,three]=all('.sk-play');
  one.click();assert.equal(one.getAttribute('aria-pressed'),'true');assert.equal($('.vt').hidden,true);
  $('.sk-subtitle').click();assert.match($('.vt').textContent,/See you/);assert.equal($('.vt').hidden,false);
  assert.equal(audios.length,1);assert.ok(!audios[0].stopped);
  one.click();assert.ok(audios[0].stopped);assert.equal($('.vt').hidden,false);
  one.click();two.click();assert.ok(audios[1].stopped);assert.equal(one.getAttribute('aria-pressed'),'false');
  audios[2].onerror();assert.equal(all('.vt')[1].hidden,false);
  three.click();assert.equal(all('.vt')[2].hidden,false);assert.equal(audios.length,3);
  assert.equal($('#msgMenu.active'),null);
  one.click();w.renderWeChatMain();assert.ok(audios[3].stopped);
});

test('剧场设置和地点都能打开面板，保存后保留草稿、滚动和已展开的历史', async t=>{
  const {w,$,s,enter}=await page(t,[msg('在雨里','novel','other')]);
  enter('test');w.enterNovelMode();w.novelRenderLimitCount=40;
  const field=$('#novelIn'),box=$('#novelBox');field.value='没写完的故事';box.scrollTop=41;
  $('.sk-adjust').click();assert.ok($('#sceneManagerModal.active'));
  $('#scenePlaceInput').value='巷口花店';w.saveSceneConfig();
  assert.equal(s.scene.place,'巷口花店');assert.equal($('.sk-place').textContent,'巷口花店');
  assert.equal($('#novelIn'),field);assert.equal(field.value,'没写完的故事');assert.equal($('#novelBox'),box);
  assert.equal(box.scrollTop,41);assert.equal(w.novelRenderLimitCount,40);
  $('.sk-place').click();assert.equal($('#scenePlaceInput').value,'巷口花店');
});

test('礼物、互动、音乐及旧通话记录得到真实样式且不会改写旧消息',async t=>{
  const {enter,$,s}=await page(t,[msg('<div class="gift-msg-card from-ai"><div>花</div><div>给你</div></div>','chat','other'),
    {type:'card',side:'me',content:JSON.stringify({title:'风铃',content:'你好',options:['打开']})},
    {type:'card',side:'other',content:JSON.stringify({isMusicCard:true,title:'雨声',artist:'蓝天',url:'',cover:''})},
    {sys:'通话时长 03:05'}]);
  const saved=s.history.map(m=>m.content);enter('test');
  for(const k of ['gift','story','music','call'])assert.ok($(`#chatBox .sk-${k}`),k);
  assert.equal($('.sk-story .card-btn').textContent.trim(),'打开');assert.deepEqual(s.history.map(m=>m.content),saved);
});
