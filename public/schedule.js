'use strict';
// A template uses Beijing wall times. Do arithmetic in integer minutes.
const Schedule=(()=>{
 const unit=60000, clock=()=>Math.floor((Date.now()+8*3600000)/unit),time=m=>new Date(m*unit).toISOString().slice(0,16);
 const minute=str=>Date.parse(str+':00Z')/unit;
 const id=()=>Math.random().toString(36).slice(2,11)+Date.now().toString(36).slice(-5);
 const types=['准备','核对','操作','登记','复核','归档'];
 const fixed=v=>typeof v==='string'&&/^(20[2-9]\d|2100)-\d\d-\d\dT\d\d:\d\d$/.test(v)&&Number.isFinite(minute(v))&&time(minute(v))===v;
 function base(t0=time(Math.floor(clock()/1440)*1440+3*1440+540)){
  const node=(key,kind,name,offset,len,details,alerts=[15],opt={})=>({key,kind,name,offset,len,details,alerts,mode:'relative',base:'',fixed:t0,count:1,gap:1440,...opt});
  return {title:'批次记录与归档',id:id(),t0,revision:1,nodes:[
   node('prep',0,'创建批次',-90,30,'核对记录人、分组名称和批次编号。',[60]),
   node('seed',1,'文档核对',-60,30,'标记参考文件版本，检查登记表是否齐全。',[15]),
   node('start',2,'批次启动',0,15,'登记实际起点，如有调整可修改全局 T0。',[15,0]),
   node('sample',3,'分轮登记',60,15,'按清单登记样品标签和记录时间，单独标记有疑问的项目。',[30,0],{count:5,gap:60}),
   node('material',1,'核对编号',150,15,'对照清单检查记录编号，标记重复或缺失的条目。',[15]),
   node('finish',5,'批次收尾',0,15,'确认台账和批次日志完整。',[0],{mode:'after',base:'sample'}),
   node('hplc',4,'数据复核',0,30,'按编号核对读数来源、原始文件和缺项说明。',[60,15],{mode:'after',base:'finish'}),
   node('archive',5,'归档实验记录',0,15,'保存批次小结并导出记录。',[],{mode:'after',base:'hplc'})
  ]}
 }
 const clone=o=>JSON.parse(JSON.stringify(o));
 function requireThat(ok,message){if(!ok)throw Error(message)}
 const whole=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
 const validAlerts=a=>Array.isArray(a)&&a.length<=8&&a.every(m=>whole(m,0,43200))&&new Set(a).size===a.length;
 const validKey=k=>typeof k==='string'&&/^[A-Za-z0-9_-]{1,44}$/.test(k);
 // Conditional routes are declarative data. Never execute user expressions.
 const ops={manual:'手动选择',gt:'>',gte:'≥',eq:'=',lte:'≤',lt:'<'};
 const finite=v=>typeof v==='number'&&Number.isFinite(v);
 function outcome(c){
  if(!c||c.value===null)return null;
  if(c.op==='manual')return c.value;
  const a=c.value,b=c.threshold;
  return {gt:a>b,gte:a>=b,eq:a===b,lte:a<=b,lt:a<b}[c.op]?'yes':'no'
 }
 function parents(s){return s.mode==='after'?[s.base,...(s.flow?.wait||[])]:s.mode==='parallel'?[s.base]:[]}
 function clearLinks(s){
  s.base='';
  if(s.flow){delete s.flow.wait;delete s.flow.path}
  return s
 }
 function resetDecisions(doc,keepRoster=false){
  for(const s of doc.nodes){
   if(s.flow?.condition)s.flow.condition.value=null;
   // Reusable templates and simulations contain the form, not the sample list.
   if(!keepRoster)delete s.sampleRoster
  }
  return doc
 }
 const fieldTypes={text:'短文本',memo:'长文本',number:'数值',choice:'单选',multi:'多选',check:'勾选',time:'日期时间',table:'表格',samples:'多样品读数'};
 // A row ID stays stable through corrections. A sample number is a label,
 // so repeated measurements of the same sample may have different row IDs.
 function validSampleRows(rows,readings=false){
  const ids=new Set(),keys=['id','group','sample','repeat'];
  if(readings)keys.push('value','observed');
  return Array.isArray(rows)&&rows.length<=50&&rows.every(r=>{
   if(!r||!validKey(r.id)||ids.has(r.id)||Object.keys(r).some(k=>!keys.includes(k)))return false;
   ids.add(r.id);
   return [r.group,r.sample,r.repeat].every(v=>typeof v==='string'&&v.length<=40&&!/[\r\n\t\0]/.test(v)&&v===v.trim())&&r.sample!==''
  })
 }
 function checkFields(fields=[]){
  requireThat(Array.isArray(fields)&&fields.length<=20,'每步最多设置 20 个字段。');
  requireThat(fields.filter(f=>f?.type==='samples').length<=1,'每一步只能添加一个多样品读数字段。');
  const ids=new Set(),names=new Set();
  for(const f of fields){
   requireThat(f&&validKey(f.id)&&!ids.has(f.id)&&typeof f.label==='string'&&f.label.trim()&&f.label.length<=40&&!names.has(f.label.trim())&&
    typeof f.type==='string'&&Object.hasOwn(fieldTypes,f.type)&&typeof f.required==='boolean','请核对字段类型、名称，避免重名。');
   const extra=f.type==='samples'?['unit']:f.type==='number'?['unit','min','max','precision']:['choice','multi','table'].includes(f.type)?['options']:[];
   requireThat(Object.keys(f).every(k=>['id','type','required','label',...extra].includes(k)),'表单包含未知属性。');
   ids.add(f.id);names.add(f.label.trim());
   if(f.type==='samples')requireThat(typeof f.unit==='string'&&f.unit.length<=16&&!/[\r\n\t\0]/.test(f.unit+f.label),'请核对多样品读数名称与单位。');
   if(f.type==='number'){
    requireThat(typeof f.unit==='string'&&f.unit.length<=16&&[f.min,f.max].every(n=>n===null||finite(n))&&
     (f.min===null||f.max===null||f.min<=f.max)&&(f.precision===null||whole(f.precision,0,8)),'请检查单位、数值范围及小数位。');
   }
   if(['choice','multi','table'].includes(f.type)){
    const xs=f.options;
    requireThat(Array.isArray(xs)&&xs.length>0&&xs.length<=(f.type==='table'?8:20)&&new Set(xs).size===xs.length&&
     xs.every(x=>typeof x==='string'&&x.trim()&&x.length<=40),'请填入不重复的选项或列名，每项最多 40 字。');
   }
  }
 }
 function checkLogic(s){
  const f=s.flow;
  if(f===undefined)return;
  requireThat(f&&typeof f==='object'&&!Array.isArray(f)&&Object.keys(f).every(k=>['path','condition','wait'].includes(k)),'流程关系格式无效。');
  if(f.wait!==undefined)requireThat(s.mode==='after'&&Array.isArray(f.wait)&&f.wait.length>=1&&f.wait.length<80&&f.wait.every(validKey)&&new Set([s.base,...f.wait]).size===1+f.wait.length,'汇合时请选择不同的前置步骤。');
  if(f.path!==undefined)requireThat(s.mode==='after'&&!f.wait&&['yes','no'].includes(f.path),'条件路径只能跟随一个判断节点。');
  if(f.condition!==undefined){
   const c=f.condition;
   requireThat(c&&typeof c==='object'&&typeof c.label==='string'&&c.label.trim()&&c.label.length<=80&&typeof c.op==='string'&&Object.hasOwn(ops,c.op),'请填写有效的判断条件。');
   requireThat(c.op==='manual'?[null,'yes','no'].includes(c.value):finite(c.threshold)&&(c.value===null||finite(c.value)),'请检查阈值和判定值。')
  }
 }
 // Resource reservations are half-open millisecond intervals. An empty
 // equipment name denotes the person's time. Equipment is always exclusive.
 function occupancy(i){
  if(i.done||i.status==='done'||i.status==='skip'||i.group==='倒计时')return [];
  const {start,presence='full',equipment=''}=i;
  const end=i.end>start?i.end:i.step?start:start+unit;
  if(end<=start)return [];
  const slots=equipment?[{start,end,equipment}]:[];
  if(presence==='edges'&&end-start>10*unit){
   slots.push({start,end:start+5*unit,equipment:''},{start:end-5*unit,end,equipment:''})
  }else if(presence!=='none')slots.push({start,end,equipment:''});
  return slots
 }
 function parallel(a,b){
  return a.lane&&a.lane===b.lane&&a.step!==b.step&&(a.runId??a.run?.id)===(b.runId??b.run?.id)
 }
 function occupancyConflict(a,b,left=-Infinity,right=Infinity,first=occupancy(a),second=occupancy(b)){
  for(const x of first)for(const y of second){
   if(x.equipment!==y.equipment||Math.max(left,x.start,y.start)>=Math.min(right,x.end,y.end))continue;
   if(x.equipment)return '设备重叠 · '+x.equipment;
   if(!parallel(a,b))return '到场时间重叠'
  }
  return ''
 }
 // Only newly occupied minutes can introduce a collision. Existing overlaps
 // may shrink but may not migrate to a different pair, device or time.
 // A task key is unique within one experiment, never across copies of it.
 function equipmentConflict(before,after,otherItems){
  const booked=i=>i.equipment&&occupancy(i).length;
  const old=new Map(before.filter(booked).map(i=>[i.key,i]));
  const active=after.filter(booked);
  const covers=(row,device,start,end)=>row?.equipment===device&&row.start<=start&&row.end>=end;
  const changed=active.filter(i=>!covers(old.get(i.key),i.equipment,i.start,i.end));
  if(!changed.length)return null;
  const slots=new Map();
  for(const i of active.concat(otherItems().filter(booked))){
   if(!slots.has(i.equipment))slots.set(i.equipment,[]);
   slots.get(i.equipment).push(i)
  }
  const stamp=t=>time(t/unit+480).replace('T',' ');
  for(const i of changed){
   const device=i.equipment,peers=slots.get(device);
   for(const peer of peers){
    if(i===peer)continue;
    const start=Math.max(i.start,peer.start),end=Math.min(i.end,peer.end);
    if(start>=end||covers(old.get(i.key),device,start,end)&&
       (peer.runId!=null||covers(old.get(peer.key),device,start,end)))continue;
    // This gap is for the device alone. It does not move dependencies or
    // imply the user is also free to attend.
    const duration=i.end-i.start;
    let next=i.start;
    for(const other of peers.sort((a,b)=>a.start-b.start)){
     if(other.start>=next+duration)break;
     if(other!==i)next=Math.max(next,other.end)
    }
    const title=[peer.runName,peer.title].filter(Boolean).join(' · ');
    const gap=fixed(time((next+duration)/unit+480))?' 设备空档从 '+stamp(next)+' 开始。':'';
    return {equipment:device,start,end,error:'「'+i.title+'」与「'+title+'」占用同一设备「'+device+'」，'+
      stamp(start)+' 至 '+stamp(end)+' 重叠。'+gap}
   }
  }
  return null
 }
 // Both the editor and the server use these same graph and timing rules.
 function calc(doc,{calendar=false,conflicts=true}={}){
  requireThat(doc&&validKey(doc.id)&&whole(doc.revision,1,2000000000)&&Array.isArray(doc.nodes)&&doc.nodes.length<=80&&fixed(doc.t0)&&typeof doc.title==='string'&&doc.title.trim()&&doc.title.length<=50,'模板格式或 T0 无效。');
  requireThat(doc.defaultAlerts===undefined||validAlerts(doc.defaultAlerts),'默认提醒最多 8 个，不能重复，最多提前 30 天。');
  let map=new Map(),done=new Map(),visiting=new Set(),list=[],t0=minute(doc.t0),n=0;
  for(const s of doc.nodes){
   requireThat(s&&validKey(s.key)&&!map.has(s.key)&&whole(s.kind,0,5)&&typeof s.name==='string'&&s.name.trim()&&(calendar||s.name.length<=50)&&typeof s.details==='string'&&s.details.length<=1800,'请核对步骤编号、类型、名称和说明。');
   requireThat(['relative','after','parallel','fixed'].includes(s.mode)&&validKey(s.base||'none')&&typeof s.base==='string'&&fixed(s.fixed)&&whole(s.offset,-525600,525600)&&whole(s.len,0,525600)&&whole(s.count,1,99)&&whole(s.gap,1,525600),'单项时长与间隔最多 365 天，每步可重复 1 至 99 次。');
   checkLogic(s);checkFields(s.recordFields);
   requireThat(s.presence===undefined||['full','edges','none'].includes(s.presence),'请检查到场方式。');
   requireThat(s.timing===undefined||['flexible','clock','strict'].includes(s.timing),'请检查时间约束。');
   requireThat(s.equipment===undefined||typeof s.equipment==='string'&&s.equipment.trim()===s.equipment&&
    s.equipment.length<=40&&!/[\x00-\x1f\x7f]/.test(s.equipment),'设备名最多 40 字，请移除首尾空格或换行。');
   if(s.sampleRoster!==undefined){
    const r=s.sampleRoster;
    requireThat(r&&validKey(r.field)&&Object.keys(r).every(k=>['field','rows'].includes(k))&&validSampleRows(r.rows),'请核对样品清单。');
   }
   requireThat(!['after','parallel'].includes(s.mode)||s.offset>=0,'跟随步骤的等待时间不能小于零。');
   requireThat(validAlerts(s.alerts),'每步最多 8 个提醒，最多提前 30 天。');
   requireThat(s.alertOverride===undefined||typeof s.alertOverride==='boolean','请检查步骤的自定义提醒设置。');
   n+=s.count;map.set(s.key,s)
  }
  requireThat(n<=500,'展开后的日程最多 500 项，请减少重复次数。');
  function resolve(key){
   if(done.has(key))return done.get(key);
   const s=map.get(key);requireThat(!!s,'找不到所依赖的步骤。');requireThat(!visiting.has(key),'步骤不能互相等待，请更换跟随对象。');visiting.add(key);
   const deps=parents(s).map(resolve);
   let state='active',active=deps.filter(x=>x.state==='active');
   if(deps.some(x=>x.state==='pending'))state='pending';
   else if(deps.length&&!active.length)state='skipped';
   if(s.flow?.path){
    const c=deps[0].s.flow?.condition;
    requireThat(c,'条件路径缺少对应的判断节点。');
    if(state==='active'){
     const result=outcome(c);
     if(result===null)state='pending';
     else if(result!==s.flow.path)state='skipped'
    }
   }
   const latest=deps.length?Math.max(...(active.length?active:deps).map(x=>x.end)):t0;
   const anchor=s.mode==='parallel'?deps[0].begin:s.mode==='after'?latest:t0;
   const begin=s.mode==='fixed'?minute(s.fixed):anchor+s.offset;
   const end=begin+(s.count-1)*s.gap+s.len;
   requireThat(fixed(time(begin))&&fixed(time(end)),'请将排期控制在 2020 至 2100 年内。');
   const lane=s.mode==='parallel'?deps[0].lane:key;
   const r={key,s,begin,end,state,anchor,lane};done.set(key,r);visiting.delete(key);return r
  }
  const blocks=doc.nodes.map(s=>resolve(s.key)).sort((a,b)=>a.begin-b.begin);
  for(const b of blocks){
   if(b.state!=='active')continue;
   const {s,key,begin}=b;
   for(let j=0;j<s.count;j++){
    const t=begin+s.gap*j;
    list.push({key,j,uid:key+'-'+j,at:t,until:t+s.len,start:time(t),end:time(t+s.len),title:s.name+(s.count>1?' · 第 '+(j+1)+' 轮':''),detail:s.details,alerts:s.alerts.slice().sort((a,b)=>b-a),kind:s.kind})
   }
  }
  list.sort((a,b)=>a.at-b.at);
  const alerts=list.flatMap(x=>x.alerts.map(m=>({when:x.at-m,lead:m,event:x,aid:x.uid+'_'+m}))).sort((a,b)=>a.when-b.when);
  const pairs=[],overlap=new Set();
  const slots=conflicts&&list.map(x=>{
   const {lane,s}=done.get(x.key);
   return {start:x.at*unit,end:x.until*unit,step:x.key,lane,presence:s.presence,equipment:s.equipment}
  });
  // Occupancy is immutable within this calculation. Reuse the same slots
  // instead of rebuilding arrays for every overlapping pair.
  const reservations=conflicts&&slots.map(occupancy);
  if(conflicts)for(let i=0;i<list.length;i++){
   if(!reservations[i].length)continue;
   let a=list[i];
   for(let j=i+1;j<list.length&&list[j].at<Math.max(a.at+1,a.until);j++){
    const b=list[j];if(!occupancyConflict(slots[i],slots[j],-Infinity,Infinity,reservations[i],reservations[j]))continue;
    overlap.add(a.uid);overlap.add(b.uid);pairs.push([a,b])
   }
  }
  const pending=blocks.filter(b=>b.state==='active'&&b.s.flow?.condition&&outcome(b.s.flow.condition)===null);
  return {blocks,list,alerts,pairs,overlap,t0,pending}
 }
 function detach(doc,key){
  const b=calc(doc);
  for(const v of b.blocks){
   if(!parents(v.s).includes(key))continue;
   const t=v.s,remaining=parents(t).filter(k=>k!==key);
   requireThat(!t.flow?.path,'请先在判断节点移除分支规则，再删除该节点。');
   clearLinks(t);
   if(remaining.length){
    t.base=remaining[0];
    if(remaining.length>1)t.flow.wait=remaining.slice(1)
   }else{
    t.mode='relative';t.offset=v.begin-b.t0;
    if(Math.abs(t.offset)>525600){t.mode='fixed';t.fixed=time(v.begin);t.offset=0}
   }
  }
  doc.nodes=doc.nodes.filter(x=>x.key!==key);
 }
 function offsetBy(doc,key,delta){
  const r=doc.nodes.find(x=>x.key===key);
  if(r.mode==='fixed')r.fixed=time(minute(r.fixed)+delta);
  else r.offset+=delta
 }
 function independent(doc,key,j){
  const b=calc(doc).blocks.find(x=>x.key===key);
  if(!b||b.s.count<2||doc.nodes.length+b.s.count-1>80)throw Error('拆分后步骤数不能超过 80 个。');
  const t=b.s;
  const children=Array.from({length:t.count},(_,i)=>({...clone(t),key:i===0?t.key:id(),name:(t.name.slice(0,40)+' · 第 '+(i+1)+' 轮'),count:1,offset:t.mode==='fixed'?0:t.offset+i*t.gap,fixed:t.mode==='fixed'?time(b.begin+i*t.gap):t.fixed}));
  for(const c of children.slice(0,-1))if(c.flow)delete c.flow.condition;
  for(const v of doc.nodes)if(v.mode==='after'){
   if(v.base===key)v.base=children.at(-1).key;
   if(v.flow?.wait)v.flow.wait=v.flow.wait.map(k=>k===key?children.at(-1).key:k)
  }
  doc.nodes.splice(doc.nodes.indexOf(t),1,...children);return children[j||0].key;
 }
 function adjustment(doc,key,start,len){
  const next=clone(doc),b=calc(next).blocks.find(x=>x.key===key);
  requireThat(b&&fixed(start)&&whole(len,0,525600),'请检查开始时间与持续分钟数。');
  offsetBy(next,key,minute(start)-b.begin);b.s.len=len;
  calc(next);return next
 }
 function changes(before,after){
  const a=new Map(before.list.map(i=>[i.uid,i])),b=new Map(after.list.map(i=>[i.uid,i]));
  return [...new Set([...a.keys(),...b.keys()])].map(uid=>({uid,old:a.get(uid),next:b.get(uid)}))
   .filter(x=>!x.old||!x.next||x.old.at!==x.next.at||x.old.until!==x.next.until);
 }
 // Plan an execution exception without rewriting the template. All quantities
 // below refer to the effective agenda (Unix ms), including earlier deferrals.
 function reschedule(draft,items,{key,start,mode}={}){
  const inRange=t=>Number.isSafeInteger(t)&&t%unit===0&&
   t>=Date.parse('2020-01-01T00:00+08:00')&&t<Date.parse('2101-01-01T00:00+08:00');
  requireThat(['single','follow','avoid'].includes(mode)&&inRange(start),'请核对延期方式与时间。');
  const open=i=>!i.done&&(!i.status||i.status==='open');
  const {blocks}=calc(draft,{calendar:true,conflicts:false});
  const active=new Map(blocks.filter(b=>b.state==='active').map(b=>[b.key,b.s]));
  const agenda=items.map(i=>{
   const n=i.runId==null&&active.get(i.step);
   return n?{...i,presence:n.presence,equipment:n.equipment,timing:n.timing}:i
  });
  const local=new Map(agenda.filter(i=>i.runId==null&&i.step).map(i=>[i.key,i]));
  const selected=local.get(key);
  requireThat(selected&&open(selected),'请选择尚未完成的流程步骤。');
  requireThat(start>selected.start,'延期时间须晚于当前时间安排。');
  const ordered=[],groups=new Map(),movable=new Set();
  // Resolve dependencies before their children even for zero-duration joins
  // or when a previous single delay has reversed the displayed order.
  function visit(s){
   if(groups.has(s.key))return groups.get(s.key);
   const previous=parents(s).filter(k=>active.has(k)).flatMap(k=>visit(active.get(k)));
   const rows=[];
   for(let j=0;j<s.count;j++){
    const item=local.get(JSON.stringify([draft.id,s.key,j]));
    requireThat(item&&item.step===s.key,'排期已变化，请刷新后再试。');
    if(item.status==='skip')continue;
    const deps=[];
    for(const p of previous){
     if(s.mode==='parallel'&&p.j!==0)continue;
     const base=s.mode==='parallel'?0:p.duration;
     deps.push({p,lag:base+(s.offset+j*s.gap)*unit})
    }
    // A skipped round does not shorten the spacing between the others.
    for(const p of rows)deps.push({p,lag:(j-p.j)*s.gap*unit});
    const job={item,j,deps,at:item.start,duration:item.end-item.start};
    if(item===selected)requireThat(s.mode!=='fixed','固定预约请在流程中单独调整。');
    if(item===selected||mode!=='single'&&open(item)&&!(s.timing==='clock'&&s.count>1)&&deps.some(({p})=>movable.has(p.item)))movable.add(item);
    rows.push(job);ordered.push(job)
   }
   groups.set(s.key,rows);
   return rows
  }
  for(const s of active.values())visit(s);
  requireThat(movable.has(selected),'当前步骤尚未生效。');
  const warnings=new Set(),notices=[],changes=[],placed=[];
  const byResource=new Map();
  function reserve(item,sorted){
   for(const segment of occupancy(item)){
    const resource=segment.equipment;
    if(!byResource.has(resource))byResource.set(resource,[]);
    const list=byResource.get(resource);
    const k=sorted?list.findIndex(x=>x.start>segment.start):-1;
    list.splice(k<0?list.length:k,0,{...segment,item})
   }
  }
  for(const i of agenda)if(!movable.has(i))reserve(i,false);
  for(const list of byResource.values())list.sort((a,b)=>a.start-b.start||a.end-b.end);
  // Each reservation has its own cursor, so moving the last five minutes
  // around an appointment also rechecks the first five without skipping gaps.
  function freeSlot(item,duration,at){
   const spans=occupancy({...item,start:0,end:duration}).map(s=>({...s,list:byResource.get(s.equipment)||[],i:0}));
   let previous;
   do{
    previous=at;
    for(const s of spans)while(s.i<s.list.length){
     const x=s.list[s.i];
     if(x.start>=at+s.end)break;
     s.i++;
     if(x.end<=at+s.start||!s.equipment&&parallel(item,x.item))continue;
     if(mode==='avoid')at=Math.ceil((x.end-s.start)/unit)*unit;
     else if(!s.equipment){
      warnings.add('「'+item.title+'」与「'+(x.item.title||'其他任务')+'」到场时间重叠，可尝试避开冲突。');
      return at
     }
    }
   }while(previous!==at);
   return at
  }
  const stamp=t=>time(t/unit+480).replace('T',' ');
  let blocked=false;
  for(const job of ordered){
   const {item,duration,deps}=job;
   const affected=item===selected||deps.some(({p})=>p.at!==p.item.start);
   const earliest=deps.reduce((t,{p,lag})=>Math.max(t,p.at+lag),-Infinity);
   let at=item===selected?start:item.start;
   if(affected&&at<earliest){
    if(mode!=='single'&&movable.has(item))at=earliest;
    else warnings.add('「'+item.title+'」早于前置步骤或轮次间隔允许的时间'+(!open(item)?'，已完成的记录保持不变。':
     item.timing==='clock'?'，其他轮次保持原时刻。':'，建议顺延后续。'))
   }
   // A zero-duration join is a milestone. A point appointment in the guide
   // still occupies its calendar minute. Adjacent intervals may touch.
   // Slack may have kept a sibling at its scheduled time even though another
   // moved sibling now occupies that slot. Only repair newly caused clashes.
   const move=movable.has(item);
   if(move&&duration>0&&(at>item.start||placed.some(s=>occupancyConflict(item,s))))at=freeSlot(item,duration,at);
   if((affected||at!==item.start)&&open(item)&&item.timing==='strict'&&Number.isFinite(earliest)&&at!==earliest){
    warnings.add('「'+item.title+'」必须保持严格间隔，请调整前置步骤或预约。');
    blocked=true;break
   }
   if(!move)continue;
   if(!inRange(at+duration)){
    blocked=true;warnings.add('调整超出可排期范围，请选择更早的时间。');break
   }
   job.at=at;
   const resolved={...item,start:at,end:at+duration};
   if(at!==item.start){
    changes.push({key:item.key,title:item.title,from:item.start,to:at,end:at+duration});
    if(duration>0)placed.push(resolved);
    if(mode==='avoid'&&at>Math.max(item===selected?start:item.start,earliest))
     notices.push('已避开占用，「'+item.title+'」改至 '+stamp(at)+'。')
   }
   reserve(resolved,true)
  }
  if(!blocked&&changes.length){
   const moves=new Map(changes.map(c=>[c.key,c]));
   const before=[...local.values()];
   const after=before.map(i=>{
    const move=moves.get(i.key);
    return move?{...i,start:move.to,end:move.end}:i
   });
   const conflict=equipmentConflict(before,after,()=>agenda.filter(i=>i.runId!=null));
   if(conflict)return {changes:[],warnings:[conflict.error+' 可尝试「避开冲突」。'],blocked:true,conflict}
  }
  return {changes:blocked?[]:changes,warnings:[...warnings],blocked,...(!blocked&&notices.length?{notices}:{})}
 }
 return {fieldTypes,checkFields,validSampleRows,clock,time,minute,base,types,id,calc,clone,detach,offsetBy,independent,fixed,
  parents,clearLinks,outcome,ops,resetDecisions,adjustment,changes,reschedule,occupancy,occupancyConflict,equipmentConflict};
})();
if(typeof module!=='undefined')module.exports=Schedule;

// Also loaded as a side-effect module by the Node server.
if(typeof window==='undefined')globalThis.LabSchedule=Schedule;
