import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {fixture} from './lab-fixture.mjs';

test('anonymous wiki renders all bundled topics and screenshots with no private data or broken links',async t=>{
 const f=fixture(t);
 const page=await f.raw(null,'/wiki.html');
 assert.equal(page.status,200);
 assert.match(page.headers.get('content-type'),/^text\/html/);
 const html=await page.text(),member=await f.login();
 assert.equal(await (await f.raw(member,'/wiki.html')).text(),html);
 assert.doesNotMatch(html,/data-(username|scope|primary)=|<script[^>]*>[^<]|\]\([^)]*\.md(?:#[^)]*)?\)|<!--[ ]*articles/);
 const dir=new URL('../docs/wiki/',import.meta.url);
 const topics=readdirSync(dir).filter(f=>f.endsWith('.md'));
 assert.equal(topics.length,6);
 for(const topic of topics){
  const title=readFileSync(new URL(topic,dir),'utf8').split('\n')[0].slice(2);
  assert.ok(html.includes('id="'+topic.slice(0,-3)+'"><h1 tabindex="-1">'+title+'</h1>'),topic)
 }
 for(const [,target] of html.matchAll(/href="#([^"]+)"/g))assert.ok(html.includes('id="'+target+'"'),target);
 const assets=new Set(Array.from(html.matchAll(/(?:src|href)="(\/[^"]+)"/g),m=>m[1]));
 assert.deepEqual([...assets].filter(s=>s.startsWith('/wiki-')).sort(),['/wiki-analysis.png','/wiki-calendar.png','/wiki-ics.png','/wiki-mobile.png','/wiki-overview.png','/wiki-record.png','/wiki-start.png','/wiki-workflow.png'].sort());
 for(const asset of assets){
  const a=await f.raw(null,asset);
  assert.equal(a.status,200,asset);
  if(asset.endsWith('.png'))assert.equal(a.headers.get('content-type'),'image/png')
 }
 assert.match(html,/href="https:\/\/github\.com\/Simple-YU-268\/LabGrid\/blob\/main\/docs\/wiki\/en\/README\.md"/);
 assert.doesNotMatch(html,/\[!IMPORTANT\]/);
 assert.ok(html.includes('role="note"><strong>在线 ICS 订阅'));
 assert.ok(html.includes('href="https://github.com/Simple-YU-268/LabGrid/blob/main/docs/deployment.md#已有反向代理或通过内网与-vpn-访问"'));
 assert.match(html,/id="copy-example"/);
 assert.match(html,/<td>A<\/td><td>10<\/td>/);
 assert.match(await (await f.raw(null,'/login.html')).text(),/href="\/wiki.html"/)
});
