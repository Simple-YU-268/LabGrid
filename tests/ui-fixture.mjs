// Render the actual shell, styles and dashboard code against a synthetic workspace.
// Only local resources are embedded. No account, session or server is needed.
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../public/'+path,import.meta.url),'utf8');
export function fixturePage(){
 const setup=`<script>
 const run={id:'demo',name:'示例批次 · 一组较长的实验名称用于检查换行与焦点',project:'样例项目',record:'A-01',
   items:[{step:'a',group:'步骤',start:Date.now(),key:'a',title:'核对记录',fieldCount:1}],
   state:'active',color:'#006653',samples:3,notes:2,library:[]};
 window.fetch=async()=>({ok:true,status:200,headers:new Headers(),json:async()=>({runs:[run],now:Date.now()})});
 </script>`;
 return read('dashboard.html')
  .replace('<base href="/">','')
  .replace(/<link [^>]+>/g,tag=>{
    const path=tag.match(/href="\/?([\w.-]+\.css)"/)?.[1];
    return path?'<style>'+read(path)+'</style>':''
  })
  .replace('<body>','<body data-primary="demo" data-scope="demo" data-username="demo">'+setup)
  .replace(/<script src="\/?([^"]+)"><\/script>/g,(_,src)=>
    ['common.js','execution.js','record-inputs.js','dashboard.js'].includes(src)?'<script>'+read(src)+'</script>':'')
  .replaceAll('/apple-touch-icon.png','data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=')
}

export async function exercise(w,layout=false){
 const doc=w.document,$=s=>doc.querySelector(s),all=s=>Array.from(doc.querySelectorAll(s));
 const check=(value,msg)=>{if(!value)throw Error(msg)};
 const click=s=>{const b=$(s);b.focus();b.click()};
 const wait=async f=>{
  for(let i=0;i<50;i++){
   if(f())return;
   await new Promise(resolve=>w.setTimeout(resolve,10))
  }
  throw Error('Missing page '+w.location.hash+' '+$('#sync-error').textContent)
 };
 const fit=()=>{
  if(!layout)return;
  const el=doc.documentElement;
  check(el.scrollWidth<=el.clientWidth+1,'overflow '+w.location.hash+' '+el.scrollWidth+' / '+el.clientWidth);
  for(const tab of all('.dash-nav a')){
   const box=tab.getBoundingClientRect();
   check(box.height>=44&&box.width>=44,'small tab')
  }
 };
 await wait(()=>$('.dash-week'));
 check(all('.dash-nav a').length===4&&!$('.dash-nav button'),'navigation destinations');
 check(all('.dash-week button[aria-label]').length===7,'week labels');
 fit();
 click('[data-do="new"]');
 check(all('.swatch input[aria-label]').length===6,'labels');
 if(layout)check($('.swatch').getBoundingClientRect().width>=44,'small swatch');
 click('#run-form [data-do="close"]');
 click('.dash-week button');
 await wait(()=>$('.cal-mode'));
 check($('.dash-nav [aria-current]').hash==='#calendar','calendar navigation');
 click('.segments [data-do="month"]');
 check(doc.activeElement.dataset.do==='month','calendar focus');
 check(all('.cal-cell[aria-label]').length===42,'month');
 click('.cal-cell:not(.picked)');
 check(doc.activeElement.matches('.cal-cell[aria-pressed=true]'),'date focus');
 fit();
 w.location.hash='execute';
 await wait(()=>$('#exec-run'));
 check(!!$('.exec-focus')&&!!$('a[href="/field.html"]'),'execution');
 fit();
 w.location.hash='runs';
 await wait(()=>$('#query'));
 const search=$('#query');search.value='absent';search.dispatchEvent(new w.Event('input',{bubbles:true}));
 click('[data-do="resetFilters"]');
 check(doc.activeElement.id==='query'&&!!$('.run-card'),'search reset');
 fit()
}
