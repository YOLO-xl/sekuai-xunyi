'use strict';
const assert = require('assert');
const Renderer = require('../js/renderer');
const calls = [];
const ctx = {
  setTransform(){}, fillRect(){}, fillText(v){calls.push(String(v));},
  measureText(v){return {width:String(v).length*5};},
  beginPath(){}, moveTo(){}, lineTo(){}, closePath(){}, arc(){}, arcTo(){},
  fill(){}, stroke(){}, save(){}, restore(){}, translate(){}, rotate(){},
  createLinearGradient(){return {addColorStop(){}};},
  createRadialGradient(){return {addColorStop(){}};}
};
const renderer = new Renderer({getContext:()=>ctx,width:750,height:1600},{
  windowWidth:375,windowHeight:800,pixelRatio:2,statusBarHeight:20,
  safeArea:{left:0,right:375,top:20,bottom:780}
});
const achievements = Array.from({length:36},(_,i)=>({
  id:`a${i}`,title:`成就${i+1}`,desc:'完成指定挑战',target:10,value:i%11,
  reward:20,unlocked:i<4
}));
const board={storage:{progression:{snapshot:()=>({
  achievements,unlocked:['a0','a1','a2','a3'],points:120,itemsUsed:0
})}}};
const app={screen:'achievementGallery',board,achievementCategory:'all',achievementPage:0,
  openAchievementGallery(){},closeAchievementGallery(){},draw(){}};
renderer.draw(app);
assert(calls.includes('成就图鉴'));
assert(calls.includes('第 1/8 页 · 36 项成就'));
assert(calls.includes('成就1'));
assert(calls.includes('成就5'));
assert(calls.includes('成就6')===false);
assert(renderer.buttons.some(b=>typeof b.action==='function'));
console.log('Achievement gallery render PASS: first page draws five entries, summary and navigation controls.');
