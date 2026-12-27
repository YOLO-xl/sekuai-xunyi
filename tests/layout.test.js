'use strict';
const assert = require('assert');
const Renderer = require('../js/renderer');
const { Engine } = require('../js/engine');
const { TYPES } = require('../js/board-layout');

function context() {
  return {
    setTransform() {}, fillRect() {}, measureText: s => ({ width: String(s).length * 7 }),
    fillText() {},
  };
}

for (const [width, height] of [[320, 568], [390, 844], [430, 932]]) {
  const ctx = context();
  const renderer = new Renderer({ getContext: () => ctx }, {
    windowWidth: width, windowHeight: height, pixelRatio: 2,
    statusBarHeight: 20,
    safeArea: { left: 0, right: width, top: 20, bottom: height - 20 },
  });
  for (let size = 2; size <= 6; size++) {
    for (const layoutType of TYPES) {
      const engine = new Engine();
      engine.start('classic', 0, 1);
      engine.size = size;
      engine.layoutType = layoutType;
      engine.colors = Array(size * size).fill('#AA5570');
      const app = {
        screen: 'game', engine, now: () => 1000, message: '', busy: false,
        config: {}, board: { enabled: false },
        choose() {}, end() {},
      };
      renderer.draw(app);
      const tiles = renderer.buttons.filter(b => b.y >= 260 && b.y < 538);
      assert.strictEqual(tiles.length, size * size, `${width}x${height} ${size}x${size} ${layoutType}: tile count`);
      for (const tile of tiles) {
        assert(tile.y >= 260 - 0.01, 'tile begins inside board viewport');
        assert(tile.y + tile.h <= 538.01, `${size}x${size} ${layoutType}: tile overlaps footer`);
        assert(tile.x >= 20 - 0.01 && tile.x + tile.w <= 355.01, 'tile remains inside horizontal content');
      }
    }
  }
}
console.log('Layout PASS: 2x2–6x6 boards stay inside the board viewport on 320×568, 390×844 and 430×932 screens.');
// Menu, growth and shop screens must keep all interactive targets inside the safe viewport.
for (const [width,height] of [[320,568],[390,844],[430,932]]) {
  const ctx=context();
  const renderer=new Renderer({getContext:()=>ctx},{windowWidth:width,windowHeight:height,pixelRatio:2,statusBarHeight:20,safeArea:{left:0,right:width,top:20,bottom:height-20}});
  const progression={snapshot:()=>({level:2,xp:20,xpNeeded:125,points:250,rounds:8,bestCombo:12,levelUnlocked:9,totalStars:12,levelBestStars:Array(45).fill(0),daily:{date:'2026-11-10'},tasks:[{title:'完成挑战',value:1,target:3,reward:30,complete:false},{title:'连击',value:4,target:20,reward:40,complete:false},{title:'闯关',value:0,target:2,reward:50,complete:false}],achievements:Array.from({length:8},(_,i)=>({title:'成就'+i,value:0,target:1,unlocked:false})),unlocked:[],itemsUsed:0,inventory:{hint:1,freeze:1,shield:1},themes:['mint'],theme:'mint'})};
  const app={screen:'menu',engine:new Engine(),now:()=>0,message:'',busy:false,config:{},board:{enabled:false,storage:{progression}},openBoard(){},openRecords(){},openProgression(){},openShop(){},start(){},help(){},backProgression(){},buyShop(){},equipTheme(){}};
  for(const screen of ['menu','progression','shop']){app.screen=screen;renderer.draw(app);for(const b of renderer.buttons){assert(renderer.x+(b.x+b.w)*renderer.scale<=width+1,screen+' horizontal bounds');assert(renderer.y+(b.y+b.h)*renderer.scale<=height+1,screen+' vertical bounds');}}
}
