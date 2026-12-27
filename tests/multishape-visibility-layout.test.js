'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { Engine } = require('../js/engine');
const Renderer = require('../js/renderer');
const Shapes = require('../js/shape-renderer');

test('ordinary color modes visibly use one non-square silhouette per round', () => {
  const game = new Engine();
  game.start('classic', 0, 20261110, '', 0);
  const first = game.tileVariants[0].shape;
  assert(Shapes.SHAPES.includes(first));
  assert(game.tileVariants.every(tile => tile.shape === first), 'all tiles share a silhouette so color remains the answer dimension');
  game.choose(game.targets[0], 1);
  const second = game.tileVariants[0].shape;
  assert(Shapes.SHAPES.includes(second));
  assert.notEqual(second, first, 'the silhouette should visibly change on the next round');
  assert(game.tileVariants.every(tile => tile.shape === second));
});

test('chaos shape round creates a distinct target silhouette while keeping colors equal', () => {
  const game = new Engine();
  for (let seed = 1; seed < 200 && game.ruleType !== 'shape'; seed++) game.start('chaos', 0, seed, '', 0);
  assert.equal(game.ruleType, 'shape');
  const target = game.targets[0];
  const common = game.tileVariants.find((_, index) => index !== target).shape;
  assert.notEqual(game.tileVariants[target].shape, common);
  assert(game.colors.every(color => color === game.colors[0]));
});

test('home daily card text baselines are separated and shape previews are drawn', () => {
  const textCalls = [];
  let shapeFillCount = 0;
  const ctx = {
    setTransform(){}, fillRect(){}, fillText(value,x,y){textCalls.push({value:String(value),y});},
    measureText(value){return {width:String(value).length*6};},
    beginPath(){}, moveTo(){}, lineTo(){}, closePath(){}, arc(){}, arcTo(){}, rect(){},
    fill(){shapeFillCount++;}, stroke(){}, save(){}, restore(){}, translate(){}, rotate(){},
    createLinearGradient(){return {addColorStop(){}};},
    createRadialGradient(){return {addColorStop(){}};}
  };
  const renderer = new Renderer({getContext:()=>ctx,width:750,height:1600},{windowWidth:375,windowHeight:800,pixelRatio:2,statusBarHeight:20,safeArea:{left:0,right:375,top:20,bottom:780}});
  const board = {storage:{progression:{snapshot:()=>({streak:2,dailyStreak:2,checkin:{checked:true}})}}};
  renderer.draw({screen:'menu',board,busy:false,start(){},openModes(){},openBoard(){},openRecords(){},openProgression(){},openShop(){},help(){}});
  const dailyRows = textCalls.filter(item => ['连续 2 天 · 今日已签到','每天同一道题，和好友比眼力'].includes(item.value)).map(item=>item.y);
  assert.deepEqual(dailyRows,[232,248]);
  // Menu illustration invokes six vector draws (each with fill + stroke).
  assert.equal(textCalls.some(item=>item.value===require('../js/version').VERSION),true);
  assert(shapeFillCount >= 6, 'homepage should visibly draw six different vector shapes');
});
