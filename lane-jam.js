'use strict';
/* レーン妨害（封印系の赤いノイズでレーンの一部を覆う、見た目だけの妨害）
 *
 * .ktz の kasane.json では、譜面ごとに charts[].jams に配列で入れる。
 *   {mode:'note'|'lane', from:ms, to:ms, keys:[{t, x, w, y, h, a, ease}]}
 * - from〜to（曲の時刻）の間だけ表示する。出入りは短くフェードする。
 * - keys はキーフレーム。曲の時刻 t ごとの位置・大きさ・濃さを書き、間は補間する。
 *   ease は「ひとつ前のキーからこのキーまで」の動き方（linear・in・out・inout・step）。
 * - mode 'note'：x は左端の譜面時刻（ms）、w は長さ（ms）。ノーツと一緒に流れる。
 *   キーで x を変えると、流れながら譜面上を前後に動く。
 * - mode 'lane'：x は左端、w は幅で、判定枠の中心を 0・レーン右端を 100 とした割合。
 *   ノーツと関係なくレーン上の決まった場所に出て、自由に動き回る。
 * - y は上端、h は高さで、レーンの上端を 0・下端を 100 とした割合。a は濃さ（0〜100）。
 */
(function(root){
  const EASES=['linear','in','out','inout','step'];
  const MODES=['note','lane'];
  const MAX_JAMS=400,MAX_KEYS=200,FADE=110;
  const num=(v,lo,hi,d)=>{const n=Number(v);return Number.isFinite(n)?Math.min(hi,Math.max(lo,n)):d;};
  const round=(v,p=1000)=>Math.round(v*p)/p;

  function cleanKey(k,mode){
    if(!k||typeof k!=='object')return null;
    const t=Number(k.t);if(!Number.isFinite(t))return null;
    const note=mode==='note';
    return {t:Math.round(t),
      x:round(note?num(k.x,-60000,36e5,0):num(k.x,-50,150,0)),
      w:round(note?num(k.w,1,600000,500):num(k.w,.5,200,20)),
      y:round(num(k.y,-50,150,0)),h:round(num(k.h,.5,200,100)),a:round(num(k.a,0,100,100)),
      ease:EASES.includes(k.ease)?k.ease:'linear'};
  }
  function cleanJam(j){
    if(!j||typeof j!=='object')return null;
    const mode=MODES.includes(j.mode)?j.mode:'note';
    const from=Number(j.from),to=Number(j.to);
    if(!Number.isFinite(from)||!Number.isFinite(to)||to<=from)return null;
    const keys=(Array.isArray(j.keys)?j.keys:[]).slice(0,MAX_KEYS).map(k=>cleanKey(k,mode)).filter(Boolean).sort((a,b)=>a.t-b.t);
    if(!keys.length)return null;
    return {mode,from:Math.round(from),to:Math.round(to),keys};
  }
  // 読み込んだ値を検証して、使える妨害だけを返す（壊れた値は捨てる）。
  function parse(raw){return Array.isArray(raw)?raw.slice(0,MAX_JAMS).map(cleanJam).filter(Boolean):[];}

  function ease(kind,u){
    switch(kind){
      case'in':return u*u*u;
      case'out':return 1-Math.pow(1-u,3);
      case'inout':return u<.5?4*u*u*u:1-Math.pow(-2*u+2,3)/2;
      case'step':return u<1?0:1;
      default:return u;
    }
  }
  // キーフレームを補間した値（表示期間の外でも、最初・最後のキーの値を返す）。
  function valueAt(jam,now){
    const keys=jam.keys;
    if(now<=keys[0].t)return {...keys[0]};
    if(now>=keys[keys.length-1].t)return {...keys[keys.length-1]};
    let i=1;while(keys[i].t<now)i++;
    const a=keys[i-1],b=keys[i],u=ease(b.ease,(now-a.t)/Math.max(1,b.t-a.t));
    return {t:now,x:a.x+(b.x-a.x)*u,w:a.w+(b.w-a.w)*u,y:a.y+(b.y-a.y)*u,h:a.h+(b.h-a.h)*u,a:a.a+(b.a-a.a)*u,ease:b.ease};
  }
  // 時刻 now の位置・大きさ・濃さ。表示しない時刻なら null。alpha は出入りのフェード込み。
  function stateAt(jam,now){
    if(now<jam.from||now>jam.to)return null;
    const s=valueAt(jam,now),edge=Math.min(1,(now-jam.from)/FADE,(jam.to-now)/FADE);
    return {x:s.x,w:s.w,y:s.y,h:s.h,a:s.a,alpha:Math.max(0,Math.min(1,s.a/100*edge))};
  }

  // 譜面の時刻 t でのスクロール速度（beatmap.js の segs から。ノーツの速度と同じ式）。
  function speedAt(segs,t){
    if(!segs?.length)return 0;
    let lo=0,hi=segs.length-1,k=0;
    while(lo<=hi){const m=(lo+hi)>>1;if(segs[m].time<=t+1){k=m;lo=m+1;}else hi=m-1;}
    const s=segs[k];return (60000/s.bl)*s.sv/240000;
  }

  /* 画面上の矩形を求める。
   * view = {now, jx（判定枠の x）, right（レーン右端）, left（描画してよい左端）, top, height, px（1ms あたりの基準 px）, segs}
   */
  function rectOf(jam,s,view){
    let x1,x2;
    if(jam.mode==='note'){
      x1=view.jx+(s.x-view.now)*speedAt(view.segs,s.x)*view.px;
      x2=view.jx+(s.x+s.w-view.now)*speedAt(view.segs,s.x+s.w)*view.px;
    }else{
      const span=view.right-view.jx;
      x1=view.jx+s.x/100*span;x2=view.jx+(s.x+s.w)/100*span;
    }
    const y1=view.top+s.y/100*view.height,y2=y1+s.h/100*view.height;
    return {x:Math.min(x1,x2),y:Math.min(y1,y2),w:Math.abs(x2-x1),h:Math.abs(y2-y1)};
  }

  // 封印ノーツと同じ見た目の赤いノイズで矩形を塗る。pn は描画用の時刻（ms）。
  function paint(c,r,alpha,pn,seed,opts={}){
    if(alpha<=0||r.w<1||r.h<1)return;
    const low=!!opts.low,still=!!opts.reduced;
    const tick=still?0:Math.floor(pn/85),frame=still?0:Math.floor(pn/200);
    let s1=(tick+17)*97+seed*131,s2=frame*997+seed*7919;
    const rnd=()=>{s1=(Math.imul(s1,1664525)+1013904223)|0;return(s1>>>0)/4294967296;};
    const rnd2=()=>{s2=(Math.imul(s2,1664525)+1013904223)|0;return(s2>>>0)/4294967296;};
    c.save();c.globalAlpha=alpha;
    c.fillStyle='#0d0006';c.fillRect(r.x,r.y,r.w,r.h);
    c.save();c.beginPath();c.rect(r.x,r.y,r.w,r.h);c.clip();
    // ノイズの粒
    const unit=Math.max(6,Math.min(r.h,40)),n=Math.min(low?60:220,Math.ceil(r.w*r.h/(low?260:90)));
    c.shadowColor='#ff1034';c.shadowBlur=low?0:5;
    for(let i=0;i<n;i++){const sz=1+rnd()*unit*.09;c.fillStyle=i%4?'#e51029':'#ff8790';c.fillRect(r.x+rnd()*r.w,r.y+rnd()*r.h,sz,sz);}
    // 横に走るグリッチ線
    c.shadowBlur=0;
    for(let i=0;i<3;i++){if(rnd2()<.45)continue;const yy=r.y+rnd2()*r.h;c.fillStyle=i%2?'rgba(255,60,90,.55)':'rgba(255,150,160,.35)';c.fillRect(r.x,yy,r.w,1+rnd2()*2);}
    c.restore();
    // ふち：がたがたの小さな四角を周りに並べる（200ms ごとに置き直す）
    c.shadowColor='#ff1744';c.shadowBlur=low?0:6;c.strokeStyle='#ee1741';c.lineWidth=1.5;c.strokeRect(r.x,r.y,r.w,r.h);c.shadowBlur=0;
    const per=Math.max(4,Math.min(80,Math.round((r.w+r.h)*2/(low?40:24)))),size=Math.max(4,Math.min(12,unit*.22));
    for(let i=0;i<per;i++){
      const u=(i+.5+(rnd2()-.5)*.6)/per*2*(r.w+r.h),drift=(rnd2()-.5)*size*.9;
      let px,py;
      if(u<r.w){px=r.x+u;py=r.y+drift;}
      else if(u<r.w+r.h){px=r.x+r.w+drift;py=r.y+u-r.w;}
      else if(u<2*r.w+r.h){px=r.x+r.w-(u-r.w-r.h);py=r.y+r.h+drift;}
      else{px=r.x+drift;py=r.y+r.h-(u-2*r.w-r.h);}
      const kind=Math.floor(rnd2()*3),w=kind===0?size*1.8:size,h=kind===1?size*1.8:size;
      c.fillStyle='#24000c';c.fillRect(px-w/2,py-h/2,w,h);
      c.strokeStyle=i%4===0?'#ff5376':'#ff234f';c.lineWidth=1.2;c.strokeRect(px-w/2,py-h/2,w,h);
    }
    c.restore();
  }

  // 妨害をまとめて描く。left〜right の外と、レーンの上下の外ははみ出さない。
  function draw(c,jams,view,pn,opts={}){
    if(!jams?.length)return 0;
    let drawn=0;
    c.save();c.beginPath();c.rect(view.left,view.top,view.right-view.left,view.height);c.clip();
    jams.forEach((jam,i)=>{
      const s=stateAt(jam,view.now);if(!s)return;
      // エディタでは出入りのフェードを省く（開始ちょうどの時刻でも見えるように）
      const alpha=opts.noFade?Math.max(0,Math.min(1,s.a/100)):s.alpha;if(alpha<=0)return;
      const r=rectOf(jam,s,view);
      if(r.x>view.right||r.x+r.w<view.left)return;
      paint(c,r,alpha,pn,i+1,opts);drawn++;
    });
    c.restore();
    return drawn;
  }

  const api={EASES,MODES,parse,valueAt,stateAt,speedAt,rectOf,paint,draw,ease};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else root.LaneJam=api;
})(typeof globalThis!=='undefined'?globalThis:this);
