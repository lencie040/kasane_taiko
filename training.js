'use strict';

const TaikoTraining = (() => {
  const skills={
    stamina:['スタミナ','長く続く高密度の区間に強くなる'],
    speed:['スピード','一瞬の連打や密集をさばきやすくなる'],
    pattern:['配置','ドンとカッが入り混じる複合に強くなる'],
    accuracy:['精度','余裕のある区間で「良」が増える'],
    rhythm:['リズム','間隔が変わるリズムに対応しやすくなる'],
    gimmick:['ギミック','同時押しや封印ノーツに強くなる'],
  };
  const keys=Object.keys(skills);
  const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
  const number=(x,max)=>clamp(Number.isFinite(x)?x:0,0,max);
  const dayFormat=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',dateStyle:'short'});
  const dayKey=now=>dayFormat.format(now);
  const fatigueLoad=(state,now)=>state.day===dayKey(now)?state.load:0;
  const capacity=state=>5+Math.sqrt(state.skills.stamina)*.9;
  const fatigue=(state,now)=>Math.max(0,fatigueLoad(state,now)/capacity(state)-.65);
  const ranks=state=>Object.fromEntries(keys.map(key=>[key,Math.sqrt(state.skills[key])]));
  function potential(state,now){
    const values=Object.values(ranks(state));
    const mean=values.reduce((a,b)=>a+b,0)/values.length;
    const base=clamp(1+mean*1.22+Math.min(...values)*.21,1,15);
    return {base,effective:Math.max(.2,base-Math.min(5,fatigue(state,now)*2.2))};
  }
  function restore(data={}){
    const entries=(value,read)=>Object.fromEntries(Object.entries(value||{}).slice(0,1000).map(([key,item])=>[key,read(item)]));
    return {
      points:Math.floor(number(data?.points,1000000)),playCount:Math.floor(number(data?.playCount,1000000)),
      skills:Object.fromEntries(keys.map(key=>[key,Math.floor(number(data?.skills?.[key],10000))])),
      best:entries(data?.best,b=>({score:number(b?.score,100000000),clear:b?.clear===true})),
      habits:entries(data?.habits,h=>({
        pattern:typeof h?.pattern==='string'?h.pattern.slice(0,14):'',
        strength:number(h?.strength,1.8),
      })),
      lastSong:typeof data?.lastSong==='string'?data.lastSong:'',
      chain:Math.floor(number(data?.chain,10000)),
      day:typeof data?.day==='string'?data.day:'',
      load:number(data?.load,10000),
    };
  }
  function spend(state,key,amount=1){
    if(!keys.includes(key)||!Number.isInteger(amount)||amount<=0||state.points<amount||state.skills[key]+amount>10000)return false;
    state.points-=amount;
    state.skills[key]+=amount;
    return true;
  }
  function difficulty(chart){
    return chart.course==='kasane'?3+(chart.level||1)*1.02:chart.level||1;
  }
  function start(state,chart,now){
    const before=potential(state,now);
    state.load=fatigueLoad(state,now)+clamp((chart.length+18000)/78000,.45,3.5)+difficulty(chart)*.04;
    state.day=dayKey(now);
    return before;
  }
  function features(targets,win){
    let start=0,phrase=[];
    return targets.map((target,i)=>{
      const before=targets[i-1],prior=targets[i-2];
      const gap=before?target.t-before.t:600;
      const gapBefore=prior?before.t-prior.t:gap;
      while(target.t-targets[start].t>4500)start++;
      const notes=target.notes||[target];
      const code=target.type==='chord'?notes.map(n=>n.color).sort().join(''):'';
      phrase=gap>440?[]:phrase.slice(-4);
      phrase.push(code||target.color);
      const pattern=phrase.join('.');
      const colors=phrase.filter(p=>p.length===1);
      const switches=colors.slice(1).filter((c,j)=>c!==colors[j]).length;
      const runLength=target.t-targets[start].t;
      const density=(i-start)/Math.max(1.7,runLength/1000);
      const speed=clamp((175-gap)/30,0,5);
      const intervalRatio=Math.max(gap,gapBefore)/Math.max(1,Math.min(gap,gapBefore));
      const simpleRatio=intervalRatio<1.09||Math.abs(intervalRatio-2)<.09;
      const rhythm=gap<650&&gapBefore<650&&Math.min(gap,gapBefore)>0
        ?(simpleRatio?.18:clamp(Math.log2(intervalRatio),0,1.8)):0;
      const gimmick=(target.type==='chord'?.75+notes.length*.45:0)+(notes.some(n=>n.noise)?1.05:0);
      return {pattern,density,speed,switches,rhythm,gimmick,gap,
        tolerance:target.type==='chord'?18:win.good};
    });
  }
  function plan(state,run,readiness,random=Math.random){
    const chart=run.chart, level=difficulty(chart), rank=ranks(state);
    const expected=readiness.effective;
    const relative=(level-expected)*.38;
    const habit=Object.hasOwn(state.habits,chart.uid)?state.habits[chart.uid]:null;
    const events=[];
    let drift=0,lastTime=-Infinity,flow=0;
    const list=features(run.targets,run.win);
    list.forEach((feature,i)=>{
      const target=run.targets[i], {pattern,gap}=feature;
      const local=
        Math.max(0,(feature.density-2.9)/2-rank.stamina*.48)*.36+
        Math.max(0,feature.speed-rank.speed*.65)*.28+
        Math.max(0,(feature.switches-.6)-rank.pattern*.61)*.36+
        Math.max(0,feature.rhythm-rank.rhythm*.31)*.65+
        Math.max(0,feature.gimmick-rank.gimmick*.48)*.63;
      const weakness=habit?.pattern===pattern?Math.max(0,habit.strength-expected*.08):0;
      flow=(gap>600?0:flow*.78)+(random()-.46)*.64;
      const pressure=relative+local+weakness+flow;
      drift=(gap>600?0:drift*.77)+(random()-.5)*(12+local*9);
      const spread=(20+Math.max(0,pressure)*15)/(1+rank.accuracy*(pressure<1?.16:.075));
      const offset=clamp(Math.round(drift+spread*(random()+random()+random()-1.5)+Math.max(0,pressure)*7),-run.win.bad,run.win.bad);
      const time=target.t+offset;
      const lost=random()<clamp(.016+Math.max(0,pressure-.15)*.10,.012,.76)||time-lastTime<18;
      const event={pattern,target,time:lost?target.t+run.win.bad:time,offset,kind:'bad',why:'miss'};
      if(!lost){
        lastTime=time;
        const wrong=random()<clamp(.005+Math.max(0,pressure-.4)*.073,.005,.5);
        event.kind=wrong?'bad':Math.abs(offset)<=feature.tolerance?(target.type==='chord'?'tokuryo':'good'):
          Math.abs(offset)<=run.win.good?'good':Math.abs(offset)<=run.win.ok?'ok':'bad';
        event.why=wrong?(target.type==='chord'?'mismatch':target.noise?'noise':'color'):null;
      }
      events.push(event);
    });
    const spacing=clamp(167-rank.speed*9-rank.stamina*4,54,170);
    for(const roll of run.rolls){
      for(let time=roll.t+40;time<roll.end;time+=spacing*(.84+random()*.32)){
        events.push({time,roll});
      }
    }
    return events.sort((a,b)=>a.time-b.time);
  }
  function finish(state,chart,stats,clear,events,random=Math.random){
    const level=difficulty(chart);
    const ratio=clamp((stats.good+stats.ok*.55)/Math.max(1,stats.notes),0,1);
    const old=Object.hasOwn(state.best,chart.uid)?state.best[chart.uid]:null;
    const practiceFactor=clamp((level+.7)/Math.max(1,potential(state,Date.now()).base),.3,1);
    const earned=clear?Math.max(1,Math.round((3+level*.72+ratio*3)*practiceFactor)+(old?.clear?0:2)):0;
    const best={score:Math.max(old?.score||0,stats.score),clear:clear||!!old?.clear};
    state.best={...state.best,[chart.uid]:best};
    state.points+=earned;
    state.playCount++;
    state.chain=state.lastSong===chart.set.key?state.chain+1:1;
    state.lastSong=chart.set.key;

    const previous=Object.hasOwn(state.habits,chart.uid)?state.habits[chart.uid]:null;
    let change='';
    if(previous){
      const affected=events.filter(event=>event.pattern===previous.pattern);
      const success=affected.filter(event=>event.kind!=='bad').length/Math.max(1,affected.length);
      const strength=clamp(previous.strength+(success>=.65?-.19:random()<.45?.16:-.08),0,1.8);
      if(strength<=.08){delete state.habits[chart.uid];change='癖を克服しました';}
      else{
        state.habits[chart.uid]={pattern:previous.pattern,strength};
        if(strength!==previous.strength)change=strength>previous.strength?'癖が強まりました':'癖が弱まりました';
      }
    }else if(state.chain>=3&&random()<Math.min(.68,.13+(state.chain-3)*.11)){
      const mistakes=new Map();
      for(const {kind,pattern} of events){
        if(kind==='bad'&&pattern?.includes('.'))mistakes.set(pattern,(mistakes.get(pattern)||0)+1);
      }
      const worst=[...mistakes].sort((a,b)=>b[1]-a[1])[0]?.[0];
      if(worst){state.habits={...state.habits,[chart.uid]:{pattern:worst,strength:.85}};change='苦手な配置に癖が付きました';}
    }
    return {earned,change};
  }
  return {skills,restore,spend,potential,difficulty,capacity,fatigueLoad,start,plan,finish};
})();
if(typeof module==='object')module.exports=TaikoTraining;
