(()=>{
'use strict';
const supported='[data-formula],#details,#name,#mat,#note,#memo,#why,#msg,#reason,#name0,#name1,#name2,#name3,#name4,#medium,#medLot,#strain,#docName,#savedName,#tc-label';
const dlg=document.createElement('dialog');
dlg.id='cf-pop';dlg.setAttribute('aria-labelledby','cf-head');document.body.appendChild(dlg);
const presets=['H2O','C6H12O6','NaCl','KH2PO4','MgSO4·7H2O','CaCO3','SO4^2-','Fe3+'];
const chip=(s,label=s)=>`<button type="button" data-add="${safe(s)}">${safe(label)}</button>`;
dlg.innerHTML=`<div class="between"><h2 id="cf-head">化学式快捷输入</h2><button class="btn only" data-cf="close" aria-label="关闭化学式">${icon('x')}</button></div>
  <div class="cf-guide">输入 H2SO4 或 SO4^2-，下方会显示插入效果。</div>
  <label class="field">化学式<textarea id="cf-input" rows="2" spellcheck="false" placeholder="在此输入，或点选下方常用式"></textarea></label>
  <div class="cf-strip"><button type="button" data-cf="sub">X₂ 下标</button><button type="button" data-cf="sup">X² 上标</button>${['·','⁺','⁻','→','±','μ','°C'].map(x=>chip(x)).join('')}<button data-cf="clear">清空</button></div>
  <div id="cf-pad" class="cf-strip" hidden></div>
  <div class="cf-sample"><div class="between"><span>插入预览</span><label class="flex"><input type="checkbox" id="cf-smart" checked>自动排版</label></div><output id="cf-preview" for="cf-input"></output></div>
  <div class="cf-tag">常用化学式</div><div class="cf-strip">${presets.map(x=>chip(x,ChemFormat.format(x))).join('')}</div>
  <p class="cf-guide">选中数字后可直接改上下标。按 Alt + = 打开，按 Ctrl / ⌘ + Enter 插入。</p>
  <p id="cf-error" role="alert"></p>
  <div class="cf-actions"><button class="btn" data-cf="close">取消</button><button class="btn primary" data-cf="insert">插入化学式</button></div>`;
const raw=dlg.querySelector('#cf-input'), pad=dlg.querySelector('#cf-pad'),preview=dlg.querySelector('#cf-preview'),smart=dlg.querySelector('#cf-smart'),error=dlg.querySelector('#cf-error'),apply=dlg.querySelector('[data-cf="insert"]');
let target,start,end,manual='';
function render(){
  const result=smart.checked?ChemFormat.format(raw.value):raw.value;
  preview.textContent=result||'—';
  const tooLong=target&&target.maxLength>0&&target.value.length-(end-start)+result.length>target.maxLength;
  error.textContent=tooLong?'超过原字段的 '+target.maxLength+' 字限制，请缩短后再插入。':'';
  apply.disabled=!result.trim()||!!tooLong;
}
function open(z){
  target=z;start=z.selectionStart??z.value.length;end=z.selectionEnd??start;
  raw.value=z.value.slice(start,end);smart.checked=true;manual='';pad.hidden=true;
  dlg.querySelectorAll('[data-cf="sub"],[data-cf="sup"]').forEach(b=>b.setAttribute('aria-pressed','false'));
  render();dlg.showModal();raw.focus();raw.setSelectionRange(raw.value.length,raw.value.length);
}
function insert(){
  if(apply.disabled||!target?.isConnected)return;
  const z=target,text=preview.textContent;
  dlg.close();z.focus({preventScroll:true});z.setRangeText(text,start,end,'end');
  z.dispatchEvent(new Event('input',{bubbles:true}));z.dispatchEvent(new Event('change',{bubbles:true}));
}
dlg.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  const cmd=b.dataset.cf,chosen=raw.value.slice(raw.selectionStart,raw.selectionEnd);
  if(cmd==='close'){dlg.close();return}
  if(cmd==='insert'){insert();return}
  if(cmd==='clear')raw.value='';
  if(b.hasAttribute('data-add'))raw.setRangeText(b.dataset.add,raw.selectionStart,raw.selectionEnd,'end');
  if(cmd==='sub'||cmd==='sup'){
    if(chosen)raw.setRangeText(ChemFormat[cmd](chosen),raw.selectionStart,raw.selectionEnd,'end');
    else{
      manual=manual===cmd?'':cmd;
      pad.hidden=!manual;
      if(manual)pad.innerHTML=[...'0123456789+-'].map(x=>chip(ChemFormat[cmd](x))).join('');
      dlg.querySelectorAll('[data-cf="sub"],[data-cf="sup"]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.cf===manual)));
    }
  }
  raw.focus();render();
});
raw.addEventListener('input',render);smart.addEventListener('change',render);
document.addEventListener('keydown',e=>{
  if(e.isComposing)return;
  if(dlg.open&&(e.metaKey||e.ctrlKey)&&e.key==='Enter'){e.preventDefault();insert()}
  else if(!dlg.open&&e.altKey&&(e.code==='Equal'||e.key==='=')&&e.target.matches(supported)){e.preventDefault();open(e.target)}
});
function mount(root){
  if(root.nodeType!==1||root===dlg||dlg.contains(root))return;
  const fields=root.matches(supported)?[root]:root.querySelectorAll(supported);
  for(const z of fields){
    if(z.readOnly||z.disabled||z.dataset.cfBound||!z.matches('textarea,input[type="text"],input:not([type])'))continue;
    const label=z.closest('label.field');if(!label)continue;
    z.dataset.cfBound='1';
    const wrap=document.createElement('div'),b=document.createElement('button');
    wrap.className='cf-wrap';b.type='button';b.className='cf-open';
    b.setAttribute('aria-label',label.firstChild.textContent.trim()+' · 化学式快捷输入');
    b.title='化学式快捷输入 (Alt + =)';b.innerHTML='H₂O <span>化学式</span>';
    b.addEventListener('mousedown',e=>e.preventDefault());b.addEventListener('click',()=>open(z));
    label.before(wrap);wrap.append(label,b);
  }
}
mount(document.body);
new MutationObserver(mutations=>{for(const m of mutations)for(const n of m.addedNodes)mount(n)})
  .observe(document.body,{childList:true,subtree:true});
})();
