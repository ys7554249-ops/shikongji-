const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {start,role,wait,callback}=require('./fixture.cjs');
const BLUE='蓝莓团子', PINK='蜜桃软兔';
async function scenario(t){
  const f=await start();t.after(f.close);f.api();
  const a=role('A'), b=role('B'), group={...role('G'),name:'朋友群',type:'group',members:['A','B']};
  f.w.sessions=[a,b,group];f.enter('A');
  async function open(){
    const launcher=f.all('.func-item').find(el=>el.getAttribute('onclick')?.includes('stickerInput'));
    assert.ok(launcher,'微信聊天加号内的表情入口');launcher.click();
    for(let i=0;i<100&&!f.$('#stickerModal.active .sk-send-sticker');i++)await wait(12);
    assert.ok(f.$('#stickerModal.active'));
  }
  function pickTab(color){const b=f.$(`[data-group="sk-builtin-${color}"]`);assert.ok(b);b.click();}
  function send(name){const b=f.$(`.sk-send-sticker[aria-label="${name}，发送"]`);assert.ok(b,name);const src=b.querySelector('img').getAttribute('src');b.click();return src;}
  return {...f,a,b,group,open,pickTab,send};
}

test('32 shipped tiles from two packs send through the picker, survive reentry, and stay outside editable saves',async t=>{
  const f=await scenario(t);const {w,open,pickTab,send,a,group,enter,$,all}=f;
  const custom=[{id:'my-group',name:'自定义',items:['[手帕]https://test.invalid/mine.png']}];
  w.localStorage.setItem('panda_stickers',JSON.stringify(custom));await open();
  const seen=new Set(), roots=[['blue',BLUE],['pink',PINK]];
  for(const [color,name] of roots){
    pickTab(color);assert.equal(all('#stickerGrid .sk-send-sticker').length,16);assert.equal(all('#stickerGrid .sk-delete-sticker').length,0);
    for(const im of all('#stickerGrid img')){assert.ok(im.alt.startsWith(name+'·'));const url=im.getAttribute('src');assert.ok(fs.statSync(path.resolve(__dirname,'..',url)).size>200);seen.add(url);}
    await w.deleteSticker(0,{stopPropagation(){}});assert.equal(all('#stickerGrid .sk-send-sticker').length,16);
  }
  assert.equal(seen.size,32);
  pickTab('blue');const blue=send(BLUE+'·抱抱');assert.equal(a.history.at(-1).content,blue);assert.equal(a.history.at(-1).side,'me');assert.equal(f.requests.filter(x=>x.method==='POST').length,0);
  enter('G');await open();pickTab('pink');const pink=send(PINK+'·抱抱');assert.notEqual(blue,pink);assert.equal(group.history.at(-1).content,pink);
  for(const [id,url] of [['A',blue],['G',pink]]){enter(id);assert.ok(all('#chatBox img').some(im=>im.getAttribute('src')===url),'reopened image');}
  // saveSessions debounces writes. Wait for the actual saved group message, not a fixed delay.
  let sessions=[];
  for(let i=0;i<120;i++){sessions=JSON.parse(w.localStorage.getItem('panda_sessions')||'[]');if(sessions.find(s=>s.id==='G')?.history.some(m=>m.content===pink))break;await wait(25);}
  for(const [id,url] of [['A',blue],['G',pink]])assert.ok(sessions.find(s=>s.id===id)?.history.some(m=>m.content===url));
  assert.ok(!JSON.stringify(sessions.map(s=>s.history)).includes('data:image/'));assert.deepEqual(JSON.parse(w.localStorage.getItem('panda_stickers')),custom);
  await open();$('[data-group="my-group"]').click();assert.equal(all('.sk-delete-sticker').length,1);const mine=send('手帕');assert.equal(mine,'https://test.invalid/mine.png');
});

test('model can send both packs by name in a group, preserves the sender, and sees labels not file paths',async t=>{
  const f=await scenario(t);const {w,group,enter,open,pickTab,send,requests}=f;
  enter('G');await open();pickTab('pink');send(PINK+'·抱抱');
  w.localStorage.setItem('panda_api_settings',JSON.stringify({key:'offline',url:'https://test.invalid/v1',model:'test-vision',limit:80}));
  w.network=async()=>callback('联系人A: [STICKER: 蓝莓团子·抱抱]\n联系人B: [STICKER: 蜜桃软兔·抱抱]');
  await w.triggerCharReply();await wait(160);
  const saved=group.history.filter(m=>m.side==='other'&&m.type==='img');assert.deepEqual(Array.from(saved,m=>[m.senderName,m.stickerMeaning]),[['联系人A',BLUE+'·抱抱'],['联系人B',PINK+'·抱抱']]);assert.notEqual(saved[0].content,saved[1].content);
  const body=requests.filter(r=>r.method==='POST').at(-1).body;assert.match(body,/蓝莓团子·抱抱/);assert.match(body,/发送了表情：蜜桃软兔·抱抱/);assert.doesNotMatch(body,/assets\/stickers|data:image\/|"image_url"/);
  const before=group.history.length;await w.aiSendSticker(group,'联系人B','没有的图');assert.equal(group.history.length,before);
});
