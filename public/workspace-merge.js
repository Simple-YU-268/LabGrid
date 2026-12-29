/* Three-way merge of JSON snapshots. A rejected merge never returns a partial document. */
(function (root) {
  'use strict';
  const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const own = (v,k) => Object.prototype.hasOwnProperty.call(v,k);
  const copy = v => JSON.parse(JSON.stringify(v));
  const names = {
    owner:'记录人', plan:'计划时间', n:'分组数', groups:'实验分组', rep:'重复数', pos:'实验进度',
    checks:'核对清单', dates:'登记日期', notes:'实验笔记', memo:'归档小结', file:'数据文件',
    order:'复核顺序', mat:'复核记录', matTime:'复核时间', seed:'文档核对时间', zero:'批次起点',
    seedOD:'初始读数', hplc:'设备预约', end:'结束时间', place:'样品去向', title:'流程标题',
    t0:'起点 T0', name:'步骤名称', details:'操作说明', alerts:'提醒', defaultAlerts:'统一提醒', alertOverride:'单步提醒', customOnly:'批次引导', kind:'步骤类型',
    count:'重复次数', gap:'重复间隔', len:'持续时间', offset:'偏移时间', fixed:'固定时间', base:'关联步骤', mode:'时间模式',flow:'分支或并行关系',recordFields:'记录表单'
  };
  function eq(a,b) {
    if (a === b) return true;
    if (a == null || b == null || typeof a !== 'object' || typeof b !== 'object') return false;
    if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x,i)=>eq(x,b[i]));
    if (Array.isArray(b)) return false;
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every(k=>own(b,k) && eq(a[k],b[k]));
  }
  const union = (...docs) => [...new Set(docs.flatMap(x=>Object.keys(x)))];
  const fail = text => ({ok:false,fields:[text]});
  const title = v => String(v ?? '').slice(0,50);
  function validDoc(doc) {
    const api = typeof Schedule !== 'undefined' ? Schedule : root.Schedule;
    if (!api || typeof api.calc !== 'function') return false;
    try { api.calc(doc); return true; } catch (_) { return false; }
  }
  function valid(type,v) {
    if (type === 'draft') return validDoc(v);
    if (type === 'templates') {
      return Array.isArray(v) && v.every(validDoc) && new Set(v.map(x=>x.title)).size===v.length;
    }
    if (type === 'trial') return record(v) && validDoc(v.doc) && record(v.results) && Array.isArray(v.seen) && Number.isSafeInteger(v.at);
    return record(v) && v.ver === 1 && typeof v.id === 'string' && v.id.length > 0 &&
      Number.isInteger(v.pos) && v.pos>=0 && v.pos<=11 && record(v.samples) && Array.isArray(v.log) &&
      (!own(v,'dates') || record(v.dates)) && (!own(v,'checks') || record(v.checks));
  }
  // The stable order of existing steps matters for ties. Keep both sides' insertion
  // constraints. Never silently break cycles introduced by incompatible reordering.
  function order(base,local,cloud,keep) {
    const [b,l,c]=[base,local,cloud].map(a=>a.filter(x=>keep.has(x)));
    if (eq(l,c)) return l;
    if (eq(l,b)) return c;
    if (eq(c,b)) return l;
    const keys=[...new Set([...c,...l])], edges=new Map(keys.map(x=>[x,new Set()]));
    const incoming=new Map(keys.map(x=>[x,0]));
    for(const side of [c,l]) for(let i=1;i<side.length;i++) {
      const a=side[i-1], z=side[i];
      if (!edges.get(a).has(z)) { edges.get(a).add(z);incoming.set(z,incoming.get(z)+1); }
    }
    const result=keys.filter(x=>!incoming.get(x));
    for (let i=0;i<result.length;i++) for (const y of edges.get(result[i])) {
      const n=incoming.get(y)-1;
      incoming.set(y,n);if (!n) result.push(y);
    }
    return result.length===keys.length ? result : null;
  }
  function merge(type,b,l,c) {
    if (!['guide','draft','templates','trial'].includes(type)) return fail('无法识别记录类型');
    try {
      if (!valid(type,l) || !valid(type,c)) return fail('记录缺失或格式异常，请核对版本');
      const accept = value => ({ok:true,value:copy(value)});
      if (eq(l,c)) return accept(l);
      if (b == null || !valid(type,b)) return fail('没有可核对的共同版本');
      if (eq(l,b)) return accept(c);
      if (eq(c,b)) return accept(l);
      if (type === 'trial') return fail('两端均更新了试运行进度，请选择保留的版本');
      const conflicts=new Set();
      function choose(old,a,z,field) {
        if (eq(a,z) || eq(old,z)) return a;
        if (eq(old,a)) return z;
        conflicts.add(field);
      }
      function fields(old,a,z,exclude=[],label=k=>names[k]||'其他设置') {
        const entries=[];
        for(const k of union(old,a,z)) if(!exclude.includes(k)) {
          const [v,x,y]=[old,a,z].map(o=>own(o,k)?o[k]:undefined);
          const next=choose(v,x,y,label(k));
          if (next!==undefined) entries.push([k,next]);
        }
        return Object.fromEntries(entries);
      }
      const diff=(v,a,ks)=>ks.some(k=>!eq(v[k],a[k]));
      const collide=(v,a,z,ks)=>diff(v,a,ks)&&diff(v,z,ks)&&diff(a,z,ks);
      function guide() {
        const layout=['id','groups','n','rep'];
        if (diff(b,l,layout) || diff(b,c,layout)) return fail('批次或孔板布局已变更，请核对批次');
        if (b.pos===11 || l.pos===11 || c.pos===11 || l.archivedAt || c.archivedAt) return fail('批次归档状态与其他修改冲突');
        if (l.pos!==b.pos || c.pos!==b.pos) return fail('实验阶段发生变化，请核对各端进度');
        if ([l,c].some(a=>diff(b,a,['owner','paused','handover']))) return fail('记录人或交接状态已变化');
        if ([l,c].some(a=>a.log.length<b.log.length || !b.log.every((e,i)=>eq(e,a.log[i])))) return fail('实验日志被重置或改写');
        if ([l,c].some(a=>Object.keys(b.samples).some(k=>!own(a.samples,k)))) return fail('样品台账已清空或移除记录');
        const mat=['mat','order','matTime'];
        const changed48=a=>union(b.samples,a.samples).some(k=>k.startsWith('48-')&&!eq(b.samples[k],a.samples[k]));
        if (collide(b,l,c,mat) || (diff(l,c,mat)&&((diff(b,l,mat)&&changed48(c))||(diff(b,c,mat)&&changed48(l))))) {
          conflicts.add('48 h 处理记录与样品需要一起核对');
        }
        for(const [group,label] of [
          [['seed','seedDraft','medLot','strain','plan'],'文档核对信息'],
          [['t0Draft','zero','medium'],'批次启动信息'],
          [['end','endDraft','place'],'批次收尾信息']
        ]) if(collide(b,l,c,group)) conflicts.add(label);
        const next=fields(b,l,c,['log','samples','checks','dates']);
        // A sample includes its readings, original record and exception state.
        // Treat the entire object as one edit, even if different subfields changed.
        next.samples=fields(b.samples,l.samples,c.samples,[],k=>'样品 '+title(k)+' 的记录不一致');
        for(const key of ['checks','dates']) {
          if([b,l,c].some(x=>own(x,key))) next[key]=fields(b[key]||{},l[key]||{},c[key]||{},[],k=>names[key]+' '+title(k));
        }
        // Keep a shared prefix once. Preserve every later append (including repeated text)
        // in each device's own order. Merge by recorded wall time where possible.
        let i=b.log.length;
        while(i<l.log.length && i<c.log.length && eq(l.log[i],c.log[i])) i++;
        next.log=l.log.slice(0,i);
        let j=i;
        while(i<l.log.length||j<c.log.length) {
          if (j===c.log.length || (i<l.log.length && l.log[i].recorded<c.log[j].recorded)) next.log.push(l.log[i++]);
          else next.log.push(c.log[j++]);
        }
        return next;
      }
      function collection(lists,idField,label,combine) {
        const [bm,lm,cm]=lists.map(a=>new Map(a.map(v=>[v[idField],v])));
        const keys=new Set([...bm.keys(),...lm.keys(),...cm.keys()]), values=new Map();
        for(const k of keys) {
          const old=bm.get(k), a=lm.get(k), z=cm.get(k);
          const desc=label+'「'+title(old?.name||k)+'」';
          let value;
          if (old && a && z && combine) value=combine(old,a,z,desc);
          else value=choose(old,a,z,desc+(!a||!z?'一端已删除，另一端已修改':'内容不一致'));
          if(value!==undefined) values.set(k,value);
        }
        const seq=order(...[bm,lm,cm].map(m=>[...m.keys()]),values);
        if (!seq || seq.length!==values.size) {conflicts.add(label+'顺序调整不一致');return [];}
        return seq.map(k=>values.get(k));
      }
      function draft() {
        if(l.id!==b.id || c.id!==b.id) return fail('草稿已重置或换成了另一份流程');
        if (Math.min(l.revision,c.revision)<b.revision) return fail('草稿版本已回退');
        const out=fields(b,l,c,['nodes','revision']);
        out.nodes=collection([b.nodes,l.nodes,c.nodes],'key','步骤',(v,a,z,desc)=>{
          if(collide(v,a,z,['mode','base','fixed','offset','flow'])) conflicts.add(desc+'时间基准冲突');
          return fields(v,a,z,[],k=>desc+'的'+(names[k]||'设置')+'不一致');
        });
        const sameContent=d=>eq({...d,revision:0},{...out,revision:0});
        const max=Math.max(l.revision,c.revision);
        out.revision=[l,c].some(x=>x.revision===max&&sameContent(x))?max:max+1;
        if (!conflicts.size&&!validDoc(out)) conflicts.add('合并后步骤依赖或排期无效');
        return out;
      }
      const result=type==='guide'?guide():type==='draft'?draft():
        // Save-as intentionally retains a draft id. The library enforces unique names.
        collection([b,l,c],'title','模板');
      if(conflicts.size) return {ok:false,fields:[...conflicts]};
      if (result?.ok===false && Array.isArray(result.fields)) return result;
      return accept(result);
    } catch (_) {
      return fail('记录结构异常，已保留两端版本');
    }
  }
  root.LabMerge = Object.freeze({merge});
})(typeof window!=='undefined'?window:globalThis);
