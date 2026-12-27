'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const createApp = require('../js/app');

function harness({ cloud = false, rejectSession = false } = {}) {
  let touch, hide, show, clock = 0, nextTimer = 0;
  const timers = new Map();
  const storage = new Map();
  const ctx = {
    setTransform() {}, fillRect() {}, measureText: s => ({ width: String(s).length * 7 }),
    fillText() {}, beginPath() {}, moveTo() {}, arcTo() {}, closePath() {}, fill() {}, stroke() {},
  };
  const wx = {
    createCanvas: () => ({ getContext: () => ctx }),
    getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, pixelRatio: 2, statusBarHeight: 24,
      safeArea: { left: 0, right: 390, top: 24, bottom: 820 } }),
    getStorageSync: k => storage.get(k), setStorageSync: (k, v) => storage.set(k, v),
    getStorageInfoSync: () => ({ keys: [...storage.keys()] }), removeStorageSync: k => storage.delete(k),
    onTouchStart: fn => { touch = fn; }, onHide: fn => { hide = fn; }, onShow: fn => { show = fn; },
    cloud: { init() {}, callFunction: async ({ data }) => {
      if (rejectSession && data.action === 'session') throw new Error('network unavailable');
      return { result: { ok: true, data: data.action === 'session' ? { token: 'test-token', seed: 123, date: '' } : {} } };
    } },
  };
  const app = createApp(wx, { cloudEnvId: cloud ? 'test-env' : '', cloudFunctionName: 'colorService', adUnitId: '', devSimulatedContinue: false },
    () => clock, { set: fn => { const id = ++nextTimer; timers.set(id, fn); return id; }, clear: id => timers.delete(id) });
  const tap = (x, y) => {
    const r = app.renderer;
    touch({ touches: [{ clientX: r.x + x * r.scale, clientY: r.y + y * r.scale }] });
  };
  return { app, tap, timers, setClock: v => { clock = v; }, hide: () => hide(), show: () => show() };
}

test('result restart button opens a fresh playable board in all three modes', async () => {
  for (const mode of ['classic', 'levels', 'daily']) {
    const h = harness();
    const a = h.app;
    await a.start(mode);
    assert.equal(a.screen, 'game');
    a.end();
    assert.equal(a.screen, 'result');
    // Tap the actual rendered “再挑战一次” hit area, not app.start directly.
    h.tap(100, 459);
    assert.equal(a.screen, 'game', `${mode}: restart should enter game screen`);
    assert.equal(a.busy, false);
    assert.equal(a.engine.mode, mode);
    assert.equal(a.engine.found, 0);
    assert.equal(a.engine.score, 0);
    assert.equal(a.engine.running, true);
    const oddButton = a.renderer.buttons[a.engine.odd];
    assert.ok(oddButton, `${mode}: odd tile must have a touch target`);
    h.tap(oddButton.x + oddButton.w / 2, oddButton.y + oddButton.h / 2);
    assert.equal(a.engine.found, 1, `${mode}: immediate tile tap after restart must register`);
    assert.equal(a.screen, 'game');
    assert.equal(h.timers.size, 1, `${mode}: exactly one game loop should be active`);
  }
});

test('cloud session failure falls back to a playable offline round after restart', async () => {
  const h = harness({ cloud: true, rejectSession: true });
  const a = h.app;
  await a.start('classic');
  a.end();
  h.tap(100, 459);
  // The cloud request is asynchronous; wait for the fallback transition.
  for (let i = 0; i < 8; i++) await Promise.resolve();
  assert.equal(a.screen, 'game');
  assert.equal(a.busy, false);
  assert.equal(a.token, null);
  const oddButton = a.renderer.buttons[a.engine.odd];
  h.tap(oddButton.x + oddButton.w / 2, oddButton.y + oddButton.h / 2);
  assert.equal(a.engine.found, 1);
});

test('home menu touch opens levels and daily and stays playable through first frame', async () => {
  for (const [mode, y] of [['levels', 352], ['endless', 352 + 57], ['daily', 176]]) {
    const h = harness();
    const a = h.app;
    // Exercise the same canvas touch dispatch used by WeChat, not app.start().
    h.tap(100, y + 25);
    for (let i = 0; i < 8; i++) await Promise.resolve();
    assert.equal(a.screen, 'game', `${mode}: home menu should enter game`);
    assert.equal(a.engine.mode, mode);
    assert.equal(a.engine.running, true);
    assert.equal(a.engine.found, 0);
    assert.ok(a.engine.colors.length > 0);
    assert.equal(h.timers.size, 1, `${mode}: one game loop should be active`);
    const oddButton = a.renderer.buttons[a.engine.odd];
    assert.ok(oddButton, `${mode}: first board should render touch targets`);
    h.tap(oddButton.x + oddButton.w / 2, oddButton.y + oddButton.h / 2);
    assert.equal(a.engine.found, 1, `${mode}: first tile input should register`);
    assert.equal(a.screen, 'game');
    assert.ok(a.diagnostics.some(x => x.event === 'START_READY' && x.detail.includes(`mode=${mode}`)));
  }
});
