const {chromium:playwright}=require('playwright-core');
const chromium=require('@sparticuz/chromium');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await playwright.launch({executablePath:'/tmp/chromium',args:chromium.args,headless:true});
 try {
  const page=await browser.newPage();
  await page.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:8000')?r.continue():r.abort());
  await page.goto('http://127.0.0.1:8000',{waitUntil:'domcontentloaded'});
  await page.waitForSelector('#api-float');
  await page.locator('#pandaBoot').waitFor({state:'hidden',timeout:20000});
  await page.evaluate(()=>{
   document.querySelectorAll('.modal-overlay').forEach(e=>e.style.display='none');
   window.confirm=()=>true;
   window.applyImgConfig({url:'https://mock.invalid/v1',key:'mock-secret',model:'paint',toggle:true});
   window.mockMode='success';
   const canvas=document.createElement('canvas');canvas.width=canvas.height=2;
   window.mockImage=canvas.toDataURL();
   window._originalFetch=window.fetch=async(u,opts)=>{
    window.mockSignal=opts.signal;
    if(window.mockMode==='pending')return new Promise(()=>{});
    if(window.mockMode==='error')return new Response('{"error":{"message":"quota exhausted mock-secret"}}',{status:429});
    return new Response(JSON.stringify({data:[{url:window.mockMode==='broken'?'https://mock.invalid/broken.png':window.mockImage}]}));
   };
  });
  await page.locator('#api-float').click();await page.locator('#api-image').click();
  await page.locator('#api-test').click();await page.waitForFunction(()=>document.querySelector('#api-result').textContent.includes('图片已生成'));
  assert.ok(await page.locator('#api-preview').evaluate(e=>e.naturalWidth>0));
  for(const mode of ['error','broken']){
   await page.evaluate(m=>window.mockMode=m,mode);await page.locator('#api-test').click();
   await page.waitForFunction(()=>!document.querySelector('#api-test').disabled);
   const text=await page.locator('#api-result').textContent();assert.match(text,mode==='error'?/quota exhausted \[已隐藏\]/:/图片加载失败/);
  }
  await page.evaluate(()=>window.mockMode='pending');await page.locator('#api-test').click();await page.locator('#api-cancel').click();
  assert.equal(await page.evaluate(()=>window.mockSignal.aborted),true);
  await page.evaluate(()=>{const timer=window.setTimeout;window.setTimeout=(fn,ms,...args)=>timer(fn,ms===120000?20:ms,...args);});
  await page.locator('#api-test').click();await page.waitForFunction(()=>document.querySelector('#api-result').textContent.includes('超时'));
  await page.locator('#api-close').click();
  const offline=await page.evaluate(async()=>{
   window.mockMode='error';
   window.sessions=[{id:'image-regression',name:'Mock',type:'single',history:[]}];
   window.enterChatRoom('image-regression');window.enterNovelMode();
   await window.generateAndSendImage(window.sessions[0],'leaf',undefined,ChatLog.capture(window.sessions[0],'novel'));
   return document.querySelector('#appView').textContent;
  });
  assert.match(offline,/quota exhausted/);assert.ok(!offline.includes('mock-secret'));
  console.log('PASS Chromium: decoded image, explicit redacted error, broken image, cancel, timeout, offline visible error; external network blocked');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
