const assert = require('node:assert/strict');
const {test} = require('node:test');
const {rollNoiseId, readRollSeals, writeRollSeals, rollSealAt, rollColorAllowed} = require('../beatmap');
const SealedRoute = require('../sealed-route');
const rules = require('../multiplayer-rules');

const roll = {type:'roll',t:1000,end:3000};

test('roll seals are stored from the roll start and read back as song times',()=>{
  assert.equal(rollNoiseId(roll,2),'roll:2:1000');
  const seals = readRollSeals(roll,[[1200,1800,'down'],[0,500,'up'],[400,900,'down'],[1900,5000,'up'],[10,10,'up'],[0,100,'left'],'x']);
  assert.deepEqual(seals,[
    {from:1000,to:1500,side:'up'},{from:1500,to:1900,side:'down'},
    {from:2200,to:2800,side:'down'},{from:2900,to:3000,side:'up'},
  ]);
  assert.deepEqual(writeRollSeals({...roll,seals}),[[0,500,'up'],[500,900,'down'],[1200,1800,'down'],[1900,2000,'up']]);
  assert.deepEqual(readRollSeals({type:'balloon',t:0,end:500},[[0,100,'up']]),[]);
  // 書き出し後に連打の長さが数ms変わっても、端まで届く封印は端まで扱う。
  assert.deepEqual(readRollSeals({type:'roll',t:0,end:1003},[[3,1000,'down']]),[{from:0,to:1003,side:'down'}]);
});

test('an upper seal counts only don and a lower seal counts only ka',()=>{
  const sealed = {...roll,seals:readRollSeals(roll,[[0,500,'up'],[1000,1500,'down']])};
  assert.equal(rollSealAt(sealed,1200),'up');
  assert.equal(rollSealAt(sealed,1700),null);
  assert.equal(rollSealAt(sealed,2200),'down');
  assert(rollColorAllowed('up','d'));
  assert(!rollColorAllowed('up','k'));
  assert(rollColorAllowed('down','k'));
  assert(!rollColorAllowed('down','d'));
  assert(rollColorAllowed(null,'k'));
  assert(!rollColorAllowed('both','d'));
  assert(!rollColorAllowed('both','k'));
  assert.deepEqual(readRollSeals(roll,[[0,100,'both']]),[{from:1000,to:1100,side:'both'}]);
});

test('hard mode loses 5 life for a sealed hit and gains 1 for a good roll hit',()=>{
  assert.equal(SealedRoute.rollLife(50,false),45);
  assert.equal(SealedRoute.rollLife(3,false),0);
  assert.equal(SealedRoute.rollLife(50,true),51);
  assert.equal(SealedRoute.rollLife(SealedRoute.life,true),SealedRoute.life);
});

test('online scoring ignores hits on the sealed side of a roll',()=>{
  const chart = {targets:[],rolls:[{t:1000,end:2000,seals:[{from:1000,to:1500,side:'up'},{from:1500,to:2000,side:'down'}]}]};
  const state = rules.newScore();
  // 0=左カッ 1=左ドン 2=右ドン 3=右カッ
  const inputs = [[0,1100],[1,1200],[2,1600],[3,1700],[1,2100]];
  for(const [i,[role,time]] of inputs.entries())rules.scoreInput(state,chart,role,time,i,false);
  assert.equal(state.score,200);
  const both = {targets:[],rolls:[{t:0,end:500,seals:[{from:0,to:500,side:'both'}]}]};
  for(const [i,role] of [0,1,2,3].entries())rules.scoreInput(state,both,role,100+i,10+i,false);
  assert.equal(state.score,200);
});
