'use strict';
// Shared by the online form, history and offline queue.
function sampleText(rows,unit){
 return ['\n组别 | 样品编号 | 重复 | 读数'+(unit?' ['+unit+']':'')+' | 观测时间',...rows.map(r=>
  [r.group,r.sample,r.repeat,r.value,r.observed.replace('T',' ')].map(x=>x||'—').join(' | '))].join('\n')
}

// Excel clipboard values keep leading zeroes in identifiers and decimal strings.
// Read all pasted lines before changing the form, so a bad line never loses work.
function parseSamplePaste(text,field){
 if(text.length>20000)throw Error('粘贴的内容过长，请每次粘贴最多 50 行。');
 const rows=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').replace(/\n$/,'').split('\n').map(line=>line.split('\t').map(s=>s.trim()));
 const headers={组别:'group',分组:'group',组:'group',样品号:'sample',样品编号:'sample',样品:'sample',重复:'repeat',重复编号:'repeat',读数:'value',数值:'value',观测时间:'observed'};
 const header=rows[0].map(name=>{
  const key=name.replace(/\s*\[[^\]]+\]$/,'');
  return Object.hasOwn(headers,key)?headers[key]:key===field.label?'value':null
 });
 let keys;
 if(header.includes('value')&&header.every(Boolean)){
  const unit=rows[0][header.indexOf('value')].match(/\[([^\]]+)\]$/)?.[1];
  if(unit&&unit!==field.unit)throw Error('粘贴的读数单位与字段单位不同。');
  if(new Set(header).size!==header.length)throw Error('表头有重复列。');
  keys=header;rows.shift()
 }else keys=[null,['value'],['sample','value'],['group','sample','value'],['group','sample','repeat','value'],['group','sample','repeat','value','observed']][rows[0].length];
 if(rows.length>50)throw Error('每轮最多 50 行，未粘贴。');
 if(!keys||!rows.length||rows.some(r=>r.length!==keys.length))throw Error('请按粘贴说明排列各列，保持每行的列数一致。');
 return rows.map((cells,i)=>{
  const row=Object.fromEntries(keys.map((key,j)=>[key,cells[j]]));
  if('observed' in row)row.observed=row.observed.replace(' ','T');
  if(cells.some(s=>s.length>40||s.includes('\0')))throw Error('第 '+(i+1)+' 行有无效或过长的内容。');
  if(keys.includes('sample')&&!row.sample)throw Error('第 '+(i+1)+' 行缺少样品编号。');
  if(!LabData.valid(row.value,'number'))throw Error('请检查第 '+(i+1)+' 行的读数。');
  if(row.observed&&(!LabData.valid(row.observed,'time')||row.observed<'2020'||row.observed>='2101'))throw Error('第 '+(i+1)+' 行时间格式应为 YYYY-MM-DD HH:mm。');
  return row
 })
}

// Shared by the live execution form and the offline workbook.
function recordInputs({$,btn,options,dialog,now,when}){
 const sampleLabels={group:'组别',sample:'样品编号',value:'读数',repeat:'重复编号',observed:'观测时间'};
 const sampleKeys=Object.keys(sampleLabels);
 const sampleValue=(el,k)=>el.querySelector('[data-sample="'+k+'"]');
 const sampleRows=box=>Array.from(box.querySelectorAll('.sample-row'));
 const readSample=el=>Object.fromEntries([['id',el.dataset.id],...sampleKeys.map(k=>[k,sampleValue(el,k).value.trim()])]);
 const filled=r=>sampleKeys.some(k=>r[k]);
 // Record IDs are independent of editable sample labels and row position.
 function sampleId(){
  if(crypto.randomUUID)return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('')
 }
 function sampleRow(r={},i=0){
  const id=r.id||sampleId(),extra=[r.repeat?'重复 '+r.repeat:'',r.observed?.replace('T',' ')].filter(Boolean).join(' · ');
  const input=k=>`<input data-sample="${k}" name="sample-${k}" aria-label="第 ${i+1} 行${sampleLabels[k]}" value="${safe(r[k])}"
   ${k==='observed'?'type="datetime-local" min="2020-01-01T00:00" max="2100-12-31T23:59"':'maxlength="40" autocomplete="off"'}${k==='value'?' inputmode="decimal"':''}>`;
  return `<div class="sample-row" data-id="${safe(id)}">
   ${input('group')}${input('sample')}${input('value')}
   <button type="button" data-sample-action="details" title="重复、时间与移除" aria-controls="sample-opt-${safe(id)}" aria-expanded="false" aria-label="第 ${i+1} 行更多设置">
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>
   </button>
   <small class="sample-meta">${safe(extra)}</small>
   <div class="sample-extra" id="sample-opt-${safe(id)}" hidden>
    <label>重复编号${input('repeat')}</label>
    <label>观测时间 · 北京时间${input('observed')}</label>
    <div class="sample-tools">
     <button type="button" data-sample-action="time">填入当前时间</button>
     <button type="button" data-sample-action="remove">移除</button>
    </div>
   </div>
  </div>`
 }
 function samples(f,v,n,title){
  const rows=v?.length?v:[{}];
  return `<div class="sample-inputs" id="answer${n}" role="group" aria-labelledby="sample-title">
   <div class="sample-tools"><b id="sample-title">${title}${f.unit?' · '+safe(f.unit):''}</b><small data-sample-count>${rows.length} 行</small></div>
   <div class="sample-columns" aria-hidden="true"><span>组别</span><span>样品编号</span><span>读数</span></div>
   <div class="sample-list">${rows.map(sampleRow).join('')}</div>
   <div role="alert" class="sample-warning"></div>
   <div class="sample-tools">
    <button type="button" data-sample-action="add"><svg viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14M12 5v14"/></svg>添加样品</button>
    <button type="button" data-sample-action="undo" hidden>撤销移除</button>
    <button type="button" data-sample-action="help" aria-expanded="false" aria-controls="sample-help">粘贴说明</button>
   </div>
   <p id="sample-help" hidden>从 Excel 复制到任一格，最多 50 行。按组别、样品编号、重复编号（可省略）、读数排列。已有清单时，可只粘贴一列读数。点每行的「…」填写重复编号和观测时间。</p>
  </div>`
 }
 function sampleError(box,message,input){
  box.querySelector('.sample-warning').textContent=message;
  if(input){
   input.focus();
   input.scrollIntoView?.({block:'nearest'});
   input.setCustomValidity(message);
   input.reportValidity();
   input.setCustomValidity('')
  }else box.querySelector('.sample-warning').scrollIntoView?.({block:'nearest'});
  return null
 }
 function readSamples(box,required){
  const result=[];
  for(const [i,el] of sampleRows(box).entries()){
   const row=readSample(el);
   if(!filled(row))continue;
   if(!row.sample)return sampleError(box,'请填写第 '+(i+1)+' 行样品编号。',sampleValue(el,'sample'));
   if((required&&!row.value)||!LabData.valid(row.value,'number'))return sampleError(box,'请检查第 '+(i+1)+' 行读数。',sampleValue(el,'value'));
   result.push(row)
  }
  if(required&&!result.length)return sampleError(box,'请至少填写一个样品和读数。',sampleValue(box,'sample'));
  return result
 }
 function bindSamples(box,field){
  const list=box.querySelector('.sample-list'),undo=box.querySelector('[data-sample-action=undo]');
  let removed;
  const changed=()=>{
   const rows=sampleRows(box);
   box.querySelector('[data-sample-count]').textContent=rows.length+' 行';
   rows.forEach((row,i)=>{
    for(const k of sampleKeys)sampleValue(row,k).setAttribute('aria-label','第 '+(i+1)+' 行'+sampleLabels[k]);
    row.querySelector('[data-sample-action=details]').setAttribute('aria-label','第 '+(i+1)+' 行更多设置')
   });
   box.dispatchEvent(new Event('input',{bubbles:true}))
  };
  box.addEventListener('input',()=>box.querySelector('.sample-warning').textContent='');
  box.addEventListener('invalid',e=>{
   const panel=e.target.closest('.sample-extra');
   if(panel?.hidden){
    panel.hidden=false;
    panel.closest('.sample-row').querySelector('[data-sample-action=details]').setAttribute('aria-expanded','true')
   }
  },true);
  // Keep rapid entry on the keyboard without submitting the whole round.
  box.addEventListener('keydown',e=>{
   const key=e.target.dataset.sample;
   if(e.key!=='Enter'||!key||e.isComposing||e.keyCode===229)return;
   e.preventDefault();
   const row=e.target.closest('.sample-row'),next=row.nextElementSibling;
   if(key==='group')sampleValue(row,'sample').focus();
   else if(key==='sample')sampleValue(row,'value').focus();
   else if(key==='repeat')sampleValue(row,'observed').focus();
   else if(next)sampleValue(next,sampleValue(next,'sample').value?'value':'sample').focus();
   else if(filled(readSample(row)))box.querySelector('[data-sample-action=add]').click()
  });
  box.addEventListener('click',e=>{
   const button=e.target.closest('[data-sample-action]');if(!button)return;
   const action=button.dataset.sampleAction,row=button.closest('.sample-row');
   const rows=sampleRows(box);
   if(action==='details'||action==='help'){
    const panel=$(button.getAttribute('aria-controls'));
    if(row&&action==='details'){
     const {repeat,observed}=readSample(row);
     row.querySelector('.sample-meta').textContent=[repeat?'重复 '+repeat:'',observed.replace('T',' ')].filter(Boolean).join(' · ')
    }
    panel.hidden=!panel.hidden;
    button.setAttribute('aria-expanded',String(!panel.hidden));return
   }
   if(action==='time')sampleValue(row,'observed').value=when(now());
   if(action==='remove'){
    const index=rows.indexOf(row);
    const target=row.nextElementSibling||row.previousElementSibling;
    if(filled(readSample(row))){removed={row,index};undo.hidden=false}
    if(target)row.remove();else row.outerHTML=sampleRow();
    sampleValue(target||list.firstElementChild,'sample').focus()
   }
   if(action==='add'||action==='undo'){
    if(action==='undo'&&rows.length===1&&!filled(readSample(rows[0])))list.replaceChildren();
    if(list.children.length>=50)return sampleError(box,'每轮最多 50 行。');
    if(action==='undo'){
     list.insertBefore(removed.row,list.children[removed.index]||null);
     sampleValue(removed.row,'sample').focus();
     removed=null;undo.hidden=true
    }else{
     list.insertAdjacentHTML('beforeend',sampleRow({},rows.length));
     sampleValue(list.lastElementChild,'group').focus()
    }
   }
   changed()
  });
  box.addEventListener('paste',e=>{
   const text=e.clipboardData?.getData('text/plain');
   if(!e.target.dataset.sample||!text||!/[\t\n\r]/.test(text))return;
   e.preventDefault();
   const rows=sampleRows(box),start=rows.indexOf(e.target.closest('.sample-row'));
   let values;
   try{values=parseSamplePaste(text,field)}catch(err){return sampleError(box,err.message,e.target)}
   if(start+values.length>50)return sampleError(box,'每轮最多 50 行，未粘贴。',e.target);
   const targets=values.map((_,i)=>rows[start+i]&&readSample(rows[start+i]));
   if(values.some((v,i)=>targets[i]&&Object.entries(v).some(([k,x])=>targets[i][k]&&targets[i][k]!==x))&&
      !confirm('粘贴会替换已有内容，继续吗？'))return;
   for(const [i,v] of values.entries()){
    const next={...targets[i],...v};
    if(rows[start+i])rows[start+i].outerHTML=sampleRow(next,start+i);
    else list.insertAdjacentHTML('beforeend',sampleRow(next,start+i))
   }
   changed();
   const blank=sampleRows(box).slice(start,start+values.length).find(row=>!sampleValue(row,'sample').value);
   sampleValue(blank||list.children[start],blank?'sample':'value').focus({preventScroll:true})
  })
 }
 function tableRow(f,row=[]){
  return `<tr>${f.options.map((h,i)=>`<td><input name="cell" aria-label="${safe(h)}" maxlength="100" value="${safe(row[i])}"></td>`).join('')}
   <td>${btn('removeRow','删除','','action')}</td></tr>`
 }
 function control(f,v,n){
  const name='answer'+n,id=`name="${name}"`,title=safe(f.label)+(f.required?' *':'');
  const wrap=control=>`<label class="field">${title}${control}</label>`;
  const value=`value="${safe(v)}"`;
  switch(f.type){
   case 'samples':return samples(f,v,n,title);
   case 'number':return wrap(`<input ${id} ${value} inputmode="decimal" maxlength="40" placeholder="${safe(f.unit)||'请输入数值'}">
    <small>${safe(f.unit)} ${f.min!==null?'最小 '+f.min:''} ${f.max!==null?'最大 '+f.max:''} ${f.precision!==null?'最多 '+f.precision+' 位小数':''}</small>`);
   case 'time':return wrap(`<input type="datetime-local" ${id} ${value}><button type="button" class="action" data-now="${name}">填入当前时间</button>`);
   case 'memo':return wrap(`<textarea data-formula ${id} maxlength="2000" rows="3">${safe(v)}</textarea>`);
   case 'choice':return wrap(`<select ${id}>${options([['','请选择'],...f.options.map(x=>[x,x])],v)}</select>`);
   case 'check':return `<label class="flex"><input type="checkbox" ${id} ${v?'checked':''}>${title}</label>`;
   case 'multi':return `<div><b>${title}</b><div class="row">${f.options.map(x=>`<label class="flex"><input type="checkbox" ${id} value="${safe(x)}" ${v?.includes(x)?'checked':''}>${safe(x)}</label>`).join('')}</div></div>`;
   case 'table':return `<div><div class="between"><b>${title}</b>${btn('addRow','添加行','plus','action',`data-row="${n}"`)}</div>
    <div class="scroll"><table class="exec-table"><thead><tr>${f.options.map(x=>`<th>${safe(x)}</th>`).join('')}<th></th></tr></thead>
    <tbody id="${name}">${(v?.length?v:[[]]).map(row=>tableRow(f,row)).join('')}</tbody></table></div></div>`;
   default:return wrap(`<input data-formula ${id} ${value} maxlength="200">`);
  }
 }
 function readAnswers(fields,data){
  const sampleIndex=fields.findIndex(f=>f.type==='samples');
  const values=sampleIndex>=0?readSamples($('answer'+sampleIndex),fields[sampleIndex].required&&data.status==='done'):[];
  if(!values)return null;
  return Object.fromEntries(fields.map((f,n)=>{
     const key='answer'+n;
     if(f.type==='samples')return [f.id,values];
     if(f.type==='table')return [f.id,Array.from($(key).rows,r=>Array.from(r.querySelectorAll('input'),z=>z.value)).filter(row=>row.some(c=>c.trim()))];
     if(f.type==='multi')return [f.id,Array.from(dialog.querySelectorAll(`[name="${key}"]:checked`),z=>z.value)];
     return [f.id,f.type==='check'?!!data[key]:data[key]]
    }));
 }
 function bind(form,fields){
  fields.forEach((f,i)=>{if(f.type==='samples')bindSamples($('answer'+i),f)});
  form.onclick=e=>{
   const b=e.target.closest('button');if(!b)return;
   if(b.dataset.now)form.elements[b.dataset.now].value=when(now());
   if(b.dataset.do==='removeRow')b.closest('tr').remove();
   if(b.dataset.row){
    const table=$('answer'+b.dataset.row);
    if(table.rows.length<50)table.insertAdjacentHTML('beforeend',tableRow(fields[b.dataset.row]));
    else $('run-error').textContent='每张表最多 50 行'
   }
  }
 }
 return {control,readAnswers,bind}
}
