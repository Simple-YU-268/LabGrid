import {fixturePage} from './ui-fixture.mjs';

// Two otherwise identical tasks, plus an archived project and a removed one.
// Return the unfiltered account list so the UI must keep its own scope.
export function projectPage(){
 const setup=()=>{
  const original=window.fetch;
  window.fetch=async (url,options)=>{
   const reply=data=>({ok:true,status:200,headers:new Headers(),json:async()=>data});
   if(url==='/api/experiments'){
    const {runs:[run]}=await (await original(url,options)).json();
    const experiments=['甲','乙','已归档','已删除'].map((project,i)=>({...run,project,name:'色卡 A',
     id:'sample00'+i,record:'卡片 '+i,...(i===2?{state:'archived'}:i===3?{deleted:1}:{})}));
    return reply({runs:experiments,now:Date.now()})
   }
   const entries=[['甲结果',[0]],['乙结果',[1]],['甲乙对比',[0,1]],['独立结果',[]]]
    .map(([name,ids],i)=>({id:'result'+i,name,links:ids.map(n=>'sample00'+n),source:i===2?'review':'dataset:x',
     stamp:Date.now(),sourceName:'示例',row_count:2,col_count:4,version:1}));
   if(url.startsWith('/api/results'))return reply({results:entries});
   if(url==='/api/datasets')return reply({list:entries});
   if(url.startsWith('/api/datasets?project=')){
    const projectName=new URLSearchParams(url.split('?')[1]).get('project');
    window.projectReads=(window.projectReads||[]).concat(projectName);
    const {columns,rows,samples,sources}=await (await original('/api/datasets?source=demo',options)).json();
    return reply({source:true,projectName,projectMembers:['sample001'],name:projectName+' · 项目执行记录汇总',
     columns,rows:rows.map(r=>r.map((v,i)=>i===7?'sample001':v)),samples,sources,
     links:['sample001'],runLabels:{sample001:'乙 / 色卡 A'},description:'当前项目'})
   }
   return original(url,options)
  }
 };
 return fixturePage().replace('</script>',()=>`(${setup.toString()})();</script>`)
}
export async function exerciseProject(w){
 const doc=w.document,$=s=>doc.querySelector(s),all=s=>[...doc.querySelectorAll(s)];
 const check=(ok,msg)=>{if(!ok)throw Error(msg)};
 const wait=async s=>{
  for(let i=0;i<60;i++){if($(s))return;await new Promise(resolve=>w.setTimeout(resolve,8))}
  throw Error('missing '+s+' '+$('#sync-error').textContent)
 };
 const change=(s,value)=>{const el=$(s);el.value=value;el.dispatchEvent(new w.Event('change',{bubbles:true}))};
 const tab=async (page,s)=>{w.location.hash=page;await wait(s)};
 const fits=()=>check(doc.documentElement.scrollWidth<=w.innerWidth+1,'overflow '+w.location.hash);
 await wait('.today-list');
 change('#project','乙');
 check(all('.today-list .dash-task').length===1,'one project task');
 check(!$('#project').textContent.includes('已删除'),'hide empty trash projects');
 await tab('calendar','#cal-run');
 check($('#project').value==='乙'&&$('#cal-run').options.length===2,'calendar scope');
 fits();
 await tab('execute','#exec-run');
 check($('.exec-focus [data-do=fill]')?.dataset.id==='sample001','do not recommend the other project');
 check($('#exec-run').options.length===2&&$('#project').value==='乙','execution scope');
 check(w.labClockDefaults().experiment==='sample001','project timer default');
 change('#project','已归档');
 check(!$('.exec-focus')&&$('[data-do=new]')&&w.labClockDefaults().experiment==='select','no implicit fallback');
 change('#project','乙');fits();
 await tab('data','#dc-filter');
 check($('#project').value==='乙'&&$('#dc-filter').options.length===2,'project data');
 check($('[data-dc=source]').disabled,'no accidental all-account calculation');
 check(!$('[data-dc=projectSource]').disabled,'explicit project summary');
 $('[data-dc=projectSource]').click();
 await wait('#dc-heading');
 check($('#dc-heading').textContent.includes('乙 · 项目执行记录汇总'),'project source heading');
 check(w.projectReads.join(',')==='乙','exact project endpoint');
 $('[data-dc=reload]').click();
 for(let i=0;i<60&&w.projectReads.length<2;i++)await new Promise(resolve=>w.setTimeout(resolve,8));
 check(w.projectReads.join(',')==='乙,乙','refresh retains exact scope');
 for(let i=0;i<60&&$('#data-center').inert;i++)await new Promise(resolve=>w.setTimeout(resolve,8));
 $('[data-dc=back]').click();
 await wait('#dc-filter');
 check($('#project').value==='乙','return retains scope');
 change('#dc-filter','sample001');
 check(!$('[data-dc=source]').disabled&&$('[data-dc=projectSource]').disabled&&all('.dc-item').length===2,'explicit single source');
 $('[data-dc=results]').click();
 await wait('[data-result]');
 check(all('[data-result]').length===2&&$('[data-result="result1"]')&&$('[data-result="result2"]'),'shared results once');
 const search=$('.result-search input');
 const find=value=>{search.value=value;search.dispatchEvent(new w.Event('input',{bubbles:true}))};
 find('对比');
 check(all('[data-result]').length===1&&$('[data-result="result2"]').textContent.includes('跨项目'),'search comparison');
 find('sample001');
 check(all('[data-result]').length===2,'search linked experiment');
 $('#result-dialog [data-exit]').click();fits();
 $('[data-do=allProjects]').click();
 check(!$('#dc-filter').value&&all('.dc-item').length===4,'exit scope restores independent material');
 change('#project','乙');
 await tab('runs','#run-list');
 check(all('.run-card').length===1&&$('#project').value==='乙','catalog scope');
 $('[data-do=allProjects]').click();
 check(all('.run-card').length===3,'all except removed');
 $('[data-do=focusProject][data-project="乙"]').click();
 check($('#project').value==='乙'&&all('.run-card').length===1,'open one group');
 check($('.project-next')?.dataset.id==='sample001'&&$('.project-summary h2')?.textContent==='乙','overview task identity');
 $('.page-title [data-do=new]').click();
 check($('#qr-project').value==='乙','new run defaults to project');
 $('#run-form [data-do=close]').click();fits()
}
