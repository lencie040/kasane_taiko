'use strict';
// 戦記：3D マップを歩き回り、敵に当たると演奏で戦うモード。
// 描画は外部ライブラリを使わず WebGL2 で行う（地形・小物はローポリ、キャラと敵は板＝ビルボード）。
// マップは content/csv/senki_maps.csv、曲の割り当ては content/csv/senki_songs.csv で変更できる。
const SenkiCore=(()=>{
  const MAP=260,H=MAP/2,N=104,CELL=MAP/N;
  const clamp=(v,a,b)=>v<a?a:v>b?b:v;
  const lerp=(a,b,t)=>a+(b-a)*t;
  const smooth=(e0,e1,x)=>{const t=clamp((x-e0)/(e1-e0),0,1);return t*t*(3-2*t);};
  const hex=h=>{const n=parseInt(h.slice(1),16);return[(n>>16&255)/255,(n>>8&255)/255,(n&255)/255];};
  const mixc=(a,b,t)=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)];
  const shade=(c,k)=>[c[0]*k,c[1]*k,c[2]*k];
  function hash2(x,y,s){let h=Math.imul(x|0,374761393)+Math.imul(y|0,668265263)+Math.imul(s|0,1442695041)|0;h=Math.imul(h^(h>>>13),1274126177);return((h^(h>>>16))>>>0)/4294967296;}
  function vnoise(x,y,s){const xi=Math.floor(x),yi=Math.floor(y),xf=x-xi,yf=y-yi,u=xf*xf*(3-2*xf),v=yf*yf*(3-2*yf);
    const a=hash2(xi,yi,s),b=hash2(xi+1,yi,s),c=hash2(xi,yi+1,s),d=hash2(xi+1,yi+1,s);return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v;}
  function fbm(x,y,s,o=4){let t=0,a=.5,f=1,n=0;for(let i=0;i<o;i++){t+=a*vnoise(x*f,y*f,s+i*17);n+=a;f*=2.03;a*=.5;}return t/n;}
  function rng(seed){let a=seed>>>0;return()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
  function strSeed(s){let h=2166136261;for(const ch of String(s)){h^=ch.codePointAt(0);h=Math.imul(h,16777619);}return h>>>0;}
  // CSV（"" で囲んだ値にも対応）。行頭 # はコメント
  function parseCsv(text){
    const rows=[];for(const line of String(text||'').replace(/^﻿/,'').split(/\r?\n/)){
      if(!line.trim()||line.trim().startsWith('#'))continue;
      const out=[];let cur='',q=false;
      for(let i=0;i<line.length;i++){const ch=line[i];
        if(q){if(ch==='"'){if(line[i+1]==='"'){cur+='"';i++;}else q=false;}else cur+=ch;}
        else if(ch==='"')q=true;else if(ch===','){out.push(cur);cur='';}else cur+=ch;}
      out.push(cur);rows.push(out.map(s=>s.trim()));}
    if(rows.length<1)return[];const head=rows[0];
    return rows.slice(1).map(r=>{const o={};head.forEach((h,i)=>o[h]=r[i]??'');return o;});
  }
  const COURSE_ALIAS={'かんたん':'easy','ふつう':'normal','むずかしい':'hard','おに':'oni','おに(裏)':'ura','おに（裏）':'ura','裏':'ura','裏おに':'ura',
    easy:'easy',normal:'normal',hard:'hard',oni:'oni',ura:'ura','梅':'easy','竹':'normal','松':'hard','鬼':'oni'};
  function parseMaps(text){
    return parseCsv(text).map(o=>({id:o.id,name:o.name||o.id,theme:o.theme,x:Number(o.x),y:Number(o.y),
      min:Number(o.level_min),max:Number(o.level_max)}))
      .filter(m=>/^[\w-]+$/.test(m.id||'')&&THEMES[m.theme]&&Number.isFinite(m.x)&&Number.isFinite(m.y)&&Number.isFinite(m.min)&&Number.isFinite(m.max))
      .map(m=>({...m,min:Math.min(m.min,m.max),max:Math.max(m.min,m.max)}));
  }
  function parseSongs(text){
    const by={};for(const o of parseCsv(text)){if(!o.map||!o.song)continue;
      const course=o.course?COURSE_ALIAS[o.course]||null:null;if(o.course&&!course)continue;
      (by[o.map]||(by[o.map]=[])).push({title:o.song.normalize('NFC'),course});}
    return by;
  }

  /* ---------- テーマ（見た目・敵） ---------- */
  const THEMES={
    meadow:{sky:['#4f9ff0','#d4ecff'],fog:'#d8ecfb',fogR:[70,200],sun:[.45,.8,.35],sunCol:[1,.95,.84],amb:[.48,.52,.6],night:0,lit:1,
      parts:'petal',corrupt:'#5b3a63',path:'#dcc38e',
      enemies:[{name:'はなポム',shape:'slime',col:'#ff8cc6',col2:'#ffe0f0'},{name:'ひだまりの精',shape:'wisp',col:'#ffc93d',col2:'#fff6c4'}],
      boss:{name:'花冠のオオポム',shape:'slime',col:'#ff5fa8',col2:'#ffe6f3'}},
    harbor:{sky:['#33478a','#ffb07a'],fog:'#f2b48c',fogR:[70,220],sun:[-.55,.32,.6],sunCol:[1,.78,.55],amb:[.52,.44,.52],night:0,lit:.96,
      parts:'sparkle',corrupt:'#3a2a52',path:'#c9a774',water:{col:'#3f74ad'},
      enemies:[{name:'シオマネキ',shape:'crab',col:'#ec6a3f',col2:'#ffd2b8'},{name:'うみしずく',shape:'slime',col:'#48b4ec',col2:'#d4f2ff'}],
      boss:{name:'夕凪の大ガニ',shape:'crab',col:'#c9412a',col2:'#ffcfb4'}},
    festival:{sky:['#16124a','#7a3462'],fog:'#4a2a52',fogR:[50,180],sun:[.35,.7,-.45],sunCol:[.62,.56,.86],amb:[.52,.44,.6],night:1,lit:.95,
      parts:'ember',corrupt:'#2a0f1a',path:'#a88f70',
      enemies:[{name:'提灯おばけ',shape:'ghost',col:'#ff9a45',col2:'#ffe2b0'},{name:'小鬼',shape:'imp',col:'#e9414f',col2:'#ffd0c4'}],
      boss:{name:'宵宮の大鬼',shape:'imp',col:'#b31d3b',col2:'#ffc9b8'}},
    haunted:{sky:['#1a2421','#4d5d55'],fog:'#56645d',fogR:[14,88],sun:[.3,.75,.35],sunCol:[.42,.52,.47],amb:[.34,.4,.38],night:0,lit:.82,
      parts:'wisp',corrupt:'#1b1022',path:'#5a4c3e',
      enemies:[{name:'さまよう霊',shape:'ghost',col:'#d9f2ea',col2:'#ffffff'},{name:'鬼火',shape:'wisp',col:'#4cefd0',col2:'#d2fff5'}],
      boss:{name:'霧哭きの怨霊',shape:'ghost',col:'#a57ddb',col2:'#efe2ff'}},
    starry:{sky:['#040822','#283a7c'],fog:'#1b2654',fogR:[55,210],sun:[-.3,.62,-.5],sunCol:[.58,.63,.95],amb:[.34,.38,.58],night:1,lit:.92,
      parts:'stardust',corrupt:'#2a0f3a',path:'#7d86a8',
      enemies:[{name:'星くず',shape:'wisp',col:'#86b6ff',col2:'#e6f0ff'},{name:'星晶ゴーレム',shape:'golem',col:'#6ccdff',col2:'#e2f7ff'}],
      boss:{name:'天文の守護者',shape:'golem',col:'#b99cff',col2:'#f1e8ff'}},
    snow:{sky:['#86acd6','#eaf2fa'],fog:'#e2ebf5',fogR:[45,175],sun:[.4,.62,.5],sunCol:[.92,.94,1],amb:[.62,.67,.78],night:0,lit:1,
      parts:'snow',corrupt:'#3c4a70',path:'#c2ccd8',
      enemies:[{name:'こおりスライム',shape:'slime',col:'#93d6ff',col2:'#eefaff'},{name:'雪ゴーレム',shape:'golem',col:'#e4f2ff',col2:'#9fd0ff'}],
      boss:{name:'氷晶の巨像',shape:'golem',col:'#66acff',col2:'#e8f6ff'}},
    cyber:{sky:['#05050f','#2b1a4d'],fog:'#1b1131',fogR:[55,190],sun:[.3,.7,.4],sunCol:[.52,.42,.82],amb:[.32,.32,.48],night:1,lit:.95,
      parts:'data',corrupt:'#3a0620',path:'#2a2d40',
      enemies:[{name:'巡回ドローン',shape:'drone',col:'#36eeff',col2:'#d8fbff'},{name:'バグ',shape:'drone',col:'#ff3ccb',col2:'#ffd6f4'}],
      boss:{name:'暴走AI ヌル',shape:'drone',col:'#ff3b5c',col2:'#ffd4dc'}},
    void:{sky:['#22000c','#8a1426'],fog:'#4e0c1a',fogR:[40,165],sun:[-.4,.45,-.6],sunCol:[1,.5,.44],amb:[.6,.4,.46],night:1,lit:.95,
      parts:'ember',corrupt:'#000000',path:'#3d2b30',
      enemies:[{name:'終焉の使い魔',shape:'imp',col:'#d21b3c',col2:'#ffc2cc'},{name:'虚ろの巨人',shape:'golem',col:'#4a3646',col2:'#ff4a5e'}],
      boss:{name:'終焉の観測者',shape:'imp',col:'#ff2353',col2:'#ffd2dc'}},
  };
  const TIERS={
    weak:{label:'弱',size:1.5,clear:-1000,lv:-.8,xp:1.5,aggro:0,speed:3.2,tint:[1.08,1.08,1.08],color:'#9be3a4'},
    normal:{label:'',size:1.95,clear:0,lv:0,xp:2,aggro:8,speed:4.2,tint:[1,1,1],color:'#ffffff'},
    strong:{label:'強',size:2.5,clear:1000,lv:.8,xp:2.5,aggro:12,speed:5,tint:[1.12,.82,.82],color:'#ff8a7a'},
    boss:{label:'BOSS',size:4.8,clear:null,lv:.4,xp:3,aggro:10,speed:4.6,tint:[1,1,1],color:'#ffd447'},
  };

  /* ---------- 行列 ---------- */
  const M4={
    persp(fy,asp,n,f){const t=1/Math.tan(fy/2),r=new Float32Array(16);r[0]=t/asp;r[5]=t;r[10]=(f+n)/(n-f);r[11]=-1;r[14]=2*f*n/(n-f);return r;},
    look(e,c,u){let zx=e[0]-c[0],zy=e[1]-c[1],zz=e[2]-c[2];let l=Math.hypot(zx,zy,zz);zx/=l;zy/=l;zz/=l;
      let xx=u[1]*zz-u[2]*zy,xy=u[2]*zx-u[0]*zz,xz=u[0]*zy-u[1]*zx;l=Math.hypot(xx,xy,xz);xx/=l;xy/=l;xz/=l;
      const yx=zy*xz-zz*xy,yy=zz*xx-zx*xz,yz=zx*xy-zy*xx;
      return new Float32Array([xx,yx,zx,0,xy,yy,zy,0,xz,yz,zz,0,-(xx*e[0]+xy*e[1]+xz*e[2]),-(yx*e[0]+yy*e[1]+yz*e[2]),-(zx*e[0]+zy*e[1]+zz*e[2]),1]);},
    mul(a,b){const r=new Float32Array(16);for(let i=0;i<4;i++)for(let j=0;j<4;j++){let s=0;for(let k=0;k<4;k++)s+=a[i+k*4]*b[k+j*4];r[i+j*4]=s;}return r;},
    inv(m){const r=new Float32Array(16),[a00,a01,a02,a03,a10,a11,a12,a13,a20,a21,a22,a23,a30,a31,a32,a33]=m;
      const b00=a00*a11-a01*a10,b01=a00*a12-a02*a10,b02=a00*a13-a03*a10,b03=a01*a12-a02*a11,b04=a01*a13-a03*a11,b05=a02*a13-a03*a12,
        b06=a20*a31-a21*a30,b07=a20*a32-a22*a30,b08=a20*a33-a23*a30,b09=a21*a32-a22*a31,b10=a21*a33-a23*a31,b11=a22*a33-a23*a32;
      let d=b00*b11-b01*b10+b02*b09+b03*b08-b04*b07+b05*b06;if(!d)return r;d=1/d;
      r[0]=(a11*b11-a12*b10+a13*b09)*d;r[1]=(a02*b10-a01*b11-a03*b09)*d;r[2]=(a31*b05-a32*b04+a33*b03)*d;r[3]=(a22*b04-a21*b05-a23*b03)*d;
      r[4]=(a12*b08-a10*b11-a13*b07)*d;r[5]=(a00*b11-a02*b08+a03*b07)*d;r[6]=(a32*b02-a30*b05-a33*b01)*d;r[7]=(a20*b05-a22*b02+a23*b01)*d;
      r[8]=(a10*b10-a11*b08+a13*b06)*d;r[9]=(a01*b08-a00*b10-a03*b06)*d;r[10]=(a30*b04-a31*b02+a33*b00)*d;r[11]=(a21*b02-a20*b04-a23*b00)*d;
      r[12]=(a11*b07-a10*b09-a12*b06)*d;r[13]=(a00*b09-a01*b07+a02*b06)*d;r[14]=(a31*b01-a30*b03-a32*b00)*d;r[15]=(a20*b03-a21*b01+a22*b00)*d;return r;},
  };

  /* ---------- メッシュ作成 ---------- */
  class Mesh{
    constructor(){this.v=[];}
    // c = [r,g,b,e]（e: 0 通常 / 0〜1 発光 / 2 揺らめく発光）。ctr は形の中心（法線を外向きにそろえる）
    tri(a,b,c,col,ctr){
      let ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
      let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;const l=Math.hypot(nx,ny,nz)||1;nx/=l;ny/=l;nz/=l;
      if(ctr){const mx=(a[0]+b[0]+c[0])/3-ctr[0],my=(a[1]+b[1]+c[1])/3-ctr[1],mz=(a[2]+b[2]+c[2])/3-ctr[2];if(nx*mx+ny*my+nz*mz<0){nx=-nx;ny=-ny;nz=-nz;}}
      const e=col[3]||0;for(const p of[a,b,c])this.v.push(p[0],p[1],p[2],nx,ny,nz,col[0],col[1],col[2],e);
    }
    quad(a,b,c,d,col,ctr){this.tri(a,b,c,col,ctr);this.tri(a,c,d,col,ctr);}
  }
  // 位置 (x,y,z)・Y 回転 ry・拡大 s の座標系でローカル座標をワールドへ
  const frame=(x,y,z,ry=0,s=1)=>{const c=Math.cos(ry),n=Math.sin(ry);return(lx,ly,lz)=>[x+(lx*c+lz*n)*s,y+ly*s,z+(-lx*n+lz*c)*s];};
  function box(m,F,cx,cy,cz,sx,sy,sz,col){
    const x0=cx-sx/2,x1=cx+sx/2,z0=cz-sz/2,z1=cz+sz/2,y0=cy,y1=cy+sy,P=(x,y,z)=>F(x,y,z),ctr=F(cx,cy+sy/2,cz);
    const a=P(x0,y0,z0),b=P(x1,y0,z0),c=P(x1,y0,z1),d=P(x0,y0,z1),e=P(x0,y1,z0),f=P(x1,y1,z0),g=P(x1,y1,z1),h=P(x0,y1,z1);
    m.quad(e,f,g,h,col,ctr);m.quad(a,b,f,e,col,ctr);m.quad(b,c,g,f,col,ctr);m.quad(c,d,h,g,col,ctr);m.quad(d,a,e,h,col,ctr);m.quad(a,d,c,b,col,ctr);
  }
  function cyl(m,F,cx,cy,cz,r0,r1,h,seg,col,cap=true,phase=0){
    const ctr=F(cx,cy+h/2,cz),ring=(r,y)=>Array.from({length:seg},(_,i)=>{const a=phase+i/seg*Math.PI*2;return F(cx+Math.cos(a)*r,y,cz+Math.sin(a)*r);});
    const lo=ring(r0,cy),hi=r1>0?ring(r1,cy+h):null,top=F(cx,cy+h,cz);
    for(let i=0;i<seg;i++){const j=(i+1)%seg;if(hi)m.quad(lo[i],lo[j],hi[j],hi[i],col,ctr);else m.tri(lo[i],lo[j],top,col,ctr);}
    if(cap&&hi)for(let i=0;i<seg;i++)m.tri(hi[i],hi[(i+1)%seg],top,col,ctr);
  }
  function ball(m,F,cx,cy,cz,r,col,R,jit=.18,lat=4,lon=7){
    const ctr=F(cx,cy,cz),pts=[];
    for(let i=0;i<=lat;i++){const row=[],th=i/lat*Math.PI;for(let j=0;j<lon;j++){const ph=j/lon*Math.PI*2+(i%2)*.4;
      const k=i===0||i===lat?1:1+(R()-.5)*jit*2;row.push(F(cx+Math.sin(th)*Math.cos(ph)*r*k,cy+Math.cos(th)*r*k,cz+Math.sin(th)*Math.sin(ph)*r*k));}pts.push(row);}
    for(let i=0;i<lat;i++)for(let j=0;j<lon;j++){const j2=(j+1)%lon;
      if(i===0)m.tri(pts[0][0],pts[1][j],pts[1][j2],col,ctr);else if(i===lat-1)m.tri(pts[i][j],pts[lat][0],pts[i][j2],col,ctr);
      else m.quad(pts[i][j],pts[i+1][j],pts[i+1][j2],pts[i][j2],col,ctr);}
  }
  function gable(m,F,cx,cy,cz,w,d,h,col){
    const ctr=F(cx,cy+h/3,cz),a=F(cx-w/2,cy,cz-d/2),b=F(cx+w/2,cy,cz-d/2),c=F(cx+w/2,cy,cz+d/2),e=F(cx-w/2,cy,cz+d/2),t0=F(cx-w/2,cy+h,cz),t1=F(cx+w/2,cy+h,cz);
    m.quad(a,b,t1,t0,col,ctr);m.quad(e,c,t1,t0,col,ctr);m.tri(a,e,t0,col,ctr);m.tri(b,c,t1,col,ctr);
  }
  function crystal(m,F,cx,cy,cz,r,h,col){const ctr=F(cx,cy+h*.45,cz),top=F(cx,cy+h,cz),bot=F(cx,cy,cz),mid=[];
    for(let i=0;i<5;i++){const a=i/5*Math.PI*2;mid.push(F(cx+Math.cos(a)*r,cy+h*.3,cz+Math.sin(a)*r));}
    for(let i=0;i<5;i++){const j=(i+1)%5;m.tri(mid[i],mid[j],top,col,ctr);m.tri(mid[i],mid[j],bot,col,ctr);}}

  /* ---------- 敵・キャラの絵（Canvas で描く） ---------- */
  function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
  function rgba(hexc,a){const [r,g,b]=hex(hexc);return`rgba(${r*255|0},${g*255|0},${b*255|0},${a})`;}
  function eyes(x,cx,cy,gap,r,angry){x.fillStyle='#fff';for(const s of[-1,1]){x.beginPath();x.ellipse(cx+s*gap,cy,r*.8,r,0,0,7);x.fill();}
    x.fillStyle='#1b1020';for(const s of[-1,1]){x.beginPath();x.ellipse(cx+s*gap+s*1,cy+r*.15,r*.45,r*.6,0,0,7);x.fill();}
    x.fillStyle='#fff';for(const s of[-1,1]){x.beginPath();x.arc(cx+s*gap-r*.15,cy-r*.25,r*.2,0,7);x.fill();}
    if(angry){x.strokeStyle='#1b1020';x.lineWidth=4;x.lineCap='round';for(const s of[-1,1]){x.beginPath();x.moveTo(cx+s*(gap+r),cy-r*1.35);x.lineTo(cx+s*(gap-r*.6),cy-r*.95);x.stroke();}}}
  function crown(x,cx,top){x.fillStyle='#ffd447';x.strokeStyle='#8a5a10';x.lineWidth=3;x.beginPath();
    x.moveTo(cx-22,top+18);x.lineTo(cx-24,top);x.lineTo(cx-11,top+9);x.lineTo(cx,top-5);x.lineTo(cx+11,top+9);x.lineTo(cx+24,top);x.lineTo(cx+22,top+18);x.closePath();x.fill();x.stroke();
    x.fillStyle='#ff4a6a';x.beginPath();x.arc(cx,top+10,3.5,0,7);x.fill();}
  function paintEnemy(sp,boss){
    const c=canvas(128,128),x=c.getContext('2d'),col=sp.col,col2=sp.col2,dark=rgba(col,1);
    x.lineJoin='round';x.lineWidth=4;x.strokeStyle='rgba(30,14,30,.9)';
    const grad=(x0,y0,r)=>{const g=x.createRadialGradient(x0-r*.3,y0-r*.4,r*.1,x0,y0,r);g.addColorStop(0,col2);g.addColorStop(.55,col);g.addColorStop(1,shadeHex(col,.72));return g;};
    const top=boss?26:18;
    switch(sp.shape){
    case'slime':{x.fillStyle=grad(64,84,52);x.beginPath();x.moveTo(14,118);x.bezierCurveTo(8,70,40,top+10,64,top+12);x.bezierCurveTo(88,top+10,120,70,114,118);x.closePath();x.fill();x.stroke();
      x.fillStyle='rgba(255,255,255,.55)';x.beginPath();x.ellipse(44,58,12,7,-.5,0,7);x.fill();eyes(x,64,82,17,9,boss);
      x.strokeStyle='#1b1020';x.lineWidth=3;x.beginPath();x.arc(64,96,6,.2,Math.PI-.2);x.stroke();if(boss)crown(x,64,top-6);break;}
    case'ghost':{x.globalAlpha=.94;x.fillStyle=grad(64,64,56);x.beginPath();x.moveTo(18,112);x.lineTo(18,62);x.bezierCurveTo(18,20,110,20,110,62);x.lineTo(110,112);
      for(let i=0;i<4;i++){x.quadraticCurveTo(102-i*23,124,94-i*23,112);x.quadraticCurveTo(86-i*23,100,82-i*23,112);}x.closePath();x.fill();x.stroke();x.globalAlpha=1;
      if(sp.col==='#ff9a45'){x.strokeStyle='rgba(120,40,10,.6)';x.lineWidth=2.5;for(let i=0;i<4;i++){x.beginPath();x.ellipse(64,44+i*16,44-Math.abs(i-1.5)*5,4,0,0,Math.PI);x.stroke();}}
      eyes(x,64,64,16,9,boss);x.fillStyle='#1b1020';x.beginPath();x.ellipse(64,86,7,9,0,0,7);x.fill();
      x.fillStyle='rgba(255,120,150,.45)';x.beginPath();x.ellipse(38,78,7,4,0,0,7);x.ellipse(90,78,7,4,0,0,7);x.fill();if(boss)crown(x,64,10);break;}
    case'wisp':{const g=x.createRadialGradient(64,76,4,64,76,60);g.addColorStop(0,col2);g.addColorStop(.5,rgba(col,.95));g.addColorStop(1,rgba(col,0));
      x.fillStyle=g;x.beginPath();x.arc(64,76,60,0,7);x.fill();
      x.fillStyle=grad(64,80,40);x.beginPath();x.moveTo(64,top);x.bezierCurveTo(80,44,104,62,98,90);x.bezierCurveTo(94,116,34,116,30,90);x.bezierCurveTo(24,62,48,44,64,top);x.fill();x.stroke();
      x.fillStyle=col2;x.beginPath();x.moveTo(64,52);x.bezierCurveTo(74,66,86,78,80,94);x.bezierCurveTo(74,106,54,106,48,94);x.bezierCurveTo(42,78,54,66,64,52);x.fill();
      eyes(x,64,86,12,7,boss);if(boss)crown(x,64,4);break;}
    case'golem':{x.fillStyle=grad(64,84,50);const r=(a,b,w,h)=>{x.beginPath();x.roundRect(a,b,w,h,8);x.fill();x.stroke();};
      r(14,64,22,40);r(92,64,22,40);r(30,52,68,62);x.fillStyle=grad(64,40,30);r(40,top+8,48,34);
      x.fillStyle=col2;x.shadowColor=col2;x.shadowBlur=10;x.fillRect(48,top+20,10,6);x.fillRect(70,top+20,10,6);x.shadowBlur=0;
      x.strokeStyle='rgba(30,14,30,.55)';x.lineWidth=2;x.beginPath();x.moveTo(50,62);x.lineTo(60,80);x.lineTo(54,96);x.moveTo(84,70);x.lineTo(76,88);x.stroke();
      x.fillStyle=col2;x.globalAlpha=.8;x.beginPath();x.moveTo(64,72);x.lineTo(72,84);x.lineTo(64,96);x.lineTo(56,84);x.fill();x.globalAlpha=1;if(boss)crown(x,64,top-14);break;}
    case'drone':{x.strokeStyle='rgba(20,10,30,.9)';x.fillStyle='#2a2d44';x.fillRect(10,58,22,6);x.fillRect(96,58,22,6);
      x.fillStyle=rgba(col,.55);for(const s of[21,107]){x.beginPath();x.ellipse(s,54,18,5,0,0,7);x.fill();}
      x.fillStyle=grad(64,64,44);x.beginPath();for(let i=0;i<6;i++){const a=i/6*Math.PI*2+Math.PI/6;x.lineTo(64+Math.cos(a)*42,66+Math.sin(a)*40);}x.closePath();x.fill();x.stroke();
      x.fillStyle='#14121f';x.beginPath();x.arc(64,66,22,0,7);x.fill();const g=x.createRadialGradient(64,66,2,64,66,18);g.addColorStop(0,'#fff');g.addColorStop(.4,col2);g.addColorStop(1,col);
      x.fillStyle=g;x.shadowColor=col;x.shadowBlur=14;x.beginPath();x.arc(64,66,15,0,7);x.fill();x.shadowBlur=0;
      x.strokeStyle=col;x.lineWidth=3;x.beginPath();x.moveTo(64,26);x.lineTo(64,10);x.stroke();x.fillStyle=col2;x.beginPath();x.arc(64,9,4,0,7);x.fill();
      x.strokeStyle='rgba(20,10,30,.9)';x.lineWidth=3;x.beginPath();x.moveTo(44,104);x.lineTo(38,120);x.moveTo(84,104);x.lineTo(90,120);x.stroke();if(boss)crown(x,64,18);break;}
    case'imp':{x.fillStyle=shadeHex(col,.6);for(const s of[-1,1]){x.beginPath();x.moveTo(64+s*26,62);x.lineTo(64+s*62,40);x.lineTo(64+s*54,62);x.lineTo(64+s*62,78);x.lineTo(64+s*30,84);x.closePath();x.fill();x.stroke();}
      x.fillStyle='#f6e6c8';for(const s of[-1,1]){x.beginPath();x.moveTo(64+s*20,top+30);x.lineTo(64+s*30,top);x.lineTo(64+s*8,top+24);x.closePath();x.fill();x.stroke();}
      x.fillStyle=grad(64,74,42);x.beginPath();x.arc(64,76,40,0,7);x.fill();x.stroke();eyes(x,64,70,15,9,true);
      x.fillStyle='#1b1020';x.beginPath();x.arc(64,90,10,0,Math.PI);x.fill();x.fillStyle='#fff';x.beginPath();x.moveTo(57,90);x.lineTo(60,97);x.lineTo(63,90);x.moveTo(65,90);x.lineTo(68,97);x.lineTo(71,90);x.fill();
      if(boss)crown(x,64,top-10);break;}
    case'crab':{x.fillStyle=shadeHex(col,.8);x.lineWidth=3.5;for(let i=0;i<3;i++)for(const s of[-1,1]){x.beginPath();x.moveTo(64+s*26,92+i*4);x.lineTo(64+s*(44+i*6),100+i*6);x.lineTo(64+s*(48+i*6),118);x.stroke();}
      x.lineWidth=4;for(const s of[-1,1]){x.fillStyle=grad(64+s*42,44,22);x.beginPath();x.ellipse(64+s*42,46,18,14,s*.5,0,7);x.fill();x.stroke();
        x.fillStyle='#fff3e8';x.beginPath();x.moveTo(64+s*38,36);x.lineTo(64+s*30,24);x.lineTo(64+s*46,30);x.closePath();x.fill();x.stroke();}
      x.fillStyle=grad(64,88,40);x.beginPath();x.ellipse(64,88,40,26,0,0,7);x.fill();x.stroke();
      x.lineWidth=3;x.beginPath();x.moveTo(54,66);x.lineTo(52,52);x.moveTo(74,66);x.lineTo(76,52);x.stroke();
      x.fillStyle='#fff';x.beginPath();x.arc(52,50,7,0,7);x.arc(76,50,7,0,7);x.fill();x.stroke();x.fillStyle='#1b1020';x.beginPath();x.arc(53,51,3.4,0,7);x.arc(77,51,3.4,0,7);x.fill();
      x.strokeStyle='#1b1020';x.beginPath();x.arc(64,90,7,.2,Math.PI-.2);x.stroke();if(boss)crown(x,64,6);break;}
    }
    return c;
  }
  function shadeHex(h,k){const [r,g,b]=hex(h);return`rgb(${clamp(r*k*255,0,255)|0},${clamp(g*k*255,0,255)|0},${clamp(b*k*255,0,255)|0})`;}
  // キャラクター未選択のときのモブ NPC（フードをかぶった旅人）
  const MOB_COLORS=[['#4a6fb5','#2e4a80'],['#b5544a','#7d3029'],['#4f9a5e','#2f6a3c'],['#8a5ab5','#5a3580'],['#c28a2e','#8a5d16'],['#3a8a9a','#215f6b']];
  function paintMob(k){
    const [a,b]=MOB_COLORS[k%MOB_COLORS.length],c=canvas(128,128),x=c.getContext('2d');x.lineJoin='round';x.lineWidth=4;x.strokeStyle='#22161f';
    x.fillStyle='#5a3a2a';x.fillRect(48,112,12,12);x.fillRect(68,112,12,12);
    const g=x.createLinearGradient(0,40,0,120);g.addColorStop(0,a);g.addColorStop(1,b);x.fillStyle=g;
    x.beginPath();x.moveTo(64,30);x.bezierCurveTo(96,34,104,80,106,116);x.lineTo(22,116);x.bezierCurveTo(24,80,32,34,64,30);x.fill();x.stroke();
    x.fillStyle='#8a5a32';x.beginPath();x.moveTo(38,58);x.lineTo(92,104);x.lineTo(88,110);x.lineTo(34,64);x.fill();
    x.fillStyle=b;x.beginPath();x.arc(64,44,30,0,7);x.fill();x.stroke();
    x.fillStyle='#ffe2c8';x.beginPath();x.ellipse(64,50,19,17,0,0,7);x.fill();
    x.fillStyle='#22161f';x.beginPath();x.ellipse(57,50,2.8,4,0,0,7);x.ellipse(71,50,2.8,4,0,0,7);x.fill();
    x.fillStyle='rgba(255,120,130,.5)';x.beginPath();x.ellipse(52,58,4,2.4,0,0,7);x.ellipse(76,58,4,2.4,0,0,7);x.fill();
    x.fillStyle='#c79a52';x.beginPath();x.roundRect(78,78,22,20,5);x.fill();x.stroke();
    return c;
  }
  function paintShadow(ring){const c=canvas(64,64),x=c.getContext('2d'),g=x.createRadialGradient(32,32,ring?18:2,32,32,31);
    if(ring){g.addColorStop(0,'rgba(255,255,255,0)');g.addColorStop(.25,'rgba(255,255,255,1)');g.addColorStop(.6,'rgba(255,255,255,.35)');g.addColorStop(1,'rgba(255,255,255,0)');}
    else{g.addColorStop(0,'rgba(0,0,0,1)');g.addColorStop(1,'rgba(0,0,0,0)');}
    x.fillStyle=g;x.fillRect(0,0,64,64);return c;}

  /* ---------- シェーダー ---------- */
  const VS_MESH=`#version 300 es
in vec3 aP;in vec3 aN;in vec4 aC;uniform mat4 uVP;uniform float uTime,uWater;out vec3 vW;out vec3 vN;out vec4 vC;
void main(){vec3 p=aP;vec3 n=aN;if(uWater>.5){float a=p.x*.17+uTime*1.2,b=p.z*.21+uTime*1.6;p.y+=(sin(a)+sin(b))*.14;n=normalize(vec3(-cos(a)*.05,1.,-cos(b)*.06));}
vW=p;vN=n;vC=aC;gl_Position=uVP*vec4(p,1.);}`;
  const FS_MESH=`#version 300 es
precision highp float;in vec3 vW;in vec3 vN;in vec4 vC;uniform vec3 uSun,uSunCol,uAmb,uFog,uCam;uniform vec2 uFogR;uniform float uTime,uWater;out vec4 o;
void main(){vec3 n=normalize(vN);float d=max(dot(n,uSun),0.);vec3 c=vC.rgb*(uAmb+uSunCol*d);float e=vC.a;
if(e>1.5){c=vC.rgb*(.8+.35*sin(uTime*3.+vW.y*2.2+(vW.x+vW.z)*.6))*1.25;}else if(e>0.){c=mix(c,vC.rgb*1.3,e);}
float a=1.;if(uWater>.5){vec3 v=normalize(uCam-vW);vec3 h=normalize(v+uSun);c+=uSunCol*pow(max(dot(n,h),0.),70.)*.9;float fr=pow(1.-max(dot(n,v),0.),3.);c=mix(c,uFog,fr*.4);a=.84;}
float f=smoothstep(uFogR.x,uFogR.y,distance(vW,uCam));if(e>.5)f*=.6;o=vec4(mix(c,uFog,f),a);}`;
  const VS_SKY=`#version 300 es
in vec2 aQ;out vec2 vQ;void main(){vQ=aQ;gl_Position=vec4(aQ,.9999,1.);}`;
  const FS_SKY=`#version 300 es
precision highp float;in vec2 vQ;uniform mat4 uInv;uniform vec3 uCam,uTop,uHor,uFog,uSunDir,uSunCol;uniform float uNight,uTime;out vec4 o;
void main(){vec4 p=uInv*vec4(vQ,1.,1.);vec3 d=normalize(p.xyz/p.w-uCam);float y=d.y;
vec3 c=mix(uHor,uTop,pow(clamp(y,0.,1.),.5));if(y<0.)c=mix(uHor,uFog,clamp(-y*4.,0.,1.));
float s=max(dot(d,normalize(uSunDir)),0.);c+=uSunCol*(pow(s,700.)*1.6+pow(s,10.)*.16);
if(uNight>.5&&y>0.){vec3 q=floor(d*260.);float h=fract(sin(dot(q,vec3(12.9898,78.233,37.719)))*43758.5453);if(h>.9965)c+=vec3(.75+.25*sin(uTime*2.+h*80.))*smoothstep(0.,.2,y);}
o=vec4(c,1.);}`;
  const VS_SPR=`#version 300 es
in vec2 aQ;uniform mat4 uVP;uniform vec3 uC,uR;uniform vec2 uS;uniform float uFlat,uFlip;out vec2 vT;out vec3 vW;
void main(){vec3 p=uFlat>.5?uC+vec3(aQ.x*uS.x,.07,(aQ.y-.5)*uS.y):uC+uR*(aQ.x*uS.x)+vec3(0.,aQ.y*uS.y,0.);
vT=vec2(aQ.x*uFlip+.5,1.-aQ.y);vW=p;gl_Position=uVP*vec4(p,1.);}`;
  const FS_SPR=`#version 300 es
precision highp float;in vec2 vT;in vec3 vW;uniform sampler2D uTex;uniform vec4 uTint;uniform float uFlat;uniform vec3 uFog,uCam;uniform vec2 uFogR;out vec4 o;
void main(){vec4 t=texture(uTex,vT);if(uFlat>.5){o=vec4(uTint.rgb,t.a*uTint.a);return;}if(t.a<.42)discard;
float f=smoothstep(uFogR.x,uFogR.y,distance(vW,uCam))*.85;o=vec4(mix(t.rgb*uTint.rgb,uFog,f),uTint.a);}`;
  const VS_PT=`#version 300 es
in vec3 aP;in float aS;in vec3 aK;uniform mat4 uVP;uniform vec3 uCam;uniform float uPx;out vec3 vK;out float vA;
void main(){gl_Position=uVP*vec4(aP,1.);float d=max(distance(aP,uCam),.5);gl_PointSize=clamp(aS*uPx/d,1.,48.);vK=aK;vA=clamp(1.3-d/60.,0.,1.);}`;
  const FS_PT=`#version 300 es
precision highp float;in vec3 vK;in float vA;out vec4 o;void main(){float r=length(gl_PointCoord-.5);if(r>.5)discard;float a=smoothstep(.5,.05,r)*vA;o=vec4(vK*a,a);}`;

  return {MAP,H,N,CELL,clamp,lerp,smooth,hex,mixc,shade,fbm,hash2,rng,strSeed,parseCsv,parseMaps,parseSongs,COURSE_ALIAS,THEMES,TIERS,M4,Mesh,frame,box,cyl,ball,gable,crystal,
    paintEnemy,paintMob,paintShadow,canvas,MOB_COLORS,shaders:{VS_MESH,FS_MESH,VS_SKY,FS_SKY,VS_SPR,FS_SPR,VS_PT,FS_PT}};
})();

/* ================= ワールド生成（描画に依存しない部分） ================= */
// マップ定義からワールド（高さ・色・小物・当たり判定・門・危険度）を作る
function buildSenkiWorld(def,maps){
  const K=SenkiCore,{H,N,CELL,clamp,lerp,smooth,hex,mixc,fbm,hash2}=K,T=K.THEMES[def.theme],seed=K.strSeed(def.id),R=K.rng(seed);
  // 隣のマップへの門（座標が隣り合うマップと、向かい合う辺の真ん中でつながる）
  const DIRS=[{k:'N',dx:0,dy:-1,x:0,z:-1},{k:'S',dx:0,dy:1,x:0,z:1},{k:'W',dx:-1,dy:0,x:-1,z:0},{k:'E',dx:1,dy:0,x:1,z:0}];
  const gates=[];
  for(const d of DIRS){const to=maps.find(m=>m.x===def.x+d.dx&&m.y===def.y+d.dy);if(!to)continue;
    gates.push({dir:d.k,to,x:d.x*(H-5),z:d.z*(H-5),ix:d.x*(H-17),iz:d.z*(H-17),nx:-d.x,nz:-d.z});}
  // 危険度の中心（ボスのいる場所）：一番やさしい隣マップへの門の反対側
  const entry=gates.slice().sort((a,b)=>a.to.min-b.to.min||a.to.max-b.to.max)[0];
  let cx=0,cz=0;
  if(entry){cx=-Math.sign(entry.x)*(H-40);cz=-Math.sign(entry.z)*(H-40);const side=(R()-.5)*60;if(entry.x)cz=side;else cx=side;}
  else{cx=H-40;cz=0;}
  const core={x:cx,z:cz};
  const dangerAt=(x,z)=>clamp(1-Math.hypot(x-cx,z-cz)/(K.MAP*.98),0,1)**1.25;

  // 地形の元の高さ（テーマごと）
  function base(x,z){
    const n1=fbm(x/60+50,z/60+50,seed,4),n2=fbm(x/22+9,z/22+9,seed+50,3);let h;
    switch(def.theme){
    case'meadow':h=(n1-.5)*16+(n2-.5)*3+2;break;
    case'harbor':{const land=(n1-.42)*12+(n2-.5)*2+3,coast=Math.max(z-28,-x-58)+(n2-.5)*22;h=coast>0?land-coast*.34:land;break;}
    case'festival':h=(n1-.5)*6+(n2-.5)*1.4+1.5+10*Math.exp(-((x-cx)**2+(z-cz)**2)/(2*24*24));break;
    case'haunted':{const r=1-Math.abs(fbm(x/38,z/38,seed+9,3)*2-1);h=(n1-.5)*14+r*7-2;break;}
    case'starry':{const b=(n1-.5)*14+3,t=b/2.2,f=t-Math.floor(t);h=(Math.floor(t)+smooth(.35,1,f))*2.2;break;}
    case'snow':h=(n1-.5)*22+(n2-.5)*3+3;if(h<-2.5)h=-2.5+(h+2.5)*.04;break;
    case'cyber':{const b=fbm(x/46,z/46,seed,2);h=Math.round(b*6)*1.5-4.5;const gx=Math.abs(((x+H)%40+40)%40-20),gz=Math.abs(((z+H)%40+40)%40-20);if(gx>16||gz>16)h=0;break;}
    case'void':{h=(n1-.5)*18+(n2-.5)*4;const ch=fbm(x/34,z/34,seed+77,3);h=lerp(h,-18,smooth(.41,.35,ch));break;}
    default:h=0;}
    // 端は山（湊の海側と最果ては除く）
    const edge=Math.max(Math.abs(x),Math.abs(z));
    if(def.theme!=='void'&&!(def.theme==='harbor'&&(z>0||x<0)))h+=smooth(H-26,H-2,edge)*(def.theme==='cyber'?9:15);
    return h;
  }
  const flatH=(x,z)=>def.theme==='cyber'?0:clamp(base(x,z),.8,8);
  const flats=[...gates.map(g=>({x:g.ix,z:g.iz,r:19,h:flatH(g.ix,g.iz)})),...gates.map(g=>({x:g.x,z:g.z,r:12,h:flatH(g.ix,g.iz)})),
    {x:0,z:0,r:15,h:flatH(0,0)},{x:cx,z:cz,r:15,h:def.theme==='festival'?base(cx,cz):flatH(cx,cz)}];
  // 道：各門から中央の広場へ、中央からボスの場所へ
  const paths=[...gates.map(g=>({ax:g.x,az:g.z,bx:0,bz:0,ha:flatH(g.ix,g.iz),hb:flats[flats.length-2].h})),
    {ax:0,az:0,bx:cx,bz:cz,ha:flats[flats.length-2].h,hb:flats[flats.length-1].h}];
  function pathInfo(x,z){let best=1e9,bh=0;
    for(const p of paths){const vx=p.bx-p.ax,vz=p.bz-p.az,L=vx*vx+vz*vz||1;let t=clamp(((x-p.ax)*vx+(z-p.az)*vz)/L,0,1);
      // 道を少しくねらせる
      const wob=Math.sin(t*Math.PI*3+seed%7)*6*Math.sin(t*Math.PI);const px=p.ax+vx*t+(-vz/Math.sqrt(L))*wob,pz=p.az+vz*t+(vx/Math.sqrt(L))*wob;
      const d=Math.hypot(x-px,z-pz);if(d<best){best=d;bh=lerp(p.ha,p.hb,t);}}
    return{d:best,h:bh};}
  // 道に沿って一定間隔で fn(x,z,向き) を呼ぶ（くねらせ方は pathInfo と同じ）
  function alongPaths(spacing,fn){for(const p of paths){const vx=p.bx-p.ax,vz=p.bz-p.az,L=Math.hypot(vx,vz);if(L<1)continue;
    for(let d=spacing;d<L-spacing*.5;d+=spacing){const t=d/L,wob=Math.sin(t*Math.PI*3+seed%7)*6*Math.sin(t*Math.PI);
      const x=p.ax+vx*t+(-vz/L)*wob,z=p.az+vz*t+(vx/L)*wob;fn(x,z,Math.atan2(vx,vz));}}}
  function height0(x,z){let h=base(x,z);
    const p=pathInfo(x,z);
    // 海や奈落の上を通る道は、幅のある平らな橋にする
    if(h<.6&&p.d<6.5){h=lerp(h,Math.max(.6,p.h),smooth(6.5,3.4,p.d));}
    else{const w=smooth(5.5,1.8,p.d);if(w>0)h=lerp(h,Math.max(.6,lerp(h,p.h,.75)),w*.85);}
    for(const f of flats){const d=Math.hypot(x-f.x,z-f.z);if(d<f.r){h=lerp(h,f.h,smooth(f.r,f.r*.45,d));}}
    return h;}
  // 格子の頂点の高さ
  const S=N+1,hs=new Float32Array(S*S),pw=new Float32Array(S*S);
  for(let j=0;j<S;j++)for(let i=0;i<S;i++){const x=-H+i*CELL,z=-H+j*CELL;hs[j*S+i]=height0(x,z);pw[j*S+i]=smooth(4.2,2,pathInfo(x,z).d);}
  function height(x,z){
    const fx=clamp((x+H)/CELL,0,N-1e-4),fz=clamp((z+H)/CELL,0,N-1e-4),i=Math.floor(fx),j=Math.floor(fz),u=fx-i,v=fz-j;
    const h00=hs[j*S+i],h10=hs[j*S+i+1],h01=hs[(j+1)*S+i],h11=hs[(j+1)*S+i+1];
    return u+v<1?h00+(h10-h00)*u+(h01-h00)*v:h11+(h01-h11)*(1-u)+(h10-h11)*(1-v);}
  const waterY=T.water?0:null;
  function blocked(x,z){
    if(Math.abs(x)>H-2.5||Math.abs(z)>H-2.5)return true;const h=height(x,z);
    if(waterY!=null&&h<waterY-.45)return true;if(def.theme==='void'&&h<-4)return true;
    // 急な崖（段々の高原・電脳都市は段差を登れる）
    if(def.theme!=='starry'&&def.theme!=='cyber'){const g=Math.hypot(height(x+1,z)-height(x-1,z),height(x,z+1)-height(x,z-1))/2;if(g>1.15)return true;}
    return false;}

  // 地面の色（三角形ごと）
  function ground(h,slope,n,x,z,i,j,path){
    const C=(s)=>hex(s);let c,e=0;
    switch(def.theme){
    case'meadow':c=slope>.55?C('#9a8d78'):mixc(C('#69b84e'),C('#94cc5e'),n);if(h>9&&slope<.5)c=mixc(c,C('#b5d77a'),.5);break;
    case'harbor':c=h<1.4?C('#e9d29e'):slope>.5?C('#a38b70'):mixc(C('#7aa652'),C('#94b862'),n);if(h<-.2)c=C('#c9b183');break;
    case'festival':c=slope>.5?C('#6a5a56'):mixc(C('#3d6a46'),C('#4c7a4a'),n);if(Math.hypot(x-cx,z-cz)<18||Math.hypot(x,z)<14)c=mixc(C('#8c7a6c'),C('#a08e7e'),n);break;
    case'haunted':c=slope>.5?C('#4a4a46'):mixc(C('#34452f'),C('#4a4334'),n);break;
    case'starry':c=slope>.42?C('#4a4c66'):mixc(C('#2d4b6c'),C('#3c5c80'),n);break;
    case'snow':c=h<-2.3?C('#a8d2ec'):slope>.55?C('#8b97a8'):mixc(C('#eef3f8'),C('#dde7f1'),n);if(h<-2.3)e=.15;break;
    case'cyber':c=mixc(C('#171a28'),C('#1f2234'),n);if(i%8===0||j%8===0){c=(i+j)%16<8?C('#25e6ff'):C('#c03cff');e=.85;}else if(h>.5)c=mixc(c,C('#2a2e46'),.6);break;
    case'void':c=h<-8?C('#1c0810'):slope>.5?C('#463038'):mixc(C('#4a3640'),C('#5a4048'),n);if(h>-8&&fbm(x/9,z/9,seed+31,2)>.73){c=C('#ff2a40');e=.9;}break;
    default:c=[.5,.5,.5];}
    if(path>.5&&e===0&&!(def.theme==='snow'&&h<-2.3))c=mixc(c,hex(T.path),.85);
    return[c,e];
  }
  const mesh=new K.Mesh(),below=[0,-999,0];
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){
    const x0=-H+i*CELL,z0=-H+j*CELL,x1=x0+CELL,z1=z0+CELL;
    const a=[x0,hs[j*S+i],z0],b=[x1,hs[j*S+i+1],z0],c=[x0,hs[(j+1)*S+i],z1],d=[x1,hs[(j+1)*S+i+1],z1];
    for(const [p,q,r,k] of [[a,b,c,0],[d,c,b,1]]){
      const mx=(p[0]+q[0]+r[0])/3,mz=(p[2]+q[2]+r[2])/3,mh=(p[1]+q[1]+r[1])/3;
      const ux=q[0]-p[0],uy=q[1]-p[1],uz=q[2]-p[2],vx=r[0]-p[0],vy=r[1]-p[1],vz=r[2]-p[2];
      const ny=Math.abs(uz*vx-ux*vz)/Math.hypot(uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx);
      const n=fbm(mx/14,mz/14,seed+11,2)*.85+hash2(i*2+k,j,seed)*.15,path=k?pw[(j+1)*S+i+1]:pw[j*S+i];
      let [col,e]=ground(mh,1-ny,n,mx,mz,i,j,path);
      if(e===0){const dg=dangerAt(mx,mz);col=mixc(col,hex(T.corrupt),dg*dg*.42);}
      mesh.tri(p,q,r,[col[0],col[1],col[2],e],below);
    }
  }

  /* --- 小物 --- */
  const colliders=[],occ=new Set(),floaters=[];
  const occKey=(x,z)=>`${Math.floor(x/3.5)},${Math.floor(z/3.5)}`;
  function freeSpot(x,z,r){
    if(Math.abs(x)>H-8||Math.abs(z)>H-8||blocked(x,z))return false;
    if(pathInfo(x,z).d<r+3)return false;
    for(const f of flats)if(Math.hypot(x-f.x,z-f.z)<f.r+r)return false;
    const k0=Math.floor(x/3.5),k1=Math.floor(z/3.5),rr=Math.ceil(r/3.5);
    for(let a=-rr;a<=rr;a++)for(let b=-rr;b<=rr;b++)if(occ.has(`${k0+a},${k1+b}`))return false;
    return true;}
  function mark(x,z,r){const k0=Math.floor(x/3.5),k1=Math.floor(z/3.5),rr=Math.max(0,Math.ceil(r/3.5)-1);for(let a=-rr;a<=rr;a++)for(let b=-rr;b<=rr;b++)occ.add(`${k0+a},${k1+b}`);}
  function scatter(count,r,fn,opt={}){
    let placed=0;for(let t=0;t<count*8&&placed<count;t++){
      const x=(R()*2-1)*(H-10),z=(R()*2-1)*(H-10);
      if(opt.near&&Math.hypot(x-opt.near.x,z-opt.near.z)>opt.near.r)continue;
      if(opt.where&&!opt.where(x,z))continue;
      if(!freeSpot(x,z,r))continue;
      const h=height(x,z);if(opt.minH!=null&&h<opt.minH)continue;
      fn(x,h,z,R()*Math.PI*2,.8+R()*.5);mark(x,z,r);if(opt.solid!==false)colliders.push({x,z,r:opt.cr??r*.6});placed++;}
  }
  const col=(h,e=0)=>{const c=hex(h);return[c[0],c[1],c[2],e];};
  const B=K;
  const tree=(x,y,z,ry,s,crownC,trunkC='#6b4a32')=>{const F=B.frame(x,y,z,ry,s);B.cyl(mesh,F,0,0,0,.35,.25,2.2,5,col(trunkC));
    B.ball(mesh,F,0,3.3,0,1.8,col(crownC),R);B.ball(mesh,F,.7,2.7,.4,1.2,col(crownC),R);};
  const pine=(x,y,z,ry,s,c,tip)=>{const F=B.frame(x,y,z,ry,s);B.cyl(mesh,F,0,0,0,.3,.25,1.2,5,col('#5a3e2a'));
    for(let k=0;k<3;k++){B.cyl(mesh,F,0,1+k*1.25,0,1.7-k*.42,0,2,7,col(c),true,k);if(tip)B.cyl(mesh,F,0,2.2+k*1.25,0,.55-k*.12,0,.85,7,col(tip),true,k);}};
  const rock=(x,y,z,ry,s,c,cap)=>{const F=B.frame(x,y-.3,z,ry,s);B.ball(mesh,F,0,.5,0,1.1,col(c),R,.32,3,6);if(cap)B.ball(mesh,F,0,1.1,0,.75,col(cap),R,.2,2,6);};
  const lantern=(x,y,z,ry,s,c='#ffb347')=>{const F=B.frame(x,y,z,ry,s);B.cyl(mesh,F,0,0,0,.12,.12,2.6,4,col('#3a2a2a'));B.box(mesh,F,0,2.6,0,.7,.8,.7,col(c,1));B.cyl(mesh,F,0,3.4,0,.55,0,.4,4,col('#2a1a1a'),true,.78);};
  const house=(x,y,z,ry,s,wall,roof)=>{const F=B.frame(x,y,z,ry,s);B.box(mesh,F,0,-.5,0,5,3.6,4,col(wall));B.gable(mesh,F,0,3.1,0,5.6,4.6,2,col(roof));
    B.box(mesh,F,0,0,2.01,1.1,1.9,.05,col('#6a4a32'));B.box(mesh,F,-1.6,1.4,2.01,.9,.8,.05,col('#ffe39a',.8));B.box(mesh,F,1.6,1.4,2.01,.9,.8,.05,col('#ffe39a',.8));};
  // テーマごとの小物
  switch(def.theme){
  case'meadow':
    scatter(70,2.2,(x,y,z,r,s)=>tree(x,y,z,r,s,['#4f9a3c','#5aa844','#6ab04c'][R()*3|0]));
    scatter(26,1.2,(x,y,z,r,s)=>rock(x,y,z,r,s*.8,'#a59c8c'));
    scatter(3,4,(x,y,z,r)=>{const F=B.frame(x,y,z,r,1);B.cyl(mesh,F,0,0,0,1.6,1.1,7,6,col('#f2e6d0'));B.cyl(mesh,F,0,7,0,1.4,0,2,6,col('#c2543a'));
      for(let k=0;k<4;k++){const a=k*Math.PI/2;const G=B.frame(x,y,z,r,1);const ax=Math.cos(a),ay=Math.sin(a);
        mesh.quad(G(0,7.2,1.7),G(ax*.5,7.2+ay*.5,1.7),G(ax*4.8+ay*.0,7.2+ay*4.8,1.75),G(ax*4.8-ay*.8,7.2+ay*4.8+ax*.8,1.75),col('#fff9ef'),G(0,7.2,0));}},{cr:2});
    scatter(16,1.4,(x,y,z,r,s)=>{const F=B.frame(x,y,z,r,s);B.cyl(mesh,F,0,0,0,1.1,1,1,7,col('#e8c45a'));B.cyl(mesh,F,0,1,0,1,0,1,7,col('#d8b04a'));});
    // 花畑（小さな花の群れ）
    scatter(90,1,(x,y,z,r)=>{const fc=['#ff9ccf','#fff2a8','#ffffff','#c9b2ff','#ff7a7a'][R()*5|0];for(let k=0;k<7;k++){const a=R()*Math.PI*2,d=R()*1.6,F=B.frame(x+Math.cos(a)*d,height(x+Math.cos(a)*d,z+Math.sin(a)*d),z+Math.sin(a)*d,R()*6,1);
      B.cyl(mesh,F,0,0,0,.05,.05,.6,3,col('#3f8a34'));B.crystal(mesh,F,0,.5,0,.34,.42,col(fc));}},{solid:false});
    {// 広場：井戸とベンチ
      const py=flats[flats.length-2].h,F=B.frame(0,py,0,0,1);B.cyl(mesh,F,0,-.3,0,1.6,1.6,1.2,10,col('#a9a294'));B.cyl(mesh,F,0,.8,0,1.25,1.25,.06,10,col('#3f74ad',.3),true);
      B.box(mesh,F,-1.4,0,0,.25,3.2,.25,col('#7a5536'));B.box(mesh,F,1.4,0,0,.25,3.2,.25,col('#7a5536'));B.gable(mesh,F,0,3.1,0,3.6,2.4,1.1,col('#c2543a'));colliders.push({x:0,z:0,r:1.9});
      for(let k=0;k<4;k++){const a=k/4*Math.PI*2+Math.PI/4,G=B.frame(Math.cos(a)*8.5,py,Math.sin(a)*8.5,-(a+Math.PI/2),1);
        B.box(mesh,G,0,.55,0,2.6,.18,.7,col('#a8784a'));B.box(mesh,G,0,.9,-.3,2.6,.6,.12,col('#a8784a'));for(const sx of[-1.1,1.1])B.box(mesh,G,sx,0,0,.15,.6,.6,col('#6a4a32'));}}
    break;
  case'harbor':
    scatter(22,4,(x,y,z,r)=>house(x,y,z,Math.round(r/(Math.PI/2))*Math.PI/2,1,['#f4efe6','#efe2cc','#e8eef4'][R()*3|0],['#d8643c','#3c6fd8','#2f9a8a'][R()*3|0]),{cr:3,minH:1.6});
    scatter(30,1.8,(x,y,z,r,s)=>{const F=B.frame(x,y,z,r,s);B.cyl(mesh,F,0,0,0,.25,.18,4,5,col('#8a6440'));for(let k=0;k<5;k++){const a=k/5*Math.PI*2;
      const G=B.frame(x,y+4*s,z,r+a,s);mesh.quad(G(0,0,0),G(0,.2,.4),G(0,-.9,2.4),G(0,-1.2,2.2),col('#4f9a3c'),G(0,-5,1));}},{minH:1.2});
    scatter(26,1,(x,y,z,r)=>{const F=B.frame(x,y,z,r,1);B.box(mesh,F,0,0,0,1.2,1.2,1.2,col('#a07848'));},{minH:1});
    scatter(10,1,(x,y,z,r)=>lantern(x,y,z,r,1,'#ffd27a'),{minH:1});
    {// 灯台（海に近い高台）
      let best=null;for(let t=0;t<400;t++){const x=(R()*2-1)*(H-20),z=(R()*2-1)*(H-20),h=height(x,z);if(h>1.5&&h<6&&!blocked(x,z)&&Math.max(z-28,-x-58)>-14&&freeSpot(x,z,3)){best={x,z,h};break;}}
      if(best){const F=B.frame(best.x,best.h,best.z,0,1);B.cyl(mesh,F,0,0,0,2,1.3,11,8,col('#f6f2ea'));B.cyl(mesh,F,0,3.5,0,1.86,1.8,1.4,8,col('#d84a3a'),false);B.cyl(mesh,F,0,7.5,0,1.6,1.5,1.4,8,col('#d84a3a'),false);
        B.cyl(mesh,F,0,11,0,1.1,1.1,1.6,8,col('#fff3b0',1));B.cyl(mesh,F,0,12.6,0,1.5,0,1.4,8,col('#2a2a3a'));colliders.push({x:best.x,z:best.z,r:2.2});mark(best.x,best.z,3);}}
    // 桟橋と小舟
    for(let t=0,made=0;t<500&&made<6;t++){const x=(R()*2-1)*(H-14),z=(R()*2-1)*(H-14),h=height(x,z);if(h<1.2||h>2.2)continue;
      const ang=Math.atan2(height(x-3,z)-height(x+3,z),height(x,z-3)-height(x,z+3));const dx=Math.sin(ang),dz=Math.cos(ang);if(height(x+dx*10,z+dz*10)>-1)continue;
      const F=B.frame(x,0,z,ang,1);for(let k=0;k<6;k++){B.box(mesh,F,0,.55,k*2+1,2.2,.25,1.9,col('#9a7048'));B.cyl(mesh,F,1,-2,k*2+1,.15,.15,2.7,4,col('#5a3e2a'));B.cyl(mesh,F,-1,-2,k*2+1,.15,.15,2.7,4,col('#5a3e2a'));}
      const G=B.frame(x+dx*14+dz*3,0,z+dz*14-dx*3,ang,1);B.box(mesh,G,0,-.2,0,1.6,.7,4,col('#c8784a'));B.box(mesh,G,0,.5,-1,.1,2.4,.1,col('#6a4a32'));mesh.tri(G(0,1,-1),G(0,2.9,-1),G(0,1,.6),col('#f4f0e6'));made++;}
    break;
  case'festival':
    scatter(34,2.2,(x,y,z,r,s)=>tree(x,y,z,r,s,R()<.55?'#f2a7c3':'#d8463a','#4a3226'));
    scatter(14,3.5,(x,y,z,r)=>{const F=B.frame(x,y,z,r,1);B.box(mesh,F,0,0,0,4,2.2,2.6,col('#7a4a30'));const st=B.frame(x,y+2.2,z,r,1);
      for(let k=0;k<6;k++)B.box(mesh,st,-2.1+k*.7+.35,0,0,.7,.25,3.2,col(k%2?'#f4f0e6':'#d8384a'));B.box(mesh,F,0,1.4,1.31,3.4,.5,.05,col('#ffe2a0',.9));},{cr:2.4});
    scatter(30,1,(x,y,z,r)=>lantern(x,y,z,r,1,R()<.5?'#ff7a3c':'#ffb347'));
    // 道の両側の提灯と、そのあいだに吊るした提灯の列
    alongPaths(11,(x,z,a)=>{const ox=Math.cos(a)*4.6,oz=-Math.sin(a)*4.6,pts=[];
      for(const sd of[-1,1]){const px=x+ox*sd,pz=z+oz*sd;if(blocked(px,pz))continue;const py=height(px,pz),F=B.frame(px,py,pz,a,1);
        B.cyl(mesh,F,0,0,0,.14,.12,4.2,5,col('#4a2a22'));B.cyl(mesh,F,0,3.3,0,.42,.42,.8,8,col(sd>0?'#ff6a3a':'#ffb347',1));colliders.push({x:px,z:pz,r:.4});pts.push([px,py+4.1,pz]);}
      if(pts.length===2)for(let k=1;k<6;k++){const t=k/6,sx=lerp(pts[0][0],pts[1][0],t),sz=lerp(pts[0][2],pts[1][2],t),sy=lerp(pts[0][1],pts[1][1],t)-Math.sin(t*Math.PI)*.9;
        B.ball(mesh,B.frame(sx,sy,sz,0,1),0,0,0,.26,col(k%2?'#ff4a4a':'#fff1c4',1),R,0,3,6);}});
    for(const g of gates){const ang=Math.atan2(g.nx,g.nz);for(let k=1;k<=2;k++){const px=g.ix-g.nx*(k*7-12),pz=g.iz-g.nz*(k*7-12);const F=B.frame(px,height(px,pz),pz,ang,1);
      B.cyl(mesh,F,-2.6,0,0,.32,.28,5.4,6,col('#d8263a'));B.cyl(mesh,F,2.6,0,0,.32,.28,5.4,6,col('#d8263a'));B.box(mesh,F,0,5.1,0,7.4,.5,.7,col('#1a1214'));B.box(mesh,F,0,4.2,0,6,.4,.5,col('#d8263a'));
      for(const sx of[-2.6,2.6]){const q=F(sx,0,0);colliders.push({x:q[0],z:q[2],r:.45});}}}
    {const dl=Math.hypot(cx,cz)||1,qx=cx+cx/dl*10,qz=cz+cz/dl*10,F=B.frame(qx,height(qx,qz),qz,R()*6,1);// 五重塔（ボスの場所の奥）
      for(let k=0;k<5;k++){const w=7-k*1.05;B.box(mesh,F,0,k*3,0,w*.7,2.2,w*.7,col('#7a2a2a'));B.cyl(mesh,F,0,k*3+2.1,0,w*.85,w*.3,.9,4,col('#2a2228'),true,Math.PI/4);}
      B.cyl(mesh,F,0,15,0,.18,.1,3.5,4,col('#d8a83a'));colliders.push({x:qx,z:qz,r:3.2});}
    break;
  case'haunted':
    scatter(60,2,(x,y,z,r,s)=>{const F=B.frame(x,y,z,r,s);B.cyl(mesh,F,0,0,0,.45,.2,4.4,5,col('#3a3230'));
      for(let k=0;k<4;k++){const a=k*1.7+r,G=B.frame(x,y+2.2*s+k*.5,z,a,s);mesh.quad(G(0,0,-.1),G(0,0,.1),G(0,1.4,1.9),G(0,1.2,2),col('#3a3230'),G(0,-3,0));}});
    scatter(30,2,(x,y,z,r,s)=>pine(x,y,z,r,s*1.15,'#23362c'));
    scatter(26,1,(x,y,z,r)=>{const F=B.frame(x,y,z,r,1);B.box(mesh,F,0,-.2,0,1.1,1.6,.35,col('#6a6e70'));B.cyl(mesh,F,0,1.4,0,.55,.55,.35,6,col('#6a6e70'),true);},{cr:.6});
    scatter(30,.8,(x,y,z,r,s)=>{const F=B.frame(x,y,z,r,s*.8);B.cyl(mesh,F,0,0,0,.15,.15,.6,4,col('#d8d0c0'));B.ball(mesh,F,0,.7,0,.45,col(R()<.5?'#4cefd0':'#b58cff',.9),R,.1,2,6);},{solid:false});
    break;
  case'starry':
    scatter(40,1.6,(x,y,z,r,s)=>B.crystal(mesh,B.frame(x,y,z,r,s),0,-.3,0,.7,3.4,col(R()<.5?'#7ad8ff':'#b49cff',.9)));
    scatter(28,2,(x,y,z,r,s)=>pine(x,y,z,r,s,'#24456a'));
    scatter(70,.8,(x,y,z,r)=>{for(let k=0;k<5;k++){const a=R()*Math.PI*2,d=R()*1.4,px=x+Math.cos(a)*d,pz=z+Math.sin(a)*d;B.crystal(mesh,B.frame(px,height(px,pz),pz,R()*6,1),0,0,0,.14,.5,col(R()<.5?'#9fe0ff':'#e0c8ff',.9));}},{solid:false});
    scatter(5,5,(x,y,z,r)=>{const F=B.frame(x,y,z,r,1);B.cyl(mesh,F,0,0,0,3.6,3.6,3,10,col('#d8dce8'));B.ball(mesh,F,0,3,0,3.6,col('#c8cee0'),R,0,4,10);
      B.box(mesh,F,0,4,0,.8,3.4,.8,col('#1a2040'));B.box(mesh,F,0,0,3.61,1.2,2,.05,col('#ffe8a0',.8));},{cr:3.6});
    scatter(6,4,(x,y,z,r)=>{for(let k=0;k<7;k++){const a=k/7*Math.PI*2,F=B.frame(x+Math.cos(a)*5,y,z+Math.sin(a)*5,a,1);B.box(mesh,F,0,-.3,0,1,3.6+(k%2),.7,col('#6a6e88'));}},{cr:1,solid:false});
    break;
  case'snow':
    scatter(70,2,(x,y,z,r,s)=>pine(x,y,z,r,s,'#2f5a4a','#f2f6fa'),{minH:-2.2});
    scatter(26,1.4,(x,y,z,r,s)=>B.crystal(mesh,B.frame(x,y,z,r,s),0,-.3,0,.6,2.8,col('#a8e0ff',.85)));
    scatter(20,1.2,(x,y,z,r,s)=>rock(x,y,z,r,s,'#7c8898','#f4f8fc'));
    scatter(6,1,(x,y,z,r)=>{const F=B.frame(x,y,z,r,1);B.ball(mesh,F,0,.8,0,.9,col('#ffffff'),R,.05);B.ball(mesh,F,0,2,0,.6,col('#ffffff'),R,.05);B.cyl(mesh,F,0,2.1,.55,.1,0,.5,4,col('#ff8a3c'));});
    {let best=null;for(let t=0;t<300;t++){const x=(R()*2-1)*(H-30),z=(R()*2-1)*(H-30);if(freeSpot(x,z,6)){best={x,z,h:height(x,z)};break;}}
      if(best){const F=B.frame(best.x,best.h,best.z,R()*6,1);B.box(mesh,F,0,-.5,0,6,5,9,col('#eef0f4'));B.gable(mesh,F,0,4.5,0,6.8,9.6,3,col('#5a6a8a'));
        B.box(mesh,F,0,-.5,-5,2.4,10,2.4,col('#eef0f4'));B.cyl(mesh,F,0,9.5,-5,1.7,0,4,4,col('#5a6a8a'),true,Math.PI/4);B.box(mesh,F,0,5,-6.21,1,1.4,.05,col('#ffe8a0',.8));
        B.box(mesh,F,0,0,4.51,1.6,2.6,.05,col('#6a4a32'));colliders.push({x:best.x,z:best.z,r:4.4});mark(best.x,best.z,6);}}
    break;
  case'cyber':
    scatter(46,3,(x,y,z,r,s)=>{const F=B.frame(x,y,z,Math.round(r/(Math.PI/2))*Math.PI/2,1),hh=6+R()*16,w=2.5+R()*2.5;B.box(mesh,F,0,-.5,0,w,hh,w,col('#141626'));
      const neon=R()<.5?'#2ae8ff':'#ff3ccb';for(let k=1;k<hh/2.2;k++)B.box(mesh,F,0,k*2.2,0,w+.06,.18,w+.06,col(neon,.95));B.box(mesh,F,0,hh-.5,0,w*.4,1.6,w*.4,col(neon,1));},{cr:2.2});
    scatter(30,1.2,(x,y,z,r)=>{const F=B.frame(x,y,z,r,1);B.box(mesh,F,0,0,0,1.2,2.4,.9,col('#20243a'));for(let k=0;k<4;k++)B.box(mesh,F,0,.4+k*.5,.46,.9,.12,.02,col(k%2?'#5aff9a':'#2ae8ff',1));});
    scatter(16,1,(x,y,z,r)=>{const F=B.frame(x,y,z,r,1);B.cyl(mesh,F,0,0,0,.5,.5,.3,8,col('#30344a'));B.cyl(mesh,F,0,.3,0,.35,.35,4,8,col('#7af0ff',2),false);},{cr:.6});
    break;
  case'void':
    scatter(46,1.6,(x,y,z,r,s)=>{const F=B.frame(x,y,z,r,s);B.cyl(mesh,F,0,-.5,0,1,0,5+R()*4,5,col('#2e2228'));},{minH:-3});
    scatter(30,1.4,(x,y,z,r,s)=>B.crystal(mesh,B.frame(x,y,z,r,s),0,-.3,0,.7,3.4,col('#ff2a48',.95)),{minH:-3});
    scatter(18,1.6,(x,y,z,r,s)=>{const F=B.frame(x,y,z,r,s);B.cyl(mesh,F,0,0,0,.9,.9,2+R()*5,7,col('#4a3a40'));},{minH:-3});
    for(let k=0;k<26;k++){const x=(R()*2-1)*(H-10),z=(R()*2-1)*(H-10),y=8+R()*22,F=B.frame(x,y,z,R()*6,1+R()*2);B.ball(mesh,F,0,0,0,2,col('#2e2226'),R,.35,3,6);B.cyl(mesh,F,0,-1.5,0,1.4,0,-2.6,5,col('#2a1d22'));floaters.push({x,y,z});}
    break;
  }
  // 門（アーチと光の幕）
  for(const g of gates){
    const ang=Math.atan2(g.nx,g.nz),gh=height(g.x,g.z),F=K.frame(g.x,gh,g.z,ang,1),tc=K.THEMES[g.to.theme];
    const stone=def.theme==='cyber'?'#2a2e46':def.theme==='void'?'#3a2a30':'#8a8478';
    K.box(mesh,F,-3.8,-.5,0,1.2,7.5,1.2,col(stone));K.box(mesh,F,3.8,-.5,0,1.2,7.5,1.2,col(stone));K.box(mesh,F,0,6.6,0,9.6,1.3,1.6,col(stone));
    const glow=hex(tc.sky[1]);const pc=[glow[0]*.7+.3,glow[1]*.7+.3,glow[2]*.7+.3,2];
    mesh.quad(F(-3.2,0,0),F(3.2,0,0),F(3.2,6.6,0),F(-3.2,6.6,0),pc,F(0,3,-5));
    colliders.push({x:F(-3.8,0,0)[0],z:F(-3.8,0,0)[2],r:.9},{x:F(3.8,0,0)[0],z:F(3.8,0,0)[2],r:.9});
  }
  // 水面
  let water=null;
  if(waterY!=null){const w=new K.Mesh(),wc=hex(T.water.col),n=40,st=K.MAP/n;
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){const x0=-H+i*st,z0=-H+j*st;w.quad([x0,0,z0],[x0+st,0,z0],[x0+st,0,z0+st],[x0,0,z0+st],[wc[0],wc[1],wc[2],0],[0,-99,0]);}
    water=new Float32Array(w.v);}
  // 当たり判定の空間ハッシュ
  const cgrid=new Map();for(const c of colliders){const k=`${Math.floor(c.x/8)},${Math.floor(c.z/8)}`;(cgrid.get(k)||cgrid.set(k,[]).get(k)).push(c);}
  function nearColliders(x,z){const out=[],i=Math.floor(x/8),j=Math.floor(z/8);for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){const l=cgrid.get(`${i+a},${j+b}`);if(l)out.push(...l);}return out;}
  // ミニマップの画像
  const mini=typeof document==='undefined'?null:K.canvas(128,128);
  if(mini){const mx=mini.getContext('2d'),img=mx.createImageData(128,128);
  for(let py=0;py<128;py++)for(let px=0;px<128;px++){const x=-H+(px+.5)/128*K.MAP,z=-H+(py+.5)/128*K.MAP,h=height(x,z),i=Math.floor((x+H)/CELL),j=Math.floor((z+H)/CELL);
    let [c]=ground(h,0,.5,x,z,i,j,smooth(4.2,2,pathInfo(x,z).d));if(waterY!=null&&h<waterY)c=mixc(hex(T.water.col),[0,0,0],clamp(-h/14,0,.5));
    const sh=clamp(1+(h-height(x-2,z-2))*.12,.7,1.3);const o=(py*128+px)*4;img.data[o]=clamp(c[0]*sh*255,0,255);img.data[o+1]=clamp(c[1]*sh*255,0,255);img.data[o+2]=clamp(c[2]*sh*255,0,255);img.data[o+3]=255;}
  mx.putImageData(img,0,0);
  for(const c of colliders){mx.fillStyle='rgba(0,0,0,.28)';mx.fillRect((c.x+H)/K.MAP*128-1,(c.z+H)/K.MAP*128-1,2,2);}}
  // 出入りの位置：門から少し内側。最初は中央の広場
  const spawn={x:0,z:6};
  return {def,theme:T,gates,core,dangerAt,height,blocked,nearColliders,colliders,mesh:new Float32Array(mesh.v),water,mini,spawn,floaters,flats,seed,
    levelAt(x,z,tier){const t=K.TIERS[tier]||K.TIERS.normal,d=dangerAt(x,z);return clamp(lerp(def.min,def.max,d)+t.lv,1,14);}};
}

/* ================= 戦記本体（画面・入力・ゲーム進行） ================= */
function createSenki(host){
  const K=SenkiCore,{clamp,lerp,hex,M4}=K;
  const root=host.root,SAVE_KEY='kt.senki';
  const save=Object.assign({map:null,x:null,z:null,yaw:0,kills:0,boss:{},visited:[]},(()=>{try{return JSON.parse(localStorage.getItem(SAVE_KEY))||{};}catch{return{};}})());
  const writeSave=()=>{try{localStorage.setItem(SAVE_KEY,JSON.stringify(save));}catch{}};
  let maps=null,songs={},world=null,visible=false,raf=0,last=0,time=0,gl=null,progs=null,bufs={},tex={},state='roam',encounter=null,fade=null;
  let loadErr=null,loading=null;
  const player={x:0,z:0,y:0,face:1,moving:false,invuln:0,bob:0};
  const cam={yaw:save.yaw||0,pitch:.42,dist:13,x:0,y:0,z:0};
  const keys=new Set();let enemies=[],remote=new Map(),particles=null,banner=null,entryPoint=null,recent=[];

  /* --- 画面 --- */
  const E=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;};
  const wrap=E('div','sk-wrap'),cv=E('canvas','sk-gl'),ui=E('canvas','sk-ui'),hud=E('div','sk-hud'),mapName=E('div','sk-map'),danger=E('div','sk-danger'),
    online=E('div','sk-online'),miniBox=E('div','sk-mini'),miniCv=E('canvas','sk-mini-cv'),miniInfo=E('div','sk-mini-info'),help=E('div','sk-help'),
    bannerEl=E('div','sk-banner'),encEl=E('div','sk-enc'),fadeEl=E('div','sk-fade'),msgEl=E('div','sk-msg'),kills=E('div','sk-kills'),dash=E('div','sk-dash','ダッシュ ON');
  miniCv.width=miniCv.height=360;
  const HELP='WASD・矢印キー：移動　Ctrl：ダッシュ ON/OFF　Shift：マウス固定 ON/OFF　M：全体マップ　ドラッグ：視点　ホイール：ズーム';
  help.textContent=HELP;
  hud.append(mapName,danger,kills,online,dash);dash.hidden=true;miniBox.append(miniCv,miniInfo);encEl.hidden=true;msgEl.hidden=true;
  wrap.append(cv,ui,hud,miniBox,help,bannerEl,encEl,fadeEl,msgEl);wrap.tabIndex=0;root.append(wrap);
  const uictx=ui.getContext('2d'),mctx=miniCv.getContext('2d');
  miniCv.title='クリックで全体マップ（M）';

  /* --- 全体マップ（ミニマップのクリックか M キーで開く） --- */
  const worldEl=E('div','sk-world'),wPanel=E('div','sk-world-panel'),wHead=E('div','sk-world-head'),wStage=E('div','sk-world-stage'),
    wFoot=E('div','sk-world-foot'),wClose=E('button','sk-world-close','×');
  wClose.type='button';wClose.title='閉じる（M・Esc）';wClose.setAttribute('aria-label','閉じる');
  wHead.append(E('b',null,'ワールドマップ'),E('span',null,'M・Esc で閉じる'),wClose);
  wPanel.append(wHead,wStage,wFoot);worldEl.append(wPanel);worldEl.hidden=true;wrap.append(worldEl);
  let worldOpen=false;const worldInfo=new Map();
  // 他のマップの地図は開いたときに一度だけ作って覚えておく（地形の形は毎回同じ）
  function infoFor(def){
    if(world&&def.id===world.def.id)return world;
    let w=worldInfo.get(def.id);if(!w){const b=buildSenkiWorld(def,maps);w={mini:b.mini,gates:b.gates,core:b.core,theme:b.theme};worldInfo.set(def.id,w);}
    return w;}
  function star(c,x,y,r,fill,line){c.fillStyle=fill;c.strokeStyle=line;c.lineWidth=r*.28;c.beginPath();
    for(let k=0;k<5;k++){const a=-Math.PI/2+k*Math.PI*2/5,a2=a+Math.PI/5;c.lineTo(x+Math.cos(a)*r,y+Math.sin(a)*r);c.lineTo(x+Math.cos(a2)*r*.42,y+Math.sin(a2)*r*.42);}c.closePath();c.fill();c.stroke();}
  function drawThumb(cvs,def,here){
    const w=infoFor(def),c=cvs.getContext('2d'),S=cvs.width,sc=S/K.MAP,toM=(x,z)=>[(x+K.H)*sc,(z+K.H)*sc];
    c.imageSmoothingEnabled=true;c.drawImage(w.mini,0,0,S,S);
    const [bx,bz]=toM(w.core.x,w.core.z),g=c.createRadialGradient(bx,bz,0,bx,bz,S*.6);g.addColorStop(0,'rgba(255,40,60,.34)');g.addColorStop(1,'rgba(255,40,60,0)');c.fillStyle=g;c.fillRect(0,0,S,S);
    for(const gt of w.gates){const [x,z]=toM(gt.x,gt.z);c.fillStyle='#7af0ff';c.strokeStyle='#0b1830';c.lineWidth=S*.012;c.beginPath();c.arc(x,z,S*.03,0,7);c.fill();c.stroke();}
    star(c,bx,bz,S*.05,'#ffd447','#5a0a1a');
    if(here){const [px,pz]=toM(player.x,player.z),r=S*.05;c.save();c.translate(px,pz);c.fillStyle='rgba(255,255,255,.35)';c.beginPath();c.arc(0,0,r*1.9,0,7);c.fill();
      c.rotate(-cam.yaw);c.fillStyle='#fff';c.strokeStyle='#ae2039';c.lineWidth=r*.3;c.beginPath();c.moveTo(0,-r);c.lineTo(r*.68,r*.68);c.lineTo(0,r*.34);c.lineTo(-r*.68,r*.68);c.closePath();c.fill();c.stroke();c.restore();}
  }
  function buildWorldMap(){
    const xs=maps.map(m=>m.x),ys=maps.map(m=>m.y),x0=Math.min(...xs),y0=Math.min(...ys),cols=Math.max(...xs)-x0+1,rows=Math.max(...ys)-y0+1;
    const GAP=.2,availW=Math.max(200,wrap.clientWidth-64),availH=Math.max(160,wrap.clientHeight-124);
    const T=Math.floor(Math.min(260,availW/(cols+(cols-1)*GAP),availH/(rows+(rows-1)*GAP))),G=Math.round(T*GAP);
    wStage.replaceChildren();wStage.style.cssText=`width:${cols*T+(cols-1)*G}px;height:${rows*T+(rows-1)*G}px;--t:${T}px`;
    const pos=m=>[(m.x-x0)*(T+G),(m.y-y0)*(T+G)],at=(x,y)=>maps.find(m=>m.x===x&&m.y===y);
    // 隣どうしをつなぐ道（門は辺の真ん中にある）
    for(const m of maps)for(const [dx,dy] of [[1,0],[0,1]]){const n=at(m.x+dx,m.y+dy);if(!n)continue;const [l,t]=pos(m),bar=E('div','sk-world-link'+(dx?' is-h':' is-v'));
      bar.style.cssText=dx?`left:${l+T-6}px;top:${t+T/2-5}px;width:${G+12}px`:`left:${l+T/2-5}px;top:${t+T-6}px;height:${G+12}px`;wStage.append(bar);}
    const visited=new Set(save.visited||[]);let bossDone=0;
    for(const m of maps){const here=world&&m.id===world.def.id,known=here||visited.has(m.id),kills=save.boss?.[m.id]||0,info=infoFor(m),T0=K.THEMES[m.theme]||info.theme;
      if(kills)bossDone++;
      const tile=E('div','sk-world-tile'+(here?' is-here':'')+(known?'':' is-new')),[l,t]=pos(m);
      tile.style.cssText=`left:${l}px;top:${t}px;--acc:${(T0.sky||['#888','#ccc'])[1]}`;
      const cvs=E('canvas');cvs.width=cvs.height=Math.min(512,Math.round(T*(window.devicePixelRatio||1)));drawThumb(cvs,m,here);
      const cap=E('div','sk-world-cap');cap.append(E('b',null,m.name),E('span','sk-world-lv',`★${m.min}〜${m.max}`),
        E('span','sk-world-boss'+(kills?' is-done':''),kills?`★ ボス撃破 ×${kills}`:`ボス：${info.theme.boss.name}`));
      tile.append(cvs,cap);if(here)tile.append(E('div','sk-world-here','現在地'));else if(!known)tile.append(E('div','sk-world-here is-new','未踏'));
      tile.title=`${m.name}　難易度 ★${m.min}〜${m.max}\nボス：${info.theme.boss.name}${kills?`（撃破 ${kills} 回）`:''}\nテーマ曲 ${(songs[m.id]||[]).length} 曲`;
      wStage.append(tile);}
    wFoot.replaceChildren(E('span','is-me','現在地'),E('span','is-gate','ゲート'),E('span','is-boss','ボス'),E('span','is-new','未踏（暗く表示）'),
      E('b',null,`撃破数 ${save.kills||0}　ボス撃破 ${bossDone}/${maps.length} マップ`));
  }
  function openWorld(){
    if(worldOpen||!world||!maps||state!=='roam'||fade)return;
    worldOpen=true;keys.clear();unlock();buildWorldMap();worldEl.hidden=false;help.hidden=true;wClose.focus({preventScroll:true});
  }
  function closeWorld(){if(!worldOpen)return;worldOpen=false;worldEl.hidden=true;help.hidden=false;wrap.focus({preventScroll:true});}
  miniCv.addEventListener('click',()=>{if(worldOpen)closeWorld();else openWorld();});
  wClose.addEventListener('click',closeWorld);
  worldEl.addEventListener('click',e=>{if(e.target===worldEl)closeWorld();});
  window.addEventListener('resize',()=>{if(worldOpen)buildWorldMap();});

  /* --- 通信 --- */
  const net=typeof createSenkiNet==='function'?createSenkiNet({
    onPeers(list){const now=performance.now();const seen=new Set();
      for(const s of list){seen.add(s.id);const o=remote.get(s.id);if(o){Object.assign(o,{tx:s.x,tz:s.z,n:s.n,c:s.c,b:s.b,f:s.f,mv:s.mv,at:now});}
        else remote.set(s.id,{id:s.id,x:s.x,z:s.z,tx:s.x,tz:s.z,n:s.n,c:s.c,b:s.b,f:s.f,mv:s.mv,at:now,mob:Math.abs(K.strSeed(s.id))%K.MOB_COLORS.length});}
      for(const id of remote.keys())if(!seen.has(id))remote.delete(id);},
    onStatus(s){online.dataset.s=s;renderOnline();}}):null;
  function renderOnline(){const s=online.dataset.s;online.textContent=s==='online'?`オンライン：このマップに ${remote.size+1} 人`:s==='connecting'?'オンライン：接続中…':s==='offline'?'オンライン：接続できません（ひとりで遊べます）':'';}

  /* --- WebGL --- */
  function initGL(){
    if(gl)return true;
    gl=cv.getContext('webgl2',{antialias:true,alpha:false});
    if(!gl){showMsg('このブラウザは WebGL2 に対応していないため、戦記を表示できません。');return false;}
    const mk=(vs,fs)=>{const p=gl.createProgram();for(const [t,src] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){const s=gl.createShader(t);gl.shaderSource(s,src);gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s));gl.attachShader(p,s);}
      gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));
      const u={};const n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);for(let i=0;i<n;i++){const a=gl.getActiveUniform(p,i);u[a.name]=gl.getUniformLocation(p,a.name);}
      const at={};const m=gl.getProgramParameter(p,gl.ACTIVE_ATTRIBUTES);for(let i=0;i<m;i++){const a=gl.getActiveAttrib(p,i);at[a.name]=gl.getAttribLocation(p,a.name);}
      return{p,u,a:at};};
    const S=K.shaders;
    progs={mesh:mk(S.VS_MESH,S.FS_MESH),sky:mk(S.VS_SKY,S.FS_SKY),spr:mk(S.VS_SPR,S.FS_SPR),pt:mk(S.VS_PT,S.FS_PT)};
    bufs.sky=vao(progs.sky,new Float32Array([-1,-1,3,-1,-1,3]),[['aQ',2]]);
    bufs.quad=vao(progs.spr,new Float32Array([-.5,0,.5,0,.5,1,-.5,0,.5,1,-.5,1]),[['aQ',2]]);
    tex.shadow=texFrom(K.paintShadow(false));tex.ring=texFrom(K.paintShadow(true));
    cv.addEventListener('webglcontextlost',e=>{e.preventDefault();gl=null;});
    return true;
  }
  function vao(prog,data,layout,dynamic){
    const v=gl.createVertexArray(),b=gl.createBuffer();gl.bindVertexArray(v);gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,data,dynamic?gl.DYNAMIC_DRAW:gl.STATIC_DRAW);
    const stride=layout.reduce((s,[,n])=>s+n,0)*4;let off=0;
    for(const [name,n] of layout){const loc=prog.a[name];if(loc!=null&&loc>=0){gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,n,gl.FLOAT,false,stride,off);}off+=n*4;}
    gl.bindVertexArray(null);return{v,b,count:data.length/(stride/4)};
  }
  function texFrom(img){const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
    gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);return t;}
  // キャラクター画像（読み込み中は null）
  const charTex=new Map();
  function charTexture(file){
    if(!file)return null;let e=charTex.get(file);
    if(!e){e={t:null,ar:1};charTex.set(file,e);const im=new Image();im.onload=()=>{if(!gl)return;
      // 余白を詰めて正方形の中央下に置く（板として立たせやすいように）
      // 透明な余白を切り詰める
      let sx=0,sy=0,sw=im.width,sh=im.height;
      try{const t=K.canvas(im.width,im.height),tx=t.getContext('2d');tx.drawImage(im,0,0);const d=tx.getImageData(0,0,im.width,im.height).data;
        let x0=im.width,y0=im.height,x1=-1,y1=-1;for(let y=0;y<im.height;y+=2)for(let xx=0;xx<im.width;xx+=2)if(d[(y*im.width+xx)*4+3]>40){if(xx<x0)x0=xx;if(xx>x1)x1=xx;if(y<y0)y0=y;if(y>y1)y1=y;}
        if(x1>x0&&y1>y0){sx=x0;sy=y0;sw=x1-x0+2;sh=y1-y0+2;}}catch{}
      const c=K.canvas(256,256),x=c.getContext('2d'),s=Math.min(256/sw,256/sh);x.drawImage(im,sx,sy,sw,sh,(256-sw*s)/2,256-sh*s,sw*s,sh*s);
      e.t=texFrom(c);e.ar=1;};im.src='content/characters/'+encodeURIComponent(file);}
    return e.t;}
  const mobTex=[];const mobTexture=k=>mobTex[k]||(mobTex[k]=texFrom(K.paintMob(k)));
  const enemyTex=new Map();
  function enemyTexture(sp,boss){const k=sp.name+(boss?':b':'');let t=enemyTex.get(k);if(!t){t=texFrom(K.paintEnemy(sp,boss));enemyTex.set(k,t);}return t;}

  /* --- データ --- */
  async function loadData(){
    if(maps)return;
    if(loading)return loading;
    loading=(async()=>{
      const get=async(p)=>{const r=await fetch(p,{cache:'no-cache'});if(!r.ok)throw new Error(p);return r.text();};
      try{maps=K.parseMaps(await get('content/csv/senki_maps.csv'));}catch{maps=[];}
      if(!maps.length){loadErr='戦記のマップ定義（content/csv/senki_maps.csv）を読み込めませんでした。';maps=null;loading=null;return;}
      try{songs=K.parseSongs(await get('content/csv/senki_songs.csv'));}catch{songs={};}
    })();
    return loading;
  }
  function mapById(id){return maps.find(m=>m.id===id)||maps.find(m=>m.x===0&&m.y===0)||maps[0];}

  /* --- マップに入る --- */
  function enterMap(def,at){
    world=buildSenkiWorld(def,maps);
    if(gl){
      for(const k of['mesh','water']){if(bufs[k]){gl.deleteBuffer(bufs[k].b);gl.deleteVertexArray(bufs[k].v);bufs[k]=null;}}
      bufs.mesh=vao(progs.mesh,world.mesh,[['aP',3],['aN',3],['aC',4]]);
      if(world.water)bufs.water=vao(progs.mesh,world.water,[['aP',3],['aN',3],['aC',4]]);
    }
    const p=at&&!world.blocked(at.x,at.z)?at:world.spawn;
    player.x=p.x;player.z=p.z;player.y=world.height(p.x,p.z);player.invuln=2.5;
    if(at?.yaw!=null)cam.yaw=at.yaw;
    entryPoint={x:p.x,z:p.z,yaw:cam.yaw};
    save.map=def.id;save.x=p.x;save.z=p.z;if(!(save.visited||(save.visited=[])).includes(def.id))save.visited.push(def.id);writeSave();
    spawnEnemies();initParticles();remote.clear();
    mapName.textContent=def.name;
    miniInfo.replaceChildren(E('b',null,def.name),E('span',null,`難易度 ★${def.min}〜${def.max}`));
    showBanner(def.name,`難易度 ★${def.min}〜${def.max}`);
    net?.join(def.id);
  }
  function travel(g){
    if(fade)return;
    fade={t:0,mid:()=>{
      const dest=g.to,opp={N:'S',S:'N',W:'E',E:'W'}[g.dir];
      const tmp=buildSenkiWorldGatesOnly(dest);const og=tmp.find(x=>x.dir===opp);
      const at=og?{x:og.ix,z:og.iz,yaw:Math.atan2(-og.nx,-og.nz)}:null;
      enterMap(dest,at);}};
  }
  // 行き先の門の位置だけを知りたいとき（地形は作らない）
  function buildSenkiWorldGatesOnly(def){const H=K.H,out=[];
    for(const d of[{k:'N',dx:0,dy:-1,x:0,z:-1},{k:'S',dx:0,dy:1,x:0,z:1},{k:'W',dx:-1,dy:0,x:-1,z:0},{k:'E',dx:1,dy:0,x:1,z:0}]){
      const to=maps.find(m=>m.x===def.x+d.dx&&m.y===def.y+d.dy);if(to)out.push({dir:d.k,ix:d.x*(H-17),iz:d.z*(H-17),nx:-d.x,nz:-d.z});}
    return out;}

  /* --- 敵 --- */
  function newEnemy(tier,x,z){
    const T=world.theme,sp=tier==='boss'?T.boss:T.enemies[Math.random()*T.enemies.length|0],t=K.TIERS[tier];
    const lv=world.levelAt(x,z,tier)+(tier==='boss'?Math.max(0,world.def.max-world.levelAt(x,z,'normal')):0);
    return{tier,sp,x,z,hx:x,hz:z,tx:x,tz:z,y:0,lv:clamp(lv,1,14),wait:Math.random()*3,stun:0,face:1,chase:false,phase:Math.random()*6,
      hover:['ghost','wisp','drone'].includes(sp.shape),size:t.size*(tier==='boss'?1:.92+Math.random()*.16),dead:false};
  }
  function spawnOne(){
    for(let t=0;t<200;t++){const x=(Math.random()*2-1)*(K.H-14),z=(Math.random()*2-1)*(K.H-14);
      if(world.blocked(x,z))continue;if(Math.hypot(x-player.x,z-player.z)<34)continue;
      if(world.gates.some(g=>Math.hypot(x-g.ix,z-g.iz)<26)||Math.hypot(x-world.spawn.x,z-world.spawn.z)<22)continue;
      const d=world.dangerAt(x,z),r=Math.random(),tier=r<.5-.35*d?'weak':r<.9-.4*d?'normal':'strong';
      return newEnemy(tier,x,z);}
    return null;}
  function spawnEnemies(){
    enemies=[];for(let i=0;i<30;i++){const e=spawnOne();if(e)enemies.push(e);}
    const c=world.core;enemies.push(newEnemy('boss',c.x,c.z));
  }

  /* --- 粒子（花びら・雪・火の粉など） --- */
  const PCOUNT=280;
  function initParticles(){
    const kind=world.theme.parts,arr=new Float32Array(PCOUNT*7),meta=[];
    const cols={petal:['#ffc4e0','#ffffff','#ffe6a0'],sparkle:['#ffe2a0','#fff4d8'],ember:['#ff6a3a','#ffb347','#ff3a4a'],wisp:['#5ef0d0','#a8ffe8','#b58cff'],
      stardust:['#bcd8ff','#ffffff','#d8c4ff'],snow:['#ffffff','#eef6ff'],data:['#2ae8ff','#ff3ccb','#5aff9a']}[kind];
    for(let i=0;i<PCOUNT;i++){meta.push({x:(Math.random()*2-1)*45,y:Math.random()*22,z:(Math.random()*2-1)*45,s:Math.random(),c:hex(cols[i%cols.length])});}
    if(gl){if(bufs.pt){gl.deleteBuffer(bufs.pt.b);gl.deleteVertexArray(bufs.pt.v);}bufs.pt=vao(progs.pt,arr,[['aP',3],['aS',1],['aK',3]],true);}
    particles={kind,arr,meta,add:kind!=='petal'&&kind!=='snow'};
  }
  function stepParticles(dt){
    if(!particles)return;const {kind,arr,meta}=particles;
    for(let i=0;i<meta.length;i++){const m=meta[i];
      switch(kind){case'petal':m.y-=dt*1.1;m.x+=Math.sin(time*1.3+m.s*9)*dt*1.4+dt*.8;m.z+=Math.cos(time+m.s*7)*dt*.6;break;
        case'snow':m.y-=dt*2.2;m.x+=Math.sin(time+m.s*9)*dt*.5;break;
        case'ember':m.y+=dt*(1.2+m.s);m.x+=Math.sin(time*2+m.s*9)*dt*.5;break;
        case'data':m.y+=dt*(2+m.s*2);break;
        default:m.y+=Math.sin(time*.8+m.s*20)*dt*.4;m.x+=Math.cos(time*.5+m.s*11)*dt*.4;}
      const px=m.x+player.x,pz=m.z+player.z;
      if(m.y<0||m.y>24){m.y=m.y<0?22:0;m.x=(Math.random()*2-1)*45;m.z=(Math.random()*2-1)*45;}
      if(Math.abs(m.x)>45)m.x=-Math.sign(m.x)*44;if(Math.abs(m.z)>45)m.z=-Math.sign(m.z)*44;
      const base=world.height(px,pz),tw=kind==='wisp'||kind==='stardust'||kind==='sparkle'?.5+.5*Math.sin(time*3+m.s*40):1;
      const o=i*7;arr[o]=px;arr[o+1]=base+m.y*(kind==='wisp'?.25:1)+.3;arr[o+2]=pz;
      arr[o+3]=(kind==='snow'?7:kind==='petal'?6:kind==='data'?5:6)*(.6+m.s*.8);arr[o+4]=m.c[0]*tw;arr[o+5]=m.c[1]*tw;arr[o+6]=m.c[2]*tw;}
  }

  /* --- 入力 --- */
  const active=()=>visible&&!host.inBattle()&&!document.querySelector('dialog[open]')&&!document.hidden;
  const MOVE={KeyW:'f',ArrowUp:'f',KeyS:'b',ArrowDown:'b',KeyA:'l',ArrowLeft:'l',KeyD:'r',ArrowRight:'r'};
  const RUN=['ControlLeft','ControlRight'];
  let running=false;
  function setDash(on){running=on;dash.hidden=!on;}
  window.addEventListener('keydown',e=>{
    if(!active())return;const ae=document.activeElement;if(ae&&(/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)||ae.isContentEditable))return;
    // Ctrl はダッシュに使うので、Ctrl+移動キーはそのまま受け取る（Cmd・Alt との組み合わせはブラウザに任せる）
    if(e.metaKey||e.altKey)return;
    if(e.ctrlKey&&!MOVE[e.code]&&!RUN.includes(e.code)&&e.code!=='KeyQ'&&e.code!=='KeyE')return;
    if(state==='encounter'&&(e.key==='Enter'||e.code==='Space')){e.preventDefault();if(!e.repeat)beginBattle();return;}
    if(e.code==='KeyM'&&!e.ctrlKey){e.preventDefault();if(!e.repeat){if(worldOpen)closeWorld();else openWorld();}return;}
    // 全体マップを開いている間は Esc で閉じるだけで、移動はしない
    if(worldOpen){if(e.code==='Escape'){e.preventDefault();closeWorld();}return;}
    if(e.code==='ShiftLeft'||e.code==='ShiftRight'){e.preventDefault();if(!e.repeat&&state==='roam')toggleLock();return;}
    // Ctrl はダッシュの切り替え（押すたびに ON/OFF）
    if(RUN.includes(e.code)){e.preventDefault();if(!e.repeat)setDash(!running);return;}
    if(MOVE[e.code]||e.code==='KeyQ'||e.code==='KeyE'){e.preventDefault();keys.add(e.code);}
  });
  window.addEventListener('keyup',e=>keys.delete(e.code));
  window.addEventListener('blur',()=>keys.clear());
  // マウス固定（ポインターロック）：固定中はマウスを動かすだけで視点が回る
  let locked=false;
  function toggleLock(){if(document.pointerLockElement===cv)document.exitPointerLock();else{try{const r=cv.requestPointerLock();r?.catch?.(()=>{});}catch{}}}
  function unlock(){if(document.pointerLockElement===cv)document.exitPointerLock();}
  document.addEventListener('pointerlockchange',()=>{locked=document.pointerLockElement===cv;wrap.classList.toggle('is-locked',locked);
    help.textContent=locked?'マウス固定中：マウスで視点　Shift・Esc で解除　WASD：移動　Ctrl：ダッシュ ON/OFF':HELP;});
  document.addEventListener('pointerlockerror',()=>{if(!visible)return;help.textContent='マウス固定を使えませんでした（このブラウザでは許可されていないか、解除した直後です）';clearTimeout(help._t);help._t=setTimeout(()=>{if(!locked)help.textContent=HELP;},3500);});
  document.addEventListener('mousemove',e=>{if(!locked)return;cam.yaw-=e.movementX*.0032;cam.pitch=clamp(cam.pitch+e.movementY*.0026,.08,1.15);});
  let drag=null;
  cv.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY,id:e.pointerId};cv.setPointerCapture(e.pointerId);wrap.focus({preventScroll:true});});
  cv.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId)return;cam.yaw-=(e.clientX-drag.x)*.006;cam.pitch=clamp(cam.pitch+(e.clientY-drag.y)*.004,.08,1.15);drag.x=e.clientX;drag.y=e.clientY;});
  const endDrag=e=>{if(drag&&drag.id===e.pointerId)drag=null;};
  cv.addEventListener('pointerup',endDrag);cv.addEventListener('pointercancel',endDrag);
  cv.addEventListener('contextmenu',e=>e.preventDefault());
  cv.addEventListener('wheel',e=>{e.preventDefault();cam.dist=clamp(cam.dist*(e.deltaY>0?1.1:1/1.1),6,28);},{passive:false});

  /* --- 進行 --- */
  function moveEntity(o,dx,dz,r){
    let nx=o.x+dx,nz=o.z+dz;
    if(world.blocked(nx,nz)){if(!world.blocked(nx,o.z))nz=o.z;else if(!world.blocked(o.x,nz))nx=o.x;else return false;}
    for(const c of world.nearColliders(nx,nz)){const ddx=nx-c.x,ddz=nz-c.z,d=Math.hypot(ddx,ddz),m=c.r+r;if(d<m&&d>1e-4){nx=c.x+ddx/d*m;nz=c.z+ddz/d*m;}}
    if(world.blocked(nx,nz))return false;o.x=nx;o.z=nz;return true;
  }
  function update(dt){
    // プレイヤー
    const f=(keys.has('KeyW')||keys.has('ArrowUp'))-(keys.has('KeyS')||keys.has('ArrowDown')),s=(keys.has('KeyD')||keys.has('ArrowRight'))-(keys.has('KeyA')||keys.has('ArrowLeft'));
    if(keys.has('KeyQ'))cam.yaw+=dt*1.8;if(keys.has('KeyE'))cam.yaw-=dt*1.8;
    player.moving=false;
    if(state==='roam'&&(f||s)){
      const sy=Math.sin(cam.yaw),cy=Math.cos(cam.yaw),run=running;
      let mx=-sy*f+cy*s,mz=-cy*f-sy*s;const l=Math.hypot(mx,mz);mx/=l;mz/=l;const sp=(run?10:6)*dt;
      if(moveEntity(player,mx*sp,mz*sp,.6))player.moving=true;if(s)player.face=s>0?1:-1;
    }
    player.y=lerp(player.y,world.height(player.x,player.z),Math.min(1,dt*14));
    player.bob+=dt*(player.moving?10:0);player.invuln=Math.max(0,player.invuln-dt);
    // 門
    if(state==='roam')for(const g of world.gates)if(Math.hypot(player.x-g.x,player.z-g.z)<4.2){travel(g);break;}
    // 敵
    for(const e of enemies){
      if(e.dead){e.respawn-=dt;if(e.respawn<=0){const n=e.tier==='boss'?newEnemy('boss',world.core.x,world.core.z):spawnOne();if(n)Object.assign(e,n);}continue;}
      e.phase+=dt;e.stun=Math.max(0,e.stun-dt);
      const t=K.TIERS[e.tier],dp=Math.hypot(player.x-e.x,player.z-e.z),home=Math.hypot(e.x-e.hx,e.z-e.hz),leash=e.tier==='boss'?18:34;
      e.chase=state==='roam'&&t.aggro>0&&e.stun<=0&&player.invuln<=0&&dp<t.aggro&&home<leash;
      let tx,tz,sp;
      if(e.chase){tx=player.x;tz=player.z;sp=t.speed;}
      else{e.wait-=dt;if(e.wait<=0||Math.hypot(e.tx-e.x,e.tz-e.z)<.6){const a=Math.random()*Math.PI*2,r=Math.random()*(e.tier==='boss'?8:14);e.tx=e.hx+Math.cos(a)*r;e.tz=e.hz+Math.sin(a)*r;e.wait=3+Math.random()*4;}
        tx=e.tx;tz=e.tz;sp=home>leash?t.speed:1.6;}
      if(state==='roam'&&e.stun<=0){const dx=tx-e.x,dz=tz-e.z,d=Math.hypot(dx,dz);
        if(d>.3){const st=Math.min(d,sp*dt);if(!moveEntity(e,dx/d*st,dz/d*st,.5*e.size/2))e.wait=0;
          const right=dx*Math.cos(cam.yaw)-dz*Math.sin(cam.yaw);if(Math.abs(right)>.05)e.face=right>0?1:-1;}}
      e.y=world.height(e.x,e.z);
      // 接触
      if(state==='roam'&&!fade&&player.invuln<=0&&e.stun<=0&&dp<.6+e.size*.38)startEncounter(e);
    }
    // 他のプレイヤー（受け取った位置へなめらかに寄せる）
    for(const o of remote.values()){o.x=lerp(o.x,o.tx,Math.min(1,dt*8));o.z=lerp(o.z,o.tz,Math.min(1,dt*8));if(Math.hypot(o.tx-o.x,o.tz-o.z)>12){o.x=o.tx;o.z=o.tz;}}
    stepParticles(dt);
    // 位置を保存・送信
    save.x=player.x;save.z=player.z;save.yaw=cam.yaw;
    const ch=host.character();
    net?.update({n:ch?.name||'旅人',c:ch?.image||null,x:+player.x.toFixed(2),z:+player.z.toFixed(2),r:+cam.yaw.toFixed(2),mv:player.moving,b:state!=='roam',f:player.face,k:save.kills||0});
  }

  /* --- 戦闘 --- */
  function pickChart(e){
    const list=host.charts();if(!list.length)return null;
    const assigned=songs[world.def.id]||[];
    const theme=c=>assigned.some(a=>a.title===c.set.title.normalize('NFC')&&(!a.course||a.course===c.course));
    const target=e.lv,boss=e.tier==='boss';
    let pool=list.filter(c=>Math.abs(c.level-target)<=1.6);
    if(pool.length<4)pool=list.filter(c=>Math.abs(c.level-target)<=3);
    if(!pool.length){const best=Math.min(...list.map(c=>Math.abs(c.level-target)));pool=list.filter(c=>Math.abs(c.level-target)<=best+.01);}
    const w=pool.map(c=>Math.exp(-((c.level-target)**2)/(2*.8*.8))*(theme(c)?(boss?12:5):1)*(recent.includes(c.uid)?.15:1));
    let r=Math.random()*w.reduce((a,b)=>a+b,0);for(let i=0;i<pool.length;i++){r-=w[i];if(r<=0)return pool[i];}
    return pool[pool.length-1];
  }
  function clearFor(chart,tier){const t=K.TIERS[tier];if(t.clear==null)return null;return clamp(host.clearBase(chart)+t.clear,3000,9500);}
  function startEncounter(e){
    if(!host.ready()){toastOnce('曲の読み込みが終わるまで、戦闘は始まりません');e.stun=4;player.invuln=2;return;}
    const chart=pickChart(e);if(!chart){toastOnce('この難易度で遊べる譜面が見つかりませんでした');e.stun=4;player.invuln=2;return;}
    state='encounter';keys.clear();unlock();
    const clear=clearFor(chart,e.tier),t=K.TIERS[e.tier],C=host.courseOf(chart);
    encounter={e,chart,clear,until:performance.now()+3200};
    const card=E('div','sk-enc-card'+(e.tier==='boss'?' is-boss':''));
    card.append(E('div','sk-enc-eye',e.tier==='boss'?'BOSS ENCOUNTER':'ENCOUNTER'),
      E('div','sk-enc-name',(t.label&&e.tier!=='boss'?`［${t.label}］`:'')+e.sp.name),
      (()=>{const r=E('div','sk-enc-song');const chip=E('span','sk-enc-chip',`${C.jp} ${host.levelText(chart)}`);chip.style.setProperty('--cc',C.color);r.append(chip,E('b',null,chart.set.title));return r;})(),
      E('div','sk-enc-rule',clear==null?'ハードゲージ：ライフ100から始まり、可で2、不可で20減ります。ライフを残して完走すれば撃破。':`撃破条件：魂ゲージ ${clear/100}% 以上で完走`),
      E('div','sk-enc-xp',`撃破するとキャラ経験値 ${t.xp}倍`),
      E('div','sk-enc-go','Enter・Space ですぐに開始'));
    const go=E('button','btn primary','演奏開始');go.type='button';go.onclick=beginBattle;card.append(go);
    encEl.replaceChildren(card);encEl.hidden=false;
  }
  let toastAt=0;function toastOnce(m){if(performance.now()-toastAt<4000)return;toastAt=performance.now();host.toast(m);}
  function beginBattle(){
    if(state!=='encounter'||!encounter)return;
    const {e,chart,clear}=encounter;encEl.hidden=true;state='battle';
    recent=[chart.uid,...recent.filter(u=>u!==chart.uid)].slice(0,6);
    const t=K.TIERS[e.tier];
    host.startBattle({chart,clear,boss:e.tier==='boss',xpMul:t.xp,enemy:e.sp.name,mapName:world.def.name});
  }
  function afterBattle({win}){
    if(!encounter){state='roam';return;}
    const {e}=encounter;encounter=null;state='roam';
    if(win){e.dead=true;e.respawn=e.tier==='boss'?300:70;save.kills=(save.kills||0)+1;if(e.tier==='boss')save.boss[world.def.id]=(save.boss[world.def.id]||0)+1;writeSave();
      player.invuln=2;showBanner('撃破！',`${e.sp.name} をたおした`);burst(e);}
    else{
      e.stun=5;e.x=e.hx;e.z=e.hz;
      fade={t:0,mid:()=>{const p=entryPoint||world.spawn;player.x=p.x;player.z=p.z;player.y=world.height(p.x,p.z);if(p.yaw!=null)cam.yaw=p.yaw;player.invuln=5;
        for(const o of enemies)if(!o.dead&&Math.hypot(o.x-p.x,o.z-p.z)<20){o.x=o.hx;o.z=o.hz;o.stun=3;}
        showBanner('敗北……','マップの入口に戻されました');}};
    }
    renderKills();
  }
  const bursts=[];function burst(e){bursts.push({x:e.x,z:e.z,y:e.y,t:0,c:e.sp.col});}

  /* --- バナー・メッセージ --- */
  function showBanner(a,b){bannerEl.replaceChildren(E('b',null,a),E('span',null,b||''));bannerEl.classList.remove('is-on');void bannerEl.offsetWidth;bannerEl.classList.add('is-on');}
  function showMsg(t){msgEl.textContent=t;msgEl.hidden=!t;}
  function renderKills(){kills.textContent=`撃破数 ${save.kills||0}`;}

  /* --- 描画 --- */
  let VP=null,camPos=[0,0,0];
  function render(){
    const dpr=Math.min(devicePixelRatio||1,1.75),W=Math.max(1,Math.round(cv.clientWidth*dpr)),Hh=Math.max(1,Math.round(cv.clientHeight*dpr));
    if(cv.width!==W||cv.height!==Hh){cv.width=W;cv.height=Hh;}
    if(ui.width!==cv.clientWidth*dpr|0){ui.width=cv.clientWidth*dpr|0;ui.height=cv.clientHeight*dpr|0;}
    const T=world.theme;
    // カメラ
    const tx=player.x,ty=player.y+1.6,tz=player.z;
    // 自分とカメラの間に地形や木・建物があるときは、まずカメラを持ち上げて見下ろし、それでもだめなら手前に寄せる
    const camAt=(pitch)=>{const cp=Math.cos(pitch);const x=tx+Math.sin(cam.yaw)*cam.dist*cp,z=tz+Math.cos(cam.yaw)*cam.dist*cp,y=ty+Math.sin(pitch)*cam.dist;
      const steps=24;let k=1;for(let i=1;i<=steps;i++){const t=i/steps;if(t*cam.dist<1.8)continue;const sx=lerp(tx,x,t),sy=lerp(ty,y,t),sz=lerp(tz,z,t),gy=world.height(sx,sz);
        let hit=sy<gy+.3;if(!hit&&sy<gy+6.5)for(const c of world.nearColliders(sx,sz))if(c.r>=1.1&&Math.hypot(sx-c.x,sz-c.z)<c.r+.3){hit=true;break;}
        if(hit){k=(i-1)/steps;break;}}
      return{x,y,z,k};};
    let best=null;
    for(const add of[0,.2,.4,.6]){const pt=Math.min(1.3,cam.pitch+add),c=camAt(pt);if(!best||c.k>best.k+.05)best=c;if(c.k>=.75)break;}
    const kk=Math.max(2.6/cam.dist,best.k);
    let ex=lerp(tx,best.x,kk),ey=lerp(ty,best.y,kk),ez=lerp(tz,best.z,kk);
    ey=Math.max(ey,world.height(ex,ez)+1.2);
    cam.x=lerp(cam.x||ex,ex,.25);cam.y=lerp(cam.y||ey,ey,.25);cam.z=lerp(cam.z||ez,ez,.25);
    camPos=[cam.x,cam.y,cam.z];
    const P=M4.persp(.95,W/Hh,.3,420),V=M4.look(camPos,[tx,ty,tz],[0,1,0]);VP=M4.mul(P,V);
    const fog=hex(T.fog),sun=T.sun,sl=Math.hypot(...sun),sunN=sun.map(v=>v/sl);
    gl.viewport(0,0,W,Hh);gl.clearColor(fog[0],fog[1],fog[2],1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    // 空
    gl.disable(gl.DEPTH_TEST);gl.depthMask(false);
    let p=progs.sky;gl.useProgram(p.p);gl.uniformMatrix4fv(p.u.uInv,false,M4.inv(VP));gl.uniform3fv(p.u.uCam,camPos);
    gl.uniform3fv(p.u.uTop,hex(T.sky[0]));gl.uniform3fv(p.u.uHor,hex(T.sky[1]));gl.uniform3fv(p.u.uFog,fog);gl.uniform3fv(p.u.uSunDir,sunN);gl.uniform3fv(p.u.uSunCol,T.sunCol);
    gl.uniform1f(p.u.uNight,T.night);gl.uniform1f(p.u.uTime,time);gl.bindVertexArray(bufs.sky.v);gl.drawArrays(gl.TRIANGLES,0,3);
    // 地形と小物
    gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);
    p=progs.mesh;gl.useProgram(p.p);gl.uniformMatrix4fv(p.u.uVP,false,VP);gl.uniform3fv(p.u.uSun,sunN);gl.uniform3fv(p.u.uSunCol,T.sunCol);gl.uniform3fv(p.u.uAmb,T.amb);
    gl.uniform3fv(p.u.uFog,fog);gl.uniform3fv(p.u.uCam,camPos);gl.uniform2fv(p.u.uFogR,T.fogR);gl.uniform1f(p.u.uTime,time);gl.uniform1f(p.u.uWater,0);
    gl.bindVertexArray(bufs.mesh.v);gl.drawArrays(gl.TRIANGLES,0,bufs.mesh.count);
    // 影と足元の輪
    p=progs.spr;gl.useProgram(p.p);gl.uniformMatrix4fv(p.u.uVP,false,VP);gl.uniform3fv(p.u.uFog,fog);gl.uniform3fv(p.u.uCam,camPos);gl.uniform2fv(p.u.uFogR,T.fogR);
    const right=[Math.cos(cam.yaw),0,-Math.sin(cam.yaw)];gl.uniform3fv(p.u.uR,right);gl.bindVertexArray(bufs.quad.v);gl.activeTexture(gl.TEXTURE0);gl.uniform1i(p.u.uTex,0);
    const sprites=[];
    const ch=host.character(),ptex=ch?charTexture(ch.image):null;
    const blink=player.invuln>0&&Math.floor(time*10)%2===0;
    sprites.push({x:player.x,y:player.y+(player.moving?Math.abs(Math.sin(player.bob))*.18:0),z:player.z,w:2.9,h:2.9,t:ptex||mobTexture(0),flip:player.face,alpha:blink?.0:1,sh:1.3});
    for(const o of remote.values())sprites.push({x:o.x,y:world.height(o.x,o.z),z:o.z,w:2.9,h:2.9,t:charTexture(o.c)||mobTexture(o.mob),flip:o.f,sh:1.3});
    for(const e of enemies){if(e.dead)continue;const t=K.TIERS[e.tier];const hov=e.hover?.5+Math.sin(e.phase*2.2)*.25:Math.abs(Math.sin(e.phase*3))*.08;
      sprites.push({x:e.x,y:e.y+hov,z:e.z,w:e.size,h:e.size,t:enemyTexture(e.sp,e.tier==='boss'),flip:e.face,tint:e.stun>0?[.6,.6,.7]:t.tint,sh:e.size*.55,ring:e.tier==='strong'?[1,.25,.2]:e.tier==='boss'?[1,.78,.2]:null});}
    gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);gl.uniform1f(p.u.uFlat,1);gl.uniform1f(p.u.uFlip,1);
    for(const s of sprites){const gy=world.height(s.x,s.z);gl.bindTexture(gl.TEXTURE_2D,tex.shadow);gl.uniform3f(p.u.uC,s.x,gy,s.z);gl.uniform2f(p.u.uS,s.sh,s.sh*.8);gl.uniform4f(p.u.uTint,0,0,0,.38);gl.drawArrays(gl.TRIANGLES,0,6);
      if(s.ring){gl.bindTexture(gl.TEXTURE_2D,tex.ring);const k=1.5+.15*Math.sin(time*4);gl.uniform2f(p.u.uS,s.sh*k*1.6,s.sh*k*1.6);gl.uniform4f(p.u.uTint,s.ring[0],s.ring[1],s.ring[2],.75);gl.drawArrays(gl.TRIANGLES,0,6);}}
    // 水面
    if(bufs.water){const m=progs.mesh;gl.useProgram(m.p);gl.uniform1f(m.u.uWater,1);gl.depthMask(true);gl.bindVertexArray(bufs.water.v);gl.drawArrays(gl.TRIANGLES,0,bufs.water.count);gl.uniform1f(m.u.uWater,0);gl.useProgram(p.p);gl.bindVertexArray(bufs.quad.v);}
    // 板（キャラ・敵）
    gl.disable(gl.BLEND);gl.depthMask(true);gl.uniform1f(p.u.uFlat,0);
    const lit=T.lit;
    for(const s of sprites){if(!s.t||s.alpha===0)continue;gl.bindTexture(gl.TEXTURE_2D,s.t);gl.uniform3f(p.u.uC,s.x,s.y,s.z);gl.uniform2f(p.u.uS,s.w,s.h);gl.uniform1f(p.u.uFlip,s.flip<0?-1:1);
      const tn=s.tint||[1,1,1];gl.uniform4f(p.u.uTint,tn[0]*lit,tn[1]*lit,tn[2]*lit,1);gl.drawArrays(gl.TRIANGLES,0,6);}
    // 粒子
    if(particles&&bufs.pt){gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,particles.add?gl.ONE:gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);
      const q=progs.pt;gl.useProgram(q.p);gl.uniformMatrix4fv(q.u.uVP,false,VP);gl.uniform3fv(q.u.uCam,camPos);gl.uniform1f(q.u.uPx,Hh*.05);
      gl.bindBuffer(gl.ARRAY_BUFFER,bufs.pt.b);gl.bufferSubData(gl.ARRAY_BUFFER,0,particles.arr);gl.bindVertexArray(bufs.pt.v);gl.drawArrays(gl.POINTS,0,PCOUNT);}
    gl.depthMask(true);gl.disable(gl.BLEND);gl.bindVertexArray(null);
    drawLabels(dpr);drawMini();
  }
  function project(x,y,z){const m=VP,cx=m[0]*x+m[4]*y+m[8]*z+m[12],cy=m[1]*x+m[5]*y+m[9]*z+m[13],cw=m[3]*x+m[7]*y+m[11]*z+m[15];
    if(cw<=.1)return null;return[(cx/cw*.5+.5)*ui.width,(1-(cy/cw*.5+.5))*ui.height,cw];}
  function label(x,y,text,color,sub,dpr,bg='rgba(20,12,28,.62)'){
    const c=uictx;c.font=`800 ${Math.round(12.5*dpr)}px Murecho, "Hiragino Sans", sans-serif`;const w=c.measureText(text).width+(sub?c.measureText(sub).width+8*dpr:0)+14*dpr,h=20*dpr;
    c.fillStyle=bg;c.beginPath();c.roundRect(x-w/2,y-h,w,h,h/2);c.fill();c.fillStyle=color;c.textAlign='left';c.textBaseline='middle';
    let px=x-w/2+7*dpr;c.fillText(text,px,y-h/2+1);if(sub){px+=c.measureText(text).width+8*dpr;c.fillStyle='#ffd447';c.fillText(sub,px,y-h/2+1);}}
  function drawLabels(dpr){
    const c=uictx;c.clearRect(0,0,ui.width,ui.height);
    for(const e of enemies){if(e.dead)continue;const d=Math.hypot(e.x-player.x,e.z-player.z);if(d>(e.tier==='boss'?80:42))continue;
      const p=project(e.x,e.y+e.size+(e.hover?.8:.25),e.z);if(!p)continue;const t=K.TIERS[e.tier];
      label(p[0],p[1],(t.label?`${t.label} `:'')+e.sp.name,t.color,`★${Math.round(e.lv)}`,dpr,e.tier==='boss'?'rgba(90,14,30,.78)':undefined);
      if(e.chase){c.font=`900 ${Math.round(20*dpr)}px sans-serif`;c.fillStyle='#ff4a5a';c.textAlign='center';c.fillText('!',p[0],p[1]-26*dpr);}}
    for(const o of remote.values()){const p=project(o.x,world.height(o.x,o.z)+3.2,o.z);if(!p||Math.hypot(o.x-player.x,o.z-player.z)>90)continue;label(p[0],p[1],o.n,'#9fd8ff',o.b?'戦闘中':null,dpr);}
    {const ch=host.character();const p=project(player.x,player.y+3.2,player.z);if(p)label(p[0],p[1],ch?.name||'あなた','#ffffff',null,dpr,'rgba(174,32,57,.75)');}
    for(const g of world.gates){const d=Math.hypot(g.x-player.x,g.z-player.z);if(d>90)continue;const p=project(g.x,world.height(g.x,g.z)+8.6,g.z);if(!p)continue;
      label(p[0],p[1],`→ ${g.to.name}`,'#ffffff',`★${g.to.min}〜${g.to.max}`,dpr,'rgba(30,40,80,.72)');}
    for(let i=bursts.length-1;i>=0;i--){const b=bursts[i];b.t+=1/60;if(b.t>1){bursts.splice(i,1);continue;}const p=project(b.x,b.y+1.5,b.z);if(!p)continue;
      c.save();c.globalAlpha=1-b.t;c.strokeStyle=b.c;c.lineWidth=4*dpr;for(let k=0;k<10;k++){const a=k/10*Math.PI*2,r0=20*dpr*b.t*3,r1=r0+14*dpr;c.beginPath();c.moveTo(p[0]+Math.cos(a)*r0,p[1]+Math.sin(a)*r0);c.lineTo(p[0]+Math.cos(a)*r1,p[1]+Math.sin(a)*r1);c.stroke();}c.restore();}
  }
  function drawMini(){
    const c=mctx,S=miniCv.width,sc=S/K.MAP,toM=(x,z)=>[(x+K.H)*sc,(z+K.H)*sc];
    c.clearRect(0,0,S,S);c.save();c.beginPath();c.roundRect(0,0,S,S,24);c.clip();
    c.imageSmoothingEnabled=true;c.drawImage(world.mini,0,0,S,S);
    // 危険度（ボスの場所を中心に赤くにじませる）
    const [bx,bz]=toM(world.core.x,world.core.z),g=c.createRadialGradient(bx,bz,0,bx,bz,S*.6);g.addColorStop(0,'rgba(255,40,60,.32)');g.addColorStop(1,'rgba(255,40,60,0)');c.fillStyle=g;c.fillRect(0,0,S,S);
    for(const gt of world.gates){const [x,z]=toM(gt.x,gt.z);c.fillStyle='#7af0ff';c.strokeStyle='#0b1830';c.lineWidth=4;c.beginPath();c.arc(x,z,11,0,7);c.fill();c.stroke();}
    for(const e of enemies){if(e.dead)continue;const [x,z]=toM(e.x,e.z);const t=K.TIERS[e.tier];
      if(e.tier==='boss'){c.fillStyle='#ffd447';c.strokeStyle='#5a0a1a';c.lineWidth=4;c.beginPath();for(let k=0;k<5;k++){const a=-Math.PI/2+k*Math.PI*2/5,a2=a+Math.PI/5;c.lineTo(x+Math.cos(a)*15,z+Math.sin(a)*15);c.lineTo(x+Math.cos(a2)*6,z+Math.sin(a2)*6);}c.closePath();c.fill();c.stroke();}
      else{c.fillStyle=e.tier==='strong'?'#ff5a4a':e.tier==='weak'?'#9be3a4':'#ffe9a0';c.beginPath();c.arc(x,z,e.tier==='strong'?7:5,0,7);c.fill();}}
    for(const o of remote.values()){const [x,z]=toM(o.x,o.z);c.fillStyle='#4ab0ff';c.strokeStyle='#fff';c.lineWidth=3;c.beginPath();c.arc(x,z,7,0,7);c.fill();c.stroke();}
    const [px,pz]=toM(player.x,player.z);c.translate(px,pz);c.rotate(-cam.yaw);c.fillStyle='#fff';c.strokeStyle='#ae2039';c.lineWidth=4;c.beginPath();c.moveTo(0,-15);c.lineTo(10,10);c.lineTo(0,5);c.lineTo(-10,10);c.closePath();c.fill();c.stroke();
    c.restore();
    // 今いる場所の危険度
    const lv=world.levelAt(player.x,player.z,'normal'),d=world.dangerAt(player.x,player.z);
    danger.replaceChildren(E('span',null,'危険度'),Object.assign(E('i'),{style:`--d:${(d*100).toFixed(0)}%`}),E('b',null,`この辺りの敵 ★${Math.round(lv)}前後`));
  }

  /* --- ループ --- */
  function frame(now){
    raf=0;if(!visible||!world||!gl)return;
    const dt=Math.min(.05,(now-(last||now))/1000);last=now;
    if(host.inBattle()||document.hidden){last=0;raf=requestAnimationFrame(frame);return;}
    time+=dt;
    if(state==='encounter'&&encounter&&performance.now()>=encounter.until)beginBattle();
    if(fade){fade.t+=dt;fadeEl.style.opacity=String(clamp(fade.t<.35?fade.t/.35:1-(fade.t-.55)/.35,0,1));if(!fade.done&&fade.t>=.4){fade.done=true;fade.mid();}if(fade.t>=.9){fade=null;fadeEl.style.opacity='0';}}
    if((state==='roam'||state==='encounter')&&!worldOpen)update(dt);
    render();
    if(Math.floor(time)%3===0)writeSave();
    renderOnline();
    raf=requestAnimationFrame(frame);
  }
  async function start(){
    showMsg('');
    if(host.pcOnly?.()){showMsg('戦記はPCのキーボードとマウスで遊ぶモードです。PCで開いてください。');return;}
    if(!initGL())return;
    if(!maps){showMsg('戦記を準備しています…');await loadData();if(!maps){showMsg(loadErr||'戦記を読み込めませんでした。');return;}showMsg('');}
    if(!world){const def=mapById(save.map);enterMap(def,save.map===def.id&&save.x!=null?{x:save.x,z:save.z,yaw:save.yaw}:null);}
    else net?.join(world.def.id);
    renderKills();
    if(!raf){last=0;raf=requestAnimationFrame(frame);}
  }
  return {
    visible(on){
      if(on===visible)return;visible=on;
      if(on){start().catch(err=>{console.error(err);showMsg('戦記の表示中にエラーが起きました：'+err.message);});}
      else{keys.clear();unlock();closeWorld();cancelAnimationFrame(raf);raf=0;writeSave();if(state!=='battle')net?.leave();}
    },
    afterBattle(r){afterBattle(r||{win:false});},
    get state(){return state;},
    // テスト用
    _debug:{get world(){return world;},player,enemies:()=>enemies,cam,startEncounter,travel:dir=>{const g=world.gates.find(x=>x.dir===dir);if(g)travel(g);},goto:(id,at)=>enterMap(mapById(id),at),remote,net,step:(dt,k=1)=>{for(let i=0;i<k;i++){time+=dt;if(fade){fade.t+=dt;if(!fade.done&&fade.t>=.4){fade.done=true;fade.mid();}if(fade.t>=.9)fade=null;}update(dt);}},get locked(){return locked;},get running(){return running;},openWorld,closeWorld,get worldOpen(){return worldOpen;}},
  };
}
if(typeof module!=='undefined')module.exports={SenkiCore,buildSenkiWorld};
