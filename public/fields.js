// Field IDs survive renames and reordering, while every repetition has its own answers.
function fieldPanel(node){
 const fields=node.recordFields||[];
 return `<div class="timing"><div class="between"><h3>${icon('note')} 记录表单</h3>
  ${btn('addField','添加字段','plus','action',fields.length>=20)}</div>
  ${fields.map((f,i)=>`<div class="between field-row"><span>${safe(f.label)}${f.required?' *':''}<small>${Schedule.fieldTypes[f.type]} ${safe(f.unit)}</small></span>
  <div class="flex">${iconBtn('upField:'+i,'上移','up','',!i)}${btn('editField:'+i,'编辑','','action')}${iconBtn('dropField:'+i,'移除字段','trash','danger')}</div></div>`).join('')}
  <p class="fine">${fields.length?'* 完成任务时必填。每一轮独立记录。':'添加数值、选择或表格等字段，在工作台「执行」中填写。'}</p></div>`
}
function editField(index){
 const original=curr().recordFields?.[index];
 const hasSamples=curr().recordFields?.some((f,i)=>i!==index&&f.type==='samples');
 box(original?'编辑字段':'添加字段',`<div class="stack">
  ${field('字段名称','field-name',original?.label||'','maxlength="40"')}
  ${options('记录类型','field-kind',Object.entries(S.fieldTypes).filter(([type])=>!hasSamples||type!=='samples'),original?.type||'number')}
  <div id="field-settings" class="stack"></div>
  <label class="toggle"><input type="checkbox" id="field-required" ${original?.required?'checked':''}>完成任务前必须填写</label></div>`,'saveField:'+index,'保存字段');
 function settings(){
  const kind=val('field-kind'),f=original?.type===kind?original:{};
  $('field-settings').innerHTML=kind==='number'?`<div class="two">
   ${field('单位','field-unit',f.unit,'maxlength="16"')}
   ${field('最多小数位','field-precision',f.precision,'min="0" max="8" placeholder="不限"','number')}
   ${field('最小值','field-min',f.min,'step="any"','number')}${field('最大值','field-max',f.max,'step="any"','number')}</div>`:
   kind==='samples'?field('单位','field-unit',f.unit,'maxlength="16"')+'<p class="sub">每行一个样品，可分组、填写重复编号和观测时间。</p>':
   ['choice','multi','table'].includes(kind)?`<label class="field">${kind==='table'?'列名，最多 8 列':'选项，最多 20 项'} · 每行一项<textarea id="field-options" rows="5">${safe(f.options?.join('\n'))}</textarea></label>`:'';
 }
 $('field-kind').onchange=settings;settings()
}
function saveField(index){
 const type=val('field-kind'),old=curr().recordFields?.[index];
 const f={id:old?.type===type?old.id:S.id(),type,label:val('field-name'),required:$('field-required').checked};
 if(type==='number'||type==='samples')f.unit=val('field-unit');
 if(type==='number'){
  for(const key of ['min','max','precision']){
   const el=$('field-'+key);
   if(!el.checkValidity())return el.reportValidity();
   f[key]=el.value===''?null:el.valueAsNumber
  }
 }
 if($('field-options'))f.options=val('field-options').split('\n').map(x=>x.trim()).filter(Boolean);
 changeStep(n=>{n.recordFields??=[];n.recordFields[index]=f})
}
