import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../public/'+path,import.meta.url),'utf8');
export function designerPage(){
 // Exercise the real production script order without touching the database.
 const setup=`<script>
 Object.defineProperty(navigator,'serviceWorker',{value:new EventTarget()});
 window.fetch=async()=>({ok:true,json:async()=>({})});
 </script>`;
 const stub=`<script>
 let fixtureDraft=null;
 window.fixtureWrites=[];
 window.LabSync={
  boot({defaults,load}){fixtureDraft=defaults.draft;document.getElementById('ws-loading').remove();load()},
  read(key,fallback){return key==='gastro.custom.v1'?fixtureDraft:fallback},
  write(key,value){if(key==='gastro.custom.v1'){fixtureDraft=value;fixtureWrites.push(Schedule.clone(value))}return true},
  control(){return ''},snapshot(){return {readOnly:false}}
 };
 </script>`;
 return read('editor.html').replace('<base href="/">','')
  .replace(/<link [^>]+>/g,tag=>{
   const css=tag.match(/href="\/?([\w.-]+\.css)"/)?.[1];return css?'<style>'+read(css)+'</style>':''
  })
  .replace('<body>','<body data-primary="demo" data-scope="demo" data-username="demo">'+setup)
  .replace(/<script src="\/?([^"]+)"><\/script>/g,(_,src)=>src==='workspace.js'?stub:
   ['common.js','schedule.js','project-context.js','workspace-merge.js','editor-ics.js','step-list.js','flow-editor.js','fields.js','gantt.js','designer-views.js','designer.js'].includes(src)?'<script>'+read(src)+'</script>':'')
}
export async function exerciseDesigner(w){
 const doc=w.document,$=s=>doc.querySelector(s),check=(ok,msg)=>{if(!ok)throw Error(msg)};
 const click=s=>{const el=$(s);check(el,'missing '+s);el.click()};
 const count=()=>doc.querySelectorAll('.chain .node').length;
 check(count()===8,'initial draft rendered');
 click('[data-a="open:sample"]');
 check($('#name').value==='分轮登记','correct inspector selection');
 const name=$('#name');name.value='核对 OD600';name.dispatchEvent(new w.Event('input',{bubbles:true}));
 check(w.fixtureWrites.at(-1).nodes.find(n=>n.key==='sample').name==='核对 OD600','save correct draft');
 click('[data-a="undo"]');check($('#name').value==='分轮登记','undo restored');
 click('[data-a="redo"]');check($('#name').value==='核对 OD600','redo restored');
 click('[data-a="design"]');check($('.flow-node[data-key="sample"]').textContent.includes('核对 OD600'),'graph shares draft');
 click('[data-a="agenda"]');check($('#gantt'),'gantt mounted');
 click('[data-a="events"]');check($('.agenda .entry'),'schedule list');
 click('[data-a="list"]');check(count()===8,'list retained all steps');
 click('[data-a="add"]');check(count()===9,'add step');
 click('[data-a="undo"]');check(count()===8,'undo add');
 check(w.fixtureWrites.at(-1).nodes.find(n=>n.key==='sample').name==='核对 OD600','existing node unaffected');
 check(doc.documentElement.scrollWidth<=w.innerWidth+1,'viewport overflow')
}
