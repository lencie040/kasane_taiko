'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {SenkiCore,buildSenkiWorld}=require('../senki.js');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const maps=SenkiCore.parseMaps(read('content/csv/senki_maps.csv'));
const songs=SenkiCore.parseSongs(read('content/csv/senki_songs.csv'));

test('マップ定義を読み込める', ()=>{
  assert.ok(maps.length>=8);
  for(const m of maps){assert.ok(SenkiCore.THEMES[m.theme],m.id);assert.ok(m.min<=m.max,m.id);}
  assert.equal(new Set(maps.map(m=>m.id)).size,maps.length);
  assert.equal(new Set(maps.map(m=>`${m.x},${m.y}`)).size,maps.length,'同じ座標のマップがある');
});

test('曲の割り当ては存在するマップだけを指す', ()=>{
  for(const id of Object.keys(songs))assert.ok(maps.some(m=>m.id===id),id);
  assert.ok(Object.values(songs).flat().length>100);
});

test('CSV は引用符とコメントを扱える', ()=>{
  const rows=SenkiCore.parseCsv('# コメント\nmap,song,course\nhanano,"a,b",oni\n\nhanano,"say ""hi""",');
  assert.deepEqual(rows,[{map:'hanano',song:'a,b',course:'oni'},{map:'hanano',song:'say "hi"',course:''}]);
  const by=SenkiCore.parseSongs('map,song,course\nx,曲,おに\nx,曲2,\nx,曲3,なぞ');
  assert.deepEqual(by.x,[{title:'曲',course:'oni'},{title:'曲2',course:null}]);
});

test('すべてのマップがつながっていて、門は向かい合う', ()=>{
  const seen=new Set(['hanano']),queue=['hanano'];
  while(queue.length){const id=queue.shift(),def=maps.find(m=>m.id===id);
    for(const g of buildSenkiWorld(def,maps).gates)if(!seen.has(g.to.id)){seen.add(g.to.id);queue.push(g.to.id);}}
  assert.equal(seen.size,maps.length);
});

test('出入口と広場は歩けて、ボスの場所が一番危険', ()=>{
  for(const def of maps){
    const w=buildSenkiWorld(def,maps);
    assert.ok(!w.blocked(w.spawn.x,w.spawn.z),`${def.id} の広場`);
    for(const g of w.gates)assert.ok(!w.blocked(g.ix,g.iz),`${def.id} の門 ${g.dir}`);
    assert.ok(!w.blocked(w.core.x,w.core.z),`${def.id} のボスの場所`);
    assert.ok(w.dangerAt(w.core.x,w.core.z)>.99);
    assert.ok(w.levelAt(w.core.x,w.core.z,'normal')<=def.max+1e-9);
    assert.ok(w.levelAt(w.spawn.x,w.spawn.z,'normal')>=def.min-1e-9);
    assert.ok(w.mesh.length>0&&w.mesh.length%10===0);
  }
});

test('同じマップは毎回同じ地形になる', ()=>{
  const a=buildSenkiWorld(maps[0],maps),b=buildSenkiWorld(maps[0],maps);
  assert.equal(a.height(12.3,-45.6),b.height(12.3,-45.6));
  assert.equal(a.colliders.length,b.colliders.length);
});

test('広場からすべての門とボスの場所まで歩いて行ける', ()=>{
  const H=SenkiCore.H,S=1.2,n=Math.ceil(2*H/S);
  for(const def of maps){
    const w=buildSenkiWorld(def,maps),seen=new Uint8Array(n*n),at=(i,j)=>j*n+i;
    const free=(i,j)=>{const x=-H+i*S,z=-H+j*S;if(w.blocked(x,z))return false;return !w.nearColliders(x,z).some(c=>Math.hypot(x-c.x,z-c.z)<c.r+.5);};
    const si=Math.round((w.spawn.x+H)/S),sj=Math.round((w.spawn.z+H)/S),q=[[si,sj]];seen[at(si,sj)]=1;
    while(q.length){const [i,j]=q.pop();for(const [a,b] of [[1,0],[-1,0],[0,1],[0,-1]]){const x=i+a,y=j+b;
      if(x<0||y<0||x>=n||y>=n||seen[at(x,y)]||!free(x,y))continue;seen[at(x,y)]=1;q.push([x,y]);}}
    const reach=(px,pz,r)=>{for(let j=0;j<n;j++)for(let i=0;i<n;i++)if(seen[at(i,j)]&&Math.hypot(-H+i*S-px,-H+j*S-pz)<r)return true;return false;};
    for(const g of w.gates)assert.ok(reach(g.x,g.z,4.2),`${def.id} の門 ${g.dir}（${g.to.id} へ）`);
    assert.ok(reach(w.core.x,w.core.z,1.5),`${def.id} のボスの場所`);
  }
});
