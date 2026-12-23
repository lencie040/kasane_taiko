'use strict';
/* 「あそぶ」ページ（/play/）。
 *
 * /play/index.html は scripts/build.py が index.html から自動で作る（手で書いたファイルはない）。
 * 演奏エンジン・曲・記録・設定・キャラクターは index.html のものをそのまま使い、
 * このファイルは「画面」だけを差し替える。だから index.html や曲を更新すれば、このページも更新される。
 *
 * installPlayPage() は index.html の起動処理（boot）の直後に1回だけ呼ばれる。
 * ここから使う index.html の名前は scripts/play-page.test.cjs で確認している。
 */
function installPlayPage(){
  try{startPlayPage();}
  catch(error){// index.html の作りが変わって動かなくなったときは、元のページへ案内する
    console.error('あそぶページを開始できません',error);
    const box=document.createElement('div');
    box.style.cssText='position:fixed;inset:0;z-index:999;display:grid;place-content:center;gap:16px;text-align:center;background:#fff8e8;color:#21151f;font:700 18px/1.7 sans-serif;padding:24px';
    box.innerHTML='<p>このページを開けませんでした。<br>元のページからは遊べます。</p><p><a href="./" style="color:#a8231c">重ね太鼓を開く</a></p>';
    document.body.append(box);
  }
}

function startPlayPage(){
  installPlayStage();
  const root=document.documentElement;
  const COLORS={recent:'#ff9d5c',fav:'#ff8fb0',other:'#c9b8e8'};
  const SLOT=['easy','normal','hard','oni'],ONI_SIDE=['oni','ura','kasane','sealed'];
  const P=Object.assign({course:'oni',side:'oni',folder:null,song:null},store.get('kt.play',{}));
  const saveP=()=>store.set('kt.play',P);
  const mod=(a,n)=>((a%n)+n)%n;
  const PORTRAIT=matchMedia('(max-aspect-ratio:4/5)');
  const TOUCH_ONLY=()=>UI.touch&&!matchMedia('(any-pointer: fine)').matches;

  /* ================= index.html の処理を、このページ向けに差し替える ================= */
  $('#title').hidden=true;$('#guide').hidden=true;
  document.body.append(charPanel);// <main> は表示しないので、ダイアログだけ外へ出す
  fallingPlay=()=>false;
  addFiles=async()=>{};
  maybeOfferTutorial=()=>{};
  // このページは一部の曲しか読まない。月替わりの段位をここで決めると、元のページの課題曲が変わってしまう
  refreshMonthlyDans=()=>{};
  adoptPublishedMonthlyDans=async()=>{};

  // 読み込むのは完成曲だけ。どの曲が完成しているかは、公開データ（db/api/v1/songs.json）で先に調べる
  let wanted=null,ghosts=[];
  const baseIndex=repositoryIndex;
  repositoryIndex=async()=>{
    const [index,songs]=await Promise.all([baseIndex(),
      fetch('db/api/v1/songs.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).catch(()=>null)]);
    if(Array.isArray(songs?.songs)){
      wanted=new Set(songs.songs.filter(song=>SLOT.every(c=>song.charts.some(x=>x.course===c))).map(song=>song.key));
      ghosts=songs.songs.flatMap(song=>song.charts.map(c=>({uid:c.uid,level:c.level,set:song})));
    }
    index.base=new URL('.',document.baseURI).href;// ページの場所が1段深いので、曲の場所は元のページと同じにそろえる
    return index;
  };
  wantRepositorySong=(manifest,path)=>{
    const key=manifest.songKeys?.[path];
    return !wanted||!key||wanted.has(key);
  };
  // ポテンシャルは、このページで読まない曲の記録も含めて計算する（封印譜面の条件を元のページとそろえる）
  const basePotential=calcPotential;
  calcPotential=()=>{
    const charts=Lib.charts,known=new Set(charts.map(c=>c.uid));
    Lib.charts=[...charts,...ghosts.filter(c=>!known.has(c.uid))];
    try{return basePotential();}finally{Lib.charts=charts;}
  };

  /* ================= 部品 ================= */
  const fit=(cls,text,extra='')=>el('div',{class:`kp-fit ${extra}`},el('span',{class:`${cls} kp-o`},text));
  function refit(scope){
    const boxes=scope.matches?.('.kp-fit')?[scope]:[...scope.querySelectorAll('.kp-fit')];
    const sizes=boxes.map(box=>[box.firstElementChild,box.clientWidth,box.firstElementChild.offsetWidth]);
    for(const [span,max,width] of sizes)span.style.transform=max&&width>max?`scaleX(${max/width})`:'';
  }
  function svg(markup){const t=document.createElement('template');t.innerHTML=markup;return t.content.firstElementChild;}
  function crown(kind){
    const faces=kind==='zenryo'||kind==='zentoku'?'<path fill="#ff7d92" d="M3 21 1 7 8 12V21Z"/><path fill="#ffd14a" d="M8 21V12L12 3l4 9v9Z"/><path fill="#66c8ee" d="M16 21V12l7-5-2 14Z"/>':'';
    const star=kind==='zentoku'?'<path fill="#fff" stroke="#21151f" stroke-width="1" d="m12 11.5 1.3 2.7 3 .4-2.2 2 .6 2.9-2.7-1.4-2.7 1.4.6-2.9-2.2-2 3-.4Z"/>':'';
    return svg(`<svg class="kp-crown ${kind||'none'}" viewBox="0 0 24 24" role="img" aria-label="${kind?CROWN[kind]:'未クリア'}">${faces}<path class="edge" d="M3 21 1 7 8 12 12 3l4 9 7-5-2 14Z"/>${star}</svg>`);
  }
  function rankMark(score){
    const rank=rankOf(score||0);if(!rank)return null;
    return el('span',{class:'kp-rank'+(rank[0]>=1e6?' rainbow':''),style:`--rk:${rank[3]}`,title:rank[2]+rank[1]},rank[1]);
  }
  const hitMark=kind=>svg(`<svg class="kp-hit" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17" fill="${kind==='don'?'#fff8e8':'#4fb8dc'}"/><circle cx="20" cy="20" r="11" fill="${kind==='don'?'#e8442e':'#fff8e8'}"/></svg>`);
  const keys=(...i)=>i.map(n=>el('kbd',null,keyLabel(S.keys[n])));
  const bestOf=c=>c&&!isExcluded(c.set)?Lib.best[c.uid]||null:null;
  function chip(c,small){
    const locked=isLocked(c);
    return el('span',{class:'kp-chip'+(small?' small':''),style:`--cc:${COURSES[c.course].color}`,title:COURSES[c.course].jp},
      el('b',null,COURSE_ICON[c.course]),small?null:el('span',{class:'kp-o'},locked?'？':levelText(c).replace('★','')),
      bestOf(c)?.crown?crown(bestOf(c).crown):null);
  }
  function charImage(cls){
    const c=selectedChar();if(!c)return null;
    const img=el('img',{class:cls,src:`content/characters/${encodeURIComponent(c.image)}`,alt:c.name,draggable:'false'});
    img.onerror=()=>img.remove();return img;
  }

  /* ================= 画面の骨組み ================= */
  const loadLine=el('p',{class:'kp-load','aria-live':'polite'},'曲をよみこみ中…');
  const title=el('div',{class:'kp-title',role:'button',tabindex:'0','aria-label':'重ね太鼓 スタート'},
    el('div',{class:'kp-drums'},el('i'),el('i'),el('h1',{class:'kp-logo kp-o'},'重ね太鼓')),
    el('p',{class:'kp-start kp-o'},TOUCH_ONLY()?'タップでスタート':'ドンでスタート'),loadLine,
    el('a',{class:'kp-home',href:'./',onclick:e=>e.stopPropagation()},'元のページへ'));
  const list=el('div',{class:'kp-list',role:'listbox','aria-label':'曲'});
  const side=el('div'),figure=el('div'),status=el('p',{class:'kp-status',role:'status',hidden:true});
  const empty=el('p',{class:'kp-empty kp-o',hidden:true});
  const select=el('section',{class:'kp-select','aria-label':'曲をえらぶ',hidden:true},list,side,figure,empty,status);
  const curtain=el('div',{class:'kp-curtain','aria-hidden':'true'});
  const kp=el('div',{id:'kp'},el('div',{class:'kp-back','aria-hidden':'true'}),title,select,curtain);
  document.body.append(kp);

  let scene='title',course=null,options=null,result=null,starting=false;
  const gesture=()=>{UI.gesture=true;ensureAudio();};
  const don=()=>{gesture();playSE('don');},ka=()=>{gesture();playSE('ka');};
  const loading=()=>libraryBooting||repositoryLoading||libraryImports>0;

  /* ================= 選曲 ================= */
  let rows=[],cur=0,openId=P.folder,touched=false;// cur は循環する一覧の通し番号
  const shown=new Map();
  function songs(){return Lib.sets.filter(s=>!s.demo&&showSet(s)&&isCompleteSet(s));}
  function folders(){
    const all=songs(),data=effectiveFolders(),known=new Set(all.map(s=>s.key)),out=[];
    for(const f of browseFolders(data)){
      const inside=all.filter(s=>songInFolder(s,data,f.id));
      if(inside.length)out.push({id:f.id,name:f.name,color:folderColor(f),rainbow:f.color==='rainbow',songs:inside});
    }
    const loose=all.filter(s=>!out.some(f=>f.songs.includes(s)));
    if(loose.length)out.push({id:UNASSIGNED,name:out.length?'そのほか':'全曲',color:COLORS.other,songs:loose});
    const recent=all.filter(s=>Lib.played[s.key]).sort((a,b)=>Lib.played[b.key].t-Lib.played[a.key].t).slice(0,20);
    if(recent.length)out.push({id:'@recent',name:'最近あそんだ曲',color:COLORS.recent,songs:recent});
    const fav=all.filter(s=>Lib.fav[s.key]&&known.has(s.key));
    if(fav.length)out.push({id:'@fav',name:'お気に入り',color:COLORS.fav,songs:fav});
    return out;
  }
  function rebuild(key,pop){
    const all=folders();
    if(openId!=='' && !all.some(f=>f.id===openId))openId=all[0]?.id??null;
    rows=all.flatMap(f=>f.id!==openId?[{key:f.id,type:'folder',folder:f}]:
      [{key:f.id,type:'close',folder:f},...f.songs.map((set,i)=>({key:f.id+'\n'+set.key,type:'song',folder:f,set,i}))]);
    const at=rows.findIndex(r=>r.key===key),first=rows.findIndex(r=>r.type==='song');
    cur=at>=0?at:Math.max(0,first);
    for(const node of shown.values())node.remove();shown.clear();
    drawList(pop);
  }
  const current=()=>rows.length?rows[mod(cur,rows.length)]:null;
  function rowNode(row){
    const inner=el('div',{class:'kp-inner'}),cls='kp-row'+(row.type==='close'?' is-close':'')+(row.folder.rainbow&&row.type!=='close'?' is-rainbow':'');
    if(row.type==='folder')inner.append(fit('kp-name',row.folder.name),el('p',{class:'kp-note'},`${row.folder.songs.length}曲`));
    else if(row.type==='close')inner.append(fit('kp-name','とじる'),el('p',{class:'kp-note'},row.folder.name));
    else{
      const {set}=row,best=bestOf(chartFor(set,P.course));
      if(best)inner.append(el('div',{class:'kp-mark'},best.crown?crown(best.crown):null,rankMark(best.score)));
      inner.append(fit('kp-name',set.title));
      if(set.artist)inner.append(fit('kp-sub',set.artist));
      inner.append(el('div',{class:'kp-chips'},SLOT.map(c=>chip(chartFor(set,c,true))),
        ONI_SIDE.slice(1).flatMap(c=>chartsForSlot(set,c)).map(c=>chip(c,true))));
    }
    return el('div',{class:cls,role:'option',style:row.type==='close'?null:`--c:${row.folder.color}`},el('div',{class:'kp-sheet'},inner));
  }
  function drawList(pop){
    const reach=PORTRAIT.matches?6:4,n=rows.length;
    for(const [p,node] of shown)if(Math.abs(p-cur)>reach||!n){node.remove();shown.delete(p);}
    if(n)for(let o=-reach;o<=reach;o++){
      const p=cur+o;let node=shown.get(p);
      if(!node){node=rowNode(rows[mod(p,n)]);node.kpAt=p;if(pop)node.classList.add('pop');shown.set(p,node);list.append(node);}
      node.style.setProperty('--o',o);node.style.setProperty('--y',o?Math.sign(o)*(169+90*(Math.abs(o)-1)):0);
      node.classList.toggle('is-on',!o);node.setAttribute('aria-selected',String(!o));
    }
    refit(list);drawSide();drawStatus();
    const row=current();
    if(row?.type==='song'){P.song=row.set.key;P.folder=row.folder.id;}
    queuePreview();
  }
  function move(step){
    if(rows.length<2)return;
    touched=true;ka();cur+=step;drawList();
  }
  function decide(){
    const row=current();if(!row)return;
    touched=true;don();
    if(row.type==='song'){openCourse(row.set,row.folder);return;}
    if(row.type==='close'){openId='';rebuild(row.key,true);return;}
    openId=row.key;rebuild(row.key+'\n'+row.folder.songs[0].key,true);
  }
  let previewTimer=0,previewing=null;
  function queuePreview(){
    const set=current()?.type==='song'?current().set:null;
    if(scene!=='select'&&scene!=='course')return;
    if(set&&set===previewing)return;
    clearTimeout(previewTimer);previewing=set;stopPreview();
    if(set)previewTimer=setTimeout(()=>{if(previewing===set&&(scene==='select'||scene==='course'))playPreview(set.charts[0]);},280);
  }
  function endPreview(){clearTimeout(previewTimer);previewing=null;stopPreview();}

  function drawSide(){
    const row=current(),all=songs(),c=selectedChar(),parts=[];
    if(!TOUCH_ONLY())parts.push(el('div',{class:'kp-guide'},
      el('span',null,hitMark('ka'),keys(0,3),'えらぶ'),el('span',null,hitMark('don'),keys(1,2),'けってい')));
    const count={clear:0,fc:0,zenryo:0};
    for(const set of all)for(const chart of set.charts){
      const rank=CROWN_RANK[bestOf(chart)?.crown]||0;
      if(rank>=1)count.clear++;if(rank>=2)count.fc++;if(rank>=3)count.zenryo++;
    }
    parts.push(el('div',{class:'kp-panel kp-score'},el('h3',null,'せいせき'),el('ul',null,
      [['clear','クリア'],['fc','フルコンボ'],['zenryo','全良']].map(([k,label])=>el('li',null,crown(k),String(count[k]),el('small',null,label))))));
    if(row?.type==='song'){
      const chart=(course&&courseChart())||chartFor(row.set,P.course),best=bestOf(chart);
      parts.push(el('div',{class:'kp-panel kp-best'},el('h3',null,`自己ベスト（${COURSES[chart.course].jp}）`),
        el('p',null,crown(best?.crown),rankMark(best?.score),el('b',null,best?.score?fmtNum(best.score):'—'))));
    }
    if(row)parts.push(el('div',{class:'kp-count'},el('b',null,String(row.type==='song'?row.i+1:row.folder.songs.length)),
      el('small',null,row.type==='song'?`/ ${row.folder.songs.length}曲`:'曲')));
    if(Lib.characters.length)parts.push(el('button',{class:'kp-pickchar',type:'button',onclick:pickCharacter},c?'キャラを\nかえる':'キャラを\nえらぶ'));
    side.replaceChildren(...parts);
    // キャラクターは、選んでいるときだけ立つ。同じ人なら作り直さない（動きが途切れないように）
    const who=c?`${c.id} ${CHARS_SAVE.prog[c.id]?.lv||1}`:'';
    if(figure.dataset.who===who)return;
    figure.dataset.who=who;
    figure.replaceChildren(...(c?[charImage('kp-char'),el('div',{class:'kp-plate'},el('i',null,`Lv ${CHARS_SAVE.prog[c.id]?.lv||1}`),c.name)]:[]));
  }
  function pickCharacter(){don();charButton.click();}
  function drawStatus(){
    const busy=loading(),text=$('#fetchGithubStatus').textContent.trim();
    const failed=!busy&&(/取得できません|失敗/.test(text));
    status.hidden=!busy&&!failed;status.textContent=busy?text||'曲をよみこみ中…':text;
    loadLine.textContent=busy?text||'曲をよみこみ中…':failed?text:rows.length?`${songs().length}曲あそべます`:'';
    empty.hidden=rows.length>0;empty.textContent=busy?'曲をよみこみ中…':'あそべる曲がありません';
  }
  new MutationObserver(drawStatus).observe($('#fetchGithubStatus'),{childList:true,characterData:true,subtree:true});

  /* ================= 難易度 ================= */
  // 「おに」の枠だけ、裏・重・封印を切り替えられる
  const oniSide=set=>ONI_SIDE.flatMap(c=>chartsForSlot(set,c));
  function chartFor(set,slot,plain){
    if(slot!=='oni')return chartsForSlot(set,slot)[0];
    const charts=oniSide(set);
    return (!plain&&charts.find(c=>c.course===P.side))||charts[0];
  }
  function openCourse(set,folder){
    const now=Math.max(0,SLOT.indexOf(P.course));
    course={set,folder,at:2+now,side:Math.max(0,oniSide(set).findIndex(c=>c.course===P.side)),node:null,hints:null};
    scene='course';drawCourse();
  }
  const courseChart=()=>{
    const slot=SLOT[course.at-2];
    return !slot?null:slot==='oni'?oniSide(course.set)[course.side]:chartFor(course.set,slot);
  };
  function drawCourse(){
    const {set,folder,at}=course,swaps=oniSide(set);
    const tool=(i,cls,label,path)=>el('button',{class:`kp-tool ${cls}`+(at===i?' is-on':''),type:'button','aria-label':label,title:label,onclick:()=>hitCourse(i)},svg(`<svg viewBox="0 0 44 44" aria-hidden="true">${path}</svg>`));
    const tile=(slot,i)=>{
      const c=slot==='oni'?swaps[course.side]:chartFor(set,slot),C=COURSES[c.course],locked=isLocked(c),best=bestOf(c);
      const stars=c.level==null?0:clamp(Math.floor(c.level),0,10),next=slot==='oni'&&swaps.length>1?swaps[(course.side+1)%swaps.length]:null;
      return el('button',{class:'kp-tile'+(at===i?' is-on':'')+(locked?' locked':''),type:'button',style:`--cc:${C.color}`,'aria-label':`${C.jp} ${levelText(c)}`,
        onclick:e=>e.target.closest('.kp-swap')?swapSide():hitCourse(i)},
        best?.crown?crown(best.crown):null,rankMark(best?.score),
        el('span',{class:'kp-icon'},COURSE_ICON[c.course]),el('span',{class:'kp-cname kp-o'},C.jp),
        el('span',{class:'kp-lv kp-o'},levelText(c)),el('span',{class:'kp-pips','aria-hidden':'true'},Array.from({length:10},(_,n)=>el('i',{class:n<stars?'on':''}))),
        next?el('span',{class:'kp-swap'},`${COURSES[next.course].jp}へ ▶`):null);
    };
    const node=el('section',{class:'kp-course'+(folder.rainbow?' is-rainbow':''),'aria-label':'むずかしさをえらぶ',style:`--c:${folder.color}`},el('div',{class:'kp-board'},
      el('div',{class:'kp-head'},fit('kp-name',set.title),set.artist?fit('kp-sub',set.artist):null),
      el('div',{class:'kp-tiles'},tool(0,'to-back','もどる','<path d="M18 9 8 19l10 10M9 19h18a8 8 0 0 1 0 16h-7"/>'),
        tool(1,'to-options','演奏オプション','<path d="M8 12h28M8 22h28M8 32h28"/><circle cx="16" cy="12" r="4" fill="#e8442e"/><circle cx="28" cy="22" r="4" fill="#1f8fb8"/><circle cx="14" cy="32" r="4" fill="#ffc52e"/>'),
        SLOT.map((slot,i)=>tile(slot,i+2)))));
    if(course.node){node.style.animation='none';course.node.replaceWith(node);}else select.after(node);
    course.node=node;
    course.hints??=el('div',{class:'kp-hints'},el('span',null,hitMark('ka'),'えらぶ'),el('span',null,hitMark('don'),'けってい'));
    if(!course.hints.isConnected&&!TOUCH_ONLY())node.after(course.hints);
    refit(node);drawSide();
  }
  function closeCourse(){course?.node?.remove();course?.hints?.remove();course=null;if(scene==='course')scene='select';rebuild(current()?.key);}
  function swapSide(){const n=oniSide(course.set).length;if(n<2)return;ka();course.at=5;course.side=(course.side+1)%n;drawCourse();}
  function moveCourse(step){
    if(step>0&&course.at===5){swapSide();return;}// おにで右へたたくと、裏・重に切り替わる
    const to=clamp(course.at+step,0,5);if(to===course.at)return;
    ka();course.at=to;drawCourse();
  }
  function hitCourse(i){course.at=i;drawCourse();decideCourse();}
  function decideCourse(){
    don();
    if(course.at===0){closeCourse();return;}
    if(course.at===1){openOptions();return;}
    const c=courseChart(),slot=SLOT[course.at-2];
    if(isLocked(c)){toast(c.course==='sealed'?sealedLockText(c):'この重譜面は、元のページの段位道場で合格すると遊べます。');return;}
    P.course=slot;if(slot==='oni')P.side=c.course;saveP();
    start(c);
  }

  /* ================= 演奏オプション ================= */
  const step=(get,set,by,min,max)=>dir=>set(clamp(Math.round((get()+dir*by)/by)*by,min,max));
  const round=v=>Math.round(v*100)/100,onOff=v=>v?'オン':'オフ',RAND=['なし','きまぐれ','でたらめ'];
  const OPTIONS=[
    ['はやさ',()=>`×${S.speed.toFixed(1)}`,step(()=>S.speed,v=>{S.speed=round(v);},.1,.5,4)],
    ['ドロン',()=>onOff(S.opt.hidden),()=>{S.opt.hidden=!S.opt.hidden;}],
    ['あべこべ',()=>onOff(S.opt.mirror),()=>{S.opt.mirror=!S.opt.mirror;}],
    ['ランダム',()=>RAND[S.opt.rand]||RAND[0],dir=>{S.opt.rand=mod(S.opt.rand+dir,3);}],
    ['オート',()=>onOff(S.auto),()=>{S.auto=!S.auto;}],
    ['曲の音量',()=>`${Math.round(S.music*100)}`,step(()=>S.music,v=>{S.music=round(v);},.05,0,1)],
    ['太鼓の音量',()=>`${Math.round(S.se*100)}`,step(()=>S.se,v=>{S.se=round(v);},.05,0,1)],
    ['タイミング',()=>`${S.offset>0?'+':''}${S.offset}ms`,step(()=>S.offset,v=>{S.offset=v;},1,-150,150)],
  ];
  function openOptions(){options={at:0,node:null};scene='options';drawOptions();}
  function drawOptions(){
    const node=el('section',{class:'kp-options',role:'dialog','aria-label':'演奏オプション'},el('h2',null,'演奏オプション'),
      OPTIONS.map(([label,value],i)=>el('div',{class:'kp-opt'+(options.at===i?' is-on':'')},label,el('div',null,
        el('button',{type:'button','aria-label':`${label}を前へ`,onclick:()=>{options.at=i;changeOption(-1);}},'◀'),el('span',{'aria-live':'polite'},value()),
        el('button',{type:'button','aria-label':`${label}を次へ`,onclick:()=>{options.at=i;changeOption(1);}},'▶')))),
      el('button',{class:'kp-optdone'+(options.at===OPTIONS.length?' is-on':''),type:'button',onclick:()=>{don();closeOptions();}},'これでOK'));
    if(options.node){node.style.animation='none';options.node.replaceWith(node);}else kp.insertBefore(node,curtain);
    options.node=node;
  }
  function changeOption(dir){if(options.at>=OPTIONS.length)return;OPTIONS[options.at][2](dir);saveS();applyGains();ka();drawOptions();}
  function moveOption(dir){const to=clamp(options.at+dir,0,OPTIONS.length);if(to===options.at)return;options.at=to;don();drawOptions();}
  function closeOptions(){options.node.remove();options=null;scene='course';drawCourse();}

  /* ================= 幕と演奏の開始 ================= */
  const TIPS=[['大きい音符','両手でいっしょにたたかなくても大丈夫。片手でも「良」になります。'],
    ['連打','黄色い帯が続くあいだは、ドンでもカッでも好きなだけたたけます。'],
    ['ふうせん','われるまでドンを連打。数字は、あと何回たたくかです。'],
    ['風車','魂ゲージがふえると、舞台の風車もふえていきます。'],
    ['はやさ','音符がつまって読みにくいときは、オプションで「はやさ」を上げてみましょう。'],
    ['タイミング','いつも早い・遅いと感じたら、オプションの「タイミング」で合わせられます。'],
    ['裏おに','「おに」で右のカッをたたくと、裏おにや重に切り替わる曲があります。']];
  const CLOTH=['#e8442e','#fff3dc','#1f8fb8','#ffc52e'];
  function drawCurtain(c){
    const C=COURSES[c.course],[head,text]=TIPS[Math.floor(Math.random()*TIPS.length)];
    curtain.replaceChildren(...['l','r'].flatMap(s=>CLOTH.map((color,i)=>el('i',{class:`kp-cloth ${s}`,style:`--i:${i};--c:${color};z-index:${4-i}`}))),
      el('div',{class:'kp-now',style:'z-index:6'},el('div'),
        el('div',null,fit('kp-name',c.set.title),c.set.artist?fit('kp-sub',c.set.artist):null,
          el('div',{class:'kp-diff'},el('span',{class:'kp-chip',style:`--cc:${C.color}`},el('b',null,COURSE_ICON[c.course]),el('span',{class:'kp-o'},`${C.jp} ${levelText(c)}`)))),
        el('p',{class:'kp-tip'},el('b',null,head),text),charImage('kp-char')));
    refit(curtain);
  }
  const shut=()=>{curtain.classList.add('move');void curtain.offsetWidth;curtain.classList.add('shut');};
  const openUp=()=>{curtain.classList.remove('shut');setTimeout(()=>{if(!curtain.classList.contains('shut'))curtain.classList.remove('move');},650);};
  async function start(c){
    if(starting)return;starting=true;
    const from=course,t0=performance.now();scene='curtain';endPreview();ensureAudio();
    drawCurtain(c);shut();
    const audio=getAudio(c).then(()=>null,error=>error);
    try{
      await wait(620);
      dropResult();if(!$('#stage').hidden)baseClose();
      from?.node?.remove();from?.hints?.remove();course=null;
      document.fonts?.load('40px "Potta One"',c.set.title+(c.set.artist||'')).catch(()=>{});
      const [error]=await Promise.all([audio,(async()=>{while(loading())await wait(80);})()]);
      await wait(Math.max(0,1900-(performance.now()-t0)));
      if(error)throw error;
      await startNormal(c);
    }catch(error){toast(error?.message||'曲を開始できませんでした','err');if(!$('#stage').hidden)baseClose();}
    starting=false;
    if($('#stage').hidden)toSelect();
    else{scene='stage';kp.classList.add('on-stage');if(TOUCH_ONLY())$('#stageMenu').textContent='一時停止';if(document.hidden)pauseGame();}
    openUp();
  }
  function toSelect(){
    kp.classList.remove('on-stage');dropResult();scene='select';select.hidden=false;
    rebuild(P.folder!=null&&P.song?P.folder+'\n'+P.song:current()?.key);
  }
  // 演奏画面を閉じる操作はすべてここを通る（一時停止の「曲選択へ戻る」、結果の「曲をえらぶ」など）
  const baseClose=closeStage;
  closeStage=()=>{baseClose();if(!starting)toSelect();};
  const basePause=pauseGame;
  let pausedAt=0;
  pauseGame=()=>{basePause();if(G?.paused){pausedAt=performance.now();$('#pauseBtns button')?.focus({preventScroll:true});}};

  /* ================= 結果 ================= */
  const baseResult=showResult;
  showResult=res=>{
    const before=Lib.best[res.chart.uid]?.score||0;
    baseResult(res);// 記録・経験値・キャラクターの獲得は元の処理にまかせる
    if(res.prac||UI.senkiRun||UI.storyRun)return;
    root.classList.add('kp-has-result');drawResult(res,before);
  };
  function dropResult(){result?.node.remove();result=null;root.classList.remove('kp-has-result');}
  const JUDGES=[['tokuryo','特良','#ffc21f'],['good','良','#ff9417'],['ok','可','#fff8e8'],['bad','不可','#a79bff'],['roll','連打数','#ffe27a'],['maxCombo','最大コンボ','#ff8f7a']];
  const VERDICT={zentoku:['全特良!!','#f2a81d'],zenryo:['全良!!','#f2a81d'],fc:['フルコンボ!!','#ff7a3c'],clear:['クリア!','#e8442e'],fail:['クリアならず…','#6d6488']};
  function drawResult({chart,st,auto},before){
    const line=clearLine(chart),clear=st.gauge>=line,kind=crownFor(st,{stats:{chordNotes:st.chordNotes}},clear),C=COURSES[chart.course];
    const [verdict,color]=VERDICT[kind||'fail'],newBest=!auto&&!isExcluded(chart.set)&&st.score>before;
    const c=selectedChar(),xp=$('#resultCard .char-result small')?.textContent,notes=[];
    if(auto)notes.push('オートの演奏なので、記録は残りません。');
    else if(isExcluded(chart.set)||sealedAdminOnly(chart))notes.push('この譜面の記録は残りません。');
    else if(!newBest&&before)notes.push(`自己ベスト ${fmtNum(before)}`);
    if(c&&xp)notes.push(`${c.name}　${xp}`);
    const timing=!auto&&offsetLine(st)?.textContent;if(timing)notes.push(timing.replace('オフセット','オプションの「タイミング」'));
    const canvas=el('canvas',{'aria-hidden':'true'}),score=el('span',{class:'kp-o'},'0');
    const button=(label,go)=>el('button',{type:'button',onclick:()=>{if(performance.now()-result.t<800)return;don();go();}},label);
    const node=el('section',{class:'kp-result','aria-label':'結果'},canvas,
      el('header',{class:'kp-rtitle'},fit('kp-name',chart.set.title)),
      el('div',{class:'kp-card'+(c?'':' no-char')},
        el('div',{class:'kp-tab',style:`--cc:${C.color}`},el('span',{class:'kp-o'},`${C.jp} ${levelText(chart)}`),optLabel()?el('span',{class:'kp-o'},optLabel()):null),
        el('div',{class:'kp-rgauge'+(st.gauge>=9999?' full':''),style:`--v:${(st.gauge/100).toFixed(1)}%;--cl:${line/100}%`,role:'img','aria-label':`魂ゲージ ${(st.gauge/100).toFixed(1)}%`},el('i'),el('b',null,'クリア')),
        el('div',{class:'kp-soul'+(clear?' on':'')},'魂'),
        el('div',{class:'kp-left'},el('div',{class:'kp-total'},score,newBest?el('span',{class:'kp-newbest'},'自己ベスト更新'):null),
          el('div',{class:'kp-medals'},rankMark(st.score),crown(kind))),
        el('dl',{class:'kp-counts'},JUDGES.filter(([k])=>k!=='tokuryo'||st.chordNotes).map(([k,label,jc],i)=>el('div',{style:`--i:${i}`},el('dt',{class:'kp-o',style:`--jc:${jc}`},label),el('dd',null,fmtNum(st[k]))))),
        el('div',{class:'kp-verdict',style:`--vc:${color}`},el('span',{class:'kp-o'},verdict)),
        el('div',{class:'kp-rnotes'},notes.map(n=>el('p',null,n))),
        c?el('div',{class:'kp-charbox'},charImage('')):null),
      el('div',{class:'kp-rbtns'},button('曲をえらぶ',closeStage),button('もう一度',()=>start(chart))));
    result?.node.remove();result={node,at:0,t:performance.now(),chart};kp.insertBefore(node,curtain);scene='result';
    markResult();refit(node);kasanePlayScene(canvas,clear?'dawn':'dusk');countUp(score,st.score,900);
    result.paint=()=>{refit(node);kasanePlayScene(canvas,clear?'dawn':'dusk');};
  }
  function markResult(){[...result.node.querySelectorAll('.kp-rbtns button')].forEach((b,i)=>b.classList.toggle('is-on',i===result.at));}

  /* ================= 操作 ================= */
  function enter(){// タイトル → 選曲
    if(scene!=='title')return;
    don();scene='select';select.hidden=false;title.classList.add('out');setTimeout(()=>{if(scene!=='title')title.hidden=true;},320);
    previewing=null;rebuild(current()?.key,true);
  }
  function toTitle(){endPreview();ka();scene='title';title.hidden=false;void title.offsetWidth;title.classList.remove('out');select.hidden=true;drawStatus();}
  const ACTIONS={
    title:a=>{if(a!=='back')enter();},
    select:a=>{
      if(a==='left'||a==='up')move(-1);else if(a==='right'||a==='down')move(1);
      else if(a==='far+')move(7);else if(a==='far-')move(-7);
      else if(a==='don')decide();
      else if(current()&&current().type!=='folder'){const id=openId;ka();openId='';rebuild(id,true);}
      else toTitle();
    },
    course:a=>{if(a==='left'||a==='up')moveCourse(-1);else if(a==='right'||a==='down')moveCourse(1);else if(a==='don')decideCourse();else if(a==='back'){ka();closeCourse();}},
    options:a=>{
      if(a==='left')changeOption(-1);else if(a==='right')changeOption(1);else if(a==='up')moveOption(-1);else if(a==='down')moveOption(1);
      else if(a==='back'){ka();closeOptions();}
      else if(a==='don'){if(options.at>=OPTIONS.length){don();closeOptions();}else moveOption(1);}
    },
    result:a=>{
      if(performance.now()-result.t<800)return;
      if(a==='don')result.node.querySelectorAll('.kp-rbtns button')[result.at].click();
      else if(a==='back'){ka();closeStage();}
      else{ka();result.at=1-result.at;markResult();}
    },
  };
  function actionOf(e){
    const i=S.keys.indexOf(e.code),s=S.skipKeys.indexOf(e.code);
    if(i>=0)return ['left','don','don','right'][i];
    if(s>=0&&scene==='select')return s?'far-':'far+';
    return {ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down',Enter:'don',' ':'don',Escape:'back',Backspace:'back'}[e.key]||null;
  }
  // ボタンが並んだ小窓（一時停止・キャラクター選択）も、カでえらんでドンで決められるようにする
  function buttonKeys(buttons,a){
    const at=buttons.indexOf(document.activeElement);
    if(a==='don'){(buttons[at]||buttons[0])?.click();return;}
    playSE('ka');buttons[mod(at+(a==='left'||a==='up'?-1:1),buttons.length)]?.focus();
  }
  window.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey||e.isComposing)return;
    const a=actionOf(e),take=()=>{e.preventDefault();e.stopImmediatePropagation();};
    if(charPanel.open){if(a&&a!=='back'){take();if(!e.repeat)buttonKeys([...charPanel.querySelectorAll('button')],a);}return;}
    if(scene==='stage'){// 演奏中の入力は index.html にそのまま渡す
      if(!$('#pause').hidden&&a&&a!=='back'){take();if(!e.repeat&&performance.now()-pausedAt>300)buttonKeys([...$('#pauseBtns').querySelectorAll('button')],a);}
      return;
    }
    if(!a)return;
    const native=(e.key==='Enter'||e.key===' ')&&document.activeElement?.matches?.('#kp :is(button,a)');
    e.stopImmediatePropagation();if(native)return;
    e.preventDefault();
    if(e.repeat&&!(scene==='select'&&/left|right|up|down/.test(a)))return;
    gesture();ACTIONS[scene]?.(a);
  },true);
  // マウスで押したボタンにフォーカスを残さない（次のキー入力がそのボタンに行かないように）
  kp.addEventListener('click',e=>{if(e.detail)document.activeElement?.blur?.();});
  title.addEventListener('click',enter);

  let drag=null,wheel=0,wheelAt=0;
  list.addEventListener('pointerdown',e=>{if(e.button===0)drag={id:e.pointerId,y:e.clientY,moved:false};});
  window.addEventListener('pointermove',e=>{
    if(!drag||e.pointerId!==drag.id||scene!=='select')return;
    const unit=kp.clientHeight/(PORTRAIT.matches?1120:720)*82,n=Math.trunc((drag.y-e.clientY)/unit);
    if(n){drag.moved=true;drag.y-=n*unit;move(n);}
  });
  for(const type of ['pointerup','pointercancel'])window.addEventListener(type,()=>{const d=drag;drag=null;if(d?.moved)list.kpSkip=performance.now();});
  list.addEventListener('click',e=>{
    if(scene!=='select'||performance.now()-(list.kpSkip||-1e9)<80)return;
    const node=e.target.closest('.kp-row');if(!node)return;
    if(node.kpAt===cur)decide();else move(node.kpAt-cur);
  });
  select.addEventListener('wheel',e=>{
    e.preventDefault();if(scene!=='select')return;
    if(performance.now()-wheelAt>220)wheel=0;wheelAt=performance.now();
    wheel+=e.deltaMode?e.deltaY*40:e.deltaY;
    if(Math.abs(wheel)>=50){move(Math.sign(wheel));wheel=0;}
  },{passive:false});

  let resizing=0;
  window.addEventListener('resize',()=>{clearTimeout(resizing);resizing=setTimeout(()=>{
    if(!select.hidden)drawList();if(course?.node)refit(course.node);result?.paint();refit(curtain);
  },120);});
  document.fonts?.addEventListener?.('loadingdone',()=>{refit(kp);});

  /* ================= 曲・キャラクターが変わったとき ================= */
  refreshAll=()=>{
    renderCharPicker();
    if(!$('#stage').hidden||starting)return;
    if(course){drawStatus();return;}// 難易度をえらんでいる間は、一覧を組み直さない
    const saved=P.folder!=null&&P.song?P.folder+'\n'+P.song:null;
    rebuild(touched?current()?.key:saved);
  };
  const baseCharPicker=renderCharPicker;
  renderCharPicker=()=>{baseCharPicker();drawSide();};
  // 起動時に index.html が用意するデモ曲は、上の songs() で除いている
  refreshAll();
}
