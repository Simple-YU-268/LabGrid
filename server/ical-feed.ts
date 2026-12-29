import { Schedule } from './schedule.mjs';
/** Server-only renderer. Deployment defaults to generic titles. Never include notes or results. */
export type FeedInput = {
  experiments?: {id:string, name:string, entries?:Map<string,any>, guide:any, draft:any, timers:any[]}[];
  guide?: any;
  draft?: any;
  timers: any[];
  includeGuide: boolean;
  includeDraft: boolean;
  includeTimers: boolean;
  showNames?: boolean;
  updated: number; // Unix milliseconds, stable until the subscription changes.
  revision: number;
  feedId: string; // Stable random private namespace. Not an iCalendar identifier.
};

type Item = {
  group: "批次记录" | "步骤" | "倒计时";
  key: string;
  lane?: string;
  step?: string;
  needsDecision?: boolean;
  start: number;
  end: number;
  alarms: number[];
  title?: string;
};
const minute = 60_000;
const day = 1440 * minute;
const encoder = new TextEncoder();

function check(ok: unknown): asserts ok {
  // Never echo user-controlled text into a calendar or into a public error.
  if (!ok) throw new Error("无效的日历数据");
}

function whole(n: number, min: number, max: number) {
  return Number.isSafeInteger(n) && n >= min && n <= max;
}

function wall(value: string): number {
  check(typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value));
  const n = Date.parse(value + ":00+08:00");
  check(Number.isFinite(n) && new Date(n + 480 * minute).toISOString().slice(0,16) === value);
  return n;
}

function stamp(n: number): string {
  check(whole(n, 0, 253402300799999));
  return new Date(n).toISOString().slice(0,19).replace(/[-:]/g,"") + "Z";
}

// Keep titles to a single line. RFC 5545 TEXT escapes are applied before
// folding, so neither control characters nor delimiters can inject fields.
function escapeTitle(title: string): string {
  return title.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/gu, " ")
    .trim().replace(/[\\;,]/g, m => "\\" + m);
}

function batch(g: any, out: Item[]) {
  const seed = wall(g.seed || g.plan), zero = g.zero ? wall(g.zero) : seed + day;
  const stage = (key: string, start: number, title: string) => out.push({
    group: "批次记录", key, start, end: start, alarms: [15], title
  });
  stage("seed", seed, "文档核对");
  stage("start", zero, "批次启动");
  for (const hours of [24, 48, 72, 96, 120]) {
    const label = hours === 48 ? "样品登记与复核" : hours === 120 ? "末轮登记" : "样品登记";
    stage("round-" + hours, zero + hours * 60 * minute, hours + " h " + label);
  }
  stage("end", g.end ? wall(g.end) : zero + 5 * day, "批次收尾");
  if (g.hplc) stage("booking", wall(g.hplc), "数据复核");
}

function workflow(d: any, out: Item[]) {
  try {
    const plan=Schedule.calc(d,{calendar:true,conflicts:false});
    const blocks=new Map(plan.blocks.map(b=>[b.key,b] as const));
    for(const event of plan.list){
      const block=blocks.get(event.key)!;
      out.push({group:'步骤',key:JSON.stringify([d.id,event.key,event.j]),start:wall(event.start),
        end:wall(event.end),alarms:event.alerts,title:event.title,step:event.key,lane:block.lane,
        needsDecision:plan.pending.includes(block)&&event.j===block.s.count-1});
    }
  } catch { check(false); }
}

function countdowns(rows: any[], out: Item[]) {
  for (const r of rows) {
    if (r.ended != null || r.paused != null || !r.duration) continue;
    const paused = r.paused_total ?? 0;
    check(typeof r.id === "string" && r.id.length && Number.isSafeInteger(r.started) &&
      Number.isSafeInteger(paused) && paused >= 0 && Number.isSafeInteger(r.duration) && r.duration > 0);
    // Keep a running overdue countdown at its original due time. Do not move it to "now".
    const start = Math.ceil((r.started + r.duration + paused) / 1000) * 1000;
    const title = typeof r.label === "string" ? r.label : undefined;
    out.push({group:"倒计时",key:r.id,start,end:start + minute,alarms:[0],title});
  }
}

// RFC 5545 counts octets, including the space which begins a continuation line.
function serialize(lines: string[]): string {
  const folded: string[] = [];
  for (const line of lines) {
    let part = "", size = 0;
    for (const c of line) {
      const cp = c.codePointAt(0)!;
      const len = cp < 128 ? 1 : cp < 2048 ? 2 : cp < 65536 ? 3 : 4;
      if (size + len > 75) {
        folded.push(part);
        part = " ";
        size = 1;
      }
      part += c;
      size += len;
    }
    folded.push(part);
  }
  return folded.join("\r\n") + "\r\n";
}

export function agenda(guide:any,draft:any,timers:any[]=[],entries?:Map<string,any>):Item[]{
  const items:Item[]=[];
  // Custom workflows keep the guide for groups, notes and sample records,
  // but its example dates only enter the agenda when the guide is enabled.
  if(guide && !guide.customOnly)batch(guide,items);
  if(draft)workflow(draft,items);
  if(entries)for(const i of items){
    if(i.group!=='步骤')continue;
    const row=entries.get(i.key);
    if(row?.deferred){
      i.end+=row.deferred-i.start;
      i.start=row.deferred;
    }
    if(row&&row.status!=='open')i.alarms=[];
  }
  if(timers)countdowns(timers,items);
  return items;
}

export async function buildFeed(input: FeedInput): Promise<string> {
  check(typeof input.feedId === "string" && input.feedId.length);
  check(whole(input.revision, 0, 2147483647));
  const updated = stamp(input.updated);
  const items:Item[] = [];
  if(input.experiments){
    for(const run of input.experiments){
      for(const item of agenda(run.guide,run.draft,run.timers,run.entries)){
        if(item.group==='步骤'&&run.entries?.get(item.key)?.status==='skip')continue;
        // Preserve the original UID of each legacy event.
        if(run.id)item.key=JSON.stringify([run.id,item.key]);
        if(input.showNames&&run.name&&item.title)item.title=run.name+' · '+item.title;
        items.push(item);
      }
    }
  }else items.push(...agenda(input.includeGuide?input.guide:null,input.includeDraft?input.draft:null,input.includeTimers?input.timers:[]));

  const namespace = await crypto.subtle.importKey("raw",encoder.encode(input.feedId),
    {name:"HMAC",hash:"SHA-256"},false,["sign"]);
  // Stable across rescheduling, sorting, pause/resume and re-rendering. Different
  // subscriptions have different pseudonymous UIDs even for the same calendar.
  const events = await Promise.all(items.map(async item => {
    const raw = encoder.encode(JSON.stringify(["ical-v1",item.group,item.key]));
    const digest = new Uint8Array(await crypto.subtle.sign("HMAC",namespace,raw));
    const uid = Array.from(digest.subarray(0,20), b => b.toString(16).padStart(2,"0")).join("") +
      "@calendar.invalid";
    return {...item,uid};
  }));
  events.sort((a,b) => a.start - b.start || (a.uid < b.uid ? -1 : a.uid > b.uid ? 1 : 0));
  const lines = [
    "BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Schedule//Subscribed Calendar 1.0//ZH",
    "CALSCALE:GREGORIAN","NAME:日程提醒","X-WR-CALNAME:日程提醒","X-WR-TIMEZONE:Asia/Shanghai",
    "X-WR-CALDESC:仅显示日程时间和提醒，更新频率由日历应用决定。",
    "REFRESH-INTERVAL;VALUE=DURATION:PT15M","X-PUBLISHED-TTL:PT15M",
  ];
  const ids = new Set<string>(), counts = new Map<string,number>();
  for (const event of events) {
    check(!ids.has(event.uid)); ids.add(event.uid);
    const order = (counts.get(event.group) ?? 0) + 1;
    counts.set(event.group,order);
    const label = input.showNames === true && event.title ? escapeTitle(event.title) : "";
    const title = label || event.group + " " + String(order).padStart(2,"0");
    lines.push("BEGIN:VEVENT","UID:"+event.uid,"DTSTAMP:"+updated,"LAST-MODIFIED:"+updated,
      "SEQUENCE:"+input.revision,"DTSTART:"+stamp(event.start));
    if (event.end > event.start) lines.push("DTEND:"+stamp(event.end));
    lines.push("SUMMARY:"+title,"TRANSP:TRANSPARENT");
    for (const m of event.alarms) {
      lines.push("BEGIN:VALARM","ACTION:DISPLAY","TRIGGER:"+(m ? "-PT"+m+"M" : "PT0S"),
        "DESCRIPTION:"+title,"END:VALARM");
    }
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return serialize(lines);
}
