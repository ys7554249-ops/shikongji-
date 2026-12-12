const fs = require('node:fs');
const {JSDOM, VirtualConsole} = require('jsdom');
const {IDBFactory, IDBKeyRange} = require('fake-indexeddb');
const html=fs.readFileSync(__dirname+'/../index.html','utf8');
const wait = ms=>new Promise(r=>setTimeout(r,ms));
function msg(content,mode='chat',side='me'){return {side,content,mode,type:'text'}}
function role(id,history=[],memory=''){return {id,name:'联系人'+id,type:'single',avatar:'',history,memory};}
const callback = (text)=>new Response(JSON.stringify({choices:[{message:{content:text}}]}), {headers:{'content-type':'application/json'}});
const start = async function(db=new IDBFactory()){
 const vc = new VirtualConsole();const errors=[];const requests=[];
 vc.on('jsdomError',e=>{if(!/CSS stylesheet|Not implemented/.test(e.message))errors.push(String(e.cause||e.message).slice(0,220))});
 vc.on('error',(...a)=>errors.push(a.join(' ').slice(0,220)));
 const dom = new JSDOM(html,{url:'https://test.invalid/', runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
 Object.assign(w, {indexedDB:db, IDBKeyRange,Response,Request, Headers, TextEncoder,TextDecoder,structuredClone});
 if(!('innerText' in w.HTMLElement.prototype))Object.defineProperty(w.HTMLElement.prototype,'innerText',{get(){return this.textContent},set(v){this.textContent=v}});
 w.Swiper=class {constructor(){this.activeIndex=0} on(){} slideTo(){} update(){} destroy(){} enable(){} disable(){}};
 w.network = async (u,opts)=>callback('离线模拟回复');
 w.fetch=async function(u,opts){requests.push({u,...opts});return w.network(u,opts)};
 w.alert=()=>{};w.confirm=()=>false;w.prompt=()=>null;w.HTMLMediaElement.prototype.play=async()=>{};w.HTMLMediaElement.prototype.pause=()=>{};w.scrollTo=()=>{};
 w.XMLHttpRequest.prototype.send=function(){throw new Error('no external network')};
 }});
 const w=dom.window,d=w.document,$=s=>d.querySelector(s),all=s=>Array.from(d.querySelectorAll(s));
 for(let i=0;i<200 && !w.Storage.prototype.setItem.toString().includes('diskData');i++)await wait(10);
 w.pandaAlert=async()=>true;w.pandaConfirm=async()=>true;
 function enter(id){$('#appView').classList.add('open');w.enterChatRoom(id)}
 function api(limit=50){const cfg={key:'offline-simulation',url:'https://test.invalid/v1',model:'simulation',limit};w.localStorage.setItem('panda_api_settings',JSON.stringify(cfg));w.apiSettings=cfg;w.eval('apiSettings = window.apiSettings')}
 return {w,d,$,all,errors,requests,wait,callback,enter,api,db,close:()=>w.close()};
};
module.exports={start,msg,role,wait,callback};
