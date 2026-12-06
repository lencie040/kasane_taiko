'use strict';

// ストーリーモード。content/story.json に章 → ステージ（0、1-1、1-2 …）→ パートの順で書く。
// パートの種類：
//   scene … 会話。lines:[{who:'sheria', text:'…', fx:'shake', bg:'sea'}]（who を省くと地の文）
//   movie … 黒帯つきの演出。lines:['…','…']
//   song  … 道中の曲。ヒントを読んで曲を選ぶ（given:true なら曲は決まっている）。曲は最初から遊べる。
//   boss  … ボス曲。謎解きなしでハードモード（ライフ制）。クリアするまで通常プレイでは遊べない。
// 進行は {done:[パートID], at:{ステージID:次に再生するパート番号}}。パートIDは「ステージID/番号」。
const Story = (() => {
  const SIDES = ['song','boss'];
  const text = value => typeof value === 'string' ? value : '';
  const keyList = value => Array.isArray(value) ? [...new Set(value.filter(key => typeof key === 'string' && key))] : [];

  function parseLine(line) {
    if(typeof line === 'string') return {who:null, text:line};
    if(!line || typeof line !== 'object' || !text(line.text)) return null;
    return {who:text(line.who) || null, text:line.text, fx:text(line.fx) || null, bg:text(line.bg) || null};
  }

  function parsePart(part) {
    if(!part || typeof part !== 'object') return null;
    if(part.type === 'scene' || part.type === 'movie') {
      const lines = Array.isArray(part.lines) ? part.lines.map(parseLine).filter(Boolean) : [];
      return lines.length ? {type:part.type, bg:text(part.bg) || null, lines} : null;
    }
    if(!SIDES.includes(part.type) || !text(part.song)) return null;
    const lines = value => Array.isArray(value) ? value.map(parseLine).filter(Boolean) : [];
    const wrong = {};
    if(part.wrong && typeof part.wrong === 'object')
      for(const [key, line] of Object.entries(part.wrong)) { const parsed = parseLine(line); if(parsed) wrong[key] = parsed; }
    return {type:part.type, song:part.song, version:text(part.version), given:part.type === 'boss' || part.given === true,
      tutorial:part.tutorial === true, title:text(part.title), hints:keyList(part.hints), wrong,
      miss:lines(part.miss), found:lines(part.found), memory:text(part.memory),
      need:{maxBad:Number.isInteger(part.need?.maxBad) && part.need.maxBad >= 0 ? part.need.maxBad : null}};
  }

  function parse(value) {
    if(!value || typeof value !== 'object' || value.format !== 2) return null;
    const characters = {};
    if(value.characters && typeof value.characters === 'object')
      for(const [id, c] of Object.entries(value.characters))
        if(c && text(c.name)) characters[id] = {name:c.name, full:text(c.full) || c.name, color:text(c.color) || '#ffe3f1',
          image:text(c.image), about:text(c.about)};
    const ids = new Set();
    const chapters = (Array.isArray(value.chapters) ? value.chapters : []).map((chapter, c) => {
      if(!chapter || typeof chapter !== 'object') return null;
      const stages = (Array.isArray(chapter.stages) ? chapter.stages : []).map((stage, s) => {
        if(!stage || typeof stage !== 'object') return null;
        const id = text(stage.id) || `${c}-${s + 1}`;
        if(ids.has(id)) return null;
        ids.add(id);
        const parts = (Array.isArray(stage.parts) ? stage.parts : []).map(parsePart).filter(Boolean);
        return parts.length ? {id, title:text(stage.title), parts} : null;
      }).filter(Boolean);
      return stages.length ? {id:text(chapter.id) || String(c), name:text(chapter.name) || `${c}章`, title:text(chapter.title), stages} : null;
    }).filter(Boolean);
    return chapters.length ? {format:2, title:text(value.title) || 'ストーリー', characters, chapters} : null;
  }

  function progressOf(value) {
    const at = {};
    if(value?.at && typeof value.at === 'object')
      for(const [id, index] of Object.entries(value.at)) if(Number.isInteger(index) && index >= 0) at[id] = index;
    return {done:keyList(value?.done), at};
  }

  const partId = (stage, index) => stage.id + '/' + index;
  const stagesOf = config => (config?.chapters || []).flatMap(chapter => chapter.stages.map(stage => ({chapter, stage})));
  const isPlayable = part => SIDES.includes(part.type);

  function stageDone(progress, stage) {
    return stage.parts.every((part, i) => !isPlayable(part) || progress.done.includes(partId(stage, i)));
  }

  // ステージは前のステージを終えると始められる。
  function stageOpen(config, progress, stage) {
    const list = stagesOf(config), i = list.findIndex(item => item.stage === stage);
    return i === 0 || (i > 0 && stageDone(progress, list[i - 1].stage));
  }

  // 次に再生するパート。終えたステージは最初から見直す。
  function resumeAt(progress, stage) {
    if(stageDone(progress, stage)) return 0;
    const at = Math.min(progress.at[stage.id] ?? 0, stage.parts.length - 1);
    // 途中から再開するときは、まだ終えていない曲の直前の会話から見せる。
    const pending = stage.parts.findIndex((part, i) => isPlayable(part) && !progress.done.includes(partId(stage, i)));
    return pending >= 0 && pending < at ? pending : at;
  }

  function reach(progress, stage, index) {
    return {...progress, at:{...progress.at, [stage.id]:Math.max(progress.at[stage.id] ?? 0, index)}};
  }

  function complete(progress, stage, index) {
    const id = partId(stage, index), done = progress.done.includes(id) ? progress.done : [...progress.done, id];
    return reach({...progress, done}, stage, index + 1);
  }

  // まだクリアしていないボス曲は、通常プレイでは遊べない。
  function lockedSongs(config, progress) {
    const locked = new Set(), cleared = new Set();
    for(const {stage} of stagesOf(config)) stage.parts.forEach((part, i) => {
      if(part.type !== 'boss') return;
      if(progress.done.includes(partId(stage, i))) cleared.add(part.song); else locked.add(part.song);
    });
    for(const key of cleared) locked.delete(key);
    return locked;
  }

  // 取り戻したキオク（クリアした曲の memory）を話の順に並べる。
  function memories(config, progress) {
    const out = [];
    for(const {chapter, stage} of stagesOf(config)) stage.parts.forEach((part, i) => {
      if(isPlayable(part) && part.memory && progress.done.includes(partId(stage, i))) out.push({chapter, stage, text:part.memory});
    });
    return out;
  }

  // 道中の曲はノルマクリア（不可の上限があればそれも）で、ボス曲はハードモードを完走するとクリア。
  function passed(part, result) {
    if(!result || result.auto) return false;
    if(part.type === 'boss') return result.survived === true;
    if(!result.clear) return false;
    return part.need.maxBad == null || result.bad <= part.need.maxBad;
  }

  return {parse, progressOf, partId, stagesOf, stageDone, stageOpen, resumeAt, reach, complete, lockedSongs, memories, passed, isPlayable};
})();

if(typeof module === 'object') module.exports = Story;
