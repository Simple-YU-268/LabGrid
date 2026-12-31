import {fixturePage} from './ui-fixture.mjs';

export function reusePage(){
 const setup=()=>{
  const prior=window.fetch;
  window.saved=[];
  window.fetch=async(path,options)=>{
   if(path!=='/api/experiments')return prior(path,options);
   if(options.method==='POST'){
    window.saved.push(JSON.parse(options.body));
    // Inspect more than one request without leaving this isolated page.
    return {ok:false,status:400,json:async()=>({error:'测试留在本页'})}
   }
   const data=await (await prior(path,options)).json();
   const base=data.runs[0];
   data.runs=[
    {...base,id:'first',name:'复核',project:'甲',record:'AX-10',library:['起点','核对 <B>'],libraryVersion:8,
      libraryInfo:[{stepCount:1},{stepCount:2,fieldCount:3}],draftVersion:4,docsVersion:7,historyVersion:17,
      timing:{reusable:1,steps:[{title:'检查',planned:15,median:12,count:3,reusable:true}]}},
    {...base,id:'second',name:'复核',project:'乙',record:'BY-20',library:['乙模板']},
    {...base,id:'older',name:'上次实验',project:'乙',record:'BY-21',state:'archived'},
    {...base,id:'trash',name:'已删除',project:'乙',deleted:1}
   ];
   return {ok:true,status:200,headers:new Headers(),json:async()=>data}
  }
 };
 return fixturePage().replace('</script>',()=>`(${setup.toString()})();</script>`)
}

export async function exerciseReuse(w){
 const doc=w.document,$=s=>doc.querySelector(s);
 const check=(ok,msg)=>{if(!ok)throw Error(msg)};
 const wait=async s=>{
  for(let i=0;i<60;i++){if($(s))return;await new Promise(done=>w.setTimeout(done,8))}
  throw Error('missing '+s)
 };
 const input=(s,value,event='input')=>{
  const field=$(s);field.value=value;
  field.dispatchEvent(new w.Event(event,{bubbles:true}))
 };
 const key=key=>$('#qr-find').dispatchEvent(new w.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
 const open=()=>$('.qr-use').click();
 const submit=async()=>{
  $('#run-form [type=submit]').click();
  await wait('#run-error:not(:empty)');
  return w.saved.at(-1)
 };
 await wait('.today-list');
 input('#project','乙','change');
 $('.dash-actions [data-do=new]').click();
 open();
 const results=()=>$('#qr-matches');
 const options=()=>Array.from(results().querySelectorAll('button'),b=>b.value).join(',');
 check(options()==='run1,run2,tpl2','only target project experiments and templates, including archived');
 check($('#run-form').scrollWidth<=$('#run-form').clientWidth+1,'source panel overflow');
 input('#qr-find','AX-10');
 check(!options(),'other project hidden while searching');
 key('Escape');
 check($('#qr-source').hidden,'Escape closes only sources');
 w.confirm=()=>{throw Error('source lookup must not dirty the form')};
 $('#run-form [data-do=close]').click();
 check(!$('#run-form').open,'close after lookup');
 $('.dash-actions [data-do=new]').click();
 input('#run-form [name=name]','目标批次');
 input('#qr-list [data-prop=name]','自定义步骤');
 open();
 input('#qr-find','ax-10');
 $('#qr-source [data-scope=all]').click();
 check(options()==='run0,tpl0,tpl1'&&!results().querySelector('b'),'batch matches run and its templates as literal text');
 $('#qr-source [value=run0]').click();
 check($('#qr-project').value==='乙'&&$('.qr-source-info').textContent.includes('甲'),'display source separately from destination');
 $('#qr-actual').click();
 const run=await submit();
 check(run?.again&&run.source==='first'&&run.sourceVersion===4&&run.sourceGuideVersion===7&&run.historyVersion===17,'full run identity');
 check(run.project==='乙'&&run.name==='目标批次'&&!run.workflow,'destination and manual name preserved');
 open();
 $('#qr-source [data-scope=all]').click();
 input('#qr-find','核对 <b>');
 key('Enter');
 check(!$('#qr-actual')&&$('.qr-source-info').textContent.includes('3 个记录字段'),'matched template and dropped old options');
 const template=await submit();
 check(template.source==='first'&&template.template===1&&template.sourceVersion===8&&template.project==='乙','template library index and version');
 check(!('useActual' in template||'again' in template||'historyVersion' in template||'sourceGuideVersion' in template),'independent payloads');
 open();
 $('.qr-alternatives [value=""]').click();
 check(!$('#qr-manual').hidden&&$('#qr-list [data-prop=name]').value==='自定义步骤','manual draft kept');
 const manual=await submit();
 check(!manual.source&&manual.workflow.nodes[0].name==='自定义步骤','manual source restored');
 w.confirm=()=>true;
 $('#run-form [data-do=close]').click();
 $('.run-shortcuts [data-do=copy]').click();
 check(!$('.qr-use')&&$('#qr-project').value==='乙','direct repeat defaults to origin')
}
