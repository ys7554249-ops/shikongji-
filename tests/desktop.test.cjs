const test=require('node:test');
const assert=require('node:assert/strict');
const {start,wait}=require('./fixture.cjs');

async function boot(t,db){
 const f=await start(db);t.after(()=>{f.close();assert.deepEqual(f.errors,[])});
 for(let i=0;i<90&&!f.$('#p2-img-1');i++)await wait(40);
 assert.ok(f.$('#p2-img-2'));return f;
}
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jE0kAAAAASUVORK5CYII=';

test('两页默认配图跟随八套主题，旧默认猫图升级，不覆盖个人照片',async t=>{
 const {w,$,all,db}=await boot(t);w.openApp('ThemeStore');
 const keys=all('.letter-tile').map(x=>x.dataset.look);
 const photos=new Set();
 for(const k of keys){
  w.eval(`LetterStudio.choose('${k}')`);
  const a=$('#p2-img-1').src,b=$('#p2-img-2').src;
  assert.match(a,/^data:image\/jpeg;base64,/);assert.match(b,/^data:image\/jpeg;base64,/);
  assert.notEqual(a,b);photos.add(a);
 }
 assert.equal(photos.size,8);
 w.localStorage.setItem('panda_p2_img_1',png);
 w.localStorage.setItem('panda_p2_img_2','https://images.unsplash.com/photo-1514888286974-6c03e2ca1dba?w=400');
 w.eval("LetterStudio.choose('sea')");
 assert.equal($('#p2-img-1').src,png);assert.match($('#p2-img-2').src,/^data:image\/jpeg;base64,/);
 w.localStorage.setItem('panda_p2_img_2','https://my.example/custom.jpg');w.eval("LetterStudio.choose('rose')");
 assert.equal($('#p2-img-2').src,'https://my.example/custom.jpg');
 await wait(570);
 const f=await boot(t,db);assert.equal(f.$('#p2-img-1').src,png);assert.equal(f.$('#p2-img-2').src,'https://my.example/custom.jpg');
});

test('异步压图使用发起时的相片编号，两张并行上传不串位',async t=>{
 const {w,$}=await boot(t);const jobs=[];w.compressImage=(_,finish)=>jobs.push(finish);
 w.p2TargetImg=1;w.handleP2Upload({files:[{}]});w.p2TargetImg=2;w.handleP2Upload({files:[{}]});
 jobs[1](png+'#two');jobs[0](png+'#one');
 assert.equal(w.localStorage.getItem('panda_p2_img_1'),png+'#one');assert.equal(w.localStorage.getItem('panda_p2_img_2'),png+'#two');
 assert.equal($('#p2-img-1').src,png+'#one');assert.equal($('#p2-img-2').src,png+'#two');
});

test('桌宠默认进入底栏，页面内仍悬浮，拖动后保留互动和归位',async t=>{
 const {w,$,all}=await boot(t);const pet=$('#petFabWrap'),slot=$('.desk-pet-slot');
 assert.equal(pet.parentElement,slot);assert.equal(all('#petFabWrap').length,1);
 const actions=all('.dock-bar>.dock-item').map(el=>el.getAttribute('onclick'));
 assert.deepEqual(actions,["openApp('Chat')","openApp('PandaForum')","openApp('Settings')"]);
 w.openApp('Chat');await wait(10);assert.equal(pet.parentElement,w.document.body);
 w.handleGlobalBack();await wait(10);assert.equal(pet.parentElement,slot);
 let pokes=0;w.pet_poke=()=>pokes++;pet.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter'}));assert.equal(pokes,1);
 pet.dispatchEvent(new w.Event('desk-pet-drag'));assert.equal(pet.parentElement,w.document.body);assert.equal(pet.classList.contains('pet-in-dock'),false);
 w.openApp('Chat');await wait(10);w.handleGlobalBack();await wait(10);assert.equal(pet.parentElement,slot);
 w.openApp('ThemeStore');w.eval("LetterStudio.choose('personal')");w.handleGlobalBack();await wait(10);
 assert.equal(pet.parentElement,w.document.body);assert.equal(all('.swiper-slide').length,2);
});
