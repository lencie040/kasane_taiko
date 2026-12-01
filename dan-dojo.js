'use strict';

// 段位道場の選曲と合格条件。ゲーム（index.html）と公開データのビルド（scripts/build-catalogs.cjs）が
// 同じ処理を使うので、db/api/v1/dans.json とゲームの課題曲が一致する。
const DanDojo = (() => {
  const findSegment = typeof segAt === 'function' ? segAt : require('./beatmap.js').segAt;

  /* 自動段位の1・2曲目の★（重レベルごと）。範囲外しかないときは一番近い譜面で代用する */
  // [1曲目の★範囲, 2曲目の★範囲]（範囲内で[0]寄りを優先）
  const AUTO_LV={
    1:[[8,9],[8,9]],2:[[8,9],[8.5,9]],3:[[9,9],[9,9]],4:[[9,9],[9,10.5]],
    5:[[10.1,11.3],[10.1,11.3]],6:[[10.5,11.2],[10.7,11.3]],
    7:[[10.8,11.3],[11,11.4]],8:[[11.1,11.4],[11.2,11.5]],
    9:[[11.3,11.5],[11.3,11.5]],10:[[11.5,12.3],[11.6,12.9]]
  };
  // [名前, 1・2曲目の★下限, 上限, 3曲目の★下限, 上限]（3曲目を省略すると1・2曲目と同じ）
  // ★10は九段から、★11は名人の3曲目から。
  const MONTHLY_LEVELS=[
    ['五級',1,4],['四級',3,5],['三級',4,6],['二級',5,7],['一級',5,7],
    ['初段',6,7],['二段',7,8],['三段',7,8],['四段',8,9],['五段',8,9],
    ['六段',8,9.5],['七段',9,9.7,9,9.9],['八段',9.3,9.9],['九段',9.6,10.1,9.8,10.3],['十段',10.1,10.5,10.3,10.7],
    ['玄人',10.4,10.8,10.6,10.9],['名人',10.7,10.9,11,11.3],['超人',11,11.5,11,11.7],['達人',11.4,11.8,11.4,12.9]
  ];
  const FIRST_DAN=5,TENTH_DAN=14,KUROUTO=15,TATSUJIN=18;
  // 合格に必要な連打の速さ（16分相当のBPM。1秒あたりの打数はBPM÷15）。金合格はその1.25倍。MONTHLY_LEVELSと同じ並び。
  const MONTHLY_ROLL_BPM=[72,72,72,105,150,210,220,220,230,240,255,255,255,255,255,285,305,330,345];
  const monthlyRollSpeed=rank=>MONTHLY_ROLL_BPM[rank]/15;

  function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
  function rollMsOf(chart){return chart.rolls.reduce((b,r)=>b+(r.type==='roll'?r.end-r.t:0),0);}
  function inLevelRange(level,range){return level!=null&&level>=Math.min(...range)&&level<=Math.max(...range);}
  function monthlyPeriod(date=new Date()){
    const parts=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit'}).formatToParts(date);
    return parts.find(p=>p.type==='year').value+'-'+parts.find(p=>p.type==='month').value;
  }

  function autoConds(L,songs){const r1=v=>Math.round(v*10)/10;
    const c=[{key:'gauge',op:'>=',red:{v:L<=3?95:98,pct:true},gold:{v:100,pct:true}},
      {key:'ok',op:'<=',red:{v:Math.max(2,12-L),pct:true},gold:{v:r1(Math.max(1,(12-L)/2)),pct:true}},
      {key:'bad',op:'<=',red:{v:r1(Math.max(.5,3.5-.3*L)),pct:true},gold:{v:r1(Math.max(.2,(3.5-.3*L)/3)),pct:true}},
      {key:'tokuryo',op:'>=',red:{v:Math.min(92,50+4*L),pct:true},gold:{v:Math.min(98,60+4*L),pct:true}}];
    const rollMs=songs.reduce((a,s)=>a+rollMsOf(s),0);
    if(rollMs>500){const red=Math.round((9+L*.5)*2)/2;c.push({key:'roll',op:'>=',rate:true,red:{v:red,pct:false},gold:{v:red+2,pct:false}});}
    return c;}

  // 重譜面 c を3曲目にする自動段位の1・2曲目を選ぶ。off は★範囲外やおに以外で代用した曲。
  function pickAutoDanSongs(c,eligibleCharts){
    const L=c.level||5,[r1,r2]=AUTO_LV[Math.max(1,Math.min(10,L))];
    const all=eligibleCharts.filter(x=>x.course!=='kasane');
    if(all.length<2)return null;
    const oni=x=>x.course==='oni'||x.course==='ura';
    const h=s=>{let v=0;for(const ch of s)v=(v*31+ch.codePointAt(0))>>>0;return(v%1000)/1e5;};
    const sc=(x,r,avoid)=>{const lv=x.level;let s=lv==null?50:Math.abs(lv-r[0])*10+(inLevelRange(lv,r)?0:100);if(!oni(x))s+=30;if(x.set===c.set)s+=3;if(avoid&&x.set===avoid)s+=5;return s+h(x.uid+c.uid);};
    const s2=[...all].sort((a,b)=>sc(a,r2)-sc(b,r2))[0];
    const s1=all.filter(x=>x!==s2).sort((a,b)=>sc(a,r1,s2.set)-sc(b,r1,s2.set))[0];
    const off=[[s1,r1,1],[s2,r2,2]].filter(([x,r])=>!inLevelRange(x.level,r)||!oni(x));
    return {level:L,songs:[s1,s2,c],off,conds:autoConds(L,[s1,s2,c])};
  }

  const chartProfiles=new WeakMap();
  function chartProfile(chart){
    if(chartProfiles.has(chart))return chartProfiles.get(chart);
    const notes=chart.targets,span=Math.max(1,(chart.length-chart.firstT)/1000);
    let peak=0,start=0,complexity=0,lastUnit=null,changes=0,tight=0;
    for(let i=0;i<notes.length;i++){
      const note=notes[i];
      while(note.t-notes[start].t>2000)start++;
      peak=Math.max(peak,(i-start+1)/2);
      if(!i)continue;
      const gap=note.t-notes[i-1].t,seg=findSegment(chart.segs,note.t);
      if(!seg||gap<=0)continue;
      const beats=gap/seg.bl;
      const grid=Math.round(beats*4)/4;
      if(beats<2&&Math.abs(grid-beats)>.035)complexity++;
      const unit=Math.round(beats*24);
      if(beats<=1&&lastUnit!=null&&unit!==lastUnit)changes++;
      lastUnit=beats<=1?unit:null;
      if(beats<=.51&&notes[i-1].color!==note.color)tight++;
    }
    const shifts=chart.segs.slice(1).filter((seg,i)=>
      Math.abs(seg.bl/chart.segs[i].bl-1)>.08||Math.abs(seg.sv/chart.segs[i].sv-1)>.18).length;
    const divisor=Math.max(1,notes.length-1);
    const profile={
      density:.55*notes.length/span+.45*peak+Math.log1p(notes.length)*.3,
      technical:(complexity*2+changes+tight*.65)/divisor+Math.min(.55,shifts/25)
    };
    chartProfiles.set(chart,profile);
    return profile;
  }
  function estimateDrumroll(chart,hitsPerSecond){
    return chart.rolls.reduce((total,roll)=>{
      const estimate=Math.max(0,Math.floor((roll.end-roll.t)/1000*hitsPerSecond));
      return total+(roll.type==='balloon'?Math.min(roll.hits,estimate):estimate);
    },0);
  }
  function monthlyConditions(rank,songs){
    const tier=(key,op,red,gold,pct=true)=>({key,op,red:{v:red,pct},gold:{v:gold,pct}});
    const notes=songs.reduce((total,chart)=>total+chart.stats.notes,0);
    if(rank<FIRST_DAN){
      const roll=(speed)=>songs.reduce((total,chart)=>total+estimateDrumroll(chart,speed),0);
      const speed=monthlyRollSpeed(rank);
      const hits=tier('hits','>=',Math.floor(notes*([.76,.79,.82,.85,.88][rank])+roll(speed)),
        Math.ceil(notes*.94+roll(speed*1.25)),false);
      return rank===0?[hits]:[tier('bad','<=',[0,25,20,15,13][rank],[0,15,13,10,8][rank]),hits];
    }
    const rolls=(speed)=>Math.max(1,songs.reduce((total,chart)=>total+estimateDrumroll(chart,speed),0));
    const speed=monthlyRollSpeed(rank);
    const [redGauge,goldGauge]=rank===TATSUJIN?[100,100]:rank<10?[92,96]:rank<TENTH_DAN?[96,98]:[98,99];
    const gauge=tier('gauge','>=',redGauge,goldGauge);
    const drumroll=tier('roll','>=',rolls(speed),rolls(speed*1.25),false);
    if(rank===TATSUJIN)return [gauge,{key:'ok',op:'<=',red:{v:7,pct:false},gold:{v:0,pct:true}},
      {key:'bad',op:'<=',red:{v:2,pct:false},gold:{v:0,pct:true}},drumroll];
    if(rank>=TENTH_DAN){
      const i=rank-TENTH_DAN;
      return [gauge,tier('ok','<=',[4.2,3,2,1.2][i],[2.2,1.6,1,.55][i]),
        tier('bad','<=',[.85,.70,.57,.45][i],[.50,.40,.32,.25][i]),drumroll];
    }
    const i=rank-FIRST_DAN;
    return [gauge,tier('good','>=',[55,59,64,68,72,76,80,83,86][i],[64,68,72,76,80,84,87,90,92][i]),
      tier('bad','<=',[5,4.5,4,3.5,3,2.5,2.1,1.7,1.25][i],[3.25,2.9,2.5,2.2,1.9,1.55,1.25,1,.75][i]),drumroll];
  }

  // 月替わり段位の1段位分。表示用の仕上げは呼び出し側が行う。
  function monthlyDanData(period,rank,songs){
    return {id:period+'-v2-'+rank+'-'+songs.map(c=>c.uid).join('|'),
      src:'monthly',period,name:MONTHLY_LEVELS[rank][0],rank,songs,refs:[],conds:monthlyConditions(rank,songs),
      rollSpeed:monthlyRollSpeed(rank)};
  }

  // charts は段位に使ってよい譜面（デモ・失格曲を除いたもの）。sealed(chart) は封印ノーツの有無。
  // 戻り値は [{rank, songs}]（rank の昇順）。
  function selectMonthly(charts,period,{sealed}){
    const random=mulberry32(Number(period.replace('-','')));
    const eligible=charts.filter(c=>c.course!=='kasane'&&c.course!=='sealed'&&c.level!=null&&c.stats.notes>0);
    const pool=[...new Map(eligible.map(c=>[c.uid,c])).values()]
      .sort((a,b)=>a.uid<b.uid?-1:a.uid>b.uid?1:0)
      .map(chart=>({chart,...chartProfile(chart),sealed:sealed(chart),drumroll:rollMsOf(chart)>0,jitter:random()}));

    // Reserve one drumroll slot per rank and use augmenting paths to avoid duplicate charts.
    let owners=new Map();
    const ranks=[];
    for(let rank=MONTHLY_LEVELS.length-1;rank>=0;rank--){
      const [,firstMin,firstMax,lastMin=firstMin,lastMax=firstMax]=MONTHLY_LEVELS[rank];
      const slotRanges=[[firstMin,firstMax],[firstMin,firstMax],[lastMin,lastMax]];
      const min=Math.min(firstMin,lastMin),max=Math.max(firstMax,lastMax);
      const candidates=pool.filter(({chart,sealed})=>
        slotRanges.some(range=>inLevelRange(chart.level,range))&&(!sealed||rank>=KUROUTO)&&
        (rank<FIRST_DAN+2||['oni','ura'].includes(chart.course)));
      if(candidates.length<3||!candidates.some(c=>c.drumroll))continue;

      const relative=(key,c)=>{
        const lower=candidates.filter(x=>x[key]<c[key]).length;
        return lower/Math.max(1,candidates.length-1);
      };
      const scores=new Map(candidates.map(c=>{
        const density=relative('density',c),tech=relative('technical',c);
        const level=(c.chart.level-min)/Math.max(.1,max-min);
        const oni=['oni','ura'].includes(c.chart.course);
        const courseBias=oni?(rank<FIRST_DAN?-.18:.12):0;
        const noise=c.jitter*.4+courseBias;
        return [c.chart,[density-.14*tech+noise,tech-.12*density+noise,
          .46*Math.min(density,tech)+.28*(density+tech)/2+.35*level+noise]];
      }));
      const ordered=[0,1,2].map(role=>[...candidates].sort((a,b)=>scores.get(b.chart)[role]-scores.get(a.chart)[role]));
      let best=null;
      for(let anchor=0;anchor<3;anchor++){
        const slots=ordered.map((list,index)=>({candidates:list.filter(c=>
          inLevelRange(c.chart.level,slotRanges[index])&&(index!==anchor||c.drumroll)).map(c=>c.chart)}));
        if(slots.some(slot=>!slot.candidates.length))continue;
        const trial=new Map(owners);
        function assign(slot,seen){
          for(const chart of slot.candidates){
            if(!seen.has(chart)&&!trial.has(chart)){trial.set(chart,slot);return true;}
          }
          for(const chart of slot.candidates){
            if(seen.has(chart))continue;
            seen.add(chart);
            if(assign(trial.get(chart),seen)){trial.set(chart,slot);return true;}
          }
          return false;
        }
        if(![slots[anchor],...slots.filter((_,i)=>i!==anchor)].every(slot=>assign(slot,new Set())))continue;
        const bySlot=new Map([...trial].map(([chart,slot])=>[slot,chart]));
        const quality=slots.reduce((sum,slot,i)=>sum+scores.get(bySlot.get(slot))[i],0);
        if(!best||quality>best.quality)best={trial,slots,quality};
      }
      if(best){owners=best.trial;ranks.unshift({rank,slots:best.slots});}
    }
    const bySlot=new Map([...owners].map(([chart,slot])=>[slot,chart]));
    return ranks.map(({rank,slots})=>({rank,songs:slots.map(slot=>bySlot.get(slot))}));
  }

  // その月に一度決まった課題曲は、新曲が増えても入れ替えない。
  // saved は {period, ranks:{段位番号:[uid,uid,uid]}}。課題曲が消えた段位だけ選び直し、
  // まだ出ていない段位は空いている譜面でそろえば追加する。戻り値の ranks を次回の saved にする。
  function keepMonthly(period,fresh,saved,chartByUid){
    const fixed=saved?.period===period&&saved.ranks&&typeof saved.ranks==='object'?saved.ranks:{};
    const picks=[],used=new Set(),ranks={};
    for(const [rank,uids] of Object.entries(fixed)){
      const songs=Array.isArray(uids)?uids.map(uid=>chartByUid.get(uid)):[];
      if(songs.length!==3||!songs.every(Boolean)||!MONTHLY_LEVELS[rank])continue;
      picks.push({rank:+rank,songs});ranks[rank]=uids;songs.forEach(c=>used.add(c));
    }
    for(const pick of fresh){
      if(Object.hasOwn(ranks,pick.rank)||pick.songs.some(c=>used.has(c)))continue;
      picks.push(pick);ranks[pick.rank]=pick.songs.map(c=>c.uid);pick.songs.forEach(c=>used.add(c));
    }
    return {picks:picks.sort((a,b)=>a.rank-b.rank),ranks};
  }

  return {AUTO_LV,MONTHLY_LEVELS,MONTHLY_ROLL_BPM,FIRST_DAN,TENTH_DAN,KUROUTO,TATSUJIN,
    monthlyRollSpeed,rollMsOf,inLevelRange,monthlyPeriod,autoConds,pickAutoDanSongs,
    chartProfile,estimateDrumroll,monthlyConditions,monthlyDanData,selectMonthly,keepMonthly};
})();

if(typeof module==='object')module.exports=DanDojo;
