'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const createApp = require('../js/app');
const Storage = require('../js/storage');
const Progression = require('../js/progression');
const { Engine, day } = require('../js/engine');

function harness(opts = {}) {
  const store = new Map(Object.entries(opts.seed || {}));
  const calls = []; const texts = []; const fills = [];
  let clock = 0;
  const ctx = {
    setTransform() {}, fillRect() {}, drawImage() {},
    measureText: s => ({ width: [...String(s)].length * 7 }),
    fillText: t => texts.push(String(t)),
    beginPath() {}, moveTo() {}, lineTo() {}, arcTo() {}, closePath() {}, arc() {},
    fill() { fills.push(this.fillStyle); }, stroke() {}, save() {}, restore() {},
    translate() {}, rotate() {}, clip() {},
  };
  const wx = {
    createCanvas: () => ({ getContext: () => ctx }),
    getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, pixelRatio: 2, statusBarHeight: 47, safeArea: { left: 0, right: 390, top: 47, bottom: 810 } }),
    getStorageSync: k => store.get(k), setStorageSync: (k, v) => store.set(k, v),
    getStorageInfoSync: () => ({ keys: [...store.keys()] }), removeStorageSync: k => store.delete(k),
    onTouchStart() {}, onHide() {}, onShow() {}, vibrateShort: o => calls.push(['vibrate', o && o.type]),
    showShareMenu() {}, onShareAppMessage() {}, shareAppMessage() {},
    showModal: o => { if (o.success) o.success({ confirm: true, content: '薄荷' }); },
    cloud: { init() {}, async callFunction({ data }) {
      calls.push(['cloud', data.action, data.name || data.mode || '']);
      if (opts.slowSession && data.action === 'session') await new Promise(r => setTimeout(r, 60));
      return { result: { ok: true, data: data.action === 'session' ? { token: 'tok', seed: 42, date: day() } : { counted: true } } };
    } },
    getLaunchOptionsSync: () => ({ query: {} }),
  };
  if (opts.privacySetting !== undefined) {
    wx.getPrivacySetting = ({ success }) => success({ needAuthorization: opts.privacySetting });
    wx.requirePrivacyAuthorize = ({ success }) => success();
    wx.onNeedPrivacyAuthorization = cb => { wx._need = cb; };
  }
  const timers = new Map(); let next = 0;
  const app = createApp(wx, { cloudEnvId: opts.cloud === false ? '' : 'env', cloudFunctionName: 'colorService', adUnitId: '', monetizationEnabled: false, devSimulatedContinue: false },
    () => clock, { set: f => { const id = ++next; timers.set(id, f); return id; }, clear: id => timers.delete(id) });
  return { app, wx, store, calls, texts, fills, setClock: v => { clock = v; } };
}
const record = (id, score, extra = {}) => ({
  id, schemaVersion: 2, mode: extra.mode || 'classic', date: extra.date || '2026-12-27',
  startedAt: 10, endedAt: 20, duration: 10,
  result: { score, found: extra.found ?? 5, maxCombo: 2, mistakes: 0 },
  status: { endReason: 'timeout', completed: true, failed: false, assisted: false, practice: !!extra.practice, rankable: !extra.practice },
  extra: { continueCount: 0, scoreVersion: 2 },
});

test('memory preview marks the target on a uniform board and preview taps are not misses', async () => {
  const h = harness({ cloud: false });
  await h.app.start('memory');
  const e = h.app.engine;
  assert.equal(e.phase, 'preview');
  assert.ok(e.previewColors.every(c => c === e.previewColors[0]));
  h.fills.length = 0; h.texts.length = 0;
  h.app.draw();
  assert.ok(h.texts.some(t => t.includes('记住发光的位置')), 'preview prompt shown');
  assert.ok(e.colors.every(c => c === e.colors[0]), 'board stays uniform, only the glow marks the target');
  const before = e.mistakes;
  h.app.choose(e.odd);
  assert.equal(e.mistakes, before, 'preview tap is not a miss');
  assert.notEqual(h.app.feedback && h.app.feedback.kind, 'miss');
  assert.ok(!h.calls.some(c => c[0] === 'vibrate'), 'no miss vibration in preview');
});

test('best survives history cap; delete recomputes cache', () => {
  const store = new Map();
  const wx = { getStorageSync: k => store.get(k), setStorageSync: (k, v) => store.set(k, v),
    getStorageInfoSync: () => ({ keys: [...store.keys()] }), removeStorageSync: k => store.delete(k) };
  const st = new Storage(wx);
  st.saveResult(record('peak', 999));
  for (let i = 0; i < 125; i++) st.saveResult({ ...record('low' + i, 10), endedAt: 100 + i });
  assert.equal(st.history().length, 120);
  assert.equal(st.best('classic'), 999, 'best not evicted by history cap');
  // Deleting the peak record (still in history in a fresh store) lowers best.
  const store2 = new Map();
  const wx2 = { getStorageSync: k => store2.get(k), setStorageSync: (k, v) => store2.set(k, v),
    getStorageInfoSync: () => ({ keys: [...store2.keys()] }), removeStorageSync: k => store2.delete(k) };
  const st2 = new Storage(wx2);
  st2.saveResult(record('a', 30)); st2.saveResult({ ...record('b', 12), endedAt: 30 });
  assert.equal(st2.best('classic'), 30);
  st2.deleteRecord('a');
  assert.equal(st2.best('classic'), 12, 'delete recomputes cache downward');
});

test('progression unknown version backs up and merges; corrupted history preserved', () => {
  const store = new Map([['xy-progression-v1', { version: 2, points: 500, rounds: 9, unlocked: ['first'] }]]);
  const wx = { getStorageSync: k => store.get(k), setStorageSync: (k, v) => store.set(k, v),
    getStorageInfoSync: () => ({ keys: [...store.keys()] }), removeStorageSync: k => store.delete(k) };
  const snap = new Progression(wx).snapshot();
  assert.equal(snap.points, 500); assert.equal(snap.rounds, 9);
  assert.equal(store.get('xy-progression-backup').version, 2, 'original backed up');
  const store2 = new Map([['xy-history-v1', { broken: true }]]);
  const wx2 = { getStorageSync: k => store2.get(k), setStorageSync: (k, v) => store2.set(k, v),
    getStorageInfoSync: () => ({ keys: [...store2.keys()] }), removeStorageSync: k => store2.delete(k) };
  const st = new Storage(wx2);
  assert.deepEqual(st.history(), []);
  assert.deepEqual(store2.get('xy-history-backup-v1'), { broken: true }, 'corrupted history preserved');
});

test('target direction randomizes brighter and darker', () => {
  const dirs = new Set();
  for (let seed = 1; seed <= 40; seed++) {
    const e = new Engine(); e.start('classic', 0, seed);
    dirs.add(e.targetDirection);
    assert.notEqual(e.colors[e.odd], e.colors[(e.odd + 1) % e.colors.length]);
  }
  assert.deepEqual([...dirs].sort(), [-1, 1], 'both directions occur');
});

test('daily practice earns half points + task progress, no xp/rounds; zero-find earns nothing', () => {
  const store = new Map();
  const wx = { getStorageSync: k => store.get(k), setStorageSync: (k, v) => store.set(k, v) };
  const p = new Progression(wx);
  for (let i = 0; i < 5; i++) p.apply(record('practice' + i, 50, { mode: 'daily', practice: true, date: day() }));
  let s = p.snapshot();
  // 5 practice rounds x5 half-points + play3 task 30 + weekly_daily 120.
  assert.equal(s.points, 175); assert.equal(s.rounds, 0, 'practice does not count rounds');
  assert.equal(s.dailyStreak, 1, 'streak counts for practice');
  assert.equal(s.daily.plays, 5, 'practice counts toward daily tasks');
  for (let i = 0; i < 10; i++) p.apply(record('zero' + i, 0, { found: 0 }));
  s = p.snapshot();
  assert.equal(s.points, 175, 'zero-find earns nothing'); assert.equal(s.level, 1);
  p.apply(record('real', 20));
  s = p.snapshot();
  assert.ok(s.points >= 10 && s.rounds === 1, 'real round earns');
});

test('board gap tap resolves to nearest cell; small buttons have 40px hit height', async () => {
  const h = harness({ cloud: false });
  await h.app.start('classic');
  const board = h.app.renderer.buttons.filter(b => b.board);
  assert.ok(board.length >= 4);
  const target = board[h.app.engine.odd];
  // Tap in the gap just outside the target cell corner: nearest is target.
  const r = h.app.renderer;
  const gx = target.x - 3, gy = target.y + target.h / 2;
  r.touch({ touches: [{ clientX: r.x + gx * r.scale, clientY: r.y + gy * r.scale }] });
  assert.equal(h.app.engine.found, 1, 'gap tap hits nearest cell');
  h.app.home();
  for (const b of h.app.renderer.buttons) assert.ok(b.h >= 40, `hit height ${b.h} >= 40`);
});

test('privacy revocation clears agreed and app_open waits for confirmation', async () => {
  const h = harness({ seed: { 'xy-privacy-v1': 'agreed' }, privacySetting: true });
  assert.equal(h.app.privacyState, '', 'revoked agreement cleared');
  assert.equal(h.store.get('xy-privacy-v1'), '');
  assert.ok(!h.calls.some(c => c[0] === 'cloud' && c[2] === 'app_open'), 'app_open not uploaded after revoke');
  const h2 = harness({ privacySetting: false });
  assert.equal(h2.app.privacyState, 'agreed');
  assert.ok(h2.calls.some(c => c[0] === 'cloud' && c[2] === 'app_open'), 'app_open uploaded once confirmed');
});

test('start is local-first; slow session binds late for submit', async () => {
  const h = harness({ slowSession: true });
  h.store.set('xy-history-v1', [{ id: 'seed', mode: 'classic', score: 1, found: 1, date: '2026-12-26', endedAt: 1 }]);
  const started = h.app.start('classic');
  assert.equal(h.app.screen, 'game', 'in game before session returns');
  assert.equal(h.app.token, null);
  assert.equal(h.app.sessionPending, true);
  h.app.choose(h.app.engine.targets[0]);
  assert.equal(h.app.engine.found, 1, 'playable while session pending');
  await started;
  await h.app.sessionPromise;
  assert.equal(h.app.token, 'tok', 'session bound late');
  assert.equal(h.app.sessionPending, false);
});
