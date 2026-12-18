const RestrictedSongs = require('../restricted-songs.js');
const {mkdirSync, readFileSync, writeFileSync} = require('node:fs');
const {join} = require('node:path');
const {COURSE_ALIAS, norm, parseOsu, guessCourse, readSealedSides, rollNoiseId, readRollSeals} = require('../beatmap');
const {estimateKasaneDifficulty,chartRadarScores,validManualLevel} = require('../difficulty');
const SealedRoute = require('../sealed-route');
const LaneJam = require('../lane-jam.js');
const DanDojo = require('../dan-dojo.js');

const archivePath = path => String(path ?? '').normalize('NFC').replace(/\\/g,'/').replace(/^\.\//,'').toLowerCase();
const audioPattern = /\.(mp3|ogg|wav|m4a|aac|flac|opus|webm)$/;

function hasAudio(chart, files){
  const path = archivePath(chart.audio);
  const dir = chart.sourcePath.slice(0,chart.sourcePath.lastIndexOf('/')+1);
  const basename = value => value.split('/').at(-1).replace(/\s+/g,'');
  return !!path && (files.includes(dir+path)||files.includes(path)||files.some(file=>basename(file)===basename(path))) ||
    files.filter(file=>audioPattern.test(file)).length===1;
}

function readCharts(pack){
  const charts = [];
  const seen = new Set();
  for (const {entry,text} of pack.entries){
    let chart;
    try { chart = parseOsu(text); } catch { continue; }
    if (chart.mode===2 || chart.mode===3 || !chart.targets.length && !chart.rolls.length) continue;
    const pathVersion = /\[([^\]]*)\]\.osu$/i.exec(entry.path.normalize('NFC'))?.[1]?.trim();
    const version = (typeof entry.version==='string'&&entry.version.trim()) || chart.meta.version || pathVersion || '(無名)';
    chart.meta.version = version;
    for(let n=2; seen.has(norm(chart.meta.version)); n++) chart.meta.version = `${version} (${n})`;
    seen.add(norm(chart.meta.version));
    chart.sourcePath = archivePath(entry.path);
    chart.defCourse = COURSE_ALIAS[norm(entry.course)];
    chart.course = chart.defCourse==='sealed'?'sealed':chart.stats.chords?'kasane':chart.defCourse||guessCourse(chart);
    chart.uid = pack.song.key+'::'+chart.meta.version;
    const sealAt = (target,i) => {
      const notes = target.type==='single'?[target]:target.notes;
      const id = i+':'+target.t+':'+notes.map(n=>n.color+(n.big?'B':'')).join('');
      return readSealedSides(target,entry.noise?.[id]);
    };
    chart.seals = chart.targets.map(sealAt);
    chart.rolls.forEach((roll,i)=>{roll.seals=readRollSeals(roll,entry.noise?.[rollNoiseId(roll,i)]);});
    chart.rating = estimateKasaneDifficulty(chart,chart.course,(_,i)=>chart.seals[i]);
    chart.manualLevel = validManualLevel(chart.course,entry.manualLevel);
    chart.level = chart.manualLevel ?? chart.rating.level;
    chart.route = chart.course==='sealed'?SealedRoute.parse(entry.sealedRoute):null;
    chart.jams = LaneJam.parse(entry.jams);
    charts.push(chart);
  }
  return charts.filter(chart=>{
    if(chart.course!=='sealed')return true;
    const route = chart.route;
    const source = route && charts.find(base=>base.sourcePath===archivePath(route.sourcePath));
    if(!source||!SealedRoute.validSplit(route,source,chart)||!hasAudio(source,pack.files)) return false;
    chart.route = {...route,sourceUid:source.uid,sourceVersion:source.meta.version,sourceCourse:source.course};
    delete chart.route.sourcePath;
    return true;
  });
}

function databaseChart(chart){
  const {rating,level,manualLevel,stats,route,bpm,length,firstT,uid,course,meta,targets,rolls,seals} = chart;
  let don=0,ka=0,big=0;
  for(const target of targets)for(const note of target.type==='single'?[target]:target.notes){
    if(note.color==='d')don++;else ka++;
    if(note.big)big++;
  }
  return {uid,course,version:meta.version,creator:meta.creator,level,bpm,length,firstT,
    ...(manualLevel===undefined?{}:{estimatedLevel:rating.level}),
    notes:stats.notes,don,ka,big,chords:stats.chords,maxLanes:stats.maxLanes,
    rolls:rolls.filter(r=>r.type==='roll').length,balloons:rolls.filter(r=>r.type==='balloon').length,
    sealedNotes:seals.reduce((total,sides)=>total+sides.filter(Boolean).length,0),
    sealedRolls:rolls.filter(roll=>roll.seals?.length).length,jams:chart.jams.length,route,
    radar:chartRadarScores(rating)};
}

function matchChart(chart,pack){
  const {uid,course,length,firstT,level,targets,rolls,seals} = chart;
  return {uid,title:pack.song.title,path:pack.path,hash:pack.hash,course,level,length,firstT,
    targets:targets.map(({t,type,color,big},i)=>({t,type,color,big,noise:seals[i][0]??null})),
    rolls:rolls.map(({t,end,big,hits,seals})=>({t,end,big,hits,...(seals?.length?{seals}:{})}))};
}

const {packs,folders,characters} = JSON.parse(readFileSync(0,'utf8'));
const matches=[],songs=[],excludedPaths=[],folderMap=new Map();
for(const folder of folders.folders||[])if(folder?.id&&folder.name)folderMap.set(folder.id,folder);
for (const {song} of packs){
  for(const folder of Array.isArray(song.folderCatalog)?song.folderCatalog:[]){
    if(folder?.id&&folder.name&&!folderMap.has(folder.id))folderMap.set(folder.id,folder);
  }
}
const excludedIds=RestrictedSongs.folderIds([...folderMap.values()]);
const danCharts=[];
for (const pack of packs){
  const {song,cover}=pack;
  const ids=[...new Set([song.folders,folders.assignments?.[song.key]].flat().filter(id=>typeof id==='string'))];
  const excluded=ids.some(id=>excludedIds.has(id));
  if(excluded)excludedPaths.push(pack.path);
  const charts=readCharts(pack);
  if(!charts.length)continue;
  if(!excluded){
    const set={key:song.key,title:song.title,artist:song.artist||'',path:pack.path};
    for(const chart of charts){chart.set=set;danCharts.push(chart);}
  }
  for(const chart of charts){
    if(!excluded&&chart.course!=='sealed'&&chart.course!=='kasane'&&chart.targets.length)matches.push(matchChart(chart,pack));
  }
  songs.push({key:song.key,title:song.title,artist:song.artist||'',aliases:Array.isArray(song.aliases)?song.aliases:[],
    cover,folders:ids,excluded,charts:charts.map(databaseChart)});
}
const output=process.argv[2];
const manifestPath=join(output,'content/manifest.json');
const manifest=JSON.parse(readFileSync(manifestPath,'utf8'));
// ストーリーで解禁済みの曲だけ取得できるよう、ファイルと曲IDの対応も載せる。
const songKeys=Object.fromEntries(packs.map(pack=>[pack.path,pack.song.key]));
writeFileSync(manifestPath,JSON.stringify({...manifest,excludedSongs:excludedPaths,songKeys},null,2));
writeFileSync(join(output,'content/match-catalog.json'),JSON.stringify({format:1,charts:matches}));
const catalog={format:1,songs,
  folders:[...folderMap.values()].map(({id,name,parent})=>({id,name,parent})),
  characters:characters.filter(c=>c.id),
  sealed:{potential:SealedRoute.requiredPotential,life:SealedRoute.life,
    ok:SealedRoute.life-SealedRoute.remaining(SealedRoute.life,'ok'),
    bad:SealedRoute.life-SealedRoute.remaining(SealedRoute.life,'bad')}};
writeFileSync(join(output,'db/catalog.json'),JSON.stringify(catalog));

const apiDir=join(output,'db/api/v1');
mkdirSync(apiDir,{recursive:true});
const publicSongs=songs.filter(song=>!song.excluded).map(({excluded,...song})=>song);
const publicFolders=catalog.folders.filter(folder=>!excludedIds.has(folder.id));
const resources={
  catalog:{...catalog,songs:publicSongs,folders:publicFolders},
  songs:{format:1,songs:publicSongs},
  folders:{format:1,folders:publicFolders},
  characters:{format:1,characters:catalog.characters},
};
for(const [name,data] of Object.entries(resources)){
  writeFileSync(join(apiDir,name+'.json'),JSON.stringify(data));
}

// 段位道場（db/api/v1/dans.json）。ゲームと同じ dan-dojo.js で選曲する。月替わり段位は、公開中の
// dans.json が同じ月なら課題曲を引き継ぎ、新曲が増えても月の途中で入れ替えない。
async function previousDans(){
  const url=process.env.DANS_PREVIOUS_URL||(process.env.GITHUB_REPOSITORY?
    (([owner,repo])=>`https://${owner.toLowerCase()}.github.io/${repo}/db/api/v1/dans.json`)(process.env.GITHUB_REPOSITORY.split('/')):null);
  if(!url)return null;
  try{
    const response=await fetch(url,{signal:AbortSignal.timeout(15000),cache:'no-store'});
    if(!response.ok)return null;
    const data=await response.json();
    return data?.format===1&&data.monthly?data:null;
  }catch{return null;}
}
const danSong=chart=>({uid:chart.uid,title:chart.set.title,artist:chart.set.artist,version:chart.meta.version,course:chart.course,
  level:chart.level,notes:chart.stats.notes,path:chart.set.path});
async function writeDans(){
  const period=DanDojo.monthlyPeriod();
  const sealed=chart=>chart.seals.some(sides=>sides.some(Boolean));
  const fresh=DanDojo.selectMonthly(danCharts,period,{sealed});
  const previous=await previousDans();
  const byUid=new Map(danCharts.map(chart=>[chart.uid,chart]));
  const {picks,ranks}=DanDojo.keepMonthly(period,fresh,previous?.monthly?{period:previous.monthly.period,ranks:previous.monthly.fixed}:null,byUid);
  const monthly=picks.map(({rank,songs})=>{
    const dan=DanDojo.monthlyDanData(period,rank,songs);
    return {rank,name:dan.name,id:dan.id,rollBpm:DanDojo.MONTHLY_ROLL_BPM[rank],songs:songs.map(danSong),conditions:dan.conds};
  });
  const eligible=danCharts.filter(chart=>chart.course!=='sealed');
  const kasane=eligible.filter(chart=>chart.course==='kasane').map(chart=>{
    const pick=DanDojo.pickAutoDanSongs(chart,eligible);
    return pick?{level:pick.level,id:chart.uid,songs:pick.songs.map(danSong),conditions:pick.conds,
      substituted:pick.off.map(([,,slot])=>slot)}:{level:chart.level,id:chart.uid,songs:[null,null,danSong(chart)],conditions:[]};
  }).sort((a,b)=>a.level-b.level);
  const data={format:1,generatedAt:new Date().toISOString(),
    monthly:{period,carriedOver:previous?.monthly?.period===period,fixed:ranks,dans:monthly},kasane};
  writeFileSync(join(apiDir,'dans.json'),JSON.stringify(data));
}
writeDans().catch(error=>{console.error(error);process.exitCode=1;});
