const assert=require('node:assert/strict');
const test=require('node:test');
const training=require('../training');

const now=Date.UTC(2026,11,3,14,59);
const chart={uid:'test::oni',set:{key:'test'},course:'oni',level:8,length:36000};
const stats={notes:100,good:90,ok:5,score:940000};

test('training starts at 1.00 and spending points persists through the save format',()=>{
  const state=training.restore();
  assert.deepEqual(training.potential(state,now),{base:1,effective:1});
  assert.equal(training.spend(state,'accuracy',1),false);
  assert.equal(training.finish(state,chart,stats,false,[]).earned,0);
  assert.ok(training.finish(state,chart,stats,true,[]).earned>0);
  assert.equal(training.spend(state,'accuracy',1),true);
  assert.ok(training.potential(state,now).base>1);
  assert.deepEqual(training.restore(JSON.parse(JSON.stringify(state))),state);
});

test('stamina delays fatigue and the JST date boundary restores readiness',()=>{
  const beginner=training.restore(),trained=training.restore({skills:{stamina:36}});
  for(let i=0;i<6;i++)for(const state of [beginner,trained])training.start(state,chart,now);
  assert.ok(training.potential(beginner,now).effective<1);
  assert.equal(training.potential(trained,now).effective,training.potential(trained,now).base);
  assert.equal(training.potential(beginner,now+60000).effective,1);
});

test('success on the affected pattern can remove a habit and repeated mistakes can reinforce it',()=>{
  const state=training.restore();
  const wrong=[{pattern:'d.k.d',kind:'bad'}],correct=[{pattern:'d.k.d',kind:'good'}];
  for(let i=0;i<3;i++)training.finish(state,chart,stats,false,wrong,()=>0);
  const habit=state.habits[chart.uid];
  assert.equal(habit.pattern,'d.k.d');
  training.finish(state,chart,stats,false,wrong,()=>0);
  assert.ok(state.habits[chart.uid].strength>habit.strength);
  for(let i=0;i<6;i++)training.finish(state,chart,stats,true,correct,()=>0);
  assert.equal(state.habits[chart.uid],undefined);
});
