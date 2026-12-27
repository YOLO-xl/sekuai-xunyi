'use strict';
const assert=require('assert');
const {Engine}=require('../js/engine');
const e=new Engine();
e.start('classic',0,123);
assert.equal(e.multiplier(0),1);
assert.equal(e.multiplier(4),1);
assert.equal(e.multiplier(5),1.5);
assert.equal(e.multiplier(10),2);
assert.equal(e.multiplier(20),3);
assert.equal(e.multiplier(24),3);
assert.equal(e.multiplier(25),4,'x4 threshold lowered to 25 combo');
assert.equal(e.multiplier(30),4);
for(let i=0;i<10;i++)e.choose(e.targets[0],i);
assert.equal(e.combo,10);
assert.equal(e.score,23,'base score scales with board size, combo multiplier applies on top');
// Reach a decoy round (roundType is randomized per round now).
const d=new Engine();d.start('daily',0,123,'2026-11-10');
for(let r=0;r<60&&d.roundType!=='decoy';r++){const n=d.roundIndex;while(d.running&&d.roundIndex===n)d.choose(d.targets[0],r);}
assert.equal(d.roundType,'decoy');
assert.notEqual(d.decoy,d.odd);
assert.notEqual(d.colors[d.decoy],d.colors[d.odd]);
const before=d.combo;d.choose(d.decoy,10);assert.equal(d.combo,0);assert.equal(d.mistakes,1);
// Reach a double-target round (round index 5).
const x=new Engine();x.start('levels',0,123);
for(let r=0;r<24;r++){const n=x.roundIndex;while(x.running&&x.roundIndex===n)x.choose(x.targets[0],r);}
assert.equal(x.roundType,'double');
assert.equal(x.targets.length,2);
const first=x.targets[0],second=x.targets[1],round=x.roundIndex;
x.choose(first,10);assert.equal(x.targets.length,1);assert.equal(x.roundIndex,round);assert(x.selectedTargets.includes(first));
x.choose(second,11);assert.equal(x.targets.length,2);assert.equal(x.roundIndex,round+1,'round advances only after both targets');
console.log('Special/combo PASS: multiplier thresholds, score progression, decoy distractor, double-target completion and round advancement.');
