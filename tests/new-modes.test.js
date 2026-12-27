'use strict';
const assert=require('assert');
const {Engine,sizeScale}=require('../js/engine');
const {createResult}=require('../js/result');
const Storage=require('../js/storage');
const Renderer=require('../js/renderer');

// Speed challenge has a shorter clock and still advances through normal rounds.
const speed=new Engine();speed.start('speed',1000,123,'',1000);
assert.equal(speed.deadline,16000);
assert.equal(speed.mode,'speed');
assert(speed.choose(speed.targets[0],1100));

// Memory challenge marks the target during preview, then restores a uniform board.
const memory=new Engine();memory.start('memory',2000,123,'',2000);
assert.equal(memory.phase,'preview');
assert.equal(memory.size,3,'memory starts at 3x3');
assert.equal(memory.previewUntil,2900,'900ms preview at found 0');
assert.equal(memory.choose(memory.targets[0],2100),false,'cannot answer during preview');
const memoryTarget=memory.targets[0];
assert(memory.previewColors.every(color=>color===memory.previewColors[0]));
assert(memory.colors.every(color=>color===memory.colors[0]),'find board is fully uniform');
assert.equal(memory.colors[memoryTarget],memory.previewColors[memoryTarget]);
memory.tick(2900);
assert.equal(memory.phase,'find');
assert(memory.choose(memoryTarget,2950));
assert.equal(memory.phase,'preview','next round starts a new memory preview');

// Rule chaos: ruleType and roundType are independently randomized per round.
const chaos=new Engine();chaos.start('chaos',0,321,'',0);
const seenRules=new Set();
for(let r=0;r<30;r++){
  assert(['color','shape','size'].includes(chaos.ruleType));
  seenRules.add(chaos.ruleType);
  if(chaos.ruleType!=='color')assert(chaos.colors.every(color=>color===chaos.colors[0]));
  if(chaos.ruleType==='size')assert.equal(chaos.tileVariants[chaos.targets[0]].scale,sizeScale(chaos.found));
  if(chaos.ruleType==='shape')assert.notEqual(chaos.tileVariants[chaos.targets[0]].shape,chaos.tileVariants.find((_,i)=>!chaos.targets.includes(i)).shape);
  [...chaos.targets].forEach(t=>chaos.choose(t,r*10+1));
}
assert.equal(seenRules.size,3);

// New modes use the standard local result/history pipeline.
speed.finish('timeout',16000);
const record=createResult(speed,{startedAt:1000,endedAt:16000,endReason:'timeout'});
assert.equal(record.mode,'speed');
const values={};
const wx={getStorageSync:k=>values[k],setStorageSync:(k,v)=>{values[k]=JSON.parse(JSON.stringify(v));},getStorageInfoSync:()=>({keys:Object.keys(values)}),removeStorageSync:k=>delete values[k]};
const storage=new Storage(wx);
assert(storage.saveResult(record));
assert.equal(storage.best('speed'),speed.score);
assert.equal(storage.records('speed',0,3).total,1);

// Mode selection screen and records view remain inside common mobile viewports.
for(const [w,h] of [[320,568],[390,844],[430,932]]){
 const ctx={setTransform(){},fillRect(){},fillText(){},measureText:s=>({width:String(s).length*7})};
 const renderer=new Renderer({getContext:()=>ctx},{windowWidth:w,windowHeight:h,pixelRatio:2,statusBarHeight:20});
 const board={storage:{progression:{snapshot:()=>({theme:'mint',dailyStreak:2})}}};
 renderer.draw({screen:'modes',engine:memory,board,busy:false});
 for(const b of renderer.buttons)assert(renderer.y+(b.y+b.h)*renderer.scale<=h+1,`mode button outside ${w}x${h}`);
 renderer.draw({screen:'menu',board,busy:false,openModes(){},openBoard(){},openRecords(){},openProgression(){},openShop(){},help(){},start(){},share(){}});
 for(const b of renderer.buttons)assert(renderer.y+(b.y+b.h)*renderer.scale<=h+1,`menu button outside ${w}x${h}`);
}
console.log('New modes PASS: 15s speed timer, memory preview/reveal, shape/size/color rule rotation, local result/history, mobile mode-screen bounds.');

// App integration: special modes remain local even when cloud ranking is configured.
const createApp=require('../js/app');
(async()=>{
 const appStore={};let cloudCalls=0;const cloudActions=[];
 const ctx={setTransform(){},fillRect(){},fillText(){},measureText:s=>({width:String(s).length*7})};
 const canvas={getContext:()=>ctx};
 const fakeWx={
  createCanvas:()=>canvas,getWindowInfo:()=>({windowWidth:390,windowHeight:844,pixelRatio:2,statusBarHeight:24,safeArea:{left:0,right:390,top:24,bottom:820}}),
  getStorageSync:k=>appStore[k],setStorageSync:(k,v)=>{appStore[k]=JSON.parse(JSON.stringify(v));},getStorageInfoSync:()=>({keys:Object.keys(appStore)}),removeStorageSync:k=>delete appStore[k],
  onError(){},onUnhandledRejection(){},onTouchStart(){},onHide(){},onShow(){},onWindowResize(){},cloud:{init(){},async callFunction({data}){cloudCalls++;cloudActions.push(data.action);return{result:{ok:true,data:{}}}}}
 };
 const app=createApp(fakeWx,{cloudEnvId:'configured-env',cloudFunctionName:'colorService',adUnitId:''},()=>1000,{set:()=>1,clear(){}});
 await app.start('speed');
 assert.equal(app.screen,'game');assert.equal(app.engine.mode,'speed');assert(!cloudActions.includes('session'),'special modes must not call cloud session');
 app.choose(app.engine.targets[0]);
 app.engine.finish('timeout',Date.now());app.end();assert(app.reveal,'timeout reveals answer');app.end();
 assert.equal(app.screen,'result');assert.equal(app.board.storage.history()[0].mode,'speed');assert.equal(app.board.storage.best('speed'),2,'first speed hit on 3x3 scores base 2');
 app.home();app.openModes();assert.equal(app.screen,'modes');await app.start('endless');assert.equal(app.screen,'game');assert.equal(app.engine.mode,'endless');assert(!cloudActions.includes('session'),'endless mode must remain local');await app.start('shape');assert.equal(app.engine.mode,'endless','shape mode is retired, start rejected');
 console.log('New mode app integration PASS: cloud configured but special mode remains local; result persisted; special-mode page reachable.');
})().catch(error=>{console.error(error);process.exitCode=1;});


// Repeated use of each new mode unlocks a mode-specific achievement.
const Progression=require('../js/progression');
const progressData={};const progressWx={getStorageSync:k=>progressData[k],setStorageSync:(k,v)=>{progressData[k]=JSON.parse(JSON.stringify(v));}};
const progress=new Progression(progressWx,()=>Date.parse('2026-11-10T04:00:00Z'));
for(let i=0;i<10;i++)progress.apply({id:'speed-'+i,mode:'speed',date:'2026-11-10',result:{found:5,maxCombo:3,score:8,mistakes:0},status:{assisted:false,endReason:'timeout',completed:true}});
assert.equal(progress.snapshot().modePlays.speed,10);
assert(progress.snapshot().achievements.find(item=>item.id==='speed10').unlocked);
console.log('Mode achievement PASS: repeated special-mode play unlocks a dedicated achievement and reward.');

// Multi-shape board: six vector shapes share the same render/hit-test geometry.
const Shapes=require('../js/shape-renderer');
assert.deepEqual(Shapes.SHAPES,['roundedSquare','circle','triangle','diamond','hexagon','star']);
for(const shape of Shapes.SHAPES){
 const rect={x:10,y:20,w:100,h:100};
 assert(Shapes.contains(shape,60,70,rect),`${shape} should accept its center`);
 assert.equal(Shapes.contains(shape,200,200,rect),false,`${shape} should reject points outside its cell`);
 if(shape==='circle')assert.equal(Shapes.contains(shape,11,21,rect),false,'circle should reject a cell-corner tap outside its visible contour');
}
const drawCalls=[];const shapeContext={save(){},restore(){},translate(){},rotate(){},beginPath(){},arc(){},moveTo(){},lineTo(){},closePath(){},arcTo(){},rect(){},fill(){drawCalls.push('fill')},stroke(){drawCalls.push('stroke')}};
for(const shape of Shapes.SHAPES)assert(Shapes.draw(shapeContext,shape,60,70,100,'#55CCAA','#FFFFFF'));
assert.equal(drawCalls.filter(v=>v==='fill').length,Shapes.SHAPES.length,'each vector shape should render a fill');
// Legacy shape-mode records stay readable; plays fold into chaos.
const shapeRecord={id:'legacy-shape-1',schemaVersion:2,mode:'shape',date:'2026-11-10',startedAt:5000,endedAt:5100,duration:100,
 result:{score:8,found:5,maxCombo:3,mistakes:0,levelStars:[],levelReached:0,levelsCleared:0},
 status:{endReason:'timeout',completed:true,failed:false,assisted:false,continued:false,revived:false,itemAssisted:false,practice:false,rankable:true},
 extra:{continueCount:0,scoreVersion:2}};
assert.equal(shapeRecord.mode,'shape');
const shapeStoreData={};
const shapeWx={getStorageSync:k=>shapeStoreData[k],setStorageSync:(k,v)=>{shapeStoreData[k]=JSON.parse(JSON.stringify(v));},getStorageInfoSync:()=>({keys:Object.keys(shapeStoreData)}),removeStorageSync:k=>delete shapeStoreData[k]};
const shapeStorage=new Storage(shapeWx);assert(shapeStorage.saveResult(shapeRecord));
assert.equal(shapeStorage.records('shape',0,5).total,1);
assert.equal(shapeStorage.records('special',0,5).total,1);
const shapeProgress=new Progression(shapeWx,()=>Date.parse('2026-11-10T04:00:00Z'));
for(let i=0;i<9;i++)shapeProgress.apply({id:'shape-'+i,mode:'shape',date:'2026-11-10',result:{found:5,maxCombo:3,score:8,mistakes:0},status:{assisted:false,endReason:'timeout',completed:true}});
assert.equal(shapeProgress.snapshot().modePlays.chaos,10,'legacy shape plays count as chaos');
assert(shapeProgress.snapshot().achievements.find(item=>item.id==='shape10').unlocked);
console.log('Multi-shape PASS: six shape definitions, geometric hit tests, legacy shape records fold into chaos.');
