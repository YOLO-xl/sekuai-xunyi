'use strict';
const assert = require('assert');
const Renderer = require('../js/renderer');
const { eyeGrade } = require('../js/share');
const Telemetry = require('../js/telemetry');
const { createService, name } = require('../cloudfunctions/colorService/service');
function mockDB(){let data={},queue=Promise.resolve();const command={gt:n=>({gt:n})};function collection(name,source){return{doc(id){return{async get(){const d=(source()[name]||{})[id];return{data:d?{...structuredClone(d),_id:id}:null}},async set({data:d}){source()[name]??={};source()[name][id]=structuredClone(d)},async remove(){if(source()[name])delete source()[name][id]}}}}}const db={command,collection:n=>collection(n,()=>data),runTransaction(fn){const task=queue.then(async()=>{let snapshot=structuredClone(data);const result=await fn({collection:n=>collection(n,()=>snapshot)});data=snapshot;return result});queue=task.catch(()=>{});return task},dump:()=>structuredClone(data)};return db}
const config = require('../config');
const createApp = require('../js/app');

// Eye grade thresholds.
assert.equal(eyeGrade('classic', 25).grade, 'S');
assert.equal(eyeGrade('classic', 18).grade, 'A');
assert.equal(eyeGrade('classic', 11).grade, 'B');
assert.equal(eyeGrade('classic', 3).grade, 'C');
assert.equal(eyeGrade('daily', 32).grade, 'S');
assert.equal(eyeGrade('speed', 10).grade, 'S'); // pre-calibrated bar (batch3)

// Capsule avoidance: version pill moves left of an injected menu button.
const ctx = { setTransform() {}, fillRect() {}, drawImage() {}, measureText: s => ({ width: [...s].length * 7 }), fillText() {} };
const plain = new Renderer({ getContext: () => ctx }, { windowWidth: 390, windowHeight: 844, pixelRatio: 2, statusBarHeight: 47, safeArea: { left: 0, right: 390, top: 47, bottom: 810 } });
assert.equal(plain.versionPillX, 314);
const capped = new Renderer({ getContext: () => ctx }, { windowWidth: 390, windowHeight: 844, pixelRatio: 2, statusBarHeight: 47, safeArea: { left: 0, right: 390, top: 47, bottom: 810 }, menuButton: { left: 300, right: 387, top: 51, bottom: 83 } });
assert(capped.versionPillX + 41 <= (300 - capped.x) / capped.scale + 0.01, 'pill stays left of capsule');

// Release config assertions (see RELEASE-CHECKLIST.md).
assert.equal(config.monetizationEnabled, false);
assert.equal(config.adUnitId, '');
assert.equal(config.devSimulatedContinue, false);
assert(config.cloudEnvId, 'cloud env configured for leaderboard + aggregate events');

// Nickname sensitive-word / contact filter.
for (const bad of ['加微信abc123', '13800138000', '赌博高手', '官方客服', 'qq:1234567']) {
  assert.throws(() => name(bad), /不适宜/, bad);
}
assert.equal(name('薄荷'), '薄荷');
assert.equal(name('眼力王'), '眼力王');

// Telemetry aggregate upload: names only, failures swallowed.
(async () => {
  const store = new Map(); const uploaded = [];
  const wx = { getStorageSync: k => store.get(k), setStorageSync: (k, v) => store.set(k, v) };
  const t = new Telemetry(wx, () => Date.parse('2026-12-27T00:00:00Z'), n => { uploaded.push(n); return Promise.reject(Error('offline')); });
  assert.equal(t.track('app_open'), true);
  t.track('item_use', 'hint');
  assert.deepEqual(uploaded, ['app_open'], 'only funnel events upload, no mode payload');
  await new Promise(r => setImmediate(r));

  // Cloud event counter: aggregate by date+name, no identity stored.
  const db = mockDB();
  const run = createService(db, { now: () => Date.parse('2026-12-27T04:00:00Z') });
  const A = { OPENID: 'alice-secret', APPID: 'app' };
  await run({ action: 'event', name: 'game_start' }, A);
  await run({ action: 'event', name: 'game_start' }, { OPENID: 'bob-secret', APPID: 'app' });
  await assert.rejects(() => run({ action: 'event', name: 'evil' }, A));
  const dump = db.dump();
  const rows = Object.values(dump.xy_events || {});
  assert.equal(rows.reduce((n, r) => n + r.count, 0), 2, 'sharded counters sum to total');
  assert(rows.every(r => Number.isInteger(r.shard) && r.shard >= 0 && r.shard <= 9));
  assert(!JSON.stringify(dump.xy_events).includes('secret'), 'no identity in aggregate events');
  assert(!JSON.stringify(dump.xy_users).includes('secret'), 'rate record keyed by hash only');

  // Menu structure: start first, friend challenge entry, two bottom entries.
  const texts = []; const calls = [];
  const canvas = { getContext: () => ({ setTransform() {}, fillRect() {}, drawImage() {}, measureText: s => ({ width: [...s].length * 7 }), fillText: t2 => texts.push(String(t2)) }) };
  const appWx = {
    createCanvas: () => canvas,
    getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, pixelRatio: 2, statusBarHeight: 47, safeArea: { left: 0, right: 390, top: 47, bottom: 810 } }),
    getStorageSync: k => store.get(k), setStorageSync: (k, v) => store.set(k, v),
    getStorageInfoSync: () => ({ keys: [...store.keys()] }), removeStorageSync: k => store.delete(k),
    onTouchStart() {}, onHide() {}, onShow() {}, vibrateShort: o => calls.push(['vibrate', o && o.type]),
    showShareMenu() {}, onShareAppMessage() {}, shareAppMessage: () => calls.push(['share']),
    getLaunchOptionsSync: () => ({ query: {} })
  };
  const app = createApp(appWx, { cloudEnvId: '', cloudFunctionName: 'colorService', adUnitId: '', monetizationEnabled: false, devSimulatedContinue: false });
  for (const label of ['开始游戏', '好友挑战', '排行榜', '成长中心', '新手引导：找出颜色不一样的那一块，点它']) {
    assert(texts.some(t2 => t2.includes(label)), `menu shows ${label}`);
  }
  // Friend entry triggers share; first button starts classic.
  const friend = app.renderer.buttons.find(b => b.y === 524);
  assert(friend, 'friend challenge entry present');
  friend.action();
  assert(calls.some(c => c[0] === 'share'));
  await app.renderer.buttons[0].action();
  assert.equal(app.screen, 'game');
  assert.equal(app.engine.mode, 'classic');
  // Wrong tap vibrates medium; correct tap vibrates light.
  let wrong = 0; while (app.engine.targets.includes(wrong)) wrong++;
  app.choose(wrong);
  assert(calls.some(c => c[0] === 'vibrate' && c[1] === 'medium'));
  app.choose(app.engine.targets[0]);
  assert(calls.some(c => c[0] === 'vibrate' && c[1] === 'light'));
  // Progression page carries records + shop entries.
  app.home(); app.openProgression('menu');
  const labels = [];
  app.renderer.buttons.forEach(b => labels.push(b));
  assert(app.renderer.buttons.length >= 5);
  app.openRecords('progression'); assert.equal(app.screen, 'records');
  app.backRecords(); assert.equal(app.screen, 'progression');
  app.openShop('progression'); assert.equal(app.screen, 'shop');

  console.log('V2 upgrade PASS: menu structure, friend entry, capsule, grade, sensitive names, aggregate events, vibrate, release config.');
})().catch(e => { console.error(e); process.exit(1); });
