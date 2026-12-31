import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../public/'+path,import.meta.url),'utf8');

// Exercise the real offline shell with an in-memory, pre-upgrade copy.
export function fieldPage(){
 return read('offline.html')
  .replace(/<link [^>]+>/g,tag=>{
   const css=tag.match(/href="\/([\w.-]+\.css)"/)?.[1];
   return css?'<style>'+read(css)+'</style>':''
  })
  .replace(/<script src="\/([^"]+)"><\/script>/g,(_,src)=>'<script>'+read(src)+'</script>')
}

export async function exerciseField(w){
 const $=s=>w.document.querySelector(s),click=s=>$(s).click();
 const check=(ok,msg)=>{if(!ok)throw Error(msg)};
 const tick=()=>new Promise(resolve=>w.setTimeout(resolve,0));
 const start='2027-04-01T09:05',end='2027-04-01T09:30';
 const item={key:'a',title:'核对',step:'step',status:'done',revision:1,done:true,start:Date.now(),
  actualStart:Date.parse(start+'+08:00'),actualEnd:Date.parse(end+'+08:00')};
 const pack={id:'a1234567-0',name:'示例',project:'甲',saved:Date.now(),nodes:[{key:'step',fields:[]}],logs:[],
  items:[item],answers:[{key:'a',fields:[],values:{}}],draftVersion:1};
 const packs=[pack,{...pack,id:'a1234567-1'},{...pack,id:'b1234567-1',project:'乙'}];
 const vault={state:{user:'test',packs,jobs:[]},async save(next){this.state=next}};
 Object.defineProperty(w.navigator,'onLine',{value:false});
 FieldStore.open=async()=>vault;
 $('#user').value='test';$('#phrase').value='local-test-only';click('#enter');await tick();
 check([...w.document.querySelectorAll('#tabs button')].map(b=>b.textContent).join('|')==='甲 / 示例 · a1234567-0|甲 / 示例 · a1234567-1|乙 / 示例','offline run identity');
 click('[data-do=record]');click('#actual-time summary');
 check($('#modal small').textContent==='甲 / 示例 · a1234567-0','verify offline destination');
 const form=$('#modal form'),{actualStart:a,actualEnd:b,reason,status}=form.elements;
 check(a.value===start&&b.value===end&&$('#time-summary').textContent==='25 分钟','legacy timestamps');
 check($('#modal').scrollWidth<=$('#modal').clientWidth+1,'overflow');
 status.value='open';status.dispatchEvent(new w.Event('change'));
 check(a.disabled&&b.disabled&&$('#actual-time').hidden,'open should not send times');
 status.value='done';status.dispatchEvent(new w.Event('change'));reason.value='修正';
 for(const invalid of ['',start,'2028-04-01T09:30']){
  b.value=invalid;form.requestSubmit();await tick();
  check($('#run-error').textContent&&!vault.state.jobs.length,'invalid times cannot enter queue')
 }
 b.value=end;form.requestSubmit();await tick();
 const first=vault.state.jobs[0].body;
 check(first.id===pack.id&&!('project'in first)&&$('#queue').textContent.includes('甲 / 示例 · a1234567-0'),'queue uses run ID');
 check(first.actualStart===start&&first.actualEnd===end,'queued pair');
 click('[data-do=record]');
 check($('#modal small').textContent.includes('甲 / 示例 · a1234567-0'),'pending record identity');
 click('[data-do=resolve]');click('#actual-time summary');
 click('#time-clear');$('#modal form').requestSubmit();await tick();
 const next=vault.state.jobs[0].body;
 check(vault.state.jobs.length===1&&next.captured===first.captured&&next.actualStart===''&&next.actualEnd==='','clear pending pair');
 click('[data-do=record]');click('[data-do=resolve]');
 check(!$('[name=actualStart]').value&&!$('[name=actualEnd]').value,'do not restore explicitly cleared times')
}
