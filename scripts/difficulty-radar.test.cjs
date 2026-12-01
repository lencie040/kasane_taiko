const assert = require('node:assert/strict');
const {test} = require('node:test');
const {estimateKasaneDifficulty,chartRadarScores} = require('../difficulty');

function rate(colors, gap){
  const targets=[...colors].map((color,i)=>({type:'single',t:i*gap,color,speed:.001}));
  return estimateKasaneDifficulty({targets},'oni');
}

test('fast single-color streams raise volume without adding color technique',()=>{
  for(const color of ['d','k']){
    const slow=rate(color.repeat(32),125),fast=rate(color.repeat(32),55);
    assert.equal(fast.technique,0);
    assert.equal(chartRadarScores(fast)[1],0);
    assert(chartRadarScores(fast)[0]>chartRadarScores(slow)[0]);
    assert(fast.quantity>slow.quantity);
  }
});

test('short, irregular color combinations earn more technique than regular alternation',()=>{
  const mixed='ddkdkddkkkddkdddkdkddkkd';
  const regular=rate('dk'.repeat(12),55);
  const slower=rate(mixed,125);
  const fast=rate(mixed,55);
  assert(fast.radarTechnique>regular.radarTechnique);
  assert(fast.radarTechnique>slower.radarTechnique);
});

test('a repeated short color unit earns less technique than an irregular one',()=>{
  const learned=rate('ddk'.repeat(12),75),irregular=rate('ddkdkkdkddkdkkkdddkdkkdkdkddkkdkdd',75);
  assert(learned.technique<irregular.technique*.6);
});

test('a long run at 16ths of 250 BPM or faster sets a minimum level',()=>{
  const chart=run=>({targets:[...Array(40)].map((_,i)=>({type:'single',color:'dk'[i%2],speed:.001,
    t:i<20?i*400:8000+(i-20<run?(i-20)*56:run*56+(i-20-run)*400)}))});
  const level=run=>estimateKasaneDifficulty(chart(run),'oni').level;
  assert(level(5)<9.5);
  assert(level(7)>=10);
  assert(level(11)>=10.3);
});

test('a long fast stream of irregular colors without a rest sets a minimum level',()=>{
  const colors='ddkdkkdkddkdkkkdddkdkkdkdkddkkdkddkkdkdddkkdkdkkdddkdkkddkdkdkkdkdd'.repeat(2);
  const stream=estimateKasaneDifficulty({targets:[...colors].map((color,i)=>({type:'single',t:i*70,color,speed:.001}))},'oni');
  const learned=estimateKasaneDifficulty({targets:[...'ddk'.repeat(45)].map((color,i)=>({type:'single',t:i*70,color,speed:.001}))},'oni');
  assert(stream.level>=10.8);
  assert(stream.level>learned.level);
});

test('a 16th triplet dropped into a fast 8th stream sets a minimum level',()=>{
  // 316 BPM: 8ths are 95 ms apart and 16ths 47 ms apart.
  const gaps=[];
  for(let bar=0;bar<8;bar++)gaps.push(...(bar%2?[95,95,95,95,95,95,95,95]:[95,95,95,47,47,95,95,95]));
  const targets=[];let t=0;
  gaps.forEach((gap,i)=>{targets.push({type:'single',t,color:'dk'[(i>>1)%2],speed:.001});t+=gap;});
  const rating=estimateKasaneDifficulty({targets},'oni');
  assert(rating.level>=10.4);
});
