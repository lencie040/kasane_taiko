const assert = require('node:assert/strict');
const {test} = require('node:test');
const DanDojo = require('../dan-dojo.js');

const chart = (uid, level) => ({uid, level, course:'oni', stats:{notes:100}, rolls:[], segs:[], targets:[]});

test('a month keeps its picks when new charts arrive',()=>{
  const a=chart('a',10),b=chart('b',10.2),c=chart('c',10.4),d=chart('d',10.3);
  const byUid=new Map([a,b,c,d].map(x=>[x.uid,x]));
  const saved={period:'2026-12',ranks:{14:['a','b','c']}};
  const fresh=[{rank:14,songs:[d,b,c]}];
  const {picks}=DanDojo.keepMonthly('2026-12',fresh,saved,byUid);
  assert.deepEqual(picks[0].songs.map(x=>x.uid),['a','b','c']);
});

test('a new month or a deleted chart picks again',()=>{
  const b=chart('b',10.2),c=chart('c',10.4),d=chart('d',10.3);
  const byUid=new Map([b,c,d].map(x=>[x.uid,x]));
  const saved={period:'2026-12',ranks:{14:['a','b','c']}};
  const fresh=[{rank:14,songs:[d,b,c]}];
  assert.deepEqual(DanDojo.keepMonthly('2026-12',fresh,saved,byUid).picks[0].songs.map(x=>x.uid),['d','b','c']);
  assert.deepEqual(DanDojo.keepMonthly('2027-01',fresh,saved,byUid).picks[0].songs.map(x=>x.uid),['d','b','c']);
});

test('drumroll requirements follow the BPM table with gold at 1.25x',()=>{
  const rolls=[{type:'roll',t:0,end:10000}];
  const songs=[1,2,3].map(i=>({...chart('x'+i,11),rolls}));
  const roll=DanDojo.monthlyConditions(DanDojo.TATSUJIN,songs).find(c=>c.key==='roll');
  assert.equal(roll.red.v,3*Math.floor(10*345/15));
  assert.equal(roll.gold.v,3*Math.floor(10*345/15*1.25));
});
