'use strict';
// 45 deterministic levels: three chapters, fifteen levels each.
// Chapter 3 reaches the diff-9 true-hard zone at its midpoint (level 39,
// local 8) instead of only the last three levels (gameplay batch 3).
const LEVELS = Array.from({length:45},(_,i)=>{
  const chapter=Math.floor(i/15),local=i%15;
  const size=local<3?3:local<7?4:local<11?5:6;
  const diff=chapter===2
    ? Math.max(9,17-Math.floor(local/2)*2)
    : Math.max(9,25-chapter*4-Math.floor(local/3)*2);
  const rule=local<4?'normal':local<8?'decoy':local<12?'double':(local%2?'decoy':'double');
  // Soft timer for the 3rd star: total budget for the level's 3 rounds,
  // scaled by board size. No hard timeout — slow play only costs the star.
  const threeStarMs={3:12000,4:15000,5:18000,6:21000}[size];
  return Object.freeze({id:i+1,chapter:chapter+1,size,diff,rule,rounds:3,threeStarMistakes:0,twoStarMistakes:1,threeStarMs});
});
function starsForMistakes(n){return n<=0?3:n<=1?2:1;}
// 3 stars now also requires finishing inside the soft-timer budget;
// a slow flawless clear earns 2, same as a one-mistake clear.
function starsForLevel(mistakes,elapsedMs,level){
  const budget=level&&Number.isFinite(level.threeStarMs)?level.threeStarMs:Infinity;
  if(mistakes<=0&&Number(elapsedMs)<=budget)return 3;
  return mistakes<=1?2:1;
}
module.exports={LEVELS,starsForMistakes,starsForLevel};
