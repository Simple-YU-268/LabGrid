'use strict';
// Shared by the live execution form and the offline workbook.
function recordInputs({$,btn,options,dialog,now,when}){
 function tableRow(f,row=[]){
  return `<tr>${f.options.map((h,i)=>`<td><input name="cell" aria-label="${safe(h)}" maxlength="100" value="${safe(row[i])}"></td>`).join('')}
   <td>${btn('removeRow','删除','','action')}</td></tr>`
 }
 function control(f,v,n){
  const name='answer'+n,id=`name="${name}"`,title=safe(f.label)+(f.required?' *':'');
  const wrap=control=>`<label class="field">${title}${control}</label>`;
  const value=`value="${safe(v)}"`;
  switch(f.type){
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
  return Object.fromEntries(fields.map((f,n)=>{
     const key='answer'+n;
     if(f.type==='table')return [f.id,Array.from($(key).rows,r=>Array.from(r.querySelectorAll('input'),z=>z.value)).filter(row=>row.some(c=>c.trim()))];
     if(f.type==='multi')return [f.id,Array.from(dialog.querySelectorAll(`[name="${key}"]:checked`),z=>z.value)];
     return [f.id,f.type==='check'?!!data[key]:data[key]]
    }));
 }
 function bind(form,fields){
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
