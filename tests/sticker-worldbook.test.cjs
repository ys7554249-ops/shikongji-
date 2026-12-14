const test=require('node:test'),assert=require('node:assert/strict');
const {start,role,msg,callback,wait}=require('./fixture.cjs');
async function setup(t){const f=await start();t.after(()=>{f.close();assert.deepEqual(f.errors,[])});f.api();const a=role('A',[msg('我到了')]),b={...role('B',[msg('我到了')]),isTavernCard:true};f.w.sessions=[a,b];f.enter('A');async function send(s,reply){let n=f.requests.length,m=s.history.length;f.w.network=async()=>callback(reply);await f.w.triggerCharReply();assert.equal(f.requests.length,n+1);const messages=JSON.parse(f.requests.at(-1).body).messages;return {sys:messages.filter(x=>x.role==='system').map(x=>x.content).join('\n'),out:Array.from(s.history).slice(m).map(x=>x.stickerMeaning||x.content)}}return {...f,a,b,send}}
test('内置书独立于原世界书，开关、保存、按角色恢复与导演规则',async t=>{
 const {w,a,b,$,send,enter,db}=await setup(t);const wb=JSON.stringify([{title:'旧书',content:'原本的背景资料'}]);w.localStorage.setItem('panda_wb',wb);
 const first=await send(a,'[STICKER: 蜜桃软兔·好耶]');assert.deepEqual(first.out,['蜜桃软兔·好耶']);assert.equal(first.sys.split('【内置表情包世界书】').length,2);assert.ok(!/必须连发多条|只能输出你发在|禁止带有任何括号/.test(first.sys));
 w.openEditChar();assert.ok($('#sb-character input').checked);$('#sb-character textarea').value='偶尔用狐狸表达在意';$('.wb-check').click();w.saveCharSettings();let p=await send(a,'你在哪');assert.ok(p.sys.includes('偶尔用狐狸表达在意')&&p.sys.includes('原本的背景资料'));
 w.renderWorldBook();assert.equal($('#sb-home textarea').value,'偶尔用狐狸表达在意');$('#sb-home .sb-toggle').click();$('#sb-home .sb-save').click();assert.equal(a.stickerBook.enabled,false);assert.equal(a.stickerBook.text,'偶尔用狐狸表达在意');enter('A');p=await send(a,'到了');assert.ok(!/可用：|内置表情包世界书|用狐狸/.test(p.sys)&&p.sys.includes('原本的背景资料'));
 w.directorSettings.chatRule='自定义导演法则原文';enter('B');p=await send(b,'我在门口');assert.ok(p.sys.includes('内置表情包世界书')&&!p.sys.includes('用狐狸')&&p.sys.includes('自定义导演法则原文'));
 await wait(700);const reopened=await start(db);t.after(reopened.close);assert.equal(reopened.w.sessions.find(c=>c.id==='A').stickerBook.enabled,false);
 enter('A');w.openEditChar();$('#sb-character .sb-reset').click();$('#sb-character .sb-toggle').click();w.saveCharSettings();assert.equal(a.stickerBook,undefined);assert.equal(w.localStorage.getItem('panda_wb'),wb);
});
test('标签分行前保留标点、连续多张及旧酒馆标签，重名自定义图可区分',async t=>{
 const {w,a,send}=await setup(t);w.savedStickers=[{id:'p',name:'甲',items:['[猫猫]https://test.invalid/1.png','[你好呀！猫]https://test.invalid/3.png']},{id:'q',name:'乙',items:['[猫猫]https://test.invalid/2.png']}];
 const r=await send(a,'先等等[STICKER: 你好呀！猫][STICKER: 乙·猫猫]后面\n<bqb>好耶</bqb>\n[发送了表情：蜜桃软兔·抱抱]');
 assert.ok(r.sys.includes('甲·猫猫')&&r.sys.includes('乙·猫猫')&&!r.sys.includes('https://test.invalid/'));
 assert.deepEqual(r.out,['先等等','你好呀！猫','乙·猫猫','后面','蜜桃软兔·好耶','蜜桃软兔·抱抱']);assert.ok(a.history.some(m=>m.content==='https://test.invalid/2.png'));
 const control=await send(a,'别再发抱抱了');assert.deepEqual(control.out,['别再发抱抱了']);
});
