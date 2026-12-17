'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {isCompleteSong,completeSongs,starValue,levelText}=require('../songs/songs.js');

const chart=(course,level,extra={})=>({uid:course+level,course,version:course,level,bpm:[120,120],length:60000,notes:100,rolls:0,balloons:0,...extra});
const song=(title,charts)=>({key:title,title,artist:'a',folders:[],charts});

test('かんたん〜おにの4譜面がそろった曲だけを完成曲にする',()=>{
  assert.equal(isCompleteSong(song('ok',[chart('easy',1),chart('normal',2),chart('hard',3),chart('oni',5)])),true);
  assert.equal(isCompleteSong(song('no-normal',[chart('easy',1),chart('hard',3),chart('oni',5)])),false);
  // 同時押しがあって「重」になったおには、おにとして数えない（ゲームの判定と同じ）
  assert.equal(isCompleteSong(song('kasane',[chart('easy',1),chart('normal',2),chart('hard',3),chart('kasane',4)])),false);
});

test('封印譜面は一覧に載せず、裏と重は載せる',()=>{
  const [v]=completeSongs([song('s',[chart('easy',1),chart('normal',2),chart('hard',3),chart('oni',5),chart('ura',8,{bpm:[100,180],length:90000}),
    chart('kasane',3),chart('sealed',11.3)])]);
  assert.deepEqual(v.charts.map(c=>c.course),['easy','normal','hard','oni','ura','kasane']);
  assert.deepEqual(v.bpm,[100,180]);
  assert.equal(v.length,90000);
  assert.equal(v.top.oni.level,5);
});

test('★の表記はゲームと同じ',()=>{
  assert.equal(starValue(5.9),'5+');
  assert.equal(starValue(5.4),'5');
  assert.equal(starValue(10.25),'10.3');
  assert.equal(levelText({course:'kasane',level:3}),'III');
  assert.equal(levelText({course:'oni',level:7}),'★7');
});
