const assert = require('node:assert/strict');
const {test} = require('node:test');
const {WIN_HARD,oldestTarget,nearestTarget} = require('../multiplayer-rules');

test('oldest-note targeting uses chart time even when a later note is closer or matches the hit',()=>{
  const targets=[{t:920,type:'single',color:'k'},{t:1000,type:'single',color:'d'}];
  const run={targets,win:WIN_HARD,cursor:0};
  assert.equal(oldestTarget(run,1000),targets[0]);
  assert.equal(nearestTarget(run,1000,'d'),targets[1]);
  assert.equal(nearestTarget(run,1000,'d',true),targets[1]);
});

test('oldest-note targeting skips completed, expired and ineligible chord columns',()=>{
  const targets=[{t:860},{t:930,judged:true},{t:990,type:'chord'},{t:1030},{t:1190}];
  const run={targets,win:WIN_HARD,cursor:0};
  assert.equal(oldestTarget(run,1000),targets[2]);
  assert.equal(oldestTarget(run,1000,990),targets[3]);
  targets[2].judged=true;
  assert.equal(oldestTarget(run,1000),targets[3]);
  targets[3].judged=true;
  assert.equal(oldestTarget(run,1000),null);
});

test('oldest-first touch play recovers the next note in the Black Element opening',()=>{
  const targets=[{t:447,type:'single',color:'d'},{t:522,type:'single',color:'k'},{t:597,type:'single',color:'k'}];
  const run={targets,win:WIN_HARD,cursor:0};
  assert.equal(oldestTarget(run,549),targets[0]);
  assert.equal(oldestTarget(run,549,-Infinity,'k'),targets[1]);
  assert.equal(oldestTarget(run,624,-Infinity,'k'),targets[2]);
});

test('oldest-first touch play retains playable older notes, chords, and genuine misses',()=>{
  const first={t:447,type:'single',color:'d'};
  const later={t:522,type:'single',color:'k'};
  const run={targets:[first,later],win:WIN_HARD,cursor:0};
  assert.equal(oldestTarget(run,522,-Infinity,'d'),first);
  assert.equal(oldestTarget(run,549,-Infinity,'d'),first);
  run.targets=[first,{t:510,type:'chord'},later];
  assert.equal(oldestTarget(run,549,-Infinity,'k'),first);
  assert.equal(oldestTarget(run,549,first.t,'k'),run.targets[1]);
});

test('oldest-first touch play does not give the next rim hit to a late drum note',()=>{
  for(const [firstTime,tapTime] of [[1647,1688],[2847,2888],[6447,6471],[7647,7672]]){
    const first={t:firstTime,type:'single',color:'d'};
    const next={t:firstTime+75,type:'single',color:'k'};
    const run={targets:[first,next],win:WIN_HARD,cursor:0};
    assert.equal(oldestTarget(run,tapTime,-Infinity,'k'),next);
    assert.equal(oldestTarget(run,tapTime,-Infinity,'d'),first);
  }
  const first={t:1000,type:'single',color:'d'};
  const near={t:1075,type:'single',color:'k'};
  const far={t:1140,type:'single',color:'k'};
  assert.equal(oldestTarget({targets:[first,near],win:WIN_HARD,cursor:0},1008,-Infinity,'k'),first);
  assert.equal(oldestTarget({targets:[first,far],win:WIN_HARD,cursor:0},1070,-Infinity,'k'),first);
});

test('solo mobile early taps can reach the next matching note in a dense run',()=>{
  const targets=[{t:1000,type:'single',color:'k'},{t:1045,type:'single',color:'d'}];
  const run={targets,win:WIN_HARD,cursor:0};
  assert.equal(nearestTarget(run,1012,'d',true,true),targets[1]);
  assert.equal(nearestTarget(run,1012,'d',true),targets[0]);
  assert.equal(nearestTarget(run,1012,'d'),targets[0]);
  assert.equal(oldestTarget(run,1012),targets[0]);
  assert.equal(nearestTarget(run,1005,'d',true,true),targets[0]);
  assert.equal(nearestTarget(run,1012,'k',true,true),targets[0]);
});

test('solo mobile early taps do not skip a chord or reach across a wide gap',()=>{
  const before={t:1000,type:'single',color:'k'};
  const after={t:1054,type:'single',color:'d'};
  const run={targets:[before,{t:1040,type:'chord'},after],win:WIN_HARD,cursor:0};
  assert.equal(nearestTarget(run,1014,'d',true,true),before);
  run.targets=[before,{...after,t:1070}];
  assert.equal(nearestTarget(run,1014,'d',true,true),before);
});

test('solo mobile late taps consume consecutive 16th notes in order',()=>{
  for(const spacing of [60,75,94]){
    const targets=Array.from({length:8},(_,i)=>({t:1000+i*spacing,type:'single',color:'d'}));
    const run={targets,win:WIN_HARD,cursor:0};
    for(const note of targets){
      const t=note.t+Math.min(spacing-10,WIN_HARD.ok);
      assert.equal(nearestTarget(run,t,'d',true,true),note);
      note.judged=true;
    }
  }
});

test('solo mobile dense note recovery preserves precise hits, chord order, and other modes',()=>{
  const first={t:1000,type:'single',color:'d'};
  const last={t:1075,type:'single',color:'d'};
  const run={targets:[first,last],win:WIN_HARD,cursor:0};
  assert.equal(nearestTarget(run,1075,'d',true,true),last);
  assert.equal(nearestTarget(run,1065,'d',true),last);
  assert.equal(nearestTarget(run,1065,'d'),last);
  const chord={t:1035,type:'chord'};
  run.targets=[first,chord,last];
  assert.equal(nearestTarget(run,1065,'d',true,true),last);
  assert.equal(nearestTarget(run,1035,'d',true,true),chord);
});
