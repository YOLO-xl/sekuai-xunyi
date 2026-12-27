const {Engine,day}=require('./engine');
const {createResult}=require('./result');
const Telemetry=require('./telemetry');
const {buildSharePayload,parseChallenge}=require('./share');
const {getShareImage,cachedShareImage}=require('./share-image');
const Renderer=require('./renderer'),Reward=require('./ad'),Board=require('./board'),Progression=require('./progression');
module.exports=function createApp(wx,config,clock,scheduler){
 const a={engine:new Engine(),config,board:new Board(wx,config),reward:new Reward(wx,config.adUnitId),screen:'menu',busy:false,token:null,message:'',pendingResult:false,currentResult:null,roundStartedAt:0,hidden:false,frame:null,version:0,rankMode:'classic',rankDate:day(),rankPage:0,rankState:'empty',rankData:{rows:[],mine:null},rankVersion:0,recordMode:'',recordPage:0,recordData:{rows:[],total:0,page:0,hasNext:false},selectedRecord:null,newRecord:false,bestBefore:0,returnScreen:'menu',diagnostics:[],newAchievements:[],lastEndReason:'',now:clock||(()=>Date.now())};
 const trace=(event,detail)=>{try{a.diagnostics.push({at:Date.now(),screen:a.screen,event,detail:String(detail||'')});if(a.diagnostics.length>30)a.diagnostics.shift();wx.setStorageSync&&wx.setStorageSync('xy-diagnostics-v1',a.diagnostics)}catch(_){}};
 a.trace=trace;
 a.reportError=(source,error)=>{const message=error&&error.stack?error.stack:error&&error.message?error.message:String(error);trace('ERROR '+source,message);a.message='运行异常：'+String(message).slice(0,90);a.draw()};
 if(wx.onError)wx.onError(err=>a.reportError('onError',err));
 if(wx.onUnhandledRejection)wx.onUnhandledRejection(info=>a.reportError('unhandledRejection',info&&info.reason||info));
 // --- Privacy authorization (WeChat) ---
 // Cloud use (leaderboard session, aggregate funnel upload) waits for the
 // user's privacy agreement. Declining keeps the game fully local; the
 // prompt is re-offered when the player tries to submit/view the cloud
 // board. Environments without the privacy APIs keep the old behavior.
 a.privacyState='';try{a.privacyState=(wx.getStorageSync&&wx.getStorageSync('xy-privacy-v1'))||''}catch(_){}
 a.privacyNeeded=typeof wx.requirePrivacyAuthorize==='function'||typeof wx.onNeedPrivacyAuthorization==='function';
 a.privacyAgreed=()=>!a.privacyNeeded||a.privacyState==='agreed';
 a.setPrivacy=s=>{a.privacyState=s;try{wx.setStorageSync&&wx.setStorageSync('xy-privacy-v1',s)}catch(_){}if(s==='agreed'){a.flushAppOpen&&a.flushAppOpen();if(a.telemetry)a.telemetry.flushUploads()}};
 // System privacy state is authoritative: a revoked agreement clears the
 // local cache, and app_open is only reported after the state is known.
 a.privacyConfirmed=!wx.getPrivacySetting;
 a._appOpenPending=true;
 a.flushAppOpen=()=>{if(!a._appOpenPending||!a.telemetry)return;a._appOpenPending=false;a.telemetry.track('app_open')};
 if(wx.getPrivacySetting)try{wx.getPrivacySetting({success:r=>{
   if(r&&r.needAuthorization===false){if(a.privacyState!=='agreed')a.setPrivacy('agreed')}
   else if(a.privacyState==='agreed')a.setPrivacy('');
   a.privacyConfirmed=true;a.flushAppOpen();
 },fail:()=>{a.privacyConfirmed=true;a.flushAppOpen()}})}catch(_){a.privacyConfirmed=true}
 const privacyModal=done=>{if(!wx.showModal){done(false);return}wx.showModal({title:'隐私授权',content:'同意后将调用云函数：用微信标识哈希做排行榜去重与限速，并上报不带身份的聚合事件计数。拒绝可纯本地游玩，不影响玩法。',confirmText:'同意',cancelText:'拒绝',success:r=>done(!!r.confirm),fail:()=>done(false)})};
 let privacyPromise=null;
 if(wx.onNeedPrivacyAuthorization)try{wx.onNeedPrivacyAuthorization(resolve=>{
  if(a.privacyState==='agreed'){resolve({event:'agree',buttonId:'xy-privacy-agree'});return}
  privacyModal(ok=>{a.setPrivacy(ok?'agreed':'declined');resolve(ok?{event:'agree',buttonId:'xy-privacy-agree'}:{event:'disagree'})});
 })}catch(_){}
 a.ensurePrivacy=()=>{
  if(a.privacyAgreed())return Promise.resolve(true);
  if(privacyPromise)return privacyPromise;
  privacyPromise=new Promise(done=>{
   const finish=ok=>{privacyPromise=null;done(ok)};
   if(wx.requirePrivacyAuthorize){
    try{wx.requirePrivacyAuthorize({success:()=>{a.setPrivacy('agreed');finish(true)},fail:()=>{if(a.privacyState!=='agreed')a.setPrivacy('declined');finish(a.privacyState==='agreed')}})}
    catch(_){finish(false)}
   }else privacyModal(ok=>{a.setPrivacy(ok?'agreed':'declined');finish(ok)});
  });
  return privacyPromise;
 };
  // Color-vision assist: corner marker on the odd tile. Persisted locally;
 // rounds played with it on are marked non-rankable (fairness).
 a.a11yAssist=false;try{const v=wx.getStorageSync&&wx.getStorageSync('xy-a11y-v1');a.a11yAssist=!!(v&&v.assist)}catch(_){}
 a.toggleA11y=()=>{a.a11yAssist=!a.a11yAssist;try{wx.setStorageSync&&wx.setStorageSync('xy-a11y-v1',{assist:a.a11yAssist})}catch(_){}
  a.message=a.a11yAssist?'色觉辅助已开：目标块带角标，本局不计排行榜':'色觉辅助已关';a.draw()};
 const info=()=>{const base=wx.getWindowInfo?wx.getWindowInfo():wx.getSystemInfoSync();try{if(wx.getMenuButtonBoundingClientRect)base.menuButton=wx.getMenuButtonBoundingClientRect()}catch(_){}return base};a.renderer=new Renderer(wx.createCanvas(),info(),wx.createCanvas?()=>wx.createCanvas():null);a.telemetry=new Telemetry(wx,undefined,name=>a.board.enabled&&a.privacyAgreed()?a.board.call('event',{name}):null);if(a.privacyConfirmed)a.flushAppOpen();
 const schedule=scheduler||(wx.requestAnimationFrame?{set:f=>wx.requestAnimationFrame(f),clear:id=>{if(wx.cancelAnimationFrame)wx.cancelAnimationFrame(id)}}:{set:f=>setTimeout(f,16),clear:id=>clearTimeout(id)});
 // Rewarded ads: structure first, placements hidden until monetization is
 // actually on with a real ad unit. No simulated rewards, ever.
 a.canReward=kind=>config.monetizationEnabled===true&&!!config.adUnitId&&a.board.storage.progression.canAdReward(kind||'');
 a.showReward=async kind=>{if(!a.canReward(kind))return false;const earned=await a.reward.show();if(earned)a.board.storage.progression.recordAdReward(kind);return earned};
 a.key=()=>a.board.storage.bestKey(a.engine.mode,a.engine.date);
 a.best=()=>a.board.storage.best(a.engine.mode,a.engine.date);
 a.commit=()=>{
  if(!a.pendingResult)return a.currentResult;
  if(!a.currentResult){
   try{a.currentResult=createResult(a.engine,{startedAt:a.engine.startedAt,endedAt:a.engine.endedAt||Date.now(),endReason:a.engine.endReason,continueCount:a.engine.continueCount})}
   catch(err){a.message=`成绩生成失败：${err.message}`;return null}
  }
  const unlockedBefore=new Set(a.board.storage.progression.snapshot().unlocked||[]);
  const saved=a.board.storage.saveResult(a.currentResult);
  if(saved){const after=a.board.storage.progression.snapshot();a.newAchievements=(after.achievements||[]).filter(item=>item.unlocked&&!unlockedBefore.has(item.id));a.pendingResult=false;a.message=a.currentResult.status.practice?'每日练习局成绩已保存到本机历史':a.currentResult.status.assisted?'辅助成绩已保存到本机历史':'本局成绩已保存';return saved}
  a.message='本机存储失败，本局成绩暂未保存';return null
 };
 a.draw=()=>a.renderer.draw(a);a.destroy=()=>{a.hidden=true;a.stop()};a.stop=()=>{if(a.frame!==null)schedule.clear(a.frame);a.frame=null};
 a.loop=()=>{a.frame=null;if(a.hidden)return;if(a.screen==='game'&&a.privacyPrompting){a.draw();a.frame=schedule.set(a.loop);return}if(a.screen==='game'){const t=a.now();if(a.reveal){if(t>=a.reveal.until){a.reveal=null;a.finishRound();return}}else{const alive=a.engine.tick(t,Date.now());if(!alive){trace('AUTO_END',`mode=${a.engine.mode}; now=${t}; deadline=${a.engine.deadline}; running=${a.engine.running}; reason=${a.engine.endReason}`);a.end();if(a.screen!=='game')return}}}a.draw();if(a.screen==='game'&&!a.busy)a.frame=schedule.set(a.loop)};
 a.start=async mode=>{
  trace('START_REQUEST',`mode=${mode}; screen=${a.screen}; busy=${a.busy}`);
  if(!['classic','levels','daily','speed','memory','chaos','endless'].includes(mode)){trace('START_REJECTED',`invalid mode=${mode}`);return}
  if(a.busy)return;
  if(a.reveal){a.reveal=null;a.finishRound()}
  if(a.pendingResult&&!a.commit()){a.draw();return}
  a.stop();
  const version=++a.version;trace('START_INIT',`mode=${mode}; version=${version}; now=${a.now()}`);a.token=null;a.sessionPending=false;a.doubled=false;a.roundPoints=0;
  // Daily card doubles as check-in: tapping daily signs in first.
  let checkinNotice='';
  if(mode==='daily'){const r=a.board.storage.progression.checkIn();if(r.ok)checkinNotice=`签到成功 +${r.reward+r.bonus} 积分 · 连续 ${r.state.streak} 天`;}
  try{
   // Local round starts immediately; privacy prompt + cloud session run
   // async and bind late. Weak network never blocks the first tap.
   const nextEngine=new Engine();
   const progressionSnapshot=a.board.storage.progression.snapshot();
   const savedLevel=progressionSnapshot.levelUnlocked||0;
   const levelStart=mode==='levels'&&savedLevel<45?savedLevel:0;
   nextEngine.start(mode,a.now(),undefined,day(),Date.now(),levelStart);
   if(mode==='daily')nextEngine.practice=!a.board.storage.claimDailyOfficial(nextEngine.date||day());
   nextEngine.a11yAssisted=!!a.a11yAssist;
   nextEngine.levelStars=Array.isArray(progressionSnapshot.levelBestStars)?progressionSnapshot.levelBestStars.slice(0,45):Array(45).fill(0);
   nextEngine.totalStars=Number(progressionSnapshot.totalStars)||0;
   a.engine=nextEngine;a.telemetry.track('game_start',mode);if(mode==='daily')a.telemetry.track('daily_start',mode);trace('START_READY',`mode=${mode}; size=${nextEngine.size}; colors=${nextEngine.colors.length}; deadline=${nextEngine.deadline}; running=${nextEngine.running}`);a.roundStartedAt=nextEngine.startedAt;
   a.currentResult=null;a.pendingResult=false;a.feedback=null;a.newAchievements=[];
   a.busy=false;a.screen='game';
   // First-ever round stays purely local: no privacy prompt before the
   // player has even seen the game. Authorization is asked at result /
   // leaderboard time, in the submit context.
   const firstRound=a.board.storage.history().length===0&&!(progressionSnapshot.rounds>0);
   const cloudMode=a.board.enabled&&['classic','levels','daily'].includes(mode)&&!firstRound;
   a.message=checkinNotice||(nextEngine.practice?'每日练习局 · 不计排行榜，半分奖励':cloudMode?(a.privacyAgreed()?'云端场次建立中…':'未授权隐私，本轮纯本地游玩'):'本机挑战，不向网络提交');
   a.loop();
   if(cloudMode){
    a.sessionPending=true;
    const promptStartedAt=a.now();
    a.sessionPromise=(async()=>{
     try{
      if(a.privacyNeeded&&a.privacyState===''){
       a.privacyPrompting=true;
       const ok=await a.ensurePrivacy();
       a.privacyPrompting=false;
       // Do not charge prompt time against the round timer.
       const shift=Math.max(0,a.now()-promptStartedAt);
       if(version===a.version&&shift>0){a.engine.deadline+=shift;if(a.engine.previewUntil)a.engine.previewUntil+=shift}
       if(!ok){if(version===a.version&&a.screen==='game')a.message='未授权隐私，本轮纯本地游玩';return}
      }
      if(!a.privacyAgreed())return;
      const data=await a.board.call('session',{mode});
      if(version!==a.version)return;
      a.token=data&&data.token||null;
      if(a.token&&a.screen==='result'&&!a.engine.practice){a.message='云端场次已建立，可提交排行榜';a.draw()}
      else if(a.token&&a.screen==='game'&&a.message==='云端场次建立中…')a.message='云端场次已建立';
     }catch(_){
      if(version===a.version&&a.screen==='game')a.message='云服务不可用，本轮仅离线练习';
      else if(version===a.version&&a.screen==='result'&&!a.token)a.message='云端未连接，本轮无共享提交资格';
     }finally{
      if(version===a.version)a.sessionPending=false;
     }
    })();
   }else a.sessionPromise=Promise.resolve();
  }catch(err){
   if(version!==a.version)return;
   a.busy=false;trace('START_ERROR',err&&err.stack||err);a.message='新一局启动失败，请重试或返回首页';
   a.draw();
  }
 };
 a.choose=i=>{if(a.screen!=='game'||a.hidden||a.busy||a.reveal)return;
  if(a.engine.mode==='memory'&&a.engine.phase==='preview'){a.message='记住发光的位置，高亮消失后再点';a.draw();return}const t=a.now(),before=a.engine.score,shieldBefore=!!a.engine.effects.shield,correct=a.engine.choose(i,t,Date.now());a.feedback={kind:correct?'hit':'miss',index:i,at:t,points:correct?a.engine.score-before:0,combo:a.engine.combo};a.message=correct?`找到了！共发现 ${a.engine.found} 块`:shieldBefore?'保护抵消了这次错误':a.engine.mode==='levels'?'再看一眼，试试另一块。':a.engine.mode==='endless'?`点错扣 1 命，还剩 ${Math.max(0,a.engine.lives)} 命`:`点错了，扣 ${a.engine.mode==='speed'?'0.5':'1'} 秒`;try{if(wx.vibrateShort)wx.vibrateShort(correct?{type:'light'}:{type:'medium'})}catch(_){try{wx.vibrateShort&&wx.vibrateShort()}catch(__){}}if(!a.engine.running)a.end();else a.draw()};
 a.end=()=>{if(a.screen!=='game'||a.busy)return;if(a.reveal){a.reveal=null;a.finishRound();return}if(a.engine.running)a.engine.finish('quit',Date.now());const reason=a.engine.endReason;if((reason==='timeout'||reason==='failed')&&a.engine.targets&&a.engine.targets.length){a.reveal={targets:a.engine.targets.slice(),until:a.now()+800};a.message='正确答案在这里';trace('REVEAL',`mode=${a.engine.mode}; reason=${reason}`);a.stop();a.loop();return}a.finishRound()};
 a.finishRound=()=>{if(a.screen!=='game')return;if(a.renderer)a.renderer._snapCache=null;a.stop();trace('END_REQUEST',`mode=${a.engine.mode}; running=${a.engine.running}; reason=${a.engine.endReason}; found=${a.engine.found}`);if(a.engine.running)a.engine.finish('quit',Date.now());a.stop();a.bestBefore=a.board.storage.best(a.engine.mode,a.engine.date);a.newRecord=(!a.engine.assisted||a.engine.revived||a.engine.continued)&&!a.engine.practice&&!a.engine.itemAssisted&&a.engine.score>a.bestBefore;a.screen='result';a.telemetry.track(a.engine.endReason==='completed'||a.engine.endReason==='timeout'?'game_complete':a.engine.endReason==='failed'?'game_fail':'game_quit',a.engine.mode);a.lastEndReason=a.engine.endReason||'unknown';trace('RESULT_SCREEN',`mode=${a.engine.mode}; reason=${a.lastEndReason}; found=${a.engine.found}; score=${a.engine.score}`);a.pendingResult=true;a.prewarmShareImage();
  a.roundPoints=Progression.roundPoints({mode:a.engine.mode,result:{found:a.engine.found,levelsCleared:a.engine.levelsCleared},status:{practice:a.engine.practice}});
  // Defer commit while an ad continue/revive offer is on screen so the
  // round can resume as one record instead of two.
  const adOffer=(a.engine.canContinue()||a.engine.canRevive()||a.engine.canEndlessRevive())&&a.canReward(a.engine.canContinue()?'continue':'revive');
  if(!adOffer)a.commit();if(!a.pendingResult)a.message=a.engine.practice?'每日练习局 · 不计排行榜':a.engine.itemAssisted?'道具辅助局，不参与共享排行榜':a.engine.assisted?'看广告续命/续关局 · 计本机最佳与积分，不进云榜':a.board.enabled?(a.token?'自愿提交后公开昵称和分数':a.sessionPending?'云端场次建立中，建立后可提交排行榜':'本轮离线，没有云端场次，无提交资格'):'未配置云环境，当前仅本机记录';a.draw()};
 a.home=()=>{if(a.busy)return;if(a.reveal){a.reveal=null;a.finishRound()}if(a.pendingResult&&!a.commit()){a.draw();return}a.stop();a.version++;a.screen='menu';a.draw()};
 a.continue=async()=>{if(a.busy||!a.canReward('continue')||!a.engine.canContinue())return;a.busy=true;a.draw();const version=a.version;const earned=await a.showReward('continue');if(version!==a.version)return;if(!earned){a.busy=false;a.message='广告未完成或不可用，不发放奖励';a.draw();return}if(!a.engine.continue()){a.busy=false;return}a.pendingResult=false;a.currentResult=null;if(a.sessionPending&&a.sessionPromise)await a.sessionPromise;if(a.token){try{await a.board.call('continue',{token:a.token})}catch(_){a.token=null}}if(version!==a.version)return;a.busy=false;a.screen='game';a.message='续关成功 · 恢复 1 次机会，积分星星照常计，不进云榜';a.stop();a.loop()};
 a.revive=async()=>{if(a.busy||a.screen!=='result'||!a.canReward('revive')||!a.engine.canRevive())return;a.busy=true;a.draw();const version=a.version;const earned=await a.showReward('revive');if(version!==a.version)return;if(!earned){a.busy=false;a.message='广告未完成或不可用，不发放奖励';a.draw();return}if(!a.engine.revive(a.now())){a.busy=false;return}a.pendingResult=false;a.currentResult=null;a.doubled=false;if(a.sessionPending&&a.sessionPromise)await a.sessionPromise;if(a.token){try{await a.board.call('continue',{token:a.token})}catch(_){a.token=null}}if(version!==a.version)return;a.busy=false;a.screen='game';a.message='续命成功 · +10 秒，计本机最佳不进云榜';a.stop();a.loop()};
 a.endlessRevive=async()=>{if(a.busy||a.screen!=='result'||!a.canReward('revive')||!a.engine.canEndlessRevive())return;a.busy=true;a.draw();const version=a.version;const earned=await a.showReward('revive');if(version!==a.version)return;if(!earned){a.busy=false;a.message='广告未完成或不可用，不发放奖励';a.draw();return}if(!a.engine.reviveLife()){a.busy=false;return}a.pendingResult=false;a.currentResult=null;a.doubled=false;a.busy=false;a.screen='game';a.message='续命成功 · +1 命，计本机最佳与积分';a.stop();a.loop()};
 a.doublePoints=async()=>{if(a.busy||a.screen!=='result'||a.doubled||!(a.roundPoints>0)||!a.canReward('double'))return;if(a.engine.canRevive()||a.engine.canContinue()||a.engine.canEndlessRevive()){a.message='先决定是否续命/续关，再翻倍';a.draw();return}if(a.pendingResult&&!a.commit()){a.draw();return}a.busy=true;a.draw();const version=a.version;const earned=await a.showReward('double');if(version!==a.version)return;a.busy=false;if(!earned){a.message='广告未完成或不可用，不发放奖励';a.draw();return}a.doubled=true;a.board.storage.progression.grantPoints(a.roundPoints);a.message=`积分翻倍成功：+${a.roundPoints} 积分`;a.draw()};
 a.claimFreeItem=async type=>{if(a.busy||!a.canReward('item'))return;a.busy=true;a.draw();const earned=await a.showReward('item');a.busy=false;if(!earned){a.message='广告未完成或不可用，不发放奖励';a.draw();return}a.board.storage.progression.grantItem(type);a.message='免费道具已到账';a.draw()};
 a.repairStreak=async()=>{if(a.busy||!a.canReward('repair'))return;const snap=a.board.storage.progression.snapshot();if(!snap.canRepairStreak){a.message='当前没有可补签的连续天数';a.draw();return}a.busy=true;a.draw();const earned=await a.showReward('repair');a.busy=false;if(!earned){a.message='广告未完成或不可用，不发放奖励';a.draw();return}const r=a.board.storage.progression.repairStreak();a.message=r.ok?`补签成功：连续 ${r.streak} 天保住了，今天签到或打每日即可延续`:r.reason;a.draw()};
 a.submit=async()=>{const e=a.engine;if(a.busy||e.practice)return;
  if(a.sessionPending&&a.sessionPromise)await a.sessionPromise;
  if(!a.token&&a.board.enabled&&e.rankable()&&!a.privacyAgreed()){
   const ok=await a.ensurePrivacy();
   a.message=ok?'已授权隐私，下一局起可提交云端排行榜':'未授权隐私，成绩仅保存在本机';a.draw();return;
  }
  if(!a.token||!e.rankable())return;a.busy=true;a.draw();wx.showModal({title:'自愿公开提交',content:'确认后公开昵称与最佳分数，并用云端微信标识去重；勿填姓名/联系方式。提交后本轮不能续关。',editable:true,placeholderText:'自选昵称 1–16 字',fail:()=>{a.busy=false;a.draw()},success:async r=>{a.busy=false;if(!r.confirm){a.draw();return}const nickname=(r.content||'').trim();if(!nickname||[...nickname].length>16||/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(nickname)){a.message='昵称需 1–16 字且无控制字符';a.draw();return}a.busy=true;e.rankLocked=true;a.commit();a.draw();try{const title=(a.board.storage.progression.snapshot().currentTitle||{}).name||'';const data=await a.board.call('submit',{token:a.token,nickname,title,score:e.score,found:e.found,maxCombo:e.maxCombo,mistakes:e.mistakes,assisted:e.assisted});a.token=null;a.message=data.improved?'已更新云端个人最佳':'已提交，保留云端更高的个人最佳'}catch(err){a.message=err.message}a.busy=false;a.draw()}})};
 a.openModes=()=>{if(a.busy)return;a.screen='modes';a.draw()};
 a.backModes=()=>{a.screen='menu';a.draw()};
 a.reauthorizePrivacy=async()=>{if(a.busy)return;const ok=await a.ensurePrivacy();a.message=ok?'已授权隐私，可查看云端排行榜':'未授权隐私，仍仅显示本机记录';if(a.screen==='board')a.loadBoard();else a.draw()};
 a.openBoard=mode=>{if(a.busy)return;a.returnScreen=a.screen;a.rankMode=['classic','levels','daily'].includes(mode)?mode:'classic';a.rankDate=a.rankMode==='daily'&&a.engine.mode==='daily'&&a.engine.date?a.engine.date:day();a.rankPage=0;a.screen='board';a.message='';if(a.board.enabled&&a.privacyNeeded&&a.privacyState===''){a.rankState='loading';a.ensurePrivacy().then(()=>{if(a.screen==='board')a.loadBoard()})}else a.loadBoard()};
 a.changeBoard=mode=>{if(a.busy)return;a.rankMode=mode;a.rankDate=day();a.rankPage=0;a.loadBoard()};
 a.page=delta=>{if(a.busy)return;a.rankPage=Math.max(0,Math.min(3,a.rankPage+delta));a.loadBoard()};
 a.loadBoard=async()=>{const id=++a.rankVersion;a.rankState='loading';a.busy=true;a.draw();try{const data=a.board.enabled&&a.privacyAgreed()?await a.board.call('leaderboard',{mode:a.rankMode,date:a.rankMode==='daily'?a.rankDate:'',page:a.rankPage}):a.board.local(a.rankMode,a.rankDate,a.rankPage);if(id!==a.rankVersion)return;a.rankData=data;a.rankState=a.rankData.rows.length?'ready':'empty'}catch(err){if(id!==a.rankVersion)return;a.rankState='error';a.rankError=err.message}a.busy=false;if(a.screen==='board')a.draw()};
 a.backBoard=()=>{a.rankVersion++;a.busy=false;a.screen=a.returnScreen;a.message='';a.draw()};
 a.deleteMine=()=>{if(a.busy)return;wx.showModal({title:'删除我的记录',content:'删除本机成绩，以及已配置云环境内属于你的所有榜单成绩和场次。操作不可撤销。继续？',success:async r=>{if(!r.confirm)return;a.busy=true;a.draw();try{if(a.board.enabled&&!a.privacyAgreed())await a.ensurePrivacy();if(a.board.enabled&&a.privacyAgreed())await a.board.call('deleteMine');a.board.storage.clear();a.token=null;a.pendingResult=false;a.currentResult=null;if(a.engine.mode)a.engine.rankLocked=true;a.message='已删除记录；服务器保留最小限速状态'}catch(err){a.message=err.message}a.busy=false;a.loadBoard()}})};
 a.openRecords=from=>{if(a.busy)return;a.returnScreen=from||a.screen;a.recordMode='';a.recordPage=0;a.screen='records';a.loadRecords()};
 a.loadRecords=()=>{const data=a.board.storage.records(a.recordMode,a.recordPage,4);a.recordData=data;a.recordPage=data.page;a.draw()};
 a.changeRecordMode=mode=>{a.recordMode=mode;a.recordPage=0;a.loadRecords()};
 a.pageRecords=delta=>{a.recordPage=Math.max(0,a.recordPage+delta);a.loadRecords()};
 a.openRecordDetail=id=>{const row=a.board.storage.history().find(item=>item.id===id);if(!row)return;a.selectedRecord=row;a.screen='recordDetail';a.draw()};
 a.backRecordDetail=()=>{a.screen='records';a.loadRecords()};
 a.deleteRecord=id=>{if(a.busy)return;wx.showModal({title:'删除这条成绩？',content:'仅删除本机这条历史记录。若它是个人最佳，个人最佳将按剩余有效成绩重新计算。此操作不可撤销。',success:r=>{if(!r.confirm)return;const ok=a.board.storage.deleteRecord(id);a.message=ok?'这条成绩已删除':'删除失败，请检查本机存储空间';a.selectedRecord=null;a.screen='records';a.loadRecords()}})};
 a.backRecords=()=>{a.screen=a.returnScreen;a.draw()};
 a.openShop=from=>{if(a.busy)return;a.returnScreen=from||a.screen;a.screen='shop';a.draw()};
 a.buyShop=id=>{const r=a.board.storage.progression.purchase(id);a.message=r.ok?'兑换成功':r.reason;a.draw()};
 a.equipTheme=id=>{a.message=a.board.storage.progression.equipTheme(id)?'主题已切换':'尚未解锁该主题';a.draw()};
 a.equipCosmetic=id=>{a.message=a.board.storage.progression.equipCosmetic(id)?'展示已更新':'尚未解锁该展示';a.draw()};
 a.useItem=type=>{if(a.screen!=='game'||a.busy)return;const p=a.board.storage.progression;if(!p.consumeItem(type)){a.message=a.canReward('item')?'道具库存为 0 · 商店可兑换或看广告免费领':'道具库存为 0 · 到成长中心商店用积分兑换';a.draw();return}if(!a.engine.useItem(type,a.now())){p.refundItem(type);a.message='当前模式不能使用该道具';a.draw();return}a.message=({hint:'已标记一个目标',freeze:'时间延长 5 秒',shield:'下一次错误不扣机会'})[type];a.trace('ITEM_USED',type);a.telemetry.track('item_use',type);a.draw()};
 a.openRetention=()=>{if(a.busy)return;a.screen='retention';a.draw()};
 a.checkIn=()=>{const r=a.board.storage.progression.checkIn();a.message=r.ok?`签到成功：+${r.reward} 积分${r.bonus?`，连续签到奖励 +${r.bonus}`:''}`:r.reason;a.draw()};
 a.claimWeekly=id=>{const r=a.board.storage.progression.claimWeekly(id);a.message=r.ok?'周任务奖励已领取':r.reason;a.draw()};
 a.openProgression=from=>{if(a.busy)return;a.returnScreen=from||a.screen;a.screen='progression';a.progressionData=a.board.storage.progression.snapshot();a.draw()};
 a.backProgression=()=>{a.screen=a.returnScreen;a.draw()};
 a.openAchievementGallery=()=>{if(a.busy)return;a.achievementCategory='all';a.achievementPage=0;a.screen='achievementGallery';a.draw()};
 a.closeAchievementGallery=()=>{a.screen='progression';a.draw()};
 a.openTitleGallery=()=>{if(a.busy)return;a.screen='titleGallery';a.draw()};
 a.closeTitleGallery=()=>{a.screen='progression';a.draw()};
 a.equipTitle=id=>{const ok=a.board.storage.progression.equipTitle(id);a.message=ok?(id?'称号已佩戴':'已取消称号'):'该称号尚未解锁';a.draw()};
 a.help=()=>wx.showModal({title:'寻异 · 玩法与隐私',content:'找出颜色不同的方块。部分轮次会出现双目标或相近颜色干扰项，干扰项与目标同方向偏色，请选差得最多的那块。限时模式点错扣 1 秒（极速扣 0.5 秒），闯关点错扣一次机会；无尽模式无时限、3 条命，点错扣 1 命但连击不清零，难度持续爬升；规则突变在颜色、形状、大小规则间轮换；记忆模式先记住发光的位置，高亮消失后凭记忆点出。闯关共 45 关、三章，每关 1–3 星：3 星需 0 失误且在软计时内完成（按棋盘大小 12–21 秒），超时完成仍可得 2 星；每日按 UTC+8 同题，当日首局为正式成绩，之后为练习局不计排行榜（半分奖励、计任务进度）。签到与每日共用一个连续天数，点每日卡自动签到。限时模式退后台仍计时。\n本地玩法：成绩与成长保存在本机。云端排行榜：经你隐私授权后，开局/查榜/提交会调用云函数，用微信标识哈希去重与限速；只有主动确认后才公开昵称与成绩，可在榜单页删除。聚合计数：授权后上报启动/开局/完成/分享等事件，只按日期累计次数，不带身份。拒绝授权可纯本地游玩。\n色觉辅助可在首页开关，开启后目标块带角标辅助判读，该局不计排行榜。广告未开通时所有广告入口隐藏；开通后为自愿观看的激励视频（续命/续关/无尽 +1 命/积分翻倍/补签/免费道具，每日上限 5 次），看广告的局计本机最佳与积分、不进云榜。无虚假用户或微信好友榜。',showCancel:false});
 a.shareState=()=>({mode:a.engine.mode,score:a.engine.score,found:a.engine.found,stars:a.engine.totalStars,date:a.engine.date,title:(a.board.storage.progression.snapshot().currentTitle||{}).name||''});
 a.sharePayload=()=>{const state=a.shareState();return buildSharePayload(Object.assign({},state,{imageUrl:cachedShareImage(state)||undefined}))};
 a.prewarmShareImage=state=>{try{getShareImage(wx,state||a.shareState(),a.renderer&&a.renderer.canvas)}catch(_){}};
 a.share=()=>{a.telemetry.track('share_attempt',a.engine.mode||'');if(wx.shareAppMessage)wx.shareAppMessage(a.sharePayload())};
 a.shareFriendChallenge=()=>{
  // Home entry always challenges on today's daily puzzle, never on stale
  // state from a previous round. Score = today's official best if played.
  const today=day(),score=a.board.storage.best('daily',today);
  let found=0;
  if(score>0){const row=a.board.storage.history().find(r=>r.mode==='daily'&&r.date===today&&a.board.storage.isEligible(r)&&a.board.storage.scoreOf(r)===score);found=row&&row.result?row.result.found:0}
  a.telemetry.track('share_attempt','daily');
  const state={mode:'daily',score,found,date:today,invite:!(score>0),title:(a.board.storage.progression.snapshot().currentTitle||{}).name||''};a.prewarmShareImage(state);
  if(wx.shareAppMessage)wx.shareAppMessage(buildSharePayload(Object.assign({},state,{imageUrl:cachedShareImage(state)||undefined})));
 };
 a.applyChallenge=query=>{const c=parseChallenge(query,day());if(!c)return false;a.challenge=c;
  // share_open counts once per distinct challenge link on this device.
  try{const key=`${c.mode}:${c.score}:${c.date}`;const seen=(wx.getStorageSync&&wx.getStorageSync('xy-share-open-v1'))||[];
   if(Array.isArray(seen)&&!seen.includes(key)){seen.push(key);wx.setStorageSync&&wx.setStorageSync('xy-share-open-v1',seen.slice(-50));a.telemetry.track('share_open',c.mode)}}
  catch(_){a.telemetry.track('share_open',c.mode)}a.message=c.expired?'好友的每日挑战已过期，来玩今天的同题':c.score>0?`好友在${c.label}得了 ${c.score} 分`:'好友邀请你来找不同';if(a.screen==='menu')a.draw();return true};
 a.startChallenge=()=>{if(a.challenge&&!a.busy)a.start(a.challenge.mode)};
 try{if(wx.showShareMenu)wx.showShareMenu({menus:['shareAppMessage','shareTimeline']})}catch(_){}
 if(wx.onShareAppMessage)wx.onShareAppMessage(()=>a.sharePayload());
 if(wx.onShareTimeline)wx.onShareTimeline(()=>{const p=a.sharePayload();return{title:p.title,query:p.query}});
 try{if(wx.getLaunchOptionsSync)a.applyChallenge((wx.getLaunchOptionsSync()||{}).query)}catch(_){}
 wx.onTouchStart(e=>{if(!a.hidden)a.renderer.touch(e)});wx.onHide(()=>{a.hidden=true;a.stop()});wx.onShow(options=>{a.hidden=false;if(options&&options.query)a.applyChallenge(options.query);a.stop();a.loop()});if(wx.onWindowResize)wx.onWindowResize(()=>{a.renderer.resize(info());a.draw()});
 if(a.renderer.canvas.createImage){const image=a.renderer.canvas.createImage();image.onload=()=>{a.icon=image;a.draw()};image.src='assets/icon.jpg'}
 a.prewarmShareImage({mode:'classic',score:0,found:0});
 a.draw();return a;
};
