const assert = require('node:assert/strict');
const {test} = require('node:test');
const Story = require('../story.js');

const config = Story.parse({format:1, tutorial:{song:'tut', version:'かんたん'}, defaults:['d1','d2'],
  chapters:[{name:'1章', songs:['a1','a2','boss1']}, {name:'2章', songs:['b1','b2']}]});
const fresh = Story.progressOf(null);

test('only the tutorial song is open before the tutorial',()=>{
  assert.deepEqual([...Story.unlocked(config, fresh)], ['tut']);
});

test('the tutorial opens the defaults and the first song of chapter 1',()=>{
  const {progress, newly} = Story.finishTutorial(config, fresh);
  assert.deepEqual(newly.sort(), ['a1','d1','d2']);
  assert.ok(Story.unlocked(config, progress).has('tut'));
});

test('each clear opens the next song, and the boss opens the next chapter',()=>{
  let {progress} = Story.finishTutorial(config, fresh);
  let step = Story.afterClear(config, progress, 'a1');
  assert.deepEqual(step.newly, ['a2']);
  step = Story.afterClear(config, step.progress, 'a2');
  assert.deepEqual(step.newly, ['boss1']);
  step = Story.afterClear(config, step.progress, 'boss1');
  assert.deepEqual(step.newly, ['b1']);
});

test('clearing a song that is not open does not count',()=>{
  const {progress} = Story.finishTutorial(config, fresh);
  const step = Story.afterClear(config, progress, 'boss1');
  assert.deepEqual(step.newly, []);
  assert.deepEqual(step.progress, progress);
});

test('a song added mid-chapter later stays locked until the song before it is cleared again',()=>{
  let {progress} = Story.finishTutorial(config, fresh);
  for(const key of ['a1','a2','boss1'])progress = Story.afterClear(config, progress, key).progress;
  const edited = Story.parse({...config, format:1, chapters:[{name:'1章', songs:['a1','a2','new','boss1']}, config.chapters[1]]});
  const open = Story.unlocked(edited, progress);
  assert.ok(open.has('boss1') && open.has('b1'));
  assert.ok(!open.has('new'));
  const step = Story.afterClear(edited, progress, 'a2');
  assert.deepEqual(step.newly, ['new']);
});
