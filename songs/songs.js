'use strict';
// 完成曲リスト：譜面DBの公開データ（../db/api/v1/）から、かんたん〜おにの4譜面がそろった曲だけを並べる。
// 「完成」の判定はゲームの設定「完成している曲のみ表示」と同じ（コースは同時押しがあれば「重」になる）。

const BASE_COURSES=['easy','normal','hard','oni'];
const EXTRA_COURSES=['ura','kasane'];
const COURSES={easy:{jp:'かんたん',k:'梅'},normal:{jp:'ふつう',k:'竹'},hard:{jp:'むずかしい',k:'松'},oni:{jp:'おに',k:'鬼'},
  ura:{jp:'おに裏',k:'裏'},kasane:{jp:'重',k:'重'}};
const ROMAN=['','I','II','III','IV','V','VI','VII','VIII','IX','X'];

const isCompleteSong=song=>BASE_COURSES.every(course=>song.charts.some(chart=>chart.course===course));
// 封印譜面はネタバレになるので載せない。コースごとに難しい譜面を先に出す。
function songView(song){
  const order=[...BASE_COURSES,...EXTRA_COURSES];
  const charts=song.charts.filter(chart=>order.includes(chart.course))
    .sort((a,b)=>order.indexOf(a.course)-order.indexOf(b.course)||b.level-a.level);
  const pick=course=>charts.filter(chart=>chart.course===course).sort((a,b)=>b.level-a.level)[0]||null;
  const bpms=charts.flatMap(chart=>chart.bpm||[]);
  return {song,charts,top:Object.fromEntries(order.map(course=>[course,pick(course)])),
    bpm:bpms.length?[Math.min(...bpms),Math.max(...bpms)]:null,length:Math.max(0,...charts.map(chart=>chart.length||0)),
    creators:[...new Set(charts.map(chart=>chart.creator).filter(Boolean))]};
}
function completeSongs(songs){return songs.filter(isCompleteSong).map(songView);}
function starValue(level){
  const tenths=Math.round(level*10);
  return tenths>=100?(tenths/10).toFixed(1):Math.floor(tenths/10)+(tenths%10>=5?'+':'');
}
const levelText=chart=>chart.level==null?'?':chart.course==='kasane'?ROMAN[chart.level]||String(chart.level):'★'+starValue(chart.level);

if(typeof module!=='undefined')module.exports={isCompleteSong,completeSongs,songView,starValue,levelText};

if(typeof document!=='undefined'){
  const $=selector=>document.querySelector(selector);
  const controls={query:$('#query'),folder:$('#folder'),order:$('#order')};
  const results=$('#results'),status=$('#status'),clearFilters=$('#clear-filters');
  const format=new Intl.NumberFormat('ja-JP'),collator=new Intl.Collator('ja',{numeric:true});
  const fmt=value=>format.format(value);
  const fold=value=>String(value??'').normalize('NFKC').toLowerCase().trim();
  const time=ms=>{const s=Math.max(0,Math.round(ms/1000));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');};
  const bpmText=b=>!b?'–':b[0]===b[1]?fmt(b[0]):fmt(b[0])+'–'+fmt(b[1]);
  const node=(tag,classes,...children)=>{const e=document.createElement(tag);if(classes)e.className=classes;e.append(...children.filter(c=>c!=null));return e;};
  const pair=(label,value)=>node('div','',node('dt','',label),node('dd','',value));
  const hue=text=>{let h=0;for(const ch of text)h=(h*31+ch.codePointAt(0))%360;return h;};
  let views=[],folders=new Map(),total=0;

  function folderTrail(id){
    const seen=new Set(),names=[];
    for(let row=folders.get(id);row&&!seen.has(row.id);row=folders.get(row.parent)){seen.add(row.id);names.unshift(row.name);}
    return names.join(' / ');
  }
  function cover(view){
    const box=node('span','cover');
    const {title}=view.song;box.style.setProperty('--hue',hue(title));
    box.append(node('span','cover-letter',[...title.trim()][0]||'♪'));
    if(view.song.cover){const img=new Image();img.alt='';img.loading='lazy';img.src='../db/'+view.song.cover;img.onerror=()=>img.remove();box.append(img);}
    return box;
  }
  function chip(course,chart){
    const c=node('span','chip','');c.dataset.course=course;
    c.replaceChildren(node('b','',COURSES[course].k),node('span','',chart?levelText(chart):'–'));
    c.title=COURSES[course].jp+(chart?` ${levelText(chart)}（${chart.version}）`:'');
    return c;
  }
  function chartRow(chart){
    const tr=node('tr','');tr.dataset.course=chart.course;
    const link=node('a','',' DB');link.href='../db/#chart='+encodeURIComponent(chart.uid);link.title='譜面DBで詳しく見る（ネタバレを含みます）';
    tr.append(node('td','course',node('span','badge',COURSES[chart.course].jp)),
      node('td','name',node('span','',chart.version),chart.creator?node('small','',chart.creator):null),
      node('td','num lv',levelText(chart),chart.course!=='kasane'?node('small','',chart.level.toFixed(1)):null),
      node('td','num',fmt(chart.notes)),node('td','num',chart.rolls+chart.balloons?`${fmt(chart.rolls)} / ${fmt(chart.balloons)}`:'–'),
      node('td','num',bpmText(chart.bpm)),node('td','num',time(chart.length)),node('td','num',link));
    return tr;
  }
  function card(view){
    const {song}=view,details=node('details','song');details.id='song-'+song.key;
    const extras=EXTRA_COURSES.filter(course=>view.top[course]).map(course=>chip(course,view.top[course]));
    const meta=node('dl','meta',pair('BPM',bpmText(view.bpm)),pair('時間',time(view.length)),
      view.creators.length?pair('譜面',view.creators.join('・')):null);
    // 「全曲」フォルダはどの曲にも付くので、カードには出さない
    const trails=[...new Set(song.folders.map(folderTrail).filter(t=>t&&t!=='全曲'))];
    const summary=node('summary','',cover(view),
      node('div','head',node('h2','',song.title),node('p','artist',song.artist||'アーティスト不明')),
      node('div','chips',...BASE_COURSES.map(course=>chip(course,view.top[course])),...extras),meta,
      trails.length?node('p','folders',...trails.map(t=>node('span','',t))):null,
      node('span','toggle'));
    summary.lastChild.setAttribute('aria-hidden','true');
    const table=node('table','charts',node('thead','',node('tr','',...['コース','譜面名・作者','★','ノーツ','連打/風船','BPM','時間',''].map(h=>node('th','',h)))),
      node('tbody','',...view.charts.map(chartRow)));
    details.append(summary,node('div','body',node('div','table-wrap',table)));
    return details;
  }
  function sorted(list){
    const oni=v=>v.top.oni?.level??0,by=controls.order.value;
    const cmp={title:(a,b)=>collator.compare(a.song.title,b.song.title),
      artist:(a,b)=>collator.compare(a.song.artist,b.song.artist)||collator.compare(a.song.title,b.song.title),
      'oni-desc':(a,b)=>oni(b)-oni(a),'oni-asc':(a,b)=>oni(a)-oni(b),
      bpm:(a,b)=>(b.bpm?.[1]??0)-(a.bpm?.[1]??0),length:(a,b)=>b.length-a.length}[by];
    return [...list].sort((a,b)=>cmp(a,b)||collator.compare(a.song.title,b.song.title));
  }
  function render(){
    const q=fold(controls.query.value),folder=controls.folder.value;
    const list=sorted(views.filter(v=>(!q||v.search.includes(q))&&(!folder||(folder==='@unassigned'?!v.song.folders.length:v.song.folders.includes(folder)))));
    results.replaceChildren(...(list.length?list.map(card):[node('p','empty',views.length?'条件に合う完成曲はありません。':'まだ完成曲はありません。')]));
    const filtered=!!q||!!folder;clearFilters.hidden=!filtered;
    status.textContent=filtered?`${fmt(list.length)}曲を表示（完成曲 ${fmt(views.length)}曲中）`:`完成曲 ${fmt(views.length)}曲`;
    openHash();
  }
  function openHash(){
    const m=/^#song=(.+)$/.exec(location.hash);if(!m)return;
    const el=document.getElementById('song-'+decodeURIComponent(m[1]));if(el){el.open=true;el.scrollIntoView({block:'start'});}
  }
  async function start(){
    const get=async path=>{const r=await fetch(path);if(!r.ok)throw new Error('HTTP '+r.status);return r.json();};
    const [songData,folderData]=await Promise.all([get('../db/api/v1/songs.json'),get('../db/api/v1/folders.json').catch(()=>({folders:[]}))]);
    folders=new Map((folderData.folders||[]).map(f=>[f.id,f]));
    total=songData.songs.length;
    views=completeSongs(songData.songs);
    for(const v of views)v.search=fold([v.song.title,v.song.artist,...(v.song.aliases||[]),...v.creators,...v.charts.map(c=>c.version)].join(' '));
    const used=new Set(views.flatMap(v=>v.song.folders));
    const trails=[...folders.keys()].filter(id=>used.has(id)).map(id=>[id,folderTrail(id)]).sort((a,b)=>collator.compare(a[1],b[1]));
    for(const [id,trail] of trails)controls.folder.add(new Option(trail,id));
    if(views.some(v=>!v.song.folders.length))controls.folder.add(new Option('未設定','@unassigned'));
    const charts=views.reduce((n,v)=>n+v.charts.length,0);
    $('#totals').replaceChildren(pair('完成曲',fmt(views.length)),pair('公開曲',fmt(total)),pair('譜面',fmt(charts)));$('#totals').hidden=false;
    const rate=total?views.length/total:0;
    $('#progress-bar').style.width=(rate*100).toFixed(1)+'%';$('#progress-text').textContent=`完成率 ${(rate*100).toFixed(1)}%`;$('#progress').hidden=false;
    $('#filters').hidden=false;
    render();
  }
  for(const c of Object.values(controls))c.addEventListener(c.tagName==='INPUT'?'input':'change',render);
  clearFilters.addEventListener('click',()=>{controls.query.value='';controls.folder.value='';render();controls.query.focus();});
  window.addEventListener('hashchange',openHash);
  start().catch(()=>{status.textContent='公開データを読み込めませんでした。ページを再読み込みしてください。';});
}
