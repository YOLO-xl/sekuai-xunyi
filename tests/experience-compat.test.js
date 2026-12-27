'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Engine } = require('../js/engine');
const createApp = require('../js/app');

test('generated tile colors use portable hex Canvas colors and visibly distinguish the odd tile', () => {
  for (const mode of ['classic', 'levels', 'daily']) {
    const engine = new Engine();
    engine.start(mode, 1000, 123456, '2026-11-10', 1000);
    assert.ok(engine.colors.every(color => /^#[0-9a-f]{6}$/i.test(color)), `${mode}: every color is #RRGGBB`);
    const base = engine.colors.filter((_, i) => i !== engine.odd);
    assert.ok(base.every(color => color === base[0]), `${mode}: normal tiles share one color`);
    assert.notEqual(engine.colors[engine.odd], base[0], `${mode}: odd tile differs`);
  }
});

test('default gameplay clock is wall-clock milliseconds, not a platform performance clock with unknown units', () => {
  const ctx = { setTransform(){}, fillRect(){}, measureText:s=>({width:String(s).length*7}), fillText(){}, beginPath(){}, moveTo(){}, arcTo(){}, closePath(){}, fill(){}, stroke(){} };
  const wx = {
    getPerformance: () => ({ now: () => 1 }), // Deliberately incompatible clock; must not be selected.
    createCanvas: () => ({ getContext: () => ctx }),
    getWindowInfo: () => ({ windowWidth:390, windowHeight:844, pixelRatio:2, statusBarHeight:24, safeArea:{left:0,right:390,top:24,bottom:820} }),
    getStorageSync:()=>null, setStorageSync(){}, onTouchStart(){}, onHide(){}, onShow(){}
  };
  const before = Date.now();
  const app = createApp(wx, { cloudEnvId:'', adUnitId:'', devSimulatedContinue:false });
  const value = app.now();
  assert.ok(value >= before && value <= Date.now()+5, 'clock should be epoch milliseconds');
  for (const mode of ['classic','daily']) {
    const engine = new Engine();
    engine.start(mode, value, 99, '2026-11-10', Date.now());
    assert.equal(engine.tick(value + 1000, Date.now()), true, `${mode}: must remain active after one second`);
    assert.equal(engine.tick(value + (mode === 'daily' ? 45000 : 30000), Date.now()), false, `${mode}: ends at its configured deadline`);
  }
});
