'use strict';
// 「あそぶ」ページ（/play/）は、公開時に index.html から自動で作る。
// index.html を直したときに、このページが使っている名前や目印を消していないかを確かめる。
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');

const root=path.join(__dirname,'..'),read=name=>fs.readFileSync(path.join(root,name),'utf8');
const html=read('index.html'),play=read('play/play.js'),stage=read('play/stage.js');
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const isFunction=name=>new RegExp(`(^|\\n)(async )?function ${escape(name)}\\(`).test(html);
const isDeclared=name=>isFunction(name)||new RegExp(`(^|[\\s;,{])${escape(name)}\\s*=(?!=)`).test(html);

// play.js・stage.js の中で「名前=…=>」と書いて差し替えている関数
const overridden=source=>[...source.matchAll(/^ {2}([a-zA-Z]+)=(?:async)?(?:\([^)]*\)|[a-zA-Z]+)=>/gm)].map(m=>m[1]);

test('差し替える関数が index.html にある',()=>{
  const names=[...overridden(play),...overridden(stage)];
  assert.ok(names.includes('repositoryIndex')&&names.includes('drawPanel')&&names.length>=25,names.join());
  assert.deepEqual(names.filter(name=>!isFunction(name)),[]);
});

test('借りている関数・値が index.html にある',()=>{
  const functions=['$','el','toast','fmtNum','keyLabel','levelText','murechoText','isLocked','ensureAudio','playSE','getAudio','playPreview','stopPreview',
    'effectiveFolders','browseFolders','songInFolder','folderColor','chartsForSlot','isExcluded','showSet','isCompleteSet','selectedChar','applyGains',
    'sealedLockText','sealedAdminOnly','startNormal','rankOf','crownFor','clearLine','optLabel','offsetLine','countUp','visibleTargetEnd','drawNote','rr','easeOut','easeOutBack','wait','saveS'];
  const values=['S','UI','Lib','G','view','ctx','COURSES','COURSE_ICON','CROWN','CROWN_RANK','CHARS_SAVE','UNASSIGNED','REDUCED','TAU','FB','charPanel','charButton',
    'libraryBooting','repositoryLoading','libraryImports'];
  for(const name of [...functions,...values]){
    assert.ok(play.includes(name)||stage.includes(name),`${name} は使われていません（一覧から消してください）`);
    assert.ok(isDeclared(name)||new RegExp(`(const|let) [^;]*[,\\s]${escape(name)}\\s*=`).test(html),`index.html に ${name} がありません`);
  }
  for(const id of ['title','guide','stage','pause','pauseBtns','result','resultCard','pads','stageMenu','cv','toast','charPanel','charPicker','charBtn','fetchGithubStatus'])
    assert.ok(html.includes(`id="${id}"`),`index.html に #${id} がありません`);
});

test('口唱歌は、音符と同じ式で流す',()=>{
  // 音符の速さの式が変わったら、stage.js の drawWords も合わせて直す
  assert.ok(html.includes('sp=S.speed*Math.max(W-jx,lh*7.5)'));
  assert.ok(html.includes('x=jx+(tg.t-now)*tg.speed*sp'));
  assert.ok(stage.includes('sp=S.speed*Math.max(W-L.judgeX,L.laneH*7.5)'));
});

test('index.html から /play/index.html を作れる',()=>{
  const out=fs.mkdtempSync(path.join(os.tmpdir(),'kasane-play-'));
  try{
    fs.copyFileSync(path.join(root,'index.html'),path.join(out,'index.html'));
    fs.cpSync(path.join(root,'play'),path.join(out,'play'),{recursive:true});
    const run=`import sys;sys.dont_write_bytecode=True;sys.path.insert(0,sys.argv[1]);import build;from pathlib import Path;print(build.build_play(Path(sys.argv[2])))`;
    const python=process.platform==='win32'?'python':'python3';
    assert.equal(execFileSync(python,['-c',run,__dirname,out],{encoding:'utf8'}).trim(),'True');
    const page=fs.readFileSync(path.join(out,'play/index.html'),'utf8');
    assert.match(page,/<html class="kp" lang="ja"/);
    assert.match(page,/<head><base href="\.\.\/">/);
    assert.ok(page.indexOf('<base ')<page.search(/\s(src|href)="(?!\.\.\/)/),'<base> より前に、場所の指定があります');
    for(const file of ['play.css','stage.js','play.js'])assert.match(page,new RegExp(`"play/${escape(file)}\\?v=[0-9a-f]{10}"`));
    assert.match(page,/\}\)\(\);\s*installPlayPage\(\);\s*<\/script>/);
    // 差し込んだ部分のほかは index.html のまま
    assert.ok(page.length-html.length<600);
    // 目印がなくても、公開そのものは止めない
    fs.writeFileSync(path.join(out,'index.html'),'<p>ちがう作り</p>');
    assert.match(execFileSync(python,['-c',run,__dirname,out],{encoding:'utf8'}),/::warning::[\s\S]*False/);
  }finally{fs.rmSync(out,{recursive:true,force:true});}
});
