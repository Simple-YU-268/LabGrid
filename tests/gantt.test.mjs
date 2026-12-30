import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const {axis,snap}=runInNewContext(readFileSync(new URL('../public/gantt.js',import.meta.url),'utf8')+'\nGantt');
const start=Date.parse('2028-01-02T09:18:00Z')/60000;
const day=1440;
const span=(n)=>[{at:start,until:start+n}];

test('自动刻度覆盖零时长、跨日、多周及极端跨度，周一起算',()=>{
 assert.equal(axis([]),null);
 for(const [minutes,scale] of [[0,'hour'],[day,'hour'],[day+1,'day'],[14*day,'day'],[15*day,'week'],[80*365*day,'week']]){
  const a=axis(span(minutes));
  assert.equal(a.scale,scale);
  assert.ok(a.start<=start&&a.start+a.duration>start+minutes);
  assert.ok(a.count>=4&&a.count<=74);
  if(scale==='week')assert.equal(new Date(a.start*60000).getUTCDay(),1)
 }
});
test('手动刻度按时间而非行顺序计算，限制渲染列数',()=>{
 const events=[{at:start+300,until:start+400},...span(365*day)];
 for(const mode of ['hour','day','week']){
  const a=axis(events,mode);
  assert.equal(a.scale,mode);assert.ok(a.count<=74);
  assert.ok(a.start<=start&&a.start+a.duration>start+365*day)
 }
});
test('拖动只在跨越阈值后吸附，左右方向对称，键盘可按同样的步长移动',()=>{
 for(const [mode,step] of [['hour',5],['day',30],['week',180]]){
  const a=axis(span(10),mode);
  assert.equal(a.step,step);
  assert.equal(snap(5,360,a),0);
  assert.equal(snap(-5,360,a),0);
  assert.equal(snap(10,0,a),0);
  assert.equal(snap(33,360,a),-snap(-33,360,a));
  assert.equal(snap(33,360,a)%step,0)
 }
});
