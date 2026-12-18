'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const LaneJam=require('../lane-jam.js');

const jam=(over={})=>({mode:'lane',from:1000,to:5000,keys:[{t:1000,x:0,w:20,y:0,h:100,a:100},{t:3000,x:80,w:40,y:50,h:50,a:50,ease:'linear'}],...over});

test('壊れた値は捨て、範囲外の値は丸める',()=>{
  const out=LaneJam.parse([jam(),{mode:'lane',from:5,to:1,keys:[{t:0}]},{mode:'x',from:0,to:10,keys:[]},null,
    {mode:'lane',from:0,to:10,keys:[{t:5,x:999,w:-3,y:0,h:100,a:300,ease:'bounce'}]}]);
  assert.equal(out.length,2);
  assert.deepEqual(out[1].keys[0],{t:5,x:150,w:.5,y:0,h:100,a:100,ease:'linear'});
  assert.deepEqual(LaneJam.parse('nope'),[]);
});

test('キーの間を補間し、表示期間の外では出さない',()=>{
  const [j]=LaneJam.parse([jam()]);
  assert.equal(LaneJam.stateAt(j,500),null);
  assert.equal(LaneJam.stateAt(j,5001),null);
  const mid=LaneJam.stateAt(j,2000);
  assert.equal(mid.x,40);assert.equal(mid.w,30);assert.equal(mid.a,75);
  assert.equal(LaneJam.stateAt(j,4000).x,80);
  // 出入りは短くフェードする
  assert.ok(LaneJam.stateAt(j,1010).alpha<.2);
});

test('step は次のキーの時刻で瞬間移動する',()=>{
  const [j]=LaneJam.parse([jam({keys:[{t:1000,x:0},{t:3000,x:80,ease:'step'}]})]);
  assert.equal(LaneJam.valueAt(j,2999).x,0);
  assert.equal(LaneJam.valueAt(j,3000).x,80);
});

test('ノーツと一緒に流れる妨害は、ノーツと同じ速さで判定枠に近づく',()=>{
  const segs=[{time:0,bl:500,sv:1}];// BPM120：1小節 2000ms
  const [j]=LaneJam.parse([{mode:'note',from:0,to:9000,keys:[{t:0,x:4000,w:1000,y:0,h:100}]}]);
  const view=t=>({now:t,jx:100,right:900,left:0,top:0,height:60,px:800,segs});
  const speed=LaneJam.speedAt(segs,0);
  const a=LaneJam.rectOf(j,LaneJam.stateAt(j,0),view(0)),b=LaneJam.rectOf(j,LaneJam.stateAt(j,2000),view(2000));
  assert.equal(Math.round(a.x),Math.round(100+4000*speed*800));
  assert.equal(Math.round(a.x-b.x),Math.round(2000*speed*800));
  assert.equal(Math.round(b.w),Math.round(1000*speed*800));
});

test('レーン上を自由に動く妨害は、判定枠からレーン右端までの割合で置く',()=>{
  const [j]=LaneJam.parse([jam()]);
  const r=LaneJam.rectOf(j,LaneJam.stateAt(j,1000),{now:1000,jx:100,right:900,left:0,top:10,height:60,px:800,segs:[]});
  assert.deepEqual(r,{x:100,y:10,w:160,h:60});
});
