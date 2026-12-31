import {projectPage} from './project-fixture.mjs';

export function navigationPage(){
 const setup=()=>{
  const fetchPage=window.fetch;
  window.fetch=async (url,options)=>{
   const reply=data=>({ok:true,status:200,headers:new Headers(),json:async()=>data});
   if(url.startsWith('/api/datasets?source=')){
    const runId=new URL(url,location.href).searchParams.get('source');
    return reply({source:true,runId,name:'记录表 '+runId,links:[runId],columns:[],rows:[],sources:[]})
   }
   if(url==='/api/push')return reply({id:'sample000',key:'a',start:Date.now()});
   if(url.startsWith('/api/experiments?records='))return reply({draftVersion:1,fields:[],history:[],planned:Date.now()});
   if(url==='/api/experiments'){
    const data=await (await fetchPage(url,options)).json();
    const id=new URLSearchParams(location.search).get('run');
    // A stale link has just one possible (but incorrect) replacement.
    if(id==='unavailable')data.runs[1].state='paused';
    else data.runs.push({...data.runs[1],id:'sample004'});
    return reply(data)
   }
   return fetchPage(url,options)
  }
 };
 return projectPage().replace('</script>',()=>`(${setup.toString()})();</script>`)
}

export async function exerciseNavigation(scenario){
 const $=s=>document.querySelector(s);
 const check=(ok,msg)=>{if(!ok)throw Error(msg)};
 const wait=async s=>{
  for(let i=0;i<60;i++){if($(s))return $(s);await new Promise(done=>setTimeout(done,8))}
  throw Error('missing '+s+' at '+location.hash)
 };
 const change=(s,value)=>{
  const el=$(s);
  el.value=value;
  check(el.value===value,'no option '+value);
  el.dispatchEvent(new Event('change',{bubbles:true}))
 };
 const selected=id=>{
  check($('#exec-run').value===id,'selected '+$('#exec-run').value+' instead of '+id);
  check($('.exec-focus [data-do=fill]')?.dataset.id===id,'wrong record target for '+id)
 };
 if(sessionStorage.getItem('reloading')){
  await wait('#exec-run');
  selected(scenario==='roundtrip'?'sample004':'sample000');
  return
 }
 if(scenario==='roundtrip'){
  // Same path and query as the live links. Change only the hash to stay
  // inside the single offline HTML document used by the Chrome runner.
  const go=await wait('.dc-execute');
  check(go.getAttribute('href')==='/?run=sample001#execute','bad execution link');
  location.hash=go.hash;
  await wait('#exec-run');selected('sample001');
  const data=$('.exec-links a[href="/?run=sample001#data"]');
  check(data,'missing data link');
  location.hash=data.hash;
  await wait('#dc-heading');
  check($('#dc-heading').textContent==='记录表 sample001','wrong table');
  location.hash='execute';
  await wait('#exec-run');selected('sample001');
  change('#exec-run','sample004');selected('sample004')
 }else{
  if(scenario==='catalog')await wait('#query');
  else{
   await wait('#exec-run');
   check(!$('.exec-focus')&&window.labClockDefaults().experiment==='select','stale target became timer default')
  }
  change('#project','乙');
  location.hash='step='+'1'.repeat(32);
  await wait('#run-form[open] #delay-wrap');selected('sample000');
  $('#run-form [data-do=close]').click();
  history.back();
  await wait('#project option[value="乙"]:checked');
  check(scenario==='catalog'?!!$('#query'):!!$('#exec-run'),'wrong page after Back');
  history.forward();
  await wait('#exec-run option[value="sample000"]:checked');
  selected('sample000');
  if(scenario==='catalog')return
 }
 sessionStorage.setItem('reloading','1');
 location.reload();
 // Only the new document can report a successful reload.
 return new Promise(()=>{})
}
