/* RFC 5545 export. The editor uses Beijing wall time independently of device zone. */
function editorICS(items, title, templateId, revision) {
  'use strict';
  const seq = Number(revision ?? 0);
  if (!Number.isInteger(seq) || seq < 0 || seq > 2147483647) {
    throw new RangeError('日历版本号须为非负整数');
  }
  if (!Array.isArray(items) || !items.length) throw new Error('没有可导出的日程');
  const text = v => String(v ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/[\\;,]/g, c => '\\' + c)
    .replace(/\r\n?|\n/g, '\\n');
  const stamp = ms => new Date(ms).toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z';
  const beijing = s => {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) throw new Error('日程时间格式错误');
    const ms = Date.parse(s + ':00+08:00');
    if (!Number.isFinite(ms) || new Date(ms + 28800000).toISOString().slice(0, 16) !== s) {
      throw new RangeError('无效日程时间 ' + s);
    }
    return ms;
  };
  // Count octets, including the single leading space on continuation lines.
  const lines = [];
  function put(line) {
    let segment = '', bytes = 0;
    for (const char of line) {
      const cp = char.codePointAt(0);
      const size = cp < 128 ? 1 : cp < 2048 ? 2 : cp < 65536 ? 3 : 4;
      if (bytes + size > 75) {
        lines.push(segment);
        segment = ' ';
        bytes = 1;
      }
      segment += char;
      bytes += size;
    }
    lines.push(segment);
  }
  const name = text(title || '实验日程');
  const now = stamp(Date.now()), seen = new Set();
  const namespace = encodeURIComponent(String(templateId ?? 'default'));
  put('BEGIN:VCALENDAR');
  put('VERSION:2.0');
  put('PRODID:-//Lab Planner//Schedule Editor 1.0//ZH');
  put('CALSCALE:GREGORIAN');
  put('NAME:' + name);
  put('X-WR-CALNAME:' + name);
  put('X-WR-TIMEZONE:Asia/Shanghai');
  for (const event of items) {
    const start = beijing(event.start), end = beijing(event.end ?? event.start);
    if (end < start) throw new RangeError('结束时间不能早于开始时间');
    if (event.uid == null || !String(event.uid).trim()) throw new Error('日程缺少唯一编号');
    const id = namespace + '/' + encodeURIComponent(String(event.uid)) + '@schedule.lab.invalid';
    if (seen.has(id)) throw new Error('日程编号重复 ' + event.uid);
    seen.add(id);
    const summary = text(event.title || title || '实验提醒');
    put('BEGIN:VEVENT');
    put('UID:' + id);
    put('DTSTAMP:' + now);
    put('SEQUENCE:' + seq);
    put('DTSTART:' + stamp(start));
    // Without DTEND or DURATION, a DATE-TIME event ends at its own DTSTART.
    if (end > start) put('DTEND:' + stamp(end));
    put('SUMMARY:' + summary);
    put('DESCRIPTION:' + text(event.detail || ''));
    for (const minutes of event.alerts ?? []) {
      if (!Number.isSafeInteger(minutes) || minutes < 0) throw new RangeError('无效的提醒提前量');
      put('BEGIN:VALARM');
      put('ACTION:DISPLAY');
      put('TRIGGER:' + (minutes ? '-PT' + minutes + 'M' : 'PT0M'));
      put('DESCRIPTION:' + summary);
      put('END:VALARM');
    }
    put('END:VEVENT');
  }
  put('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
