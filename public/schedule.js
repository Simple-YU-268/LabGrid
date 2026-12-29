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
 const validKey=k=>typeof k==='string'&&/^[A-Za-z0-9_-]{1,44}$/.test(k);
 function calc(doc){
  requireThat(doc&&validKey(doc.id)&&whole(doc.revision,1,2000000000)&&Array.isArray(doc.nodes)&&doc.nodes.length<=80&&fixed(doc.t0)&&typeof doc.title==='string'&&doc.title.trim()&&doc.title.length<=50,'模板格式或 T0 无效。');
  let map=new Map(),done=new Map(),visiting=new Set(),list=[],t0=minute(doc.t0),n=0;
  for(const s of doc.nodes){
   requireThat(s&&validKey(s.key)&&!map.has(s.key)&&whole(s.kind,0,5)&&typeof s.name==='string'&&s.name.trim()&&s.name.length<=50&&typeof s.details==='string'&&s.details.length<=1800,'请核对步骤编号、类型、名称和说明。');
   requireThat(['relative','after','fixed'].includes(s.mode)&&validKey(s.base||'none')&&typeof s.base==='string'&&fixed(s.fixed)&&whole(s.offset,-525600,525600)&&whole(s.len,0,525600)&&whole(s.count,1,99)&&whole(s.gap,1,525600),'单项时长与间隔最多 365 天，每步可重复 1 至 99 次。');
   requireThat(s.mode!=='after'||s.offset>=0,'跟随步骤的等待时间不能小于零。');
   requireThat(Array.isArray(s.alerts)&&s.alerts.length<=8&&s.alerts.every(m=>whole(m,0,43200))&&new Set(s.alerts).size===s.alerts.length,'每步最多 8 个提醒，最多提前 30 天。');
   n+=s.count;map.set(s.key,s)
  }
  requireThat(n<=500,'展开后的日程最多 500 项，请减少重复次数。');
  function resolve(key){
   if(done.has(key))return done.get(key);
   const s=map.get(key);requireThat(!!s,'找不到所依赖的步骤。');requireThat(!visiting.has(key),'步骤不能互相等待，请更换跟随对象。');visiting.add(key);
   const begin=s.mode==='fixed'?minute(s.fixed):s.mode==='relative'?t0+s.offset:resolve(s.base).end+s.offset;
   const end=begin+(s.count-1)*s.gap+s.len;
   requireThat(fixed(time(begin))&&fixed(time(end)),'请将排期控制在 2020 至 2100 年内。');
   const r={key,s,begin,end};done.set(key,r);visiting.delete(key);return r
  }
  const blocks=doc.nodes.map(s=>resolve(s.key)).sort((a,b)=>a.begin-b.begin);
  for(const b of blocks){
   const {s,key,begin}=b;
   for(let j=0;j<s.count;j++){
    const t=begin+s.gap*j;
    list.push({key,j,uid:key+'-'+j,at:t,until:t+s.len,start:time(t),end:time(t+s.len),title:s.name+(s.count>1?' · 第 '+(j+1)+' 轮':''),detail:s.details,alerts:s.alerts.slice().sort((a,b)=>b-a),kind:s.kind})
   }
  }
  list.sort((a,b)=>a.at-b.at);
  const alerts=list.flatMap(x=>x.alerts.map(m=>({when:x.at-m,lead:m,event:x,aid:x.uid+'_'+m}))).sort((a,b)=>a.when-b.when);
  const pairs=[],overlap=new Set();
  for(let i=0;i<list.length;i++){
   let a=list[i];
   for(let j=i+1;j<list.length&&list[j].at<Math.max(a.at+1,a.until);j++){
    const b=list[j];overlap.add(a.uid);overlap.add(b.uid);pairs.push([a,b])
   }
  }
  return {blocks,list,alerts,pairs,overlap,t0}
 }
 function detach(doc,key){
  const b=calc(doc);
  for(const v of b.blocks){if(v.s.mode==='after'&&v.s.base===key){v.s.mode='relative';v.s.offset=v.begin-b.t0;v.s.base=''}}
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
  for(const v of doc.nodes)if(v.mode==='after'&&v.base===key)v.base=children.at(-1).key;
  doc.nodes.splice(doc.nodes.indexOf(t),1,...children);return children[j||0].key;
 }
 return {clock,time,minute,base,types,id,calc,clone,detach,offsetBy,independent,fixed};
})();
if(typeof module!=='undefined')module.exports=Schedule;

