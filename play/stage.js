'use strict';
/* 「あそぶ」ページの演奏画面。
 *
 * 音符・連打・封印・レーン妨害・判定は index.html の draw() がそのまま描く。
 * ここでは、その draw() が呼ぶ「配置・背景・左の太鼓・ゲージ・文字」の関数だけを差し替える。
 * だから index.html の音符や判定を直せば、このページの演奏にもそのまま反映される。
 *
 * 画面の並び（上から）：キャラクターと曲名の帯／ゲージ／太鼓とレーン／口唱歌／風車の舞台
 */
function installPlayStage(){
  const INK='#21151f',WASHI='#fff8e8',SHU='#e8442e',AI='#1f8fb8',GOLD='#ffc52e';
  const KF='"Potta One",'+FB;
  const LOW=()=>S.fx==='low'||UI.touch;
  const mod=(a,n)=>((a%n)+n)%n;

  /* ---------- 小道具 ---------- */
  function sheet(w,h,paint){
    const d=view.dpr||1,canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(w*d));canvas.height=Math.max(1,Math.round(h*d));
    const c=canvas.getContext('2d');c.scale(canvas.width/w,canvas.height/h);paint(c,w,h);
    return {canvas,w,h};
  }
  const put=(c,s,x,y)=>c.drawImage(s.canvas,x,y,s.w,s.h);
  // 縁取り文字。幅が足りないときは横に縮める
  function label(c,text,x,y,px,{fill=WASHI,stroke=INK,edge=.24,align='left',max=0}={}){
    c.save();c.font=`${px}px ${KF}`;c.textAlign=align;c.textBaseline='alphabetic';c.lineJoin='round';
    const t=murechoText(text),w=max?c.measureText(t).width:0;
    c.translate(x,y);if(max&&w>max)c.scale(Math.max(.45,max/w),1);
    if(stroke){c.lineWidth=px*edge;c.strokeStyle=stroke;c.strokeText(t,0,0);}
    c.fillStyle=fill;c.fillText(t,0,0);c.restore();
  }
  function vertical(c,y0,y1,...stops){
    const g=c.createLinearGradient(0,y0,0,y1);stops.forEach((s,i)=>g.addColorStop(i/(stops.length-1),s));return g;
  }
  // 重なる輪（七宝つなぎ）
  function rings(c,x,y,w,h,R,style,lw){
    c.save();c.beginPath();c.rect(x,y,w,h);c.clip();c.strokeStyle=style;c.lineWidth=lw;
    for(let j=-1;j*R<=h+R;j++)for(let i=-1;i*R<=w+R;i++){if((i+j)&1)continue;c.beginPath();c.arc(x+i*R,y+j*R,R,0,TAU);c.stroke();}
    c.restore();
  }
  // 紙を切り抜いた円を重ねた波
  function discs(c,x,y,R,colors){
    colors.forEach((col,i)=>{c.beginPath();c.arc(x,y,R*(1-i*.23),0,TAU);c.fillStyle=col;c.fill();
      if(!i){c.lineWidth=Math.max(2,R*.045);c.strokeStyle=INK;c.stroke();}});
  }

  /* ---------- 紙を重ねた景色（演奏の舞台と結果画面で使う） ---------- */
  const SKY={
    dusk:{sky:['#33246b','#97407f','#ff9560'],sun:['#fff2c4','#ffd98aaa'],hills:['#8a4590','#66398a','#472b73','#2c1d55']},
    dawn:{sky:['#ffe88f','#ffc05e','#ff9a83'],sun:['#e8442e','#ffc52ecc'],hills:['#f7a552','#e9c63f','#93c358','#3f9d6a']},
  };
  function paintScene(c,w,h,kind,floor){
    const p=SKY[kind],base=h-floor;
    c.fillStyle=vertical(c,0,base,...p.sky);c.fillRect(0,0,w,h);
    const r=Math.min(h*.24,w*.14),sx=w*.77,sy=base*.33;
    c.beginPath();c.arc(sx,sy,r,0,TAU);c.fillStyle=p.sun[0];c.fill();
    c.beginPath();c.arc(sx+r*.62,sy+r*.3,r*.8,0,TAU);c.fillStyle=p.sun[1];c.fill();
    p.hills.forEach((color,i)=>{
      const top=base*(.40+i*.145),amp=base*(.13-.018*i),n=1.5+i*.75,ph=i*2.1+.6;
      const yAt=x=>top+Math.sin(x/w*TAU*n*.5+ph)*amp+Math.sin(x/w*TAU*n*1.15+ph*1.9)*amp*.42;
      const outline=()=>{c.beginPath();c.moveTo(-9,h+9);for(let x=-9;x<=w+9;x+=6)c.lineTo(x,yAt(x));c.lineTo(w+9,h+9);c.closePath();};
      c.save();c.shadowColor='#21151f77';c.shadowBlur=Math.max(5,base*.05)*(view.dpr||1);outline();c.fillStyle=color;c.fill();c.restore();
      c.save();outline();c.clip();rings(c,0,top-amp*1.5,w,h-top+amp*1.5,base*(.17-.018*i),'#ffffff17',2);
      c.lineWidth=5;c.strokeStyle='#ffffff3d';outline();c.stroke();c.restore();
    });
  }
  // 結果画面から使う
  window.kasanePlayScene=(canvas,kind)=>{
    const {width:w,height:h}=canvas.getBoundingClientRect(),d=Math.min(2,devicePixelRatio||1);
    canvas.width=Math.max(1,Math.round(w*d));canvas.height=Math.max(1,Math.round(h*d));
    const c=canvas.getContext('2d');c.scale(d,d);paintScene(c,w,h,kind,0);
  };

  /* ---------- 風車 ---------- */
  const WHEELS=[[AI,WASHI],['#0f8a8f',GOLD],[SHU,WASHI],['#ff9440',WASHI],['#8562cc','#ffd9e6']];
  const WHEEL_X=[.5,.335,.665,.17,.83],WHEEL_AT=[0,.2,.4,.6,.75];
  function paintWheel(c,R,[a,b]){
    c.lineJoin='round';
    for(let i=0;i<8;i++){
      c.save();c.rotate(i*TAU/8);
      c.beginPath();c.moveTo(0,0);c.lineTo(R,-R*.05);c.quadraticCurveTo(R*.93,-R*.5,R*.5,-R*.62);c.closePath();
      c.fillStyle=i%2?a:b;c.fill();c.lineWidth=R*.055;c.strokeStyle=INK;c.stroke();
      c.beginPath();c.moveTo(R*.02,-R*.01);c.lineTo(R*.97,-R*.06);c.lineTo(R*.5,-R*.27);c.closePath();c.fillStyle='#21151f2e';c.fill();
      c.restore();
    }
    c.beginPath();c.arc(0,0,R*.17,0,TAU);c.fillStyle=GOLD;c.fill();c.lineWidth=R*.06;c.stroke();
    c.beginPath();c.arc(0,0,R*.06,0,TAU);c.fillStyle=INK;c.fill();
  }

  /* ---------- 動かない絵のまとめ描き ---------- */
  let art=null;
  function scenery(){
    const {W,H,L}=view,key=[W,H,view.dpr,L.top,L.fieldH,L.strip].join();
    if(art?.key===key)return art;
    const R=Math.max(26,L.top*.36),tile=R*8,lowTop=L.top+L.fieldH+L.strip,lowH=Math.max(1,H-lowTop),floor=clamp(lowH*.12,10,46);
    const head=(sky,ring,wave)=>sheet(tile,L.top,(c,w,h)=>{
      c.fillStyle=vertical(c,0,h,...sky);c.fillRect(0,0,w,h);rings(c,0,0,w,h,R,ring,Math.max(1.5,R*.05));
      for(let i=-1;i<=9;i+=2)discs(c,i*R,h+R*.18,R*.98,wave[0]);
      for(let i=0;i<=8;i+=2)discs(c,i*R,h+R*.44,R*.98,wave[1]);
    });
    const low=kind=>sheet(W,lowH,(c,w,h)=>{
      paintScene(c,w,h,kind,floor);
      // 足もとの鱗文の帯
      const y=h-floor,s=floor*1.15;c.fillStyle=kind==='dawn'?SHU:'#1c1236';c.fillRect(0,y,w,floor);
      for(let x=-s,i=0;x<w+s;x+=s,i++){c.beginPath();c.moveTo(x,h);c.lineTo(x+s/2,y+floor*.12);c.lineTo(x+s,h);c.closePath();c.fillStyle=kind==='dawn'?[WASHI,GOLD][i%2]:['#e8442e','#f6e6c8'][i%2];c.fill();}
      c.fillStyle=INK;c.fillRect(0,y-3,w,4);
    });
    const wr=clamp(Math.min(lowH*.26,W*.085),12,130);
    const wheels=WHEELS.map(colors=>sheet(wr*2.2,wr*2.2,(c,w)=>{c.translate(w/2,w/2);paintWheel(c,wr,colors);}));
    const lr=clamp(Math.min(lowH*.085,W*.03),7,34);
    const lantern=color=>sheet(lr*2.4,lr*3,(c,w)=>{
      c.translate(w/2,lr*.2);c.fillStyle=INK;c.fillRect(-lr*.45,0,lr*.9,lr*.3);c.fillRect(-lr*.45,lr*2.35,lr*.9,lr*.3);
      const g=c.createRadialGradient(0,lr*1.3,lr*.1,0,lr*1.3,lr*1.2);g.addColorStop(0,color[0]);g.addColorStop(1,color[1]);
      c.beginPath();c.ellipse(0,lr*1.32,lr,lr*1.08,0,0,TAU);c.fillStyle=g;c.fill();c.lineWidth=Math.max(1.5,lr*.1);c.strokeStyle=INK;c.stroke();
      c.lineWidth=1;c.strokeStyle='#21151f55';for(const k of[-.5,0,.5]){c.beginPath();c.ellipse(0,lr*(1.32+k),lr*Math.sqrt(1-k*k*.85),lr*.09,0,0,Math.PI);c.stroke();}
    });
    return art={key,R,tile,lowTop,lowH,floor,wr,lr,wheels,
      night:head(['#0b6672','#13989a'],'#ffffff26',[['#0a5563','#f0f5e6','#1ba9a4','#ffd166'],['#c83425','#fff3dc','#f27a45','#ffd166']]),
      day:head(['#ffcb49','#ff9b52'],'#ffffff4d',[['#ff7f6b','#fff8e8','#ffb0a0','#ffe27a'],['#e8442e','#fff8e8','#ff9440','#ffe27a']]),
      dusk:low('dusk'),dawn:low('dawn'),
      lamps:[lantern(['#5b4a66','#3f3150']),lantern(['#fff6c2','#ff7a4c']),lantern(['#fffdf0','#ffd873'])]};
  }

  /* ---------- 配置 ---------- */
  computeLayout=()=>{
    const {W,H}=view;
    Object.assign(view,{compactMenu:false,bigDan:false,opponentH:0,opponentSpace:0,countH:0});
    if(!G){view.gauge={x:W*.38,y:18,w:W*.5,h:18};return;}
    const N=G.lanes,top=clamp(Math.min(H*.262,W*.3),64,270),one=clamp(Math.min(H*.184,W*.2),46,200);
    const fieldH=N===1?one:Math.min(H*.42,one*.66*N),laneH=fieldH/N,strip=Math.round(one*.24);
    const panelW=W*.258,r=N===1?laneH*.265:Math.min(laneH*.37,one*.3),judgeX=panelW+one*.62;
    view.L={laneH,fieldH,top,r,judgeX,panelW,strip};
    view.countH=strip+6;
    const h=Math.max(9,top*.145),soul=h*1.35,x=Math.max(panelW+one*1.22,W*.38);
    view.gauge={x,y:top-h-Math.max(5,top*.045),w:W-x-soul*2-W*.012,h,soul};
  };

  /* ---------- 背景・舞台 ---------- */
  drawBackdrop=(pn,beat,k)=>{
    const c=ctx,{W,H,L}=view;
    if(!G||!L){c.fillStyle='#0f8a8f';c.fillRect(0,0,W,H);return;}
    const a=scenery(),g=G,low=LOW(),gauge=g.st.gauge/10000,still=REDUCED||low;
    const cleared=g.sealLife==null&&g.st.gauge>=clearLine(g.chart);
    g.kpDay=(g.kpDay??0)+((cleared?1:0)-(g.kpDay??0))*.07;const day=g.kpDay>.995?1:g.kpDay<.005?0:g.kpDay;
    const slide=REDUCED?0:mod(pn*.022,a.tile);
    const band=s=>{for(let x=-slide;x<W;x+=a.tile)put(c,s,Math.round(x),0);};
    if(day<1){band(a.night);put(c,a.dusk,0,a.lowTop);}
    if(day>0){c.globalAlpha=day;band(a.day);put(c,a.dawn,0,a.lowTop);c.globalAlpha=1;}
    if(a.lowH<60)return;

    // 提灯：魂ゲージの分だけ灯る
    const n=Math.max(5,Math.round(W/150)),lit=gauge*n,sag=a.lowH*.075,cy=x=>a.lowTop+a.lowH*.015+Math.sin(x/W*Math.PI)*sag;
    c.beginPath();c.moveTo(0,cy(0));for(let x=0;x<=W;x+=W/24)c.lineTo(x,cy(x));c.lineWidth=2.5;c.strokeStyle=INK;c.stroke();
    for(let i=0;i<n;i++){
      const x=W*(i+.5)/n,s=a.lamps[lit>i?1+i%2:0];
      c.save();c.translate(x,cy(x));if(!still)c.rotate(Math.sin(pn*.0021+i*1.4)*.07+beat*.05*(i%2?1:-1));put(c,s,-s.w/2,0);c.restore();
    }
    // 風車：ゲージが増えると1本ずつ増え、拍に合わせてはねる
    const dt=Math.min(60,pn-(g.kpAt??pn));g.kpAt=pn;
    g.kpSpin=(g.kpSpin??0)+(REDUCED?0:dt*(.0011+.0045*beat+.003*k+.0014*day));
    const ground=H-a.floor-2,stem=a.wr*1.75;g.kpUp??=[];
    WHEEL_X.forEach((fx,i)=>{
      if(gauge<WHEEL_AT[i]&&!g.kpUp[i])return;g.kpUp[i]??=pn;
      const p=REDUCED?1:easeOutBack(clamp((pn-g.kpUp[i])/420,0,1)),hop=still?0:beat*a.wr*.17,s=a.wheels[i];
      c.save();c.translate(W*fx,ground);if(!still)c.rotate(Math.sin(pn*.0024+i)*.045);c.scale(p,p);
      c.lineCap='round';c.lineWidth=a.wr*.13;c.strokeStyle=INK;c.beginPath();c.moveTo(0,0);c.lineTo(0,-stem-hop);c.stroke();
      c.lineWidth=a.wr*.065;c.strokeStyle='#f3d9a0';c.stroke();
      c.translate(0,-stem-hop);c.rotate(g.kpSpin*(i%2?-1:1)+i);put(c,s,-s.w/2,-s.h/2);c.restore();
    });
    // 魂ゲージ満タン：花吹雪
    if(gauge>=.9999&&!low&&!REDUCED)for(let i=0;i<46;i++){
      const sp=.045+(i*37%23)*.0022,x=mod(i*W*.0817+Math.sin(pn*.0013+i)*26-pn*.03,W+30)-15,y=a.lowTop+mod(i*a.lowH*.137+pn*sp,a.lowH);
      c.save();c.translate(x,y);c.rotate(pn*.002+i);c.fillStyle=['#ffd3df','#fff8e8','#ffe27a'][i%3];c.beginPath();c.ellipse(0,0,a.wr*.095,a.wr*.052,0,0,TAU);c.fill();c.restore();
    }
  };
  drawLoading=()=>{
    const {W,H}=view,pn=performance.now(),low=S.fx==='low';drawBackdrop(pn,0,0);
    for(let i=0;i<3;i++)drawNote(ctx,W/2-52+i*52,H/2-(low?0:Math.max(0,Math.sin(pn*.008-i*.8))*16),17,i===1?'k':'d');
    label(ctx,UI.loading||'よみこみ中',W/2,H/2+58,19,{align:'center',max:W-40});
  };
  drawFlames=(y,x0,W,pn,k,beat)=>{// ゴーゴータイム：判定枠のまわりに火の輪
    const c=ctx,{judgeX:x,top,fieldH}=view.L,R=Math.min(fieldH*.62,view.L.laneH);
    c.save();c.globalCompositeOperation='lighter';c.translate(x,top+fieldH/2);c.rotate(pn*.0016);
    for(let i=0;i<12;i++){c.rotate(TAU/12);const len=R*(.86+.18*Math.sin(pn*.012+i*2)+.16*beat);
      c.beginPath();c.moveTo(R*.52,-R*.13);c.quadraticCurveTo(len*.95,-R*.12,len,0);c.quadraticCurveTo(len*.95,R*.12,R*.52,R*.13);c.fillStyle=`rgba(255,128,32,${.36*k})`;c.fill();}
    c.restore();
  };

  /* ---------- 口唱歌（ドン・カッ） ---------- */
  function songWords(run){
    if(run.kpWords)return run.kpWords;
    const T=run.targets;
    run.kpWords=T.map((t,i)=>{
      const next=T[i+1],seg=segAt(run.chart.segs,t.t),short=!!next&&(next.t-t.t)<=(seg?.bl||500)*.56;
      if(t.type==='chord')return t.reqD&&t.reqK?'ドカッ':t.reqD?'ドドン':'カカッ';
      if(t.big)return t.color==='d'?'ドン(大)':'カッ(大)';
      return t.color==='d'?(short?'ド':'ドン'):(short?'カ':'カッ');
    });
    return run.kpWords;
  }
  function drawWords(now){
    const c=ctx,g=G,{W,L}=view,y=L.top+L.fieldH+3,h=L.strip-3,px=Math.max(8,h*.66);
    c.fillStyle='#8f8894';c.fillRect(L.panelW,y,W-L.panelW,h);
    if(g.chart.multiRow)return;
    // index.html の draw() と同じ「1ms あたりの px」
    const sp=S.speed*Math.max(W-L.judgeX,L.laneH*7.5),words=songWords(g),T=g.targets,at=(t,speed)=>L.judgeX+(t-now)*speed*sp;
    c.save();c.beginPath();c.rect(L.panelW,y,W-L.panelW,h);c.clip();c.font=`${px}px ${KF}`;c.textAlign='center';c.lineJoin='round';c.lineWidth=px*.28;c.strokeStyle=INK;c.fillStyle=WASHI;
    const word=(text,x)=>{c.strokeText(text,x,y+h*.76);c.fillText(text,x,y+h*.76);};
    const end=visibleTargetEnd(g,g.cursor,now,(W-L.judgeX+60)/sp);
    for(let i=g.cursor;i<end;i++){const t=T[i];if(t.judged)continue;const x=at(t.t,t.speed);if(x<L.panelW-30||x>W+40)continue;
      if(g.hidden&&x<L.judgeX+(W-L.judgeX)*.4)continue;word(words[i],x);}
    for(const r of g.rolls){if(r.done||now>r.end)continue;const x=Math.max(L.judgeX,at(r.t,r.speed));if(x<W+80)word(r.type==='balloon'?'ふうせん':r.big?'連打(大)ーッ!!':'連打ーッ!!',x+(r.type==='balloon'?0:px*1.6));}
    c.restore();
  }
  // draw() はレーンの枠を描いた直後に drawEffects を呼ぶ。枠と口唱歌はここで重ねる
  const baseEffects=drawEffects;
  drawEffects=pn=>{
    const c=ctx,{W,L}=view,b=L.top+L.fieldH;
    drawWords(G.now);
    c.fillStyle=G.sealLife!=null?'#a3121f':INK;c.fillRect(0,L.top-8,W,8);c.fillRect(L.panelW,b,W-L.panelW,4);c.fillStyle=INK;c.fillRect(0,b+L.strip,W,8);
    baseEffects(pn);
  };

  /* ---------- 左の札（点数・コース・太鼓・コンボ） ---------- */
  let plate=null;
  function panelArt(){
    const {L}=view,h=L.fieldH+L.strip,C=COURSES[G.chart.course],text=G.sealLife!=null?'封印 HARD':levelText(G.chart);
    const key=[L.panelW,h,view.dpr,G.chart.uid,text,view.H].join();
    if(plate?.key===key)return plate;
    const w=L.panelW,R=Math.min(h*.36,w*.2),dx=w*.785,dy=h*.53,sh=h*.235,ir=Math.min(h*.2,w*.105),ix=w*.1+ir*.5,iy=h*.47;
    return plate={key,R,dx,dy,sh,...sheet(w,h,c=>{
      c.fillStyle=vertical(c,0,h,'#ee5136','#c4301f');c.fillRect(0,0,w,h);rings(c,0,0,w,h,h*.24,'#ffffff24',2);
      c.fillStyle='#6d1514';c.beginPath();c.moveTo(0,0);c.lineTo(w*.62,0);c.lineTo(w*.57,sh);c.lineTo(0,sh);c.fill();
      // コースの印
      c.beginPath();c.arc(ix+ir*.24,iy+ir*.2,ir,0,TAU);c.fillStyle='#21151f99';c.fill();
      c.beginPath();c.arc(ix,iy,ir,0,TAU);c.fillStyle=WASHI;c.fill();c.lineWidth=Math.max(2,h*.022);c.strokeStyle=INK;c.stroke();
      c.save();c.textBaseline='middle';c.textAlign='center';c.font=`${ir*1.25}px ${KF}`;c.fillStyle=C.color;c.fillText(COURSE_ICON[G.chart.course]||C.k,ix,iy+ir*.06);c.restore();
      label(c,C.jp,ix+ir*1.45,h*.53,h*.125,{max:Math.max(10,dx-R*1.12-ix-ir*1.5)});
      // レベルの札
      const by=h*.72,bh=h*.2,bw=w*.5;rr(c,w*.035,by,bw,bh,bh/2);c.fillStyle=WASHI;c.fill();c.lineWidth=Math.max(2,h*.02);c.strokeStyle=INK;c.stroke();
      label(c,text,w*.035+bw/2,by+bh*.76,bh*.74,{align:'center',fill:INK,stroke:null,max:bw-bh});
      // 太鼓
      c.beginPath();c.arc(dx+R*.07,dy+R*.1,R*1.08,0,TAU);c.fillStyle='#21151f88';c.fill();
      c.beginPath();c.arc(dx,dy,R*1.07,0,TAU);c.fillStyle='#b5672f';c.fill();c.lineWidth=Math.max(2,R*.08);c.strokeStyle=INK;c.stroke();
      for(let i=0;i<16;i++){const t=i*TAU/16;c.beginPath();c.arc(dx+Math.cos(t)*R*.93,dy+Math.sin(t)*R*.93,R*.045,0,TAU);c.fillStyle='#ffe3a3';c.fill();}
      c.beginPath();c.arc(dx,dy,R*.8,0,TAU);c.fillStyle='#fff6df';c.fill();c.lineWidth=Math.max(1.5,R*.04);c.stroke();
      c.lineWidth=R*.06;c.strokeStyle='#e8442e3d';c.beginPath();c.arc(dx-R*.17,dy,R*.4,0,TAU);c.stroke();c.strokeStyle='#1f8fb83d';c.beginPath();c.arc(dx+R*.17,dy,R*.4,0,TAU);c.stroke();
      c.fillStyle=INK;c.fillRect(w-4,0,4,h);
    })};
  }
  drawPanel=pn=>{
    const c=ctx,g=G,{L}=view,p=panelArt(),x=p.dx,y=L.top+p.dy,R=p.R;put(c,p,0,L.top);
    const lit=role=>clamp(1-(pn-(g.flash[role]||-1e9))/150,0,1);
    for(const [role,a0,a1] of [['kaL',Math.PI/2,Math.PI*1.5],['kaR',-Math.PI/2,Math.PI/2]]){const v=lit(role);if(!v)continue;c.beginPath();c.arc(x,y,R*.93,a0,a1);c.lineWidth=R*.25;c.strokeStyle=`rgba(64,190,235,${v})`;c.stroke();}
    for(const [role,a0,a1] of [['donL',Math.PI/2,Math.PI*1.5],['donR',-Math.PI/2,Math.PI/2]]){const v=lit(role);if(!v)continue;c.beginPath();c.moveTo(x,y);c.arc(x,y,R*.8,a0,a1);c.closePath();c.fillStyle=`rgba(240,72,40,${v*.88})`;c.fill();}
    const combo=g.st.combo;
    if(combo!==g.lastCombo){if(combo>g.lastCombo){g.comboAt=pn;if(Math.floor(combo/10)>Math.floor(g.lastCombo/10))g.kpJump=pn;}g.lastCombo=combo;}
    if(combo>=5){
      const b=REDUCED?0:Math.exp(-(pn-g.comboAt)/80)*.2,txt=String(combo),px=R*(txt.length>=4?.74:txt.length===3?.92:1.1);
      c.save();c.translate(x,y+R*.12);c.save();c.scale(1,1+b);
      label(c,txt,0,0,px,{align:'center',fill:combo>=100?vertical(c,-px*.8,0,'#fff6b8','#ffb01f'):WASHI,edge:.27});c.restore();
      label(c,'コンボ',0,R*.42,R*.33,{align:'center',edge:.3});c.restore();
    }
    g.disp+=(g.st.score-g.disp)*.3;if(Math.abs(g.st.score-g.disp)<1)g.disp=g.st.score;
    label(c,String(Math.round(g.disp)),L.panelW*.535,L.top+p.sh*.83,p.sh*.86,{align:'right',max:L.panelW*.5});
  };

  /* ---------- 判定・コンボの札 ---------- */
  const JUDGE={tokuryo:['特良',['#fffbe0','#ffc21f']],good:['良',['#ffe36b','#ff9417']],ok:['可',['#fff','#dcdde8']],bad:['不可',['#b9a2ff','#5d63d6']]};
  drawJudgePop=pn=>{
    const g=G,{L}=view,c=ctx,px=Math.max(17,L.top*.185);
    if(pn-(g.fx.bigPop||-1e9)<420)label(c,'×2',L.judgeX+px*1.15,L.top-L.top*.06,px*.62,{fill:GOLD});
    if(!g.pop)return;const dt=pn-g.pop.t;if(dt>460)return;
    const [text,colors]=JUDGE[g.pop.kind];
    c.save();c.globalAlpha=dt<330?1:1-(dt-330)/130;c.translate(L.judgeX,L.top-L.top*.045-(REDUCED?0:easeOut(Math.min(1,dt/110))*px*.24));
    label(c,text,0,0,px,{align:'center',fill:vertical(c,-px*.85,0,...colors)});c.restore();
  };
  // 上の帯に出す巻き紙（コンボ・連打）
  function scroll(big,small,alpha,grow){
    const c=ctx,{W,L}=view,h=L.top*.5,x=Math.max(L.panelW,W*.245),w=Math.min(W*.27,h*4.2),y=L.top*.08;
    c.save();c.globalAlpha=alpha;c.translate(x+w/2,y+h/2);c.scale(grow,1);
    rr(c,-w/2+6,-h/2+6,w,h,6);c.fillStyle='#21151f77';c.fill();
    rr(c,-w/2,-h/2,w,h,5);c.fillStyle='#fff3d2';c.fill();c.lineWidth=4;c.strokeStyle=INK;c.stroke();
    c.lineWidth=2;c.strokeStyle='#e8442e88';c.strokeRect(-w/2+9,-h/2+8,w-18,h-16);
    for(const side of[-1,1]){rr(c,side*w/2-h*.09,-h/2-5,h*.18,h+10,h*.08);c.fillStyle=SHU;c.fill();c.lineWidth=3.5;c.strokeStyle=INK;c.stroke();}
    c.font=`${h*.56}px ${KF}`;const bw=c.measureText(big).width;c.font=`${h*.25}px ${KF}`;const sw=c.measureText(small).width,s=Math.min(1,(w-h*.5)/(bw+sw+6));
    c.scale(s,1);const x0=-(bw+sw+6)/2;
    label(c,big,x0,h*.21,h*.56,{fill:vertical(c,-h*.3,h*.2,'#fff6b8','#ff9d1f')});label(c,small,x0+bw+6,h*.21,h*.25);
    c.restore();
  }
  let rolling=false;
  drawRollCounter=(now,pn)=>{
    const ro=G.rolls.find(r=>r.type==='roll'&&r.count&&now>=r.t&&now<=r.end+600);rolling=!!ro;
    if(ro)scroll(String(ro.count),'連打!',now>ro.end?1-(now-ro.end)/600:1,1+(REDUCED?0:Math.exp(-(pn-(G.fx.rollPop||0))/60)*.07));
  };
  drawBanner=pn=>{
    const b=G.fx.banner;if(!b)return;const dt=pn-b.t;if(dt>1700){G.fx.banner=null;return;}
    if(!rolling)scroll(String(b.n),'コンボ!',dt>1450?1-(dt-1450)/250:1,REDUCED?1:Math.max(.05,easeOut(Math.min(1,dt/170))));
  };

  /* ---------- ゲージ ---------- */
  drawGauge=(v,clearV,pn)=>{
    const c=ctx,{x,y,w,h,soul}=view.gauge,hard=G.sealLife!=null,n=50,sw=w/n,cx=x+w*clearV,lh=h*.68,ly=y+h-lh,full=v>=.9999,ok=!hard&&v>=clearV;
    c.fillStyle=INK;
    if(hard||!clearV){rr(c,x-5,ly-5,w+10,lh+10,5);c.fill();}
    else{c.fillRect(x-5,ly-5,w*clearV+5,lh+10);rr(c,cx-4,y-h*.62,w-w*clearV+9,h*1.62+5,6);c.fill();}
    for(let i=0;i<n;i++){
      const on=v>i/n+1e-6,over=!hard&&i/n>=clearV-1e-6,top=over?y:ly,th=over?h:lh;
      c.fillStyle=hard?(on?(v<=.2?'#ff5c63':'#c98af0'):'#40284c'):!on?(over?'#5b4a1b':'#5b1a1c'):full?`hsl(${(i*6.4+pn*.14)%360} 88% 66%)`:over?'#ffe14a':'#ee4630';
      c.fillRect(x+i*sw+.6,top,sw-1.2,th);
      if(on){c.fillStyle='#ffffff55';c.fillRect(x+i*sw+.6,top,sw-1.2,th*.28);}
    }
    if(!hard&&clearV)label(c,'クリア',cx+3,y-h*.1,h*.52,{fill:ok?'#ffe14a':'#b8a57a',stroke:null});
    // 魂
    const sx=x+w+soul*1.02,sy=y+h/2,hit=clamp(1-(pn-(G.gaugeFlash||-1e9))/150,0,1);
    if(ok&&!REDUCED){c.save();c.translate(sx,sy);for(let i=0;i<9;i++){c.rotate(TAU/9);const l=soul*(1.35+.16*Math.sin(pn*.011+i*1.7));c.beginPath();c.moveTo(soul*.6,-soul*.34);c.quadraticCurveTo(l,-soul*.2,l,0);c.quadraticCurveTo(l,soul*.2,soul*.6,soul*.34);c.fillStyle=full?`hsl(${(i*40+pn*.2)%360} 90% 66%)`:'#ff9440';c.fill();}c.restore();}
    c.beginPath();c.arc(sx,sy,soul*(1+hit*.12),0,TAU);c.fillStyle=ok?AI:hard?'#7a3fa0':'#6f6678';c.fill();c.lineWidth=Math.max(2.5,soul*.17);c.strokeStyle=INK;c.stroke();
    c.save();c.textAlign='center';c.textBaseline='middle';c.font=`${soul*(hard?.95:1.2)}px ${KF}`;c.fillStyle=WASHI;c.fillText(hard?G.sealLife:'魂',sx,sy+soul*.05);c.restore();
  };

  /* ---------- 上の帯：キャラクター・曲名・段位章 ---------- */
  let portrait=null;
  function characterImage(){
    const c=selectedChar();if(!c)return null;
    const src=`content/characters/${encodeURIComponent(c.image)}`;
    if(portrait?.src!==src){const img=new Image();img.src=src;portrait={src,img};}
    return portrait.img.complete&&portrait.img.naturalWidth?portrait.img:null;
  }
  characterImage();
  drawHud=(now,pn)=>{
    const c=ctx,g=G,{W,L}=view,st=g.st,img=characterImage();
    if(img){// 選んでいるキャラクターだけを出す。選んでいなければ何も出さない
      const h=L.top*1.82,w=h*img.naturalWidth/img.naturalHeight,seg=segAt(g.chart.segs,now),ph=seg&&now>=0?mod((now-seg.rt)/seg.bl,1):0;
      const jump=clamp((pn-(g.kpJump??-1e9))/480,0,1),up=REDUCED?0:Math.sin(jump*Math.PI)*L.top*.24,bob=REDUCED?0:Math.sin(ph*Math.PI)*L.top*.03;
      c.save();c.beginPath();c.rect(0,0,W,L.top-8);c.clip();c.drawImage(img,L.panelW*.44-w/2,L.top*.07-up+bob,w,h);c.restore();
    }
    const big=clamp(L.top*.2,15,44),right=W-Math.max(10,W*.02);
    label(c,g.chart.set.title,right,L.top*.05+big,big,{align:'right',max:W*.42});
    if(g.chart.set.artist){// 作者の札
      const px=big*.46,h=px*1.75,y=L.top*.05+big*1.32;c.font=`${px}px ${KF}`;const w=Math.min(W*.3,c.measureText(murechoText(g.chart.set.artist)).width+h*1.5);
      rr(c,right-w,y,w,h,h/2);c.fillStyle=COURSES[g.chart.course].color;c.fill();c.lineWidth=Math.max(2,px*.18);c.strokeStyle=INK;c.stroke();
      label(c,g.chart.set.artist,right-w/2,y+h*.71,px,{align:'center',edge:.3,max:w-h*.8});
    }
    drawGauge(g.sealLife!=null?g.sealLife/SealedRoute.life:st.gauge/10000,g.sealLife!=null?0:clearLine(g.chart)/10000,pn);
    // 加点
    const pops=g.fx.scorePops=g.fx.scorePops.filter(p=>pn-p.t<480),pop=pops[pops.length-1];
    if(pop){const dt=pn-pop.t;c.save();c.globalAlpha=1-Math.max(0,dt-300)/180;label(c,String(pop.v),L.panelW*.535,L.top-14-(REDUCED?0:easeOut(dt/480)*5),L.top*.13,{align:'right',fill:'#ffb01f'});c.restore();}
    // 粋・雅・極
    const rank=rankOf(st.score);if(rank&&rank[0]!==g.kpRank?.v)g.kpRank={v:rank[0],rank,t:pn};
    const rt=g.kpRank?pn-g.kpRank.t:1e9;
    if(rt<2600&&!g.auto){
      const [,name,,color]=g.kpRank.rank,R=L.top*.23,s=REDUCED?1:easeOutBack(clamp(rt/260,0,1));
      c.save();c.globalAlpha=rt>2300?1-(rt-2300)/300:1;c.translate(L.panelW*.17,L.top*.42);c.scale(s,s);
      for(const [dx,col] of [[R*.26,INK],[0,color]]){c.beginPath();c.arc(dx,dx*.7,R,0,TAU);c.fillStyle=col;c.fill();c.lineWidth=R*.12;c.strokeStyle=INK;c.stroke();}
      if(rank[0]>=1e6){const wheel=c.createConicGradient(0,0,0);['#ff8fa8','#ffd166','#a5e27f','#7fd3f2','#b99cf2','#ff8fa8'].forEach((h,i)=>wheel.addColorStop(i/5,h));c.beginPath();c.arc(0,0,R*.94,0,TAU);c.fillStyle=wheel;c.fill();}
      label(c,name,0,R*.42,R*1.22,{align:'center'});c.restore();
    }
  };
  // 判定の数は結果画面で見せる。右端を返すと、オート・倍速などの表示が左下に回る
  drawPlayCounts=()=>view.W;

  /* ---------- 演奏おわり：レーンに横断幕 ---------- */
  const FINISH={zentoku:['全特良!!','#ffc52e'],zenryo:['全良!!','#ffc52e'],fc:['フルコンボ!!','#ff9440'],clear:['クリア!','#f0603f'],fail:['クリアならず…','#7d7391']};
  drawStamp=pn=>{
    const s=G.fx.stamp;if(!s||pn<s.t)return;
    const c=ctx,{W,L}=view,[text,color]=FINISH[s.kind]||FINISH.fail,dt=pn-s.t,x=L.panelW,w=W-x,h=L.fieldH+L.strip,p=REDUCED?1:easeOut(clamp(dt/260,0,1));
    c.save();c.beginPath();c.rect(x,L.top,w,h);c.clip();c.translate(w*(1-p),0);
    c.fillStyle=color;c.fillRect(x,L.top,w,h);rings(c,x,L.top,w,h,h*.3,'#ffffff4a',3);
    c.fillStyle=INK;c.fillRect(x,L.top+h*.075,w,3);c.fillRect(x,L.top+h*.905,w,3);
    c.translate(x+w/2,L.top+h*.5);const z=REDUCED?1:1+(1-easeOutBack(clamp((dt-160)/260,0,1)))*.5,px=Math.min(h*.6,w*.125);c.scale(z,z);
    const best=s.kind==='zentoku'||s.kind==='zenryo';
    let fill=WASHI;if(best){fill=c.createLinearGradient(-w*.25,0,w*.25,0);['#ff5d7a','#ffb52e','#5dbb4a','#2ea6dc','#9a6cf0'].forEach((q,i)=>fill.addColorStop(i/4,q));}
    if(best)label(c,text,0,px*.36,px,{align:'center',stroke:WASHI,edge:.46,fill});
    label(c,text,0,px*.36,px,{align:'center',fill,stroke:best?null:INK,edge:.24});
    c.restore();
  };
}
