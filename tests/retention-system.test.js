'use strict';
const assert=require('assert');
const Progression=require('../js/progression');
let now=Date.parse('2026-11-09T02:00:00Z');
const store={};const wx={getStorageSync:k=>store[k],setStorageSync:(k,v)=>{store[k]=JSON.parse(JSON.stringify(v));}};
const p=new Progression(wx,()=>now);
let r=p.checkIn();assert(r.ok);assert.equal(r.reward,20);assert.equal(p.snapshot().checkin.streak,1);
assert.equal(p.checkIn().ok,false,'same-day check-in must be idempotent');
now+=86400000;r=p.checkIn();assert(r.ok);assert.equal(p.snapshot().checkin.streak,2);
now+=86400000;r=p.checkIn();assert(r.ok);assert.equal(r.bonus,30,'3-day milestone bonus');
assert.equal(p.snapshot().points,90,'daily base and milestone points');
function record(id,mode='classic',combo=1){return{id,mode,date:new Date(now+28800000).toISOString().slice(0,10),result:{found:5,maxCombo:combo,score:10},status:{assisted:false,endReason:'timeout',completed:true}};}
for(let i=0;i<12;i++)p.apply(record('w'+i,'classic',i===0?25:2));
let tasks=p.snapshot().weekly.tasks;assert(tasks.find(t=>t.id==='weekly_play').complete);assert(tasks.find(t=>t.id==='weekly_combo').complete);
assert(tasks.find(t=>t.id==='weekly_play').claimed,'weekly reward auto-grants on completion');assert.equal(p.claimWeekly('weekly_play').ok,false,'auto-granted weekly reward cannot be claimed again');
assert.equal(p.snapshot().weekly.claimed.length,2,'play + combo weekly rewards both auto-granted');
const before=p.snapshot().points;now=Date.parse('2026-11-16T00:00:00+08:00');const next=p.snapshot();assert.equal(next.weekly.plays,0,'weekly counters reset Monday UTC+8');assert.equal(next.weekly.claimed.length,0);assert(next.points>=before);
console.log('Retention PASS: daily check-in dedupe, streak/milestone bonus, weekly task progress, one-time claim, Monday UTC+8 reset.');
