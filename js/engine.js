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
const {LEVELS,starsForMistakes}=require('./level-config');
const BoardLayout=require('./board-layout');
const ShapeRenderer=require('./shape-renderer');
const END_REASONS=Object.freeze({TIMEOUT:'timeout',FAILED:'failed',COMPLETED:'completed',QUIT:'quit'});
class Engine{
 start(mode,now,seed,date=day(),startedAt=Date.now(),levelStart=0){
  this.mode=mode;this.date=mode==='daily'?date:'';
  this.startedAt=Number.isFinite(startedAt)?startedAt:Date.now();this.endedAt=null;this.endReason=null;this.duration=0;this.continueCount=0;
  this.rng=random(seed===undefined?(mode==='daily'?hash('daily:'+date):Math.random()*4294967296):seed);
  this.score=this.found=this.combo=this.maxCombo=this.mistakes=0;this.lives=3;this.roundIndex=0;this.previousLayoutType='';
  this.assisted=this.itemAssisted=this.continued=this.failed=this.rankLocked=this.practice=this.a11yAssisted=false;this.running=true;
  this.levelIndex=mode==='levels'?Math.max(0,Math.min(44,Math.floor(Number(levelStart)||0))):0;this.levelRoundCount=0;this.levelMistakes=0;this.levelLives=3;this.levelStars=Array(45).fill(0);this.totalStars=0;this.itemsUsed={hint:0,freeze:0,shield:0};this.effects={hint:-1,shield:false};this.freezeUntil=0;
  this.deadline=now+(mode==='daily'?45000:mode==='speed'?15000:30000);this.clockNow=now;this.phase='find';this.previewUntil=0;this.previewColors=null;this.round(now);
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
  this.size=level?level.size:Math.min(6,2+Math.floor(this.found/5));
  const diff=level?level.diff:Math.max(11,25-Math.floor(this.found/3));
  // Saturated candy/neon palette: each round remains a single-hue visual
  // discrimination task, while stronger chroma makes the board feel vivid.
  const hue=Math.floor(this.rng()*360),saturation=68+Math.floor(this.rng()*15),light=39+Math.floor(this.rng()*11),count=this.size*this.size;
  this.roundType=this.mode==='shape'?'normal':level?level.rule:(this.roundIndex===0?'normal':(()=>{const r=this.rng();return r<0.18?'decoy':r<0.36?'double':'normal'})());
  const chapter=level?Math.floor(this.levelIndex/15):2;
  const availableLayouts=this.size<3?['classic']:chapter===0?['classic','wide','staggered']:chapter===1?['classic','wide','staggered','diamond']:BoardLayout.TYPES;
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
  this.ruleType=(this.mode==='chaos'||this.mode==='shape')?(this.mode==='shape'?'shape':['color','shape','size'][Math.floor(this.rng()*3)]):'color';
  // Cycle the common tile silhouette across ordinary rounds. Color remains
  // the only answer dimension in classic modes, while the board no longer
  // looks like a square-only game. Shape mode uses the same base silhouette
  // for all normal tiles and a distinct silhouette for its target.
  const shapeOffset=Math.floor(this.rng()*ShapeRenderer.SHAPES.length);
  const baseShape=ShapeRenderer.SHAPES[(shapeOffset+this.roundIndex)%ShapeRenderer.SHAPES.length];
  const baseRotation=baseShape==='triangle'?Math.floor(this.rng()*3)*120:0;
  this.tileVariants=Array.from({length:count},()=>({shape:baseShape,scale:1,rotation:baseRotation}));
  // Target/decoy direction is randomized per round (brighter or darker) so
  // "pick the brightest" is not a learnable shortcut; |lightness diff| is
  // unchanged. Base light 39-49 and diff<=25 keep both directions in range.
  const targetDir=this.rng()<0.5?1:-1;
  const decoyDir=this.rng()<0.5?1:-1;
  this.targetDirection=targetDir;
  const clampLight=v=>Math.max(8,Math.min(76,v));
  this.colors=Array.from({length:count},(_,i)=>hslHex(hue,saturation,clampLight(light+(this.targets.includes(i)?targetDir*diff:i===this.decoy?decoyDir*Math.max(5,Math.floor(diff*.42)):0))));
  if((this.mode==='chaos'||this.mode==='shape')&&this.ruleType!=='color'){
   this.colors=Array(count).fill(hslHex(hue,saturation,light));
   if(this.mode==='shape') {
    let targetShape=ShapeRenderer.SHAPES[(ShapeRenderer.SHAPES.indexOf(baseShape)+1+Math.floor(this.rng()*(ShapeRenderer.SHAPES.length-1)))%ShapeRenderer.SHAPES.length];
    this.targets.forEach(i=>{this.tileVariants[i]={shape:targetShape,scale:1,rotation:targetShape==='triangle'?Math.floor(this.rng()*3)*120:0};});
   } else {
    this.tileVariants=Array.from({length:count},()=>({shape:'circle',scale:1,rotation:0}));
    this.targets.forEach(i=>{this.tileVariants[i]=this.ruleType==='shape'?{shape:'diamond',scale:1,rotation:0}:{shape:'circle',scale:.62,rotation:0};});
   }
  }
  this.previewColors=null;this.phase='find';this.previewUntil=0;
  if(this.mode==='memory'){
   this.previewColors=Array(count).fill(hslHex(hue,saturation,light));
   this.targets.forEach(i=>{this.colors[i]=hslHex(hue,saturation,Math.max(8,Math.min(76,light+targetDir*diff)));});
   this.phase='preview';this.previewUntil=now+Math.max(650,1350-Math.floor(this.found/5)*100);
  }
 }
 multiplier(combo=this.combo){return combo>=30?4:combo>=20?3:combo>=10?2:combo>=5?1.5:1}

 tick(now,wallNow=Date.now()){
  if(this.running&&this.mode!=='levels'&&now>=this.deadline)this.finish(END_REASONS.TIMEOUT,wallNow);
  if(this.running&&this.mode==='memory'&&this.phase==='preview'&&now>=this.previewUntil)this.phase='find';
  return this.running;
 }
 choose(i,now,wallNow=Date.now()){
  if(!this.tick(now,wallNow)||!Number.isInteger(i)||i<0||i>=this.colors.length)return false;
  if(this.mode==='memory'&&this.phase!=='find')return false;
  if(this.selectedTargets&&this.selectedTargets.includes(i))return true; // already-found tile: no penalty
  if(this.targets.includes(i)){
   this.found++;this.combo++;this.maxCombo=Math.max(this.maxCombo,this.combo);
   const base=this.mode==='classic'?1:1;this.score+=Math.round(base*this.multiplier(this.combo));
   this.selectedTargets.push(i);this.targets=this.targets.filter(target=>target!==i);
   if(this.targets.length)return true;
   this.effects.hint=-1;this.roundIndex++;
   if(this.mode==='levels'){
    this.levelRoundCount++;
    if(this.levelRoundCount>=3){const stars=starsForMistakes(this.levelMistakes);this.levelStars[this.levelIndex]=Math.max(this.levelStars[this.levelIndex]||0,stars);this.totalStars=this.levelStars.reduce((n,v)=>n+v,0);this.levelIndex++;this.levelRoundCount=0;this.levelMistakes=0;this.levelLives=3;this.lives=3;}
    if(this.levelIndex>=45)this.finish(END_REASONS.COMPLETED,wallNow);else this.round();
   }else this.round(now);return true;
  }
  if(this.effects.shield){this.effects.shield=false;return false;}
  this.mistakes++;this.combo=0;
  if(this.mode==='levels'){this.levelMistakes++;if(--this.levelLives===0){this.lives=0;this.finish(END_REASONS.FAILED,wallNow);}else this.lives=this.levelLives;}
  return false;
 }
 canContinue(){return this.mode==='levels'&&this.failed&&!this.running&&!this.continued&&!this.rankLocked&&this.levelIndex<45}
 continue(){if(!this.canContinue())return false;this.assisted=this.continued=true;this.continueCount++;this.failed=false;this.endReason=null;this.endedAt=null;this.duration=0;this.levelLives=1;this.lives=1;this.combo=0;this.running=true;return true}
 useItem(type,now=0){if(!this.running||!this.itemsUsed)return false;if(type==='freeze'&&this.mode!=='levels'&&now>=this.deadline)return false;if(this.mode==='levels'&&type==='freeze')return false;if(!['hint','freeze','shield'].includes(type)||this.itemsUsed[type]>=2)return false;this.itemAssisted=true;if(type==='hint'){this.effects.hint=this.targets[0];this.itemsUsed.hint++;return true;}if(type==='freeze'&&this.mode!=='levels'){this.deadline+=5000;this.freezeUntil=now+5000;this.itemsUsed.freeze++;return true;}if(type==='shield'){this.effects.shield=true;this.itemsUsed.shield++;return true;}return false}
 rankable(){return !this.assisted&&!this.itemAssisted&&!this.practice&&!this.a11yAssisted&&!this.running&&this.endReason!==END_REASONS.QUIT}
}
module.exports={Engine,day,hash,random,hslHex,END_REASONS};
