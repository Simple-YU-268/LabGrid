import { buildFeed } from '../server/ical-feed.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const S = runInNewContext(readFileSync(new URL('../public/schedule.js',import.meta.url),'utf8')+'\nSchedule;');
const secret = 'keep-private-01011';
const draft = S.base('2026-12-31T23:55');
draft.id = 'private-draft';
const guide = {
  plan:'2026-11-10T09:00', seed:'2026-12-30T02:01', zero:'2026-12-31T23:30',
  end:'2027-01-06T01:05',hplc:'2027-01-07T06:00',id:'private-guide',
  samples:{a:{od:secret}}, owner:secret, place:secret, groups:[secret],
};
const started = Date.parse('2026-12-29T03:30:00.021Z');
const row = {id:'private-timer',label:secret,owner:secret,
  duration:120*3600000, started, paused:null, paused_total:13750, ended:null, version:1};
const timers = [row,{...row,id:'s2',duration:0},{...row,id:'s3',paused:started+2000},
  {...row,id:'s4',ended:started+2500}];
const opts = {guide,draft,timers,includeGuide:true,includeDraft:true,includeTimers:true,
  updated:started,revision:11,feedId:'secret-feed-id-not-for-calendar'};
const privateWords = [secret,draft.id,guide.id,row.id,opts.feedId,draft.title,'数据复核','样品','归档','文档核对','批次启动','http','mailto'];
function check(raw){
  assert.equal(typeof raw,'string');
  assert.ok(raw.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'));
  assert.ok(raw.endsWith('END:VCALENDAR\r\n'));
  assert.ok(!/[\r\n]/.test(raw.replaceAll('\r\n','')));
  for (const l of raw.split('\r\n')) assert.ok(Buffer.byteLength(l) <=75, l);
  const text=raw.replace(/\r\n /g,'');
  assert.ok(!text.includes('�'));
  privateWords.forEach(w=>assert.ok(!text.includes(w),w));
  const all = text.split('BEGIN:VEVENT\r\n').slice(1).map(body=>{
    const lines = body.split('END:VEVENT\r\n')[0].split('\r\n');
    const value = n=>lines.find(x=>x.startsWith(n+':'))?.slice(n.length+1);
    const uid = value('UID'), summary = value('SUMMARY'), start = value('DTSTART'), end = value('DTEND');
    assert.match(uid,/^[0-9a-f]{40}@calendar\.invalid$/);
    assert.match(summary,/^(步骤|批次记录|倒计时) [0-9]{2,3}$/);
    assert.match(start,/^\d{8}T\d{6}Z$/);
    if(end)assert.ok(end>start);
    const alerts=lines.filter(x=>x.startsWith('TRIGGER:')).map(s=>s.slice(8));
    assert.equal(lines.filter(s=>s==='BEGIN:VALARM').length,alerts.length);
    assert.equal(lines.filter(s=>s==='END:VALARM').length,alerts.length);
    assert.equal(lines.filter(s=>s==='DESCRIPTION:'+summary).length,alerts.length);
    assert.equal(value('DTSTAMP'),value('LAST-MODIFIED'));
    return {summary,uid,start,end,alerts,revision:value('SEQUENCE')};
  });
  assert.equal(new Set(all.map(r=>r.uid)).size,all.length);
  return all;
}
const stamp = ms=>new Date(ms).toISOString().slice(0,19).replace(/[-:]/g,'')+'Z';
const filter = (arr,p)=>arr.filter(x=>x.summary.startsWith(p));
const raw = await buildFeed(opts);
assert.ok(raw.includes('\r\n '));
assert.ok(raw.includes('REFRESH-INTERVAL;VALUE=DURATION:PT15M'));
const all = check(raw), steps=filter(all,'步骤'), guideEvents=filter(all,'批次'), countdown=filter(all,'倒计时');
assert.equal(all.length,22);
assert.equal(guideEvents.length,9);
assert.equal(steps.length,12);
assert.equal(countdown.length,1);
assert.equal(countdown[0].start,'20270103T033014Z');
assert.equal(countdown[0].end,'20270103T033114Z');
assert.deepEqual(countdown[0].alerts,['PT0S']);
assert.ok(guideEvents.every(g=>g.alerts.length===1&&g.alerts[0]==='-PT15M'));
assert.deepEqual(guideEvents.map(x=>x.start),[
  '20261229T180100Z','20261231T153000Z','20270101T153000Z','20270102T153000Z',
  '20270103T153000Z','20270104T153000Z','20270105T153000Z','20270105T170500Z','20270106T220000Z'
]);
function compareFlow(doc,actual){
  const expected = Array.from(S.calc(doc).list).map(x=>JSON.stringify({
    start:stamp((x.at-480)*60000),
    end:x.at===x.until?undefined:stamp((x.until-480)*60000),
    alerts:x.alerts.map(m=>m?'-PT'+m+'M':'PT0S')
  })).sort();
  const got=actual.map(({start,end,alerts})=>JSON.stringify({start,end,alerts})).sort();
  assert.deepEqual(got,expected);
}
compareFlow(draft,steps);
assert.equal(steps.reduce((n,x)=>n+x.alerts.length,0),18);
const justDraft={...opts,includeTimers:false,includeGuide:false};
const combo=structuredClone(draft);
Object.assign(combo.nodes[0],{mode:'fixed',fixed:'2028-02-29T02:30',len:0,count:4,gap:20});
combo.nodes[1].mode='after';combo.nodes[1].base=combo.nodes[0].key;combo.nodes[1].offset=5;
compareFlow(combo,check(await buildFeed({...justDraft,draft:combo})));
const edits = structuredClone(opts);
edits.draft.nodes.reverse();edits.timers.reverse();
edits.draft.title=secret;
for(const n of edits.draft.nodes){ n.name='海水\r\nATTENDEE:malicious';n.details=secret; }
assert.equal(raw, await buildFeed(edits));
edits.draft.t0='2027-03-03T10:20';edits.updated+=3000;edits.revision++;
edits.timers.find(t=>t.id===row.id).paused_total+=5000;
edits.guide.zero='2026-12-30T09:00';
const changed=check(await buildFeed(edits));
assert.deepEqual(changed.map(x=>x.uid).sort(),all.map(x=>x.uid).sort());
assert.ok(changed.every(x=>x.revision==='12'));
assert.equal(filter(changed,'倒计时')[0].start,'20270103T033019Z');
assert.equal(check(await buildFeed({...opts,includeGuide:false,includeDraft:false,includeTimers:false})).length,0);
assert.equal(check(await buildFeed({...opts,guide:null,draft:null,timers:[]})).length,0);
const alt=check(await buildFeed({...opts,feedId:'another-secret-namespace'}));
assert.ok(alt.every(x=>!all.some(y=>y.uid===x.uid)));
const noTime=check(await buildFeed({...opts,includeTimers:false,includeDraft:false,guide:{plan:'2026-12-31T00:30'}}));
assert.equal(noTime.length,8);
assert.equal(noTime[0].start,'20261230T163000Z');
assert.equal(noTime[1].start,'20261231T163000Z');
const group=structuredClone(draft);group.nodes=group.nodes.slice(0,6);
for(const [i,node] of group.nodes.entries()){node.count=i===5?5:99;node.alerts=[43200,1000,300,180,90,45,1,0]}
const big=await buildFeed({...justDraft,draft:group});
const maxSteps=check(big);
assert.equal(maxSteps.length,500);
assert.equal(maxSteps[499].summary,'步骤 500');
compareFlow(group,maxSteps);
for (const optsBad of [{feedId:''},{revision:3.5},{revision:-1},{revision:2147483648},
    {guide:{plan:'2026-02-30T20:00'}},{timers:[row,row]}]) {
  await assert.rejects(buildFeed({...opts,...optsBad}),/无效的日历数据/);
}
console.log('PASS standard 22 events / 28 alarms, clock, leap years, guide fallback, dependencies, stable UIDs and feed rotation, input validation, redaction, alarm timings, line folding, max 500 events+4000 alarms. Largest ICS bytes',Buffer.byteLength(big));
const visible=structuredClone(opts);visible.showNames=true;
visible.timers[0].label='📓 提示;甲,乙\\试验\r\nATTENDEE:bad\nEND:VEVENT';
visible.draft.nodes[0].name='重复📙'.repeat(11)+'\r\nACTION:EMAIL';
for(const n of visible.draft.nodes)n.details=secret;
visible.draft.title='PrivateTitle';
const calendar=await buildFeed(visible);
for(const l of calendar.split('\r\n'))assert.ok(Buffer.byteLength(l)<=75,l);
assert.ok(!calendar.includes('�'));
const unfolded=calendar.replace(/\r\n /g,'');
for(const x of ['private-guide','private-timer','private-draft',opts.feedId,secret,'PrivateTitle'])assert.ok(!unfolded.includes(x));
assert.ok(unfolded.includes('SUMMARY:📓 提示\\;甲\\,乙\\\\试验 ATTENDEE:bad END:VEVENT\r\n'));
assert.ok(!unfolded.includes('\r\nATTENDEE:'));
assert.ok(!unfolded.includes('\r\nACTION:EMAIL'));
assert.equal(unfolded.match(/^END:VEVENT$/gm).length,22);
for(const title of ['SUMMARY:文档核对','SUMMARY:48 h 样品登记与复核','SUMMARY:分轮登记 · 第 5 轮','SUMMARY:数据复核','SUMMARY:重复📙'])assert.ok(unfolded.includes(title),title);
assert.deepEqual(unfolded.match(/^UID:.*$/gm),raw.match(/^UID:.*$/gm));
assert.equal(await buildFeed({...visible,showNames:"true"}),raw);
console.log('PASS optional titles with Chinese and emoji, stable UID, private field exclusion, ICS injection and UTF-8 folding.');
