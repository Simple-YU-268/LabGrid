'use strict';
(()=>{
 const by=id=>document.getElementById(id);
 const articles=Array.from(document.querySelectorAll('article'));
 const links=Array.from(document.querySelectorAll('#contents a'));
 const items=articles.flatMap(page=>[page,...page.querySelectorAll('section')]);
 const query=by('wiki-query'),results=by('results'),matches=by('matches'),menu=by('contents');
 const narrow=matchMedia('(max-width: 760px)');
 const index=items.map(el=>{
  const title=el.firstElementChild.textContent;
  const text=Array.from(el.children).filter(x=>x.tagName!=='SECTION').map(x=>x.textContent).join(' ');
  return {el,title,terms:text.toLowerCase()}
 });
 function search(){
  results.replaceChildren();
  const term=query.value.trim().toLowerCase();
  if(!term){matches.textContent='';return}
  const hits=index.filter(r=>r.terms.includes(term));
  hits.sort((a,b)=>Number(b.title.toLowerCase().includes(term))-Number(a.title.toLowerCase().includes(term)));
  for(const {el,title} of hits){
   const link=document.createElement('a');
   link.href='#'+el.id;
   link.textContent=title;
   if(el.tagName==='SECTION'){
    const label=document.createElement('small');
    label.textContent=el.closest('article').querySelector('h1').textContent;
    link.append(label)
   }
   results.append(link)
  }
  matches.textContent=hits.length?'找到 '+hits.length+' 处匹配':'没有匹配项，试试“步骤”或“图表”。'
 }
 function navigate(focus){
  const item=items.find(el=>el.id===location.hash.slice(1))||articles[0];
  const current=item.closest('article');
  current.toggleAttribute('data-arrive',focus&&current.hidden);
  articles.forEach(a=>a.hidden=a!==current);
  for(const link of links){
   if(link.hash==='#'+current.id)link.setAttribute('aria-current','page');
   else link.removeAttribute('aria-current')
  }
  menu.open=!narrow.matches;
  query.value='';search();
  document.title=current.querySelector('h1').textContent+(current===articles[0]?'':' · 知格');
  if(focus)item.firstElementChild.focus({preventScroll:true});
  if(item===current)window.scrollTo(0,0);
  else item.scrollIntoView({block:'start'})
 }
 by('find').hidden=false;
 query.addEventListener('input',search);
 query.addEventListener('keydown',e=>{
  if(e.key==='Enter'&&results.firstElementChild&&!e.isComposing)results.firstElementChild.click()
 });
 addEventListener('hashchange',()=>navigate(true));
 document.addEventListener('click',e=>{
  if(e.target.closest('a[href^="#"]')?.hash===location.hash){e.preventDefault();navigate(true)}
 });
 narrow.addEventListener('change',()=>menu.open=!narrow.matches);
 const copy=by('copy-example');
 if(copy){
  copy.hidden=false;
  copy.addEventListener('click',async()=>{
   const table=copy.previousElementSibling;
   const values=Array.from(table.rows,r=>Array.from(r.cells,c=>c.textContent).join('\t')).join('\n');
   try{
    await navigator.clipboard.writeText(values);
    by('copy-status').textContent='已复制，可粘贴到「导入数据」。'
   }catch{
    const range=document.createRange();range.selectNodeContents(table);
    const selected=getSelection();selected.removeAllRanges();selected.addRange(range);
    by('copy-status').textContent='已选中表格，请手动复制。'
   }
  })
 }
 navigate(false)
})();
