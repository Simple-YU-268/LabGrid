import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import '../public/data-model.js';

const source=readFileSync(new URL('../public/record-inputs.js',import.meta.url),'utf8');
const parse=runInNewContext(source+'\nparseSamplePaste',{LabData});
const field={label:'长度',unit:'mm'};

test('sample spreadsheet input preserves text IDs and decimal precision, including zero',()=>{
 const rows=parse('组别\t样品编号\t重复编号\t长度 [mm]\t观测时间\r\n甲\t001\t01\t0.00\t2027-02-01 09:03\r\n',field);
 assert.deepEqual({...rows[0]},{group:'甲',sample:'001',repeat:'01',value:'0.00',observed:'2027-02-01T09:03'});
 assert.deepEqual({...parse('乙\t02\t1.20',field)[0]},{group:'乙',sample:'02',value:'1.20'});
 assert.deepEqual({...parse('03\t1.00',field)[0]},{sample:'03',value:'1.00'});
 assert.deepEqual(Array.from(parse('0\n2.00\n-1.2e-3',field),x=>x.value),['0','2.00','-1.2e-3'])
});

test('invalid sample paste is rejected before replacing a partial list',()=>{
 for(const [text,msg] of [
  ['组别\t样品编号\t长度 [cm]\nA\t01\t3',/单位/],
  ['A\t01\t3\nB\t02\tbad',/第 2 行/],
  ['A\t01\t3\nB\t\t2',/样品编号/],
  ['A\t01\t3\nB\t02',/列数/],
  ['A\t01\t1\t3\t2027-02-29 01:13',/时间格式/],
  [Array(51).fill('1').join('\n'),/50 行/]
 ])assert.throws(()=>parse(text,field),msg)
});
