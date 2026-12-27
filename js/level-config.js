'use strict';
// 45 deterministic levels: three chapters, fifteen levels each.
const LEVELS = Array.from({length:45},(_,i)=>{
  const chapter=Math.floor(i/15),local=i%15;
  const size=local<3?3:local<7?4:local<11?5:6;
  const diff=Math.max(9,25-chapter*4-Math.floor(local/3)*2);
  const rule=local<4?'normal':local<8?'decoy':local<12?'double':(local%2?'decoy':'double');
  return Object.freeze({id:i+1,chapter:chapter+1,size,diff,rule,rounds:3,threeStarMistakes:0,twoStarMistakes:1});
});
function starsForMistakes(n){return n<=0?3:n<=1?2:1;}
module.exports={LEVELS,starsForMistakes};
