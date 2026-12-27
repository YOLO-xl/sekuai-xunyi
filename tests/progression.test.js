'use strict';
const assert = require('assert');
const Progression = require('../js/progression');
let now = Date.parse('2026-11-10T04:00:00Z');
const data = {};
const wx = { getStorageSync: k => data[k], setStorageSync: (k,v) => { data[k] = JSON.parse(JSON.stringify(v)); } };
const p = new Progression(wx, () => now);
function record(id, mode='classic', maxCombo=1, score=10, completed=true, assisted=false) {
  return { id, mode, date: '2026-11-10', result: { found: 6, maxCombo, score, mistakes: 0 }, status: { assisted, endReason: 'timeout', completed } };
}
let s = p.apply(record('r1'));
assert.equal(s.rounds, 1); assert(s.points >= 26, 'round points 5+found/5 plus first achievement'); assert.equal(s.level, 1);
assert.equal(p.apply(record('r1')).rounds, 1, 'duplicate record must not grant twice');
p.apply(record('r2', 'classic', 20));
p.apply(record('r3', 'levels', 5, 10, true));
s = p.snapshot();
assert.equal(s.daily.plays, 3); assert.deepEqual(s.daily.claimed.sort(), ['combo20','play3'].sort());
assert(s.points >= 150, 'task rewards should be granted');
assert(s.unlocked.includes('first')); assert(s.unlocked.includes('combo5')); assert(s.unlocked.includes('combo10'));
p.apply(record('assisted', 'levels', 40, 100, true, true));
assert(!p.snapshot().unlocked.includes('combo30'), 'assisted rounds must not count');
now += 86400000;
s = p.snapshot(); assert.equal(s.daily.plays, 0); assert.equal(s.daily.claimed.length, 0);
assert.equal(s.rounds, 3, 'long-term progression must survive daily reset');
console.log('Progression PASS: unique result processing, XP/points, level thresholds, daily tasks/rewards, achievements, assisted exclusion, UTC+8 daily reset.');

// Daily streaks count distinct UTC+8 challenge dates and award each milestone once.
const streakData={};
let streakNow=Date.parse('2026-11-10T04:00:00Z');
const streakWx={getStorageSync:k=>streakData[k],setStorageSync:(k,v)=>{streakData[k]=JSON.parse(JSON.stringify(v));}};
const streakProgress=new Progression(streakWx,()=>streakNow);
function dailyRecord(id,date){return{id,mode:'daily',date,result:{found:4,maxCombo:2,score:5,mistakes:0},status:{assisted:false,endReason:'timeout',completed:true}};}
streakProgress.apply(dailyRecord('d1','2026-11-10'));
assert.equal(streakProgress.snapshot().dailyStreak,1);
streakProgress.apply(dailyRecord('d1-duplicate','2026-11-10'));
assert.equal(streakProgress.snapshot().dailyStreak,1,'same date cannot increase streak');
streakProgress.apply(dailyRecord('d2','2026-11-11'));
streakProgress.apply(dailyRecord('d3','2026-11-12'));
assert.equal(streakProgress.snapshot().dailyStreak,3);
assert(streakProgress.snapshot().unlocked.includes('daily3'));
assert.equal(streakProgress.snapshot().bestDailyStreak,3);
streakProgress.apply(dailyRecord('d4','2026-11-13'));
streakProgress.apply(dailyRecord('d5','2026-11-14'));
streakProgress.apply(dailyRecord('d6','2026-11-15'));
streakProgress.apply(dailyRecord('d7','2026-11-16'));
assert(streakProgress.snapshot().unlocked.includes('daily7'));
assert.equal(streakProgress.snapshot().dailyStreak,7);
streakProgress.apply(dailyRecord('d9','2026-11-18'));
assert.equal(streakProgress.snapshot().dailyStreak,1,'missed UTC+8 day resets current streak');
assert.equal(streakProgress.snapshot().bestDailyStreak,7,'best streak is retained');
console.log('Daily streak PASS: same-day dedupe, 3/7-day milestone rewards, missed-day reset and best-streak retention.');
