'use strict';
// List operations work only on one unbroken chain. Follow the actual links,
// including ties between zero-duration steps, instead of inferring them by time.
const StepList=(()=>{
 function chain(doc){
  if(!doc.nodes.length)return [];
  let first;
  const next=new Map();
  for(const s of doc.nodes){
   if(s.flow?.condition||s.flow?.wait||s.flow?.path)return null;
   if(s.mode==='relative'&&!first)first=s;
   else if(s.mode==='after'&&!next.has(s.base))next.set(s.base,s);
   else return null
  }
  const order=[];
  for(let step=first;step&&order.length<doc.nodes.length;step=next.get(step.key))order.push(step);
  return order.length===doc.nodes.length?order:null
 }
 function move(doc,key,target){
  const nodes=chain(doc);
  if(!nodes)throw Error('此流程包含独立时间或分支，请在流程图中调整关联。');
  const from=nodes.findIndex(n=>n.key===key),to=nodes.findIndex(n=>n.key===target);
  if(from<0||to<0||from===to)return;
  // Keep the start and the gaps at their positions. Node IDs, forms,
  // durations, repeats and individual reminders travel with the step.
  const offsets=nodes.map(n=>n.offset);
  nodes.splice(to,0,...nodes.splice(from,1));
  for(const [i,node] of nodes.entries()){
   node.mode=i?'after':'relative';
   node.base=i?nodes[i-1].key:'';
   node.offset=offsets[i]
  }
  doc.nodes=nodes
 }
 function remove(doc,key){
  const nodes=chain(doc);
  if(!nodes)return Schedule.detach(doc,key);
  const index=nodes.findIndex(n=>n.key===key);
  if(index<0)return;
  const next=nodes[index+1];
  if(next){
   next.base=index?nodes[index-1].key:'';
   if(!index){next.mode='relative';next.offset=nodes[0].offset}
  }
  nodes.splice(index,1);doc.nodes=nodes
 }
 function defaults(doc){return [...(doc.defaultAlerts??[15])]}
 function inherits(doc,node){
  const times=defaults(doc);
  return !node.alertOverride&&times.length===node.alerts.length&&times.every(m=>node.alerts.includes(m))
 }
 function setDefaults(doc,times,update){
  if(update)for(const node of doc.nodes)if(inherits(doc,node))node.alerts=[...times];
  doc.defaultAlerts=[...times]
 }
 return {chain,move,remove,defaults,inherits,setDefaults}
})();
