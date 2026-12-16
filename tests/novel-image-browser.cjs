const {chromium: playwright} = require('playwright-core');
const chromium = require('@sparticuz/chromium');
const assert = require('node:assert/strict');

(async () => {
  const browser = await playwright.launch({executablePath:'/tmp/chromium', args: chromium.args, headless:true});
  try {
    const page = await browser.newPage({viewport:{width:390,height:844}});
    await page.route('**/*', r => r.request().url().startsWith('http://127.0.0.1:8000/') ? r.continue() : r.abort());
    await page.goto('http://127.0.0.1:8000/', {waitUntil:'domcontentloaded'});
    await page.locator('#pandaBoot').waitFor({state:'hidden',timeout:20000});
    const result = await page.evaluate(async () => {
      const s = {id:'mock-novel',name:'Mock',type:'single',history:[]};
      window.sessions = [s]; document.querySelector('#appView').classList.add('open'); window.enterChatRoom(s.id); window.enterNovelMode();
      window.apiSettings = {url:'https://mock.invalid/v1',key:'mock',model:'mock',stream:false};
      localStorage.setItem('panda_api_settings', JSON.stringify(window.apiSettings));
      window.applyImgConfig({toggle:true});
      const image = document.createElement('canvas').toDataURL();
      window.generateAndSendImage = async (_s, prompt, speaker, scope) => {
        if (scope.valid()) window.pushMsg({targetSessionId:s.id,mode:'novel',side:'other',type:'img',content:image});
      };
      window.fetch = async () => new Response(JSON.stringify({choices:[{message:{content:'他轻声说：“等你。”\n`[IMAGE: soft light]`'}}]}), {headers:{'content-type':'application/json'}});
      await window.triggerCharReply();
      await window.triggerCharReply();
      return {
        paragraphs:[...document.querySelectorAll('#novelBox .novel-para')].map(p=>p.textContent),
        dialogue:document.querySelectorAll('#novelBox .novel-dialogue').length,
        images:s.history.filter(m=>m.type==='img').length,
        text:s.history.filter(m=>m.type==='text').map(m=>m.content),
      };
    });
    assert.deepEqual(result, {paragraphs:['他轻声说：“等你。”','他轻声说：“等你。”'],dialogue:2,images:2,text:['他轻声说：“等你。”','他轻声说：“等你。”']});
    console.log('PASS Chromium mobile: consecutive replies, two images, highlighted dialogue, no orphan paragraphs; external network blocked');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
