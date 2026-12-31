import {readFileSync} from 'node:fs';
const read=file=>readFileSync(new URL('../public/'+file,import.meta.url),'utf8');

// Simulate an installed app after the keyboard closes. Its layout viewport
// is taller than the visible area even with no focused text field.
export function viewportPage(){
 const css=['ui','mobile','dashboard','appearance','quick-run'].map(name=>read(name+'.css')).join('\n');
 return `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head>
 <body data-username="demo"><header id="head"><nav class="nav"></nav>
 <button data-lab="home">设置</button></header><main style="height:2300px"></main>
 <dialog id="modal"></dialog><dialog id="run-form"><form><input><div id="qr-list" style="height:600px"></div></form></dialog>
 <script>
 Object.defineProperty(navigator,'standalone',{value:true});
 const worker={pushManager:{getSubscription:async()=>null}};
 Object.defineProperty(navigator,'serviceWorker',{value:{register:async()=>worker,ready:Promise.resolve(worker)}});
 Object.defineProperty(window,'Notification',{value:{permission:'default'}});
 window.PushManager??={};
 window.fetch=async()=>({ok:true,status:200,headers:new Headers(),json:async()=>({subscribed:false,count:0})});
 // Chrome --dump-dom advances timers, but can leave animation frames pending.
 window.requestAnimationFrame=callback=>setTimeout(()=>callback(performance.now()),16);
 window.cancelAnimationFrame=clearTimeout;
 window.resizeSheet=(height,offsetTop=0,scale=1)=>{
  for(const [key,value] of Object.entries({height,offsetTop,scale}))
   Object.defineProperty(visualViewport,key,{configurable:true,value});
  visualViewport.dispatchEvent(new Event('resize'))
 };
 resizeSheet(894);
 </script><script>${read('common.js')}</script><script>${read('reminders.js')}</script>
 </body></html>`
}
export async function exerciseViewport(w){
 const $=s=>w.document.querySelector(s);
 const assert=(ok,label)=>{if(!ok)throw Error(label)};
 const settle=async()=>{
  await new Promise(resolve=>w.setTimeout(resolve,64));
  for(const animation of w.document.getAnimations())animation.finish()
 };
 const fits=(selector,label)=>{
  const rect=$(selector).getBoundingClientRect(),v=w.visualViewport;
  assert(rect.top>=v.offsetTop-1&&Math.abs(rect.bottom-v.offsetTop-v.height)<1,label+" "+rect.top+" "+rect.bottom+" visible "+v.offsetTop+" + "+v.height)
 };
 w.scrollTo(0,180);
 fits('#head .nav','bottom navigation');
 $('[data-lab=home]').click();
 const dialog=$('#lab-settings');
 for(const key of ['install','push']){
  $('.lab-tab[data-lab='+key+']').click();
  await settle();
  fits('#lab-settings',key);
  const target=key==='install'?'.lab-body [data-lab=push]':'.lab-channel[data-lab=timers]';
  const r=$(target).getBoundingClientRect();
  assert($(target).contains(w.document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)),key+' action reachable')
 }
 w.resizeSheet(315,44);await settle();
 fits('#lab-settings','panned viewport');
 assert(dialog.scrollHeight>dialog.clientHeight,'long content scrolls inside the sheet');
 dialog.scrollTop=dialog.scrollHeight;
 assert(dialog.scrollTop>0,'scrollable');
 w.resizeSheet(894);await settle();
 fits('#lab-settings','restored');
 $('[data-lab=close]').click();
 const form=$('#run-form');
 form.showModal();form.querySelector('input').focus();
 w.resizeSheet(390);
 await new Promise(resolve=>w.setTimeout(resolve,64));
 for(const animation of form.getAnimations()){
  if(animation.animationName==='lab-arrive'){
   animation.currentTime=0;
   fits('#run-form','keyboard during entry')
  }
 }
 await settle();
 fits('#run-form','one keyboard offset');
 w.resizeSheet(390,0,1.4);await settle();
 assert(!w.document.documentElement.hasAttribute('data-visual-viewport'),'pinch zoom');
 form.close()
}
