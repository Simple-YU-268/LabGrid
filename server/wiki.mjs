import {readFileSync} from 'node:fs';

// Only bundled, versioned guides are rendered. Input never includes account or run data.
const pages=['README','Getting-Started','Workflows','Records-and-Charts','Calendar-and-Reminders','FAQ'];
export const screenshots=['wiki-overview.png','wiki-start.png','wiki-record.png','wiki-analysis.png','wiki-mobile.png','wiki-calendar.png','wiki-workflow.png','wiki-ics.png'];
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const inline=s=>escape(s).replace(/\[([^\]]+)\]\((en\/README|\.\.\/deployment|[A-Za-z-]+)\.md(#[\p{L}\p{N}-]+)?\)|\*\*([^*]+)\*\*|\x60([^\x60]+)\x60/gu,
 (raw,text,page,fragment,bold,code)=>{
  if(code)return '<code>'+code+'</code>';
  if(bold)return '<strong>'+bold+'</strong>';
  if(page==='../deployment')return '<a href="https://github.com/Simple-YU-268/LabGrid/blob/main/docs/deployment.md'+(fragment||'')+'">'+text+'</a>';
  if(fragment)return raw;
  if(page==='en/README')return '<a href="https://github.com/Simple-YU-268/LabGrid/blob/main/docs/wiki/en/README.md" lang="en">'+text+'</a>';
  return pages.includes(page)?'<a href="#'+page+'">'+text+'</a>':raw
 });
const cells=row=>row.slice(1,-1).split('|').map(c=>inline(c.trim()));
function block(text,page){
 const image=text.match(/^!\[([^\]]+)\]\(([a-z-]+\.png)\)$/);
 if(image&&screenshots.includes(image[2])){
  const alt=escape(image[1]).replaceAll('"','&quot;');
  return '<details class="example"><summary>查看示例图 · '+alt+'</summary><img loading="lazy" src="/'+image[2]+'" alt="'+alt+'"></details>'
 }
 const lines=text.split('\n');
 if(lines[0]==='> [!IMPORTANT]'){
  const note=lines.slice(1).map(line=>line.replace(/^> ?/,'')).join(' ');
  return '<p class="wiki-important" role="note">'+inline(note)+'</p>'
 }
 const match=lines[0].match(/^(?:- |\d+\. )/);
 if(match){
  const tag=match[0]==='- '?'ul':'ol';
  return '<'+tag+'>'+lines.map(l=>'<li>'+inline(l.replace(/^(?:- |\d+\. )/,''))+'</li>').join('')+'</'+tag+'>'
 }
 if(lines[0].startsWith('|')&&/^\|[- |:]+\|$/.test(lines[1])){
  const headers=cells(lines[0]).map(c=>'<th scope="col">'+c+'</th>').join('');
  const rows=lines.slice(2).map(l=>'<tr>'+cells(l).map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('');
  const copy=page==='Records-and-Charts'?'<button type="button" id="copy-example" hidden>复制示例数据</button><span role="status" id="copy-status"></span>':'';
  return '<table><thead><tr>'+headers+'</tr></thead><tbody>'+rows+'</tbody></table>'+copy
 }
 return '<p>'+inline(text)+'</p>'
}
export function wikiPage(template){
 const nav=[],articles=[];
 for(const page of pages){
  const md=readFileSync(new URL('../docs/wiki/'+page+'.md',import.meta.url),'utf8').replaceAll('\r\n','\n').trim();
  const [intro,...parts]=md.split(/^## /m);
  const [heading,...first]=intro.trim().split(/\n\n+/);
  const title=escape(heading.slice(2));
  nav.push('<a href="#'+page+'">'+(page==='README'?'指南首页':title)+'</a>');
  const sections=parts.map((section,i)=>{
   const [subtitle,...blocks]=section.trim().split(/\n\n+/);
   return '<section id="'+page+'-'+i+'"><h2 tabindex="-1">'+inline(subtitle)+'</h2>'+blocks.map(b=>block(b,page)).join('')+'</section>'
  });
  articles.push('<article id="'+page+'"><h1 tabindex="-1">'+title+'</h1>'+first.map(b=>block(b,page)).join('')+sections.join('')+'</article>')
 }
 return template.replace('<!-- topics -->',()=>nav.join('\n')).replace('<!-- articles -->',()=>articles.join('\n'))
}
