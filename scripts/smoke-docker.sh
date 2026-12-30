#!/usr/bin/env bash
# Run against a locally built image. No published ports, external network or host data.
set -euo pipefail
image=${1:-fermentation-notes:check}
LAB_PASSWORD=$(openssl rand -hex 24)
export LAB_PASSWORD
container=
volume=$(docker volume create)
cleanup() {
  local status=$?
  if [[ -n "$container" ]]; then
    if ((status != 0)); then docker logs --tail 60 "$container" >&2 || true; fi
    docker rm -f "$container" >/dev/null || true
  fi
  docker volume rm "$volume" >/dev/null || true
}
trap cleanup EXIT

start_container() {
  container=$(docker run --detach --pull=never --init --network none \
    --read-only --cap-drop ALL --tmpfs /tmp --security-opt no-new-privileges:true \
    --env LAB_PASSWORD --env LAB_ORIGIN=http://127.0.0.1:3000 \
    --mount "type=volume,src=$volume,dst=/app/data" \
    --health-interval=2s --health-start-period=2s "$image")
  for ((i=0; i<45; i++)); do
    case "$(docker inspect -f '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}' "$container")" in
      "running healthy") return 0 ;;
      "running starting") sleep 1 ;;
      *) echo "Container failed its health check." >&2; return 1 ;;
    esac
  done
  echo "Timed out waiting for the container to become healthy." >&2
  return 1
}

check_timer() {
  docker exec -i "$container" node --input-type=module - "$1" <<'NODE'
import assert from 'node:assert/strict';
assert.notEqual(process.getuid(), 0, 'The application must not run as root');
const origin = process.env.LAB_ORIGIN;
const mode = process.argv[2];
const timer = {id: 'smoke-persistence-0001', label: 'Smoke test', duration: 3600000};
let scope='';
const api = async (path, action, data, cookie = '') => {
  const result = await fetch(origin + path, {
    ...(action ? {
      method: 'POST',
      body: JSON.stringify(data),
      headers: {origin, cookie, 'X-Lab-Scope':scope, 'X-Lab-Action': action, 'Content-Type': 'application/json'}
    } : {headers: {cookie,'X-Lab-Scope':scope}}),
    signal: AbortSignal.timeout(5000)
  });
  assert.equal(result.status, 200, path);
  return result;
};
assert.equal((await api('/healthz')).ok, true);
const manifest=await (await api('/webapp.webmanifest')).json();
assert.equal(manifest.short_name,'知格');
assert.equal(manifest.id,'/');
for(const icon of [...manifest.icons,{src:'/apple-touch-icon.png',sizes:'180x180'}]){
  const image=Buffer.from(await (await api(icon.src)).arrayBuffer());
  assert.equal(image.readUInt32BE(16)+'x'+image.readUInt32BE(20),icon.sizes);
}
assert.match(await (await api('/favicon.svg')).text(),/<svg /);
assert.equal((await fetch(origin + '/api/timers')).status, 401);
assert.equal((await fetch(origin + '/api/charts')).status,401);
const login = await api('/api/session', 'login', {password: process.env.LAB_PASSWORD});
scope=(await login.json()).scope;
const cookie = login.headers.get('set-cookie').split(';')[0];
assert.equal((await fetch(origin+'/api/office')).status,401);
for(const file of ['sheet.js','sheet.css','doc.js','doc.css','licenses.txt']){
  assert.ok((await (await api('/univer/'+file,null,null,cookie)).arrayBuffer()).byteLength>100);
}
if(mode==='create')await api('/api/office','office',{action:'create',name:'Sheet smoke',kind:'sheet',version:0,
  snapshot:{id:'book',sheetOrder:['s'],sheets:{s:{id:'s',name:'Sheet',rowCount:20,columnCount:8,
    cellData:{0:{0:{v:'001'},1:{v:3,f:'=1+2'}}}}}}},cookie);
const books=await (await api('/api/office?kind=sheet',null,null,cookie)).json();
assert.equal(books.list.length,1);
const book=await (await api('/api/office?id='+books.list[0].id,null,null,cookie)).json();
assert.deepEqual(book.snapshot.sheets.s.cellData[0],{0:{v:'001'},1:{v:3,f:'=1+2'}});
const sampleDoc={id:'doc',body:{dataStream:'Analysis 0.00\r\n'}};
if(mode==='create')await api('/api/office','office',{action:'create',name:'Report smoke',kind:'doc',version:0,snapshot:sampleDoc},cookie);
const docs=await (await api('/api/office?kind=doc',null,null,cookie)).json();
assert.equal(docs.list.length,1);
const doc=await (await api('/api/office?id='+docs.list[0].id,null,null,cookie)).json();
assert.deepEqual(doc.snapshot,sampleDoc);
const wiki=await fetch(origin+'/wiki.html');
assert.equal(wiki.status,200);
assert.match(await wiki.text(),/创建第一个实验/);
assert.equal((await fetch(origin+'/wiki-start.png')).status,200);
assert.match(await (await api('/',null,null,cookie)).text(),/dashboard.js/);
assert.match(await (await api('/chart-workbench.js',null,null,cookie)).text(),/createChartWorkbench/);
assert.match(await (await api('/editor.html',null,null,cookie)).text(),/flow-editor.js/);
const t0='2027-01-01T12:00';
const root={key:'root',name:'Root',kind:1,details:'',fixed:t0,offset:0,mode:'relative',base:'',len:10,count:1,gap:1,alerts:[]};
const value={title:'Smoke',id:'test',revision:1,t0,nodes:[
  {...root,flow:{condition:{op:'manual',label:'Check',value:'yes'}}},
  {...root,key:'approved',mode:'after',base:'root',flow:{path:'yes'}},
  {...root,key:'other',mode:'after',base:'root',flow:{path:'no'}},
  {...root,key:'peer',mode:'parallel',base:'approved',recordFields:[{id:'v',type:'text',label:'Review',required:true}]}
]};
if (mode === 'create') {
  await api('/api/datasets','datasets',{action:'create',version:0,name:'Smoke dataset',description:'',links:['owner'],
    columns:[{name:'Value',type:'number',unit:'mm'}],rows:[['0.00'],['1.20']]},cookie);
  await api('/api/workspace','sync',{key:'draft',value,scope,version:0,mutation:crypto.randomUUID()},cookie);
  await api('/api/experiments','experiments',{id:'owner',action:'record',version:1,draftVersion:1,
    key:JSON.stringify(['test','peer',0]),status:'done',note:'QA',flagged:false,values:{v:'record saved'}},cookie);
  const form=new FormData();
  form.set('version','2');form.set('draftVersion','1');form.set('task',JSON.stringify(['test','peer',0]));
  form.set('file',new File(['sample,1'],'test.csv'));
  const upload=await fetch(origin+'/api/attachments',{method:'POST',headers:{origin,cookie,'X-Lab-Scope':scope,'X-Lab-Action':'upload'},body:form});
  assert.equal(upload.status,200);
  const {id}=await (await api('/api/experiments','experiments',{action:'create',name:'Parallel'},cookie)).json();
  await api('/api/timers?all=1','timer',{action:'start',...timer,id:'smoke-persistence-0002',experiment:id},cookie);
  await api('/api/timers', 'timer', {action: 'start', ...timer}, cookie);
} else {
  assert.equal(mode, 'verify');
}
const datasets=await (await api('/api/datasets',null,null,cookie)).json();
assert.equal(datasets.list.length,1);
const saved=await (await api('/api/datasets?id='+datasets.list[0].id,null,null,cookie)).json();
assert.deepEqual(saved.rows,[['0.00'],['1.20']]);
const config={kind:'bar',aggregate:'mean',x:null,y:saved.columns[0],group:null,error:'sem'};
if(mode==='create')await api('/api/charts','charts',{action:'create',version:0,name:'Summary',datasetId:saved.id,config},cookie);
const {charts}=await (await api('/api/charts',null,null,cookie)).json();
assert.equal(charts.length,1);
assert.equal(charts[0].datasetId,saved.id);
assert.deepEqual(charts[0].config,config);
assert.equal(saved.version,1);
assert.equal((await (await api('/api/datasets?source=owner',null,null,cookie)).json()).rows.length,1);
const report=await (await api('/api/report',null,null,cookie)).json();
assert.equal(report.files.length,1);
assert.equal(report.files[0].task,report.records[0].task);
assert.equal(await (await api('/api/attachments?file='+report.files[0].id,null,null,cookie)).text(),'sample,1');
const all=await (await api('/api/timers?all=1',null,null,cookie)).json();
assert.equal(all.list.length,2);
assert.equal(new Set(all.list.map(t=>t.experiment)).size,2);
const work=await (await api('/api/experiments',null,null,cookie)).json();
assert.equal(work.runs.length,2);
assert.deepEqual((await (await api('/api/workspace',null,null,cookie)).json()).docs.draft,value);
const steps=work.runs.find(r=>r.id==='owner').items.filter(i=>i.group==='步骤');
assert.deepEqual(steps.map(i=>i.step),['root','approved','peer']);
assert.equal(steps[1].start,steps[2].start);
assert.equal(steps[2].done,true);
assert.match(await (await api('/field.html',null,null,cookie)).text(),/field-store.js/);
const copy=await (await api('/api/field?id=owner',null,null,cookie)).json();
assert.equal(copy.answers[0].values.v,'record saved');
assert.equal(copy.items.find(i=>i.step==='peer').revision,1);
const journal=await (await api('/api/experiments?records=owner',null,null,cookie)).json();
assert.equal(journal.history[0].values.v,'record saved');
assert.equal(journal.history[0].version,1);
assert.equal(work.runs.find(x=>x.name==='Parallel').clockCount,1);
const {list} = await (await api('/api/timers', null, null, cookie)).json();
assert.equal(list.length, 1);
for (const [name, value] of Object.entries(timer)) assert.equal(list[0][name], value);
assert.ok(list[0].started > 0);
NODE
}

start_container
check_timer create
docker stop --time 15 "$container" >/dev/null
docker rm "$container" >/dev/null
container=
start_container
check_timer verify
echo "Passed: health, non-root runtime, authentication, workflow branches, attachments, report, structured records, version history, datasets, saved charts, workbooks, documents, parallel experiments and timers persisted across container replacement."
