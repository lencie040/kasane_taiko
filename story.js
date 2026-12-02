'use strict';

// ストーリーモード。content/story.json（管理者タブで書き出す）で章と曲順を決め、
// チュートリアル → デフォルト曲と1章の1曲目 → 前の曲をクリアするごとに次の曲、と解禁する。
// 進行は {tutorial:真偽, cleared:[クリアした曲ID], unlocked:[クリアで解禁した曲ID]}。過去の成績は進行に数えない。
// 解禁はクリアした時点で次の曲を記録する。後から道中に曲を差し込んでも解禁済みの曲は閉じず、
// 差し込んだ曲だけが、その1つ前の曲をもう一度クリアするまで未解禁になる。
const Story = (() => {
  const DEFAULT = {format:1, tutorial:{song:'u:yume_ak - お出迎え', version:'かんたん'}, defaults:[], chapters:[]};

  const keyList = value => Array.isArray(value) ? [...new Set(value.filter(key => typeof key === 'string' && key))] : [];

  function parse(value) {
    if(!value || value.format !== 1 || typeof value !== 'object') return null;
    const tutorial = value.tutorial && typeof value.tutorial.song === 'string' && value.tutorial.song
      ? {song:value.tutorial.song, version:typeof value.tutorial.version === 'string' ? value.tutorial.version : ''} : null;
    const chapters = Array.isArray(value.chapters) ? value.chapters
      .filter(chapter => chapter && typeof chapter === 'object')
      .map((chapter, i) => ({name:typeof chapter.name === 'string' && chapter.name.trim() ? chapter.name.trim() : `${i + 1}章`,
        songs:keyList(chapter.songs)})) : [];
    return {format:1, tutorial, defaults:keyList(value.defaults), chapters};
  }

  function progressOf(value) {
    return {tutorial:value?.tutorial === true, cleared:keyList(value?.cleared), unlocked:keyList(value?.unlocked)};
  }

  // 解禁済みの曲ID。チュートリアル曲は最初から、デフォルト曲と1章の1曲目はチュートリアル後に遊べる。
  function unlocked(config, progress) {
    const keys = new Set();
    if(!config) return keys;
    if(config.tutorial) keys.add(config.tutorial.song);
    if(!progress.tutorial) return keys;
    for(const key of config.defaults) keys.add(key);
    const first = config.chapters.find(chapter => chapter.songs.length)?.songs[0];
    if(first) keys.add(first);
    for(const key of progress.unlocked) keys.add(key);
    return keys;
  }

  // クリアした曲の次（章の最後なら次の章の1曲目）。
  function nextOf(config, key) {
    const chapters = config.chapters;
    for(const [c, chapter] of chapters.entries()) {
      const index = chapter.songs.indexOf(key);
      if(index < 0) continue;
      if(index + 1 < chapter.songs.length) return chapter.songs[index + 1];
      return chapters.slice(c + 1).find(next => next.songs.length)?.songs[0] ?? null;
    }
    return null;
  }

  // 曲をクリアしたときの進行と、新しく解禁された曲ID。解禁されていない曲のクリアは数えない。
  // クリア済みの曲をもう一度クリアしても、後から差し込まれた次の曲を解禁する。
  function afterClear(config, progress, key) {
    const before = unlocked(config, progress);
    if(!before.has(key)) return {progress, newly:[]};
    const next = nextOf(config, key);
    const cleared = progress.cleared.includes(key) ? progress.cleared : [...progress.cleared, key];
    const granted = next && !progress.unlocked.includes(next) ? [...progress.unlocked, next] : progress.unlocked;
    const updated = {...progress, cleared, unlocked:granted};
    return {progress:updated, newly:[...unlocked(config, updated)].filter(id => !before.has(id))};
  }

  function finishTutorial(config, progress) {
    const before = unlocked(config, progress);
    const next = {...progress, tutorial:true};
    return {progress:next, newly:[...unlocked(config, next)].filter(id => !before.has(id))};
  }

  // 曲がどの章の何曲目か（章のフォルダ表示用）。
  function placeOf(config, key) {
    for(const [chapter, entry] of (config?.chapters || []).entries()) {
      const index = entry.songs.indexOf(key);
      if(index >= 0) return {chapter, index, boss:index === entry.songs.length - 1};
    }
    return null;
  }

  return {DEFAULT, parse, progressOf, unlocked, afterClear, finishTutorial, placeOf};
})();

if(typeof module === 'object') module.exports = Story;
