const test=require('node:test');
const assert=require('node:assert/strict');
const {start,wait,msg,role,callback}=require('./fixture.cjs');
const text=s=>Array.from(s.history,m=>m.content||m.sys);
async function setup(t,db){
 const f=await start(db);t.after(()=>{f.close();assert.deepEqual(f.errors,[])});
 const {w,$,all}=f;
 function click(sel,index=0){const btn=all(sel)[index];assert.ok(btn,sel+' '+index);btn.click();}
 function fill(value){const input=$('.gpInput');input.value=value;input.dispatchEvent(new w.Event('input'));}
 function open(){w.openEditChar();click('#_tavern_greeting_btn');}
 function add(value,use=false){click('.gpAdd');fill(value);click(use?'.gpUse':'.gpSave');}
 return {...f,open,click,fill,add};
}
test('手动添加朋友：多行开场、空白校验、编辑和保存并使用，不影响资料草稿',async t=>{
 const {w,$,all,enter,open,click,fill,add,requests}=await setup(t);
 w.pandaPrompt=async()=> '初夏';await w.addContact();const s=w.sessions.at(-1);
 enter(s.id);assert.ok(!$('#greetingManager'));open();$('#charNameInput').value='春日';
 click('.gpAdd');fill(' \n  ');assert.ok($('.gpUse').disabled&&$('.gpSave').disabled);click('#gpClose');await wait(0);
 assert.equal(all('._gp_item').length,0);
 add('在门口等你。\n记得带伞。');add('第二个开场');assert.equal(s.history.length,1);
 assert.equal(all('._gp_item').length,2);assert.equal(s.isTavernCard,undefined);
 click('.gpEdit',1);fill('夜里下雨了。');click('.gpSave');click('._gp_item',1);
 assert.equal(s.history.at(-1).content,'夜里下雨了。');assert.equal($('#charNameInput').value,'春日');
 w.saveCharSettings();assert.equal(s.name,'春日');open();click('.gpEdit',1);fill('又下雨了。');click('.gpSave');
 assert.equal(s.history.at(-1).content,'又下雨了。');click('._gp_item');
 assert.equal(s.history.at(-1).content,'在门口等你。\n记得带伞。');assert.equal(s.history.length,2);
 open();add('第三个开场',true);assert.equal(s.currentGreeting,2);assert.equal(s.history.at(-1).content,'第三个开场');
 assert.equal(requests.length,0);
});
test('旧好友的原对话和自动摘要单独保存，删中间和当前项后重载仍可恢复',async t=>{
 const {w,enter,open,add,click,$,db}=await setup(t);
 const s=role('A',[msg('原有提问'),{sys:'原会话记事'},msg('原剧情','novel','other')],'手动设定');
 s.autoMemory='原有摘要';s.memoryThrough='old';w.sessions=[s];enter('A');open();
 add('春');add('夏');add('秋',true);assert.deepEqual(text(s),['秋']);assert.equal(s.autoMemory,undefined);
 s.history.push(msg('秋天的消息'));s.autoMemory='秋的摘要';s.memoryThrough='fall';
 open();click('._gp_item',1);s.history.push(msg('夏天的消息'));s.autoMemory='夏的摘要';
 open();click('._gp_item',2);assert.equal(s.autoMemory,'秋的摘要');assert.equal(s.memoryThrough,'fall');
 open();w.pandaConfirm=async()=>false;click('.gpDelete',1);await wait(0);assert.equal(s.altGreetings.length,2);
 w.pandaConfirm=async()=>true;click('.gpDelete',1);await wait(0);assert.equal(s.currentGreeting,1);assert.deepEqual(text(s),['秋','秋天的消息']);
 click('.gpDelete',0);await wait(0);assert.equal(s.currentGreeting,0);assert.equal(s.tavernFirstMsg,'秋');
 click('.gpDelete');await wait(0);assert.equal(s.tavernFirstMsg,'');assert.equal(s.memoryThrough,'old');
 assert.equal(s.autoMemory,'原有摘要');assert.deepEqual(text(s),['原有提问','原会话记事','原剧情']);assert.equal(s.greetingArchive.length,2);
 await wait(100);const other=await setup(t,db);const s2=other.w.sessions.find(x=>x.id==='A');other.enter('A');other.open();
 other.click('.gpRestore',1);other.click('._gp_item');assert.equal(s2.memory,'手动设定');assert.equal(s2.autoMemory,'夏的摘要');
 assert.deepEqual(text(s2),['夏','夏天的消息']);other.open();other.click('.gpBase');assert.equal(s2.autoMemory,'原有摘要');
});
test('原酒馆卡旧槽位与当前聊天以实际历史为准，编辑不改过去，重开可恢复',async t=>{
 const {w,enter,open,click,fill,all}=await setup(t);
 const s=Object.assign(role('A',[msg('二','chat','other'),msg('上次的对话')]),{isTavernCard:true,tavernFirstMsg:'一',altGreetings:['二','三'],currentGreeting:1,greetHistories:{g0:[msg('以前的对话')],g1:[msg('二')],g2:[msg('第三条的记录')]}});
 w.sessions=[s];enter('A');open();click('.gpEdit',1);fill('修改后');click('.gpSave');assert.deepEqual(text(s),['二','上次的对话']);
 click('#_gp_reset');await wait(0);assert.deepEqual(text(s),['修改后']);open();click('.gpRestore');assert.equal(all('._gp_item').length,4);
 click('._gp_item',3);assert.deepEqual(text(s),['二','上次的对话']);open();click('._gp_item',0);assert.deepEqual(text(s),['以前的对话']);
 open();click('._gp_item',2);assert.deepEqual(text(s),['第三条的记录']);
});
test('真实 JSON 酒馆卡初次选择，选后不重复弹出，自建角色也能在空聊天选开场',async t=>{
 const {w,$,all,enter,click,open,add}=await setup(t);
 const card={data:{name:'晚秋',first_mes:'主开场',alternate_greetings:['备选一','备选二']}};
 w.handleCharCardImport({files:[new w.File([JSON.stringify(card)],'card.json',{type:'application/json'})]});
 for(let i=0;i<60&&!w.sessions.some(s=>s.name==='晚秋');i++)await wait(10);
 const s=w.sessions.find(x=>x.name==='晚秋');assert.ok(s);enter(s.id);assert.equal(all('._gp_item').length,3);
 click('._gp_item',2);assert.equal(s.history.at(-1).content,'备选二');enter(s.id);assert.ok(!$('#greetingManager'));
 const a=role('A');w.sessions.push(a);enter('A');open();add('第一句');add('第二句');click('#gpClose');w.closeModal('editCharModal');
 enter('A');assert.equal(all('._gp_item').length,2);click('._gp_item',0);assert.deepEqual(text(a),['第一句']);
 enter('A');assert.equal($('#greetingManager'),null);assert.deepEqual(text(s).slice(-1),['备选二']);
});
test('切开场时未返回的模型回复不会进入新对话，原聊天能续接',async t=>{
 const {w,enter,open,add,api,click,requests}=await setup(t);api();
 const s=role('A',[msg('旧消息')]);w.sessions=[s];enter('A');let release;
 w.network=()=>new Promise(resolve=>{release=resolve;});const pending=w.triggerCharReply();
 for(let i=0;i<120&&!release;i++)await wait(10);assert.ok(release);
 open();add('另一场相遇',true);w.closeModal('editCharModal');release(callback('不应写入的迟到回复'));await pending;
 assert.deepEqual(text(s),['另一场相遇']);w.network=async()=>callback('好呀');w.pushMsg(msg('新话题'));await w.triggerCharReply();
 assert.match(requests.at(-1).body,/另一场相遇/);assert.doesNotMatch(requests.at(-1).body,/旧消息/);
 open();click('.gpBase');assert.deepEqual(text(s),['旧消息']);
});
test('切换联系人时关闭旧编辑器，群聊不显示单聊开场白',async t=>{
 const {w,enter,open,click,fill,$}=await setup(t);const a=role('A'),b=role('B'),g={...role('G'),type:'group',members:[]};
 w.sessions=[a,b,g];enter('A');open();click('.gpAdd');fill('编辑中的开场');const stale=$('.gpSave');
 enter('B');stale.click();assert.equal($('#greetingManager'),null);assert.equal(a.tavernFirstMsg,undefined);assert.equal(b.tavernFirstMsg,undefined);
 enter('G');w.openEditChar();assert.equal($('#_tavern_greeting_btn'),null);
});
