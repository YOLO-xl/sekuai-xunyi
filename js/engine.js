'use strict';
function day(ms=Date.now()){return new Date(ms+28800000).toISOString().slice(0,10)}
function hash(s){let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0}
function random(seed){let a=seed>>>0;return()=>{a+=0x6D2B79F5;let t=a;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296}}
// Emit #RRGGBB rather than CSS HSL strings: this is the most widely
// interoperable Canvas 2D fillStyle format across WeChat runtime versions.
function hslHex(h,s,l){
 const sat=s/100, light=l/100, c=(1-Math.abs(2*light-1))*sat, x=c*(1-Math.abs((h/60)%2-1)), m=light-c/2;
 let r=0,g=0,b=0;
 if(h<60){r=c;g=x}else if(h<120){r=x;g=c}else if(h<180){g=c;b=x}else if(h<240){g=x;b=c}else if(h<300){r=x;b=c}else{r=c;b=x}
 const hex=v=>Math.round((v+m)*255).toString(16).padStart(2,'0');
 return `#${hex(r)}${hex(g)}${hex(b)}`;
}
const {LEVELS,starsForLevel}=require('./level-config');
const BoardLayout=require('./board-layout');
const ShapeRenderer=require('./shape-renderer');
const END_REASONS=Object.freeze({TIMEOUT:'timeout',FAILED:'failed',COMPLETED:'completed',QUIT:'quit'});

// --- Gameplay tuning (2026-12-27 gameplay review, batch 1) ---
// Difficulty curves by tiles found. Classic/daily (and chaos/shape, which
// share the classic curve) stagger size and diff: 2x2 only for the first
// 3 finds, then +1 size every 6 finds; diff 25, -1 every 2 finds, floor 9.
// Speed has its own curve so a 15s round reaches the tense zone: starts
// 3x3, +1 size every 3 finds (6x6 at found 9), diff 22, -1 every 2 finds,
// floor 12. Memory follows the classic curve but never below 3x3.
function curveFor(mode,found){
 const f=Math.max(0,Math.floor(Number(found)||0));
 if(mode==='speed')return{size:Math.min(6,3+Math.floor(f/3)),diff:Math.max(12,22-Math.floor(f/2))};
 const size=Math.min(6,2+Math.floor((f+3)/6));
 // Endless keeps climbing past the classic floor: diff bottoms at 7.
 const floor=mode==='endless'?7:9;
 return{size:mode==='memory'?Math.max(3,size):size,diff:Math.max(floor,25-Math.floor(f/2))};
}
// Once the board is 6x6, double/decoy each ramp from 18% by +0.5pp per
// extra find past the 6x6 threshold, capped at 25% (+14 finds).
function specialChance(mode,found,size){
 if(size<6)return 0.18;
 const threshold=mode==='speed'?9:21; // first found count with a 6x6 board
 // Endless ramps double/decoy further (to 35% each) once diff bottoms out.
 const cap=mode==='endless'?0.35:0.25;
 return Math.min(cap,0.18+0.005*Math.max(0,found-threshold));
}
// Chaos size rounds tighten with progress: target scale 0.62 -> 0.85.
function sizeScale(found){return Math.min(0.85,0.62+0.01*Math.max(0,Math.floor(Number(found)||0)))}
// Chaos shape rounds: early any different silhouette, from found 12 only
// same-family lookalikes (round vs round, angular vs angular).
const SIMILAR_SHAPES={circle:['hexagon','roundedSquare'],roundedSquare:['circle','hexagon'],hexagon:['circle','roundedSquare','star'],star:['hexagon','diamond'],diamond:['triangle','star'],triangle:['diamond','star']};
function shapeTargetFor(base,found,rng){
 const all=ShapeRenderer.SHAPES.filter(shape=>shape!==base);
 const pool=found>=12?(SIMILAR_SHAPES[base]||all):all;
 return pool[Math.floor(rng()*pool.length)]||all[0];
}
// HSL lightness is not perceptually uniform: yellow-green needs a bigger
// lightness step to read as the same difficulty, blue-purple a smaller
// one. The nominal (pre-correction) diff stays the intended difficulty.
function hueFactor(hue){
 const h=((hue%360)+360)%360;
 if(h>=45&&h<=90)return 1.3;
 if(h>=210&&h<=270)return 0.85;
 return 1;
}
function adjustedDiff(diff,hue){return Math.max(7,Math.round(diff*hueFactor(hue)))}
// Base score scales with board area so late boards are worth more:
// 2x2=1, 3x3=2, 4x4=4, 5x5=6, 6x6=9, then the combo multiplier applies.
function baseScore(size){return Math.round(size*size/4)}
// Wrong taps cost time in timed modes (levels loses a life instead).
function penaltyMs(mode){return mode==='levels'||mode==='endless'?0:mode==='speed'?500:1000}
// Memory preview: 900ms, -20ms per find, floor 600ms (reached at found 15).
function previewMs(found){return Math.max(600,900-20*Math.max(0,Math.floor(Number(found)||0)))}

class Engine{
 start(mode,now,seed,date=day(),startedAt=Date.now(),levelStart=0){
  this.mode=mode;this.date=mode==='daily'?date:'';
  this.startedAt=Number.isFinite(startedAt)?startedAt:Date.now();this.endedAt=null;this.endReason=null;this.duration=0;this.continueCount=0;
  this.rng=random(seed===undefined?(mode==='daily'?hash('daily:'+date):Math.random()*4294967296):seed);
  this.score=this.found=this.combo=this.maxCombo=this.mistakes=0;this.lives=3;this.roundIndex=0;this.previousLayoutType='';
  this.assisted=this.itemAssisted=this.continued=this.revived=this.failed=this.rankLocked=this.practice=this.a11yAssisted=false;this.levelsCleared=0;this.running=true;
  this.levelIndex=mode==='levels'?Math.max(0,Math.min(44,Math.floor(Number(levelStart)||0))):0;this.levelRoundCount=0;this.levelMistakes=0;this.levelLives=3;this.levelStars=Array(45).fill(0);this.totalStars=0;this.itemsUsed={hint:0,freeze:0,shield:0};this.effects={hint:-1,shield:false};this.freezeUntil=0;
  this.lastPenalty=null;
  this.deadline=mode==='endless'?Infinity:now+(mode==='daily'?45000:mode==='speed'?15000:30000);this.levelStartedAt=now;this.chapterIntro=mode==='levels'&&this.levelIndex%15===0?Math.floor(this.levelIndex/15)+1:0;this.clockNow=now;this.phase='find';this.previewUntil=0;this.previewColors=null;this.round(now);
 }
 finish(reason,wallNow=Date.now()){
  if(this.endReason!==null)return false;
  if(!Object.values(END_REASONS).includes(reason))throw new TypeError('无效的游戏结束原因');
  this.running=false;this.endReason=reason;this.endedAt=Number.isFinite(wallNow)?wallNow:Date.now();
  this.duration=Math.max(0,this.endedAt-this.startedAt);this.failed=reason===END_REASONS.FAILED;
  return true;
 }
 round(now=this.clockNow||0){
  const level=this.mode==='levels'?LEVELS[Math.min(44,this.levelIndex)]:null;
  const curve=level?{size:level.size,diff:level.diff}:curveFor(this.mode,this.found);
  this.size=curve.size;
  const nominalDiff=curve.diff;
  // Saturated candy/neon palette: each round remains a single-hue visual
  // discrimination task, while stronger chroma makes the board feel vivid.
  const hue=Math.floor(this.rng()*360),saturation=68+Math.floor(this.rng()*15),rawLight=39+Math.floor(this.rng()*11),count=this.size*this.size;
  const diff=adjustedDiff(nominalDiff,hue);
  this.hue=hue;this.nominalDiff=nominalDiff;this.diff=diff;
  // Keep the full corrected diff inside the lightness range in both
  // directions (yellow-green early rounds reach diff 33): clamp the base
  // lightness instead of truncating the target step.
  const light=Math.max(8+diff,Math.min(76-diff,rawLight));
  const chance=specialChance(this.mode,this.found,this.size);
  this.roundType=level?level.rule:(this.roundIndex===0?'normal':(()=>{const r=this.rng();return r<chance?'decoy':r<chance*2?'double':'normal'})());
  // Memory boards are fully uniform after the preview, so a decoy tile
  // would be invisible and meaningless; double targets still work.
  if(this.mode==='memory'&&this.roundType==='decoy')this.roundType='normal';
  const chapter=level?Math.floor(this.levelIndex/15):2;
  // Diamond is the hardest layout to scan, so it only enters the pool
  // while the nominal (pre-hue-correction) diff is still >=15: the nominal
  // diff is the intended perceptual difficulty, whereas the corrected diff
  // is inflated exactly where perception is already hardest (yellow-green).
  let availableLayouts=this.size<3?['classic']:chapter===0?['classic','wide','staggered']:chapter===1?['classic','wide','staggered','diamond']:BoardLayout.TYPES;
  if(nominalDiff<15)availableLayouts=availableLayouts.filter(type=>type!=='diamond');
  const candidates=availableLayouts.filter(type=>type!==this.previousLayoutType);
  this.layoutType=candidates[Math.floor(this.rng()*candidates.length)]||'classic';
  this.previousLayoutType=this.layoutType;
  this.odd=Math.floor(this.rng()*count);this.targets=[this.odd];this.selectedTargets=[];this.decoy=-1;
  if(this.roundType==='double'){
   let second=Math.floor(this.rng()*count);while(second===this.odd)second=Math.floor(this.rng()*count);
   this.targets.push(second);
  } else if(this.roundType==='decoy'){
   this.decoy=Math.floor(this.rng()*count);while(this.decoy===this.odd)this.decoy=Math.floor(this.rng()*count);
  }
  this.ruleType=this.mode==='chaos'?['color','shape','size'][Math.floor(this.rng()*3)]:'color';
  // Cycle the common tile silhouette across ordinary rounds. Color remains
  // the only answer dimension in classic modes, while the board no longer
  // looks like a square-only game. Shape mode uses the same base silhouette
  // for all normal tiles and a distinct silhouette for its target.
  const shapeOffset=Math.floor(this.rng()*ShapeRenderer.SHAPES.length);
  const baseShape=ShapeRenderer.SHAPES[(shapeOffset+this.roundIndex)%ShapeRenderer.SHAPES.length];
  const baseRotation=baseShape==='triangle'?Math.floor(this.rng()*3)*120:0;
  this.tileVariants=Array.from({length:count},()=>({shape:baseShape,scale:1,rotation:baseRotation}));
  // Target direction is randomized per round (brighter or darker) so
  // "pick the brightest" is not a learnable shortcut. The decoy steps in
  // the SAME direction at ~42% of the (hue-corrected) diff, forming a
  // lightness gradient: base < decoy < target, so the rule to teach is
  // "pick the tile that differs the most".
  const targetDir=this.rng()<0.5?1:-1;
  const decoyDir=targetDir;
  this.targetDirection=targetDir;this.decoyDirection=decoyDir;
  const clampLight=v=>Math.max(8,Math.min(76,v));
  this.colors=Array.from({length:count},(_,i)=>hslHex(hue,saturation,clampLight(light+(this.targets.includes(i)?targetDir*diff:i===this.decoy?decoyDir*Math.max(3,Math.round(diff*.42)):0))));
  if(this.mode==='chaos'&&this.ruleType!=='color'){
   // Shape mode merged into chaos (batch 3): shape rounds keep the varied
   // per-round silhouette, size rounds shrink the target less as found grows.
   this.colors=Array(count).fill(hslHex(hue,saturation,light));
   if(this.ruleType==='shape'){
    const targetShape=shapeTargetFor(baseShape,this.found,this.rng);
    this.targets.forEach(i=>{this.tileVariants[i]={shape:targetShape,scale:1,rotation:targetShape==='triangle'?Math.floor(this.rng()*3)*120:0};});
   }else{
    this.tileVariants=Array.from({length:count},()=>({shape:'circle',scale:1,rotation:0}));
    this.targets.forEach(i=>{this.tileVariants[i]={shape:'circle',scale:sizeScale(this.found),rotation:0};});
   }
  }
  this.levelTimeLimitMs=level?level.threeStarMs:0;
  this.previewColors=null;this.phase='find';this.previewUntil=0;
  if(this.mode==='memory'){
   // True memory: the preview marks the target position(s) with a glow
   // (renderer draws it from this.targets) over a uniform board, and the
   // find phase keeps that same uniform board — no color change to spot,
   // the player taps the remembered position.
   const uniform=Array(count).fill(hslHex(hue,saturation,light));
   this.previewColors=uniform;this.colors=uniform.slice();
   this.phase='preview';this.previewUntil=now+previewMs(this.found);
  }
 }
 multiplier(combo=this.combo){return combo>=25?4:combo>=20?3:combo>=10?2:combo>=5?1.5:1}

 tick(now,wallNow=Date.now()){
  this.clockNow=now;
  if(this.running&&this.mode!=='levels'&&this.mode!=='endless'&&now>=this.deadline)this.finish(END_REASONS.TIMEOUT,wallNow);
  if(this.running&&this.mode==='memory'&&this.phase==='preview'&&now>=this.previewUntil)this.phase='find';
  return this.running;
 }
 choose(i,now,wallNow=Date.now()){
  this.clockNow=now;
  if(!this.tick(now,wallNow)||!Number.isInteger(i)||i<0||i>=this.colors.length)return false;
  if(this.mode==='memory'&&this.phase!=='find')return false;
  if(this.selectedTargets&&this.selectedTargets.includes(i))return true; // already-found tile: no penalty
  if(this.targets.includes(i)){
   this.found++;this.combo++;this.maxCombo=Math.max(this.maxCombo,this.combo);
   this.score+=Math.round(baseScore(this.size)*this.multiplier(this.combo));
   this.selectedTargets.push(i);this.targets=this.targets.filter(target=>target!==i);
   if(this.targets.length)return true;
   this.effects.hint=-1;this.roundIndex++;
   if(this.mode==='levels'){
    this.levelRoundCount++;
    if(this.levelRoundCount>=3){this.levelsCleared++;const stars=starsForLevel(this.levelMistakes,now-this.levelStartedAt,LEVELS[Math.min(44,this.levelIndex)]);this.levelStars[this.levelIndex]=Math.max(this.levelStars[this.levelIndex]||0,stars);this.totalStars=this.levelStars.reduce((n,v)=>n+v,0);this.levelIndex++;this.levelRoundCount=0;this.levelMistakes=0;this.levelLives=3;this.lives=3;this.levelStartedAt=now;this.chapterIntro=this.levelIndex<45&&this.levelIndex%15===0?Math.floor(this.levelIndex/15)+1:0;}
    if(this.levelIndex>=45)this.finish(END_REASONS.COMPLETED,wallNow);else this.round();
   }else this.round(now);return true;
  }
  if(this.effects.shield){this.effects.shield=false;return false;}
  this.mistakes++;
  if(this.mode==='endless'){
   // Endless: a wrong tap costs a life, combo survives; 3 lives total.
   this.lives--;this.lastPenalty={amountMs:0,life:true,at:now,index:i};
   if(this.lives<=0){this.lives=0;this.finish(END_REASONS.FAILED,wallNow);}
  }
  else if(this.mode==='levels'){this.combo=0;this.levelMistakes++;if(--this.levelLives===0){this.lives=0;this.finish(END_REASONS.FAILED,wallNow);}else this.lives=this.levelLives;}
  else{this.combo=0;
   // Timed modes: a wrong tap costs clock, so sweeping the board is no
   // longer free. lastPenalty drives the "-1s" floater in the renderer.
   const penalty=penaltyMs(this.mode);
   this.deadline-=penalty;
   this.lastPenalty={amountMs:penalty,at:now,index:i};
   if(now>=this.deadline)this.finish(END_REASONS.TIMEOUT,wallNow);
  }
  return false;
 }
 canContinue(){return this.mode==='levels'&&this.failed&&!this.running&&!this.continued&&!this.rankLocked&&this.levelIndex<45}
 // Timed revive (classic/daily, ad-earned): +10s once per round. The board
 // is regenerated so the answer revealed at timeout is not a free tile.
 // Revived rounds keep local best / points but never enter the cloud board.
 canRevive(){return (this.mode==='classic'||this.mode==='daily')&&!this.running&&this.endReason===END_REASONS.TIMEOUT&&!this.revived&&!this.rankLocked}
 revive(now){if(!this.canRevive())return false;this.assisted=this.revived=true;this.continueCount++;this.failed=false;this.endReason=null;this.endedAt=null;this.duration=0;this.running=true;this.deadline=now+10000;this.clockNow=now;this.lastPenalty=null;this.round(now);return true}
 canEndlessRevive(){return this.mode==='endless'&&!this.running&&this.endReason===END_REASONS.FAILED&&!this.revived&&!this.rankLocked}
 reviveLife(){if(!this.canEndlessRevive())return false;this.assisted=this.revived=true;this.continueCount++;this.failed=false;this.endReason=null;this.endedAt=null;this.duration=0;this.lives=1;this.running=true;this.lastPenalty=null;this.round(this.clockNow||0);return true}
 continue(){if(!this.canContinue())return false;this.levelStartedAt=this.clockNow||this.levelStartedAt;this.assisted=this.continued=true;this.continueCount++;this.failed=false;this.endReason=null;this.endedAt=null;this.duration=0;this.levelLives=1;this.lives=1;this.combo=0;this.running=true;return true}
 useItem(type,now=0){if(!this.running||!this.itemsUsed)return false;if(type==='freeze'&&(this.mode==='levels'||this.mode==='endless'))return false;if(type==='freeze'&&now>=this.deadline)return false;if(!['hint','freeze','shield'].includes(type)||this.itemsUsed[type]>=2)return false;this.itemAssisted=true;if(type==='hint'){this.effects.hint=this.targets[0];this.itemsUsed.hint++;return true;}if(type==='freeze'&&this.mode!=='levels'){this.deadline+=5000;this.freezeUntil=now+5000;this.itemsUsed.freeze++;return true;}if(type==='shield'){this.effects.shield=true;this.itemsUsed.shield++;return true;}return false}
 rankable(){return !this.assisted&&!this.itemAssisted&&!this.practice&&!this.a11yAssisted&&!this.running&&this.endReason!==END_REASONS.QUIT}
}
module.exports={Engine,day,hash,random,hslHex,END_REASONS,curveFor,specialChance,hueFactor,adjustedDiff,baseScore,penaltyMs,previewMs,sizeScale,shapeTargetFor};
