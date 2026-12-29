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
assert.equal((await fetch(origin + '/api/timers')).status, 401);
const login = await api('/api/session', 'login', {password: process.env.LAB_PASSWORD});
scope=(await login.json()).scope;
const cookie = login.headers.get('set-cookie').split(';')[0];
assert.match(await (await api('/',null,null,cookie)).text(),/dashboard.js/);
if (mode === 'create') {
  const {id}=await (await api('/api/experiments','experiments',{action:'create',name:'Parallel'},cookie)).json();
  await api('/api/timers?all=1','timer',{action:'start',...timer,id:'smoke-persistence-0002',experiment:id},cookie);
  await api('/api/timers', 'timer', {action: 'start', ...timer}, cookie);
} else {
  assert.equal(mode, 'verify');
}
const all=await (await api('/api/timers?all=1',null,null,cookie)).json();
assert.equal(all.list.length,2);
assert.equal(new Set(all.list.map(t=>t.experiment)).size,2);
const work=await (await api('/api/experiments',null,null,cookie)).json();
assert.equal(work.runs.length,2);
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
echo "Passed: health, non-root runtime, authentication, parallel experiments and timers persisted across container replacement."
