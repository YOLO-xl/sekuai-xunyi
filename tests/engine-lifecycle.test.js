'use strict';
const assert=require('assert');
const {Engine,END_REASONS,day}=require('../js/engine');

// Start timestamps use wall-clock time, independently from the gameplay clock.
const pick=e=>e.targets[0];
const wrong=e=>{let i=0;while(e.targets.includes(i))i++;return i};
const e=new Engine();
e.start('classic',0,1,'',Date.parse('2026-11-07T15:59:50+08:00'));
assert.equal(e.startedAt,Date.parse('2026-11-07T15:59:50+08:00'));
assert.equal(e.endedAt,null);
assert.equal(e.continueCount,0);
assert.equal(e.tick(30000,Date.parse('2026-11-07T16:00:20+08:00')),false);
assert.equal(e.endReason,END_REASONS.TIMEOUT);
assert.equal(e.endedAt,Date.parse('2026-11-07T16:00:20+08:00'));
assert.equal(e.duration,30000);
assert.equal(day(e.startedAt),'2026-11-07');
assert.equal(e.rankable(),true);
assert.equal(e.finish(END_REASONS.QUIT,999),false,'finish must be idempotent');

// A completed levels run is distinct from a failure.
const completed=new Engine();completed.start('levels',0,1,'',1000);
for(let i=0;i<300&&completed.running;i++){while(completed.running&&completed.targets.length)completed.choose(pick(completed),i,2000+i);}
assert.equal(completed.endReason,END_REASONS.COMPLETED);
assert.equal(completed.levelStars.length,45);assert.equal(completed.totalStars,135);
assert.equal(completed.failed,false);
assert.equal(completed.rankable(),true);

// Failed level run can continue once; the same run keeps its original start time.
const continued=new Engine();continued.start('levels',0,1,'',5000);
for(let i=0;i<5;i++)continued.choose(pick(continued),i,5100+i);
for(let i=0;i<3;i++)continued.choose(wrong(continued),10+i,5200+i);
assert.equal(continued.endReason,END_REASONS.FAILED);
assert.equal(continued.canContinue(),true);
assert.equal(continued.continue(),true);
assert.equal(continued.continueCount,1);
assert.equal(continued.startedAt,5000);
assert.equal(continued.endedAt,null);
assert.equal(continued.endReason,null);
assert.equal(continued.assisted,true);
assert.equal(continued.rankable(),false);
assert.equal(continued.continue(),false,'only one continuation is allowed');

// Manual quit is explicit and is not rankable.
const quit=new Engine();quit.start('classic',0,1,'',7000);
assert.equal(quit.finish(END_REASONS.QUIT,8000),true);
assert.equal(quit.endReason,END_REASONS.QUIT);
assert.equal(quit.duration,1000);
assert.equal(quit.rankable(),false);
console.log('Engine lifecycle PASS: timestamps, timeout, completed, failed, continue count, idempotent finish, quit and rankability.');
