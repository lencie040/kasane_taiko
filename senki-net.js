'use strict';
// 戦記：同じマップにいる他のプレイヤーの位置を共有する（PeerJS の公開仲介を使う P2P）。
// マップごとに決まった ID（…-<マップ>-hub）を最初に取れた人が中継役になり、
// ほかの人は中継役につないで自分の位置を送り、全員分の位置を受け取る。
// 中継役が抜けたら、残った人がもう一度 ID を取り合って新しい中継役を決める。
function createSenkiNet({namespace='kasane-taiko-senki-v1',onPeers,onStatus,options}={}) {
  const SEND_MS=125, STALE_MS=5000, MAX_PEERS=40;
  const myId=(globalThis.crypto?.randomUUID?.()||String(Math.random()).slice(2)).replace(/-/g,'').slice(0,12);
  let map=null, peer=null, hub=false, hubConn=null, gen=0, retry=0, timer=0, tick=0, me=null;
  const conns=new Map(), others=new Map();
  const peerOptions=Object.assign({debug:0},options||globalThis.KASANE_PEER_OPTIONS||{});

  const status=s=>{try{onStatus?.(s);}catch{}};
  const hubId=m=>`${namespace}-${m}-hub`;
  const num=(v,lim)=>Number.isFinite(v)?Math.max(-lim,Math.min(lim,v)):0;

  // 受け取ったデータは信用せず、形と値の範囲を確かめてから使う
  function clean(d) {
    if(!d||typeof d!=='object'||typeof d.id!=='string'||!/^[0-9a-z]{4,16}$/i.test(d.id))return null;
    const name=typeof d.n==='string'?d.n.replace(/[\u0000-\u001f\u007f]/g,'').slice(0,20):'';
    const img=typeof d.c==='string'&&/^[\w.\-]{1,64}\.(png|jpe?g|webp|gif)$/i.test(d.c)?d.c:null;
    return {id:d.id,n:name||'旅人',c:img,x:num(d.x,400),z:num(d.z,400),r:num(d.r,10),mv:d.mv===true,b:d.b===true,f:d.f===-1?-1:1,
      k:typeof d.k==='number'&&d.k>=0&&d.k<1e6?Math.floor(d.k):0};
  }
  function publish() {
    const now=performance.now(),list=[];
    for(const [key,o] of others){if(now-o.at>STALE_MS)others.delete(key);else list.push(o.s);}
    try{onPeers?.(list.filter(s=>s.id!==myId));}catch{}
  }
  function teardown() {
    for(const c of conns.values()){try{c.close();}catch{}}
    conns.clear();hubConn=null;hub=false;
    const p=peer;peer=null;try{p?.destroy();}catch{}
  }
  function scheduleRetry(g,fast) {
    clearTimeout(timer);
    const delay=fast?300+Math.random()*1500:Math.min(30000,2500*2**retry++);
    timer=setTimeout(()=>{if(g===gen&&map)connect(g);},delay);
  }
  function connect(g) {
    if(typeof Peer!=='function'){status('offline');return;}
    teardown();status('connecting');
    let p;try{p=new Peer(hubId(map),peerOptions);}catch{status('offline');scheduleRetry(g);return;}
    peer=p;
    const claimTimer=setTimeout(()=>{if(g===gen&&peer===p&&!hub){status('offline');teardown();scheduleRetry(g);}},12000);
    p.on('open',()=>{if(g!==gen||peer!==p)return;clearTimeout(claimTimer);hub=true;retry=0;status('online');});
    p.on('connection',c=>{
      if(g!==gen||peer!==p||!hub){try{c.close();}catch{}return;}
      if(conns.size>=MAX_PEERS){c.on('open',()=>{try{c.close();}catch{}});return;}
      conns.set(c.peer,c);
      c.on('data',d=>{const s=clean(d);if(s&&s.id!==myId)others.set(c.peer,{s,at:performance.now()});});
      const drop=()=>{conns.delete(c.peer);others.delete(c.peer);publish();};
      c.on('close',drop);c.on('error',drop);
    });
    p.on('disconnected',()=>{if(g===gen&&peer===p&&hub){try{p.reconnect();}catch{}}});
    p.on('error',e=>{
      if(g!==gen||peer!==p)return;clearTimeout(claimTimer);
      if(e?.type==='unavailable-id'&&!hub){try{p.destroy();}catch{}peer=null;asClient(g);}
      else if(!hub||e?.type==='network'||e?.type==='server-error'||e?.type==='socket-error'){status('offline');teardown();scheduleRetry(g);}
    });
  }
  function asClient(g) {
    let p;try{p=new Peer(peerOptions);}catch{status('offline');scheduleRetry(g);return;}
    peer=p;hub=false;
    p.on('open',()=>{
      if(g!==gen||peer!==p)return;
      const c=p.connect(hubId(map),{serialization:'json'});hubConn=c;
      const fail=setTimeout(()=>{if(g===gen&&hubConn===c&&!c.open){teardown();scheduleRetry(g,true);}},8000);
      c.on('open',()=>{clearTimeout(fail);if(g!==gen)return;retry=0;status('online');});
      c.on('data',d=>{
        if(g!==gen||!d||d.t!=='w'||!Array.isArray(d.list))return;
        const now=performance.now();others.clear();
        for(const raw of d.list.slice(0,MAX_PEERS)){const s=clean(raw);if(s&&s.id!==myId)others.set(s.id,{s,at:now});}
        publish();
      });
      c.on('close',()=>{if(g!==gen||hubConn!==c)return;teardown();others.clear();publish();scheduleRetry(g,true);});
    });
    p.on('error',e=>{
      if(g!==gen||peer!==p)return;
      teardown();
      // 中継役がいない（抜けた直後など）ときは、すぐに自分が中継役になれるか試す
      scheduleRetry(g,e?.type==='peer-unavailable');
    });
  }
  function loop() {
    if(!map||!me)return;
    const msg={...me,id:myId};
    if(hub){
      const list=[msg];for(const o of others.values())list.push(o.s);
      const packet={t:'w',list};
      for(const c of conns.values()){if(c.open){try{c.send(packet);}catch{}}}
      publish();
    }else if(hubConn?.open){try{hubConn.send(msg);}catch{}}
    else publish();
  }
  return {
    id:myId,
    join(m){
      if(map===m&&peer)return;
      gen++;clearTimeout(timer);teardown();others.clear();publish();
      map=m;retry=0;connect(gen);
      clearInterval(tick);tick=setInterval(loop,SEND_MS);
    },
    leave(){gen++;clearTimeout(timer);clearInterval(tick);tick=0;teardown();map=null;others.clear();publish();status('idle');},
    update(state){me=state;},
    get count(){return others.size;},
  };
}
if(typeof module!=='undefined')module.exports={createSenkiNet};
