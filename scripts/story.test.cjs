const assert = require('node:assert/strict');
const {test} = require('node:test');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const Story = require('../story');

const config = Story.parse({format:2, characters:{sheria:{name:'シェリア'}}, chapters:[
  {id:'0', name:'序章', stages:[{id:'0', parts:[
    {type:'movie', lines:['はじまり']},
    {type:'song', song:'welcome', version:'かんたん', given:true, tutorial:true, memory:'出迎え'},
  ]}]},
  {id:'1', name:'第1章', stages:[
    {id:'1-1', parts:[
      {type:'scene', lines:[{who:'sheria', text:'ここは？'}, 'ナレーション']},
      {type:'song', song:'flower', hints:['花'], memory:'花の丘'},
      {type:'scene', lines:['つぎ']},
      {type:'song', song:'sea', need:{maxBad:3}},
    ]},
    {id:'1-2', parts:[{type:'boss', song:'boss', memory:'黒幕'}]},
  ]},
]});

test('the story parses chapters, stages and parts and skips broken entries', () => {
  assert.equal(Story.parse({format:1, chapters:[]}), null);
  assert.equal(config.chapters.length, 2);
  assert.deepEqual(Story.stagesOf(config).map(item => item.stage.id), ['0', '1-1', '1-2']);
  assert.deepEqual(config.chapters[1].stages[0].parts[0].lines, [{who:'sheria', text:'ここは？', fx:null, bg:null}, {who:null, text:'ナレーション'}]);
  assert.equal(config.chapters[1].stages[1].parts[0].given, true);
  const broken = Story.parse({format:2, chapters:[{stages:[{id:'x', parts:[{type:'song'}, {type:'scene', lines:[]}, {type:'movie', lines:['ok']}]}]}]});
  assert.equal(broken.chapters[0].stages[0].parts.length, 1);
});

test('stages open in order and resume at the first unfinished song', () => {
  const [, first, boss] = Story.stagesOf(config).map(item => item.stage);
  let progress = Story.progressOf(null);
  assert(Story.stageOpen(config, progress, Story.stagesOf(config)[0].stage));
  assert(!Story.stageOpen(config, progress, first));
  progress = Story.complete(progress, Story.stagesOf(config)[0].stage, 1);
  assert(Story.stageOpen(config, progress, first));
  assert.equal(Story.resumeAt(progress, first), 0);
  progress = Story.reach(progress, first, 3);
  assert.equal(Story.resumeAt(progress, first), 1, 'an unfinished earlier song comes first');
  progress = Story.complete(progress, first, 1);
  assert.equal(Story.resumeAt(progress, first), 3);
  progress = Story.complete(progress, first, 3);
  assert(Story.stageDone(progress, first));
  assert.equal(Story.resumeAt(progress, first), 0, 'a finished stage replays from the start');
  assert(Story.stageOpen(config, progress, boss));
  assert.deepEqual(Story.memories(config, progress).map(m => m.text), ['出迎え', '花の丘']);
});

test('only uncleared boss songs are locked', () => {
  const boss = Story.stagesOf(config)[2].stage;
  let progress = Story.progressOf({done:['0/1']});
  assert.deepEqual([...Story.lockedSongs(config, progress)], ['boss']);
  progress = Story.complete(progress, boss, 0);
  assert.deepEqual([...Story.lockedSongs(config, progress)], []);
});

test('songs pass on a clear within the bad limit and bosses on surviving hard mode', () => {
  const [, first, boss] = Story.stagesOf(config).map(item => item.stage);
  const flower = first.parts[1], sea = first.parts[3];
  assert(Story.passed(flower, {clear:true, bad:40}));
  assert(!Story.passed(flower, {clear:false, bad:0}));
  assert(!Story.passed(flower, {clear:true, bad:0, auto:true}));
  assert(Story.passed(sea, {clear:true, bad:3}));
  assert(!Story.passed(sea, {clear:true, bad:4}));
  assert(Story.passed(boss.parts[0], {survived:true}));
  assert(!Story.passed(boss.parts[0], {survived:false, clear:true}));
});

test('the shipped story file is valid', () => {
  const story = Story.parse(JSON.parse(readFileSync(join(__dirname, '../content/story.json'), 'utf8')));
  assert(story, 'content/story.json must parse');
  const ids = Story.stagesOf(story).map(item => item.stage.id);
  assert.deepEqual(ids.slice(0, 2), ['0', '1-1']);
  for(const {stage} of Story.stagesOf(story)) for(const part of stage.parts) {
    for(const line of part.lines || []) if(line.who) assert(story.characters[line.who], `unknown speaker ${line.who}`);
    if(part.type === 'song' && !part.given) assert(part.hints.length, `${stage.id}: a riddle needs hints`);
  }
});
