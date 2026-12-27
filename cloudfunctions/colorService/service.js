'use strict';
const crypto=require('crypto');
const C={users:'xy_users',sessions:'xy_sessions',best:'xy_best',events:'xy_events'};
const modes=['classic','levels','daily'];
function fail(message){const e=Error(message);e.publicMessage=message;throw e}
function hash(s){return crypto.createHash('sha256').update(s).digest('hex')}
function dateAt(now){return new Date(now+28800000).toISOString().slice(0,10)}
// SEED_SALT (env, set at deploy time, never in repo) makes the daily board
// sequence uncomputable offline. Without it we fall back to the legacy public
// algorithm so local tests run; production MUST set it (see CLOUD-DEPLOYMENT.md).
function dailySeed(day,salt){if(salt)return crypto.createHash('sha256').update(salt+':daily:'+day).digest().readUInt32LE(0);let h=2166136261;for(const c of 'daily:'+day)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0}
function saltedSeed(salt,id){const r=crypto.randomBytes(4).readUInt32LE(0);if(!salt)return r;return (r^crypto.createHash('sha256').update(salt+':classic:'+id).digest().readUInt32LE(0))>>>0}
function partition(mode,date){return mode+':'+date}
const SENSITIVE=['习近平','共产党','法轮功','台独','港独','疆独','藏独','六四','天安门事件','反共','色情','裸聊','约炮','援交','卖淫','嫖娼','赌博','博彩','赌场','六合彩','时时彩','代充','刷单','兼职赚钱','加微信','加qq','微信号','qq号','手机号','电话号码','客服电话','官方客服','管理员','系统通知'];
function name(s){if(typeof s!=='string')fail('请输入昵称');s=s.trim();if([...s].length<1||[...s].length>16||/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(s))fail('昵称需 1–16 字且不能含控制字符');
 const flat=s.toLowerCase().replace(/[\s\-_.·•]/g,'');
 if(SENSITIVE.some(w=>flat.includes(w))||/1[3-9]\d{9}/.test(flat)||/(qq|微信|vx|v信)[:：]?[a-z0-9_]{5,}/.test(flat)||/\d{7,}/.test(flat))fail('昵称含不适宜内容或联系方式，请换一个');
 return s}
function createService(db,options={}){
 const clock=options.now||Date.now,seedSalt=options.seedSalt!==undefined?options.seedSalt:(typeof process!=='undefined'&&process.env?process.env.SEED_SALT:''),ownerSalt=options.ownerSalt!==undefined?options.ownerSalt:(typeof process!=='undefined'&&process.env?process.env.OWNER_SALT:''),token=options.token||(()=>crypto.randomBytes(24).toString('hex'));
 const doc=(database,collection,id)=>database.collection(collection).doc(id);
 async function get(database,collection,id){return (await doc(database,collection,id).get()).data||null}
 async function set(database,collection,id,data){const {_id,_openid,...clean}=data;await doc(database,collection,id).set({data:clean})}
 async function purge(collection,owner){for(let i=0;i<200;i++){const rows=(await db.collection(collection).where({owner}).limit(100).get()).data;if(!rows.length)return;await Promise.all(rows.map(r=>doc(db,collection,r._id).remove()))}fail('数据较多，请再次删除')}
 return async function service(event,context){
 // Timer-triggered cleanup: no user identity in context. Only reachable
 // via cloud timer trigger / console invocation, deletes expired sessions
 // in bounded batches. Normal client calls carry OPENID and are rejected.
 if(event&&event.action==='cleanup'){
  if(context&&context.OPENID)fail('操作无效');
  const nowC=clock(),limit=Math.min(500,Math.max(1,Math.floor(Number(event.limit)||200)));
  let removed=0;
  for(let round=0;round<5&&removed<limit;round++){
   const rows=(await db.collection(C.sessions).where({expires:db.command.lt(nowC)}).limit(Math.min(100,limit-removed)).get()).data;
   if(!rows.length)break;
   await Promise.all(rows.map(r=>doc(db,C.sessions,r._id).remove()));removed+=rows.length;
   if(rows.length<100)break;
  }
  return{removed};
 }
 if(!context||!context.OPENID||!context.APPID)fail('需要真实微信调用身份');
 if(!event||typeof event!=='object'||Array.isArray(event)||Buffer.byteLength(JSON.stringify(event))>2048)fail('请求格式无效或过大');
 const action=event.action;if(!['session','continue','submit','leaderboard','deleteMine','event','cleanup'].includes(action))fail('操作无效');
 const now=clock();
 // OWNER_SALT: changing it remaps every player identity (boards/deletion
 // history orphaned) — set it before launch and never rotate casually.
 const owner=hash((ownerSalt?ownerSalt+':':'')+context.APPID+':'+context.OPENID);
 if(action==='event'){
  // Aggregate funnel counter: date + event name + shard only; no identity
  // is stored in xy_events. Abuse control reuses the per-player rate record
  // (owner hash in xy_users, same as every other action): events get their
  // own stricter 30/min window. share_click stays accepted for old clients;
  // current clients report share_attempt (tap != completed share).
  if(!/^(app_open|game_start|game_complete|game_fail|share_click|share_attempt|share_open)$/.test(String(event.name||'')))fail('事件无效');
  const date=dateAt(now),shard=parseInt(owner.slice(0,2),16)%10,id=`${date}:${event.name}:${shard}`;
  return db.runTransaction(async tx=>{
   let u=await get(tx,C.users,owner)||{epoch:0,window:now,hits:0,deleting:false};
   if(now-(u.eventWindow||0)>=60000){u.eventWindow=now;u.eventHits=0}
   if(u.eventHits>=30)fail('操作频繁，请一分钟后再试');
   if(u.deleting)fail('正在删除数据，请稍后重试');
   u.eventHits=(u.eventHits||0)+1;await set(tx,C.users,owner,u);
   const old=await get(tx,C.events,id);
   await set(tx,C.events,id,{date,name:event.name,shard,count:((old&&old.count)||0)+1,updated:now});
   return{counted:true}});
 }
 // Rate counter and deletion epoch serialize per authenticated player.
 const user=await db.runTransaction(async tx=>{let u=await get(tx,C.users,owner)||{epoch:0,window:now,hits:0,deleting:false};if(now-u.window>=60000){u.window=now;u.hits=0}if(u.hits>=60)fail('操作频繁，请一分钟后再试');if(u.deleting&&action!=='deleteMine')fail('正在删除数据，请稍后重试');u.hits++;await set(tx,C.users,owner,u);return u});
 if(action==='deleteMine'){
 await db.runTransaction(async tx=>{const u=await get(tx,C.users,owner);if(u.deleting&&u.deletingUntil>now)fail('删除正在处理，请一分钟后重试');u.epoch++;u.deleting=true;u.deletingUntil=now+60000;await set(tx,C.users,owner,u)});
 await purge(C.best,owner);await purge(C.sessions,owner);
 await db.runTransaction(async tx=>{const u=await get(tx,C.users,owner);u.deleting=false;u.deletedAt=now;await set(tx,C.users,owner,u)});
 return {deleted:true};
 }
 if(action==='session'){
 if(!modes.includes(event.mode))fail('玩法无效');const mode=event.mode,date=mode==='daily'?dateAt(now):'',id=token(),seed=mode==='daily'?dailySeed(date,seedSalt):saltedSeed(seedSalt,id);
 await db.runTransaction(async tx=>{const u=await get(tx,C.users,owner);if(u.deleting||u.epoch!==user.epoch)fail('身份状态已改变，请重开');await set(tx,C.sessions,id,{owner,epoch:u.epoch,mode,date,seed,started:now,expires:now+7200000,assisted:false,used:false})});
 return {token:id,seed,date};
 }
 if(action==='leaderboard'){
 const mode=event.mode,date=mode==='daily'?(event.date||dateAt(now)):'';if(!modes.includes(mode)|| (mode==='daily'&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)))fail('玩法或日期无效');
 const page=event.page===undefined?0:event.page;if(!Number.isInteger(page)||page<0||page>3)fail('页码无效');const part=partition(mode,date),col=db.collection(C.best);
 const total=(await col.where({part}).count()).total;
 const rows=(await col.where({part}).orderBy('score','desc').orderBy('updated','asc').skip(page*5).limit(5).get()).data;
 const rank=async score=>1+(await col.where({part,score:db.command.gt(score)}).count()).total;
 const output=[];for(const r of rows)output.push({nickname:r.nickname,title:typeof r.title==='string'?r.title:'',score:r.score,rank:await rank(r.score)});
 const mine=await get(db,C.best,hash(owner+':'+part));return {rows:output,page,total,hasNext:page<3&&(page+1)*5<Math.min(total,20),mine:mine?{score:mine.score,title:typeof mine.title==='string'?mine.title:'',rank:await rank(mine.score)}:null,date};
 }
 if(typeof event.token!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(event.token))fail('会话无效');
 return db.runTransaction(async tx=>{
 const u=await get(tx,C.users,owner),s=await get(tx,C.sessions,event.token);
 if(!s||s.owner!==owner||s.epoch!==u.epoch||u.deleting||s.expires<now||s.used)fail('场次无效、过期或已提交');
 if(action==='continue'){if(s.assisted)fail('无法续关或已使用');s.assisted=true;await set(tx,C.sessions,event.token,s);return {assisted:true}}
 if(s.assisted||event.assisted!==false)fail('辅助场次不能排名');
 const nickname=name(event.nickname);const {score,found,maxCombo,mistakes}=event;
 // Equipped title (display only): same content filter as nickname, but an
 // invalid title is dropped instead of blocking the score submission.
 let title='';try{if(typeof event.title==='string'&&event.title.trim())title=name(event.title)}catch(_){title=''}
 if([score,found,maxCombo,mistakes].some(x=>!Number.isInteger(x)||x<0||x>10000))fail('成绩无效');
 let valid=maxCombo<=found&&(found===0||maxCombo>=1)&&found<=(now-s.started)/250+2&&mistakes<=(s.mode==='levels'?90:s.mode==='daily'?90:60);
 // Score scale (gameplay batch 1): per-tile base round(size^2/4) up to 9,
 // combo multiplier up to x4, so one found tile is worth at most 36.
 // 189 = max reachable found over 45 levels (135 rounds incl. double-target rounds).
 if(s.mode==='levels')valid=valid&&found<=189&&mistakes<=90&&score>=found&&score<=found*36;
 else valid=valid&&found<=(s.mode==='daily'?900:600)&&score>=found&&score<=found*36;
 if(!valid)fail('成绩未通过合理性检查');
 const part=partition(s.mode,s.date),id=hash(owner+':'+part),old=await get(tx,C.best,id);
 if(!old||score>old.score)await set(tx,C.best,id,{owner,part,mode:s.mode,date:s.date,nickname,title,score,updated:now});
 else if(old.title!==title||old.nickname!==nickname)await set(tx,C.best,id,{...old,nickname,title});
 s.used=true;await set(tx,C.sessions,event.token,s);return {saved:true,improved:!old||score>old.score,best:Math.max(score,old?old.score:0)};
 });
 };
}
module.exports={createService,C,dateAt,dailySeed,name};
