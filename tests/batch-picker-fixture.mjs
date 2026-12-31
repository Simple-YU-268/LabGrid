import {projectPage} from './project-fixture.mjs';

// Deliberately collide the names and the first eight characters of all IDs.
export function batchPage(){
 return projectPage().replace("['甲','乙','已归档','已删除']","['甲','乙','已归档','已删除','乙','乙','乙','乙']")
}
export async function exerciseBatches(w){
 const doc=w.document,$=s=>doc.querySelector(s),all=s=>[...doc.querySelectorAll(s)];
 const check=(value,msg)=>{if(!value)throw Error(msg)};
 const wait=async s=>{
  for(let i=0;i<60;i++){if($(s))return;await new Promise(resolve=>w.setTimeout(resolve,8))}
  throw Error('missing '+s)
 };
 const input=(s,value)=>{
  const node=$(s);
  node.value=value;
  node.dispatchEvent(new w.Event(node.type==='search'?'input':'change',{bubbles:true}))
 };
 w.location.hash='runs';
 await wait('#query');
 const start='[data-do=compareBatches]';
 check(!$(start),'only in project scope');
 input('#project','乙');
 input('#state','active');
 input('#query','卡片 1');
 check(all('.run-card').length===1,'catalog narrowed');
 check($(start),'project comparison entry');
 $(start).click();
 await wait('#batch-choices');
 const pick=n=>$('#batch-choices [value="sample00'+n+'"]');
 const visible=()=>all('#batch-choices label:not([hidden])');
 const link=()=>$('#batch-open').getAttribute('href');
 const checkURL=expected=>{
  const url=new w.URL(link(),'https://lab.test');
  check(url.pathname==='/archive.html'&&url.hash==='#report','opens report');
  const ids=[url.searchParams.get('experiment'),...url.searchParams.getAll('compare')];
  check(ids.join(',')===expected.map(i=>'sample00'+i).join(','),'base then comparisons: '+ids.join(','))
 };
 const fit=()=>{
  const box=$('#run-form');
  check(box.scrollWidth<=box.clientWidth+1&&doc.documentElement.scrollWidth<=w.innerWidth+1,'batch dialog width');
  const next=$('#batch-open').getBoundingClientRect();
  check(next.right<=w.innerWidth+1&&next.bottom<=w.innerHeight+1,'batch action in viewport')
 };
 for(const a of doc.getAnimations())a.finish();
 check(visible().length===5&&!pick(3)&&!link(),'defaults to all current project runs only');
 fit();pick(4).click();
 check(!link()&&$('#batch-base').value==='sample004','one is insufficient');
 pick(1).click();
 checkURL([4,1]);fit();
 input('#batch-base','sample001');
 checkURL([1,4]);
 input('#batch-scope','');
 input('#batch-search','卡片 2');
 check(!pick(2).closest('label').hidden&&pick(0).closest('label').hidden,'find archived run by record');
 pick(2).click();
 input('#batch-search','');
 pick(0).click();
 checkURL([1,4,2,0]);
 check(pick(5).disabled&&pick(1).checked,'limit four');
 pick(1).click();
 checkURL([4,2,0]);
 check(!pick(5).disabled,'enable after removal');
 input('#batch-scope','乙');
 check(!pick(0).closest('label').hidden,'other selections stay accessible');
 pick(0).click();
 checkURL([4,2]);fit();
 $('#run-form [data-do=close]').click();
 check($('#project').value==='乙'&&$('#query').value==='卡片 1'&&$('#state').value==='active','cancel preserves original view');
 $(start).click();
 check(!link()&&!pick(4).checked&&$('#batch-scope').value==='乙','no stale selection');
 input('#batch-scope','甲');
 check(!$('#batch-all').hidden&&visible().length===1,'one batch invites other projects');
 pick(0).click();
 $('#batch-all').click();
 check(visible().length===7&&pick(0).checked&&!link(),'show all keeps the first batch');
 pick(1).click();checkURL([0,1]);
 $('#run-form [data-do=close]').click()
}

export function keyboardPage(){
 return batchPage().replace('<script>',()=>`<script>Object.defineProperty(navigator,'standalone',{value:true});`)
}
export async function exerciseSourceKeyboard(w){
 const doc=w.document,$=s=>doc.querySelector(s),sleep=ms=>new Promise(done=>w.setTimeout(done,ms));
 for(let i=0;i<60&&!$('#project');i++)await sleep(8);
 $('.dash-actions [data-do=new]').click();
 $('.qr-use').click();
 for(const a of doc.getAnimations())a.finish();
 const search=$('#qr-find');
 search.focus();
 Object.defineProperty(w.visualViewport,'height',{configurable:true,value:320});
 w.visualViewport.dispatchEvent(new w.Event('resize'));
 await sleep(64);
 search.value='卡片 1';search.dispatchEvent(new w.Event('input',{bubbles:true}));
 await sleep(64);
 const choice=$('#qr-matches button');
 const bounds=$('#qr-matches').getBoundingClientRect(),action=$('#run-form [type=submit]').getBoundingClientRect();
 if(!choice||bounds.bottom>Math.min(320,action.top)+1)throw Error('reuse results behind keyboard or submit');
 const box=choice.getBoundingClientRect(),y=(Math.max(bounds.top,box.top)+Math.min(bounds.bottom,box.bottom))/2;
 if(!choice.contains(doc.elementFromPoint(box.x+box.width/2,y)))throw Error('reuse result unreachable');
}
