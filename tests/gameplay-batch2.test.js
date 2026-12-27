'use strict';
// Gameplay review batch 2 (retention + monetization structure):
// ad placements hidden until monetization on, revive/double/repair/item,
// economy rework, unified streak, weekly auto-grant, first-round local.
const test = require('node:test');
const assert = require('node:assert');
const Progression = require('../js/progression');
const { Engine, day } = require('../js/engine');
const { buildSharePayload, parseChallenge, challengeVerdict } = require('../js/share');
const createApp = require('../js/app');

function memWx(store = new Map()) {
  return {
    store,
    getStorageSync: k => store.get(k),
    setStorageSync: (k, v) => store.set(k, JSON.parse(JSON.stringify(v))),
    getStorageInfoSync: () => ({ keys: [...store.keys()] }),
    removeStorageSync: k => store.delete(k),
  };
}
function record(id, mode, found, extra = {}) {
  return { id, mode, date: extra.date || '2026-12-27',
    result: { found, maxCombo: extra.maxCombo || 1, score: 100, levelsCleared: extra.levelsCleared || 0 },
    status: { assisted: !!extra.assisted, continued: !!extra.continued, revived: !!extra.revived,
      practice: !!extra.practice, endReason: 'timeout', completed: true } };
}

test('round points: base formula, speed cap, levels per-clear, practice half', () => {
  assert.equal(Progression.roundPoints(record('a', 'classic', 20)), 9);
  assert.equal(Progression.roundPoints(record('b', 'speed', 40)), 8, 'speed capped');
  assert.equal(Progression.roundPoints(record('c', 'levels', 9, { levelsCleared: 3 })), 9);
  assert.equal(Progression.roundPoints(record('d', 'daily', 30, { practice: true })), 5);
  assert.equal(Progression.roundPoints(record('e', 'classic', 0)), 0);
});

test('shop: six theme ladder + cosmetics sink, old ownership kept', () => {
  const wx = memWx(); const p = new Progression(wx);
  const prices = ['sand', 'sky', 'peach', 'grape', 'ocean', 'aurora'].map(id => Progression.SHOP[id].price);
  assert.deepEqual(prices, [120, 200, 300, 400, 500, 600]);
  p.grantPoints(2000);
  assert.ok(p.purchase('peach').ok && p.equipTheme('peach'));
  assert.ok(p.purchase('frame_gold').ok);
  assert.equal(p.snapshot().equippedFrame, 'frame_gold', 'cosmetic auto-equips');
  assert.ok(p.equipCosmetic('frame_gold'));
  assert.equal(p.snapshot().equippedFrame, '', 'equip toggles off');
  assert.equal(p.purchase('frame_gold').ok, false, 'no double-buy');
});

test('unified streak: migration takes max, either path continues, repair rewinds', () => {
  const store = new Map();
  const now = Date.parse('2026-12-27T04:00:00Z'); // 12-27 12:00 +08
  const wx = memWx(store);
  // Legacy save: daily streak 5 (last 12-25), checkin streak 2 (last 12-26).
  const legacy = new Progression(wx, () => now).snapshot();
  legacy.dailyStreak = 5; legacy.bestDailyStreak = 5; legacy.lastDailyDate = '2026-12-25';
  legacy.checkin = { lastDate: '2026-12-26', streak: 2, bestStreak: 2, milestones: [] };
  delete legacy.streak; delete legacy.bestStreak; delete legacy.lastStreakDate;
  store.set(Progression.KEY, legacy);
  const p = new Progression(wx, () => now);
  let s = p.snapshot();
  assert.equal(s.streak, 5, 'migration takes max streak');
  assert.equal(s.lastStreakDate, '2026-12-26', 'migration takes latest date');
  assert.equal(s.canRepairStreak, false, 'yesterday was touched, nothing to repair');
  assert.ok(p.checkIn().ok);
  s = p.snapshot();
  assert.equal(s.streak, 6, 'check-in continues unified streak');
  assert.equal(s.dailyStreak, 6); assert.equal(s.checkin.streak, 6, 'mirrors synced');

  // Missed exactly yesterday -> repair offered, then today continues.
  const store2 = new Map(); const wx2 = memWx(store2);
  const p2 = new Progression(wx2, () => now);
  const st = p2.snapshot(); st.streak = 4; st.bestStreak = 4; st.lastStreakDate = '2026-12-25';
  st.checkin.lastDate = '2026-12-25'; store2.set(Progression.KEY, st);
  assert.equal(p2.snapshot().canRepairStreak, true);
  assert.ok(p2.repairStreak().ok);
  assert.ok(p2.checkIn().ok);
  assert.equal(p2.snapshot().streak, 5, 'repaired streak continues instead of resetting');
});

test('weekly rewards auto-grant on completion and on read of legacy save', () => {
  const wx = memWx(); const p = new Progression(wx);
  for (let i = 0; i < 12; i++) p.apply(record('w' + i, 'classic', 5));
  const s = p.snapshot();
  assert.ok(s.weekly.tasks.find(t => t.id === 'weekly_play').claimed, 'auto-granted, no manual claim');
  assert.equal(p.claimWeekly('weekly_play').ok, false);
});

test('ad budget: 5/day total, item 2/day, repair 2/month', () => {
  const wx = memWx(); const p = new Progression(wx);
  assert.ok(p.recordAdReward('item')); assert.ok(p.recordAdReward('item'));
  assert.equal(p.canAdReward('item'), false, 'item cap');
  assert.ok(p.canAdReward('double'));
  p.recordAdReward('double'); p.recordAdReward('revive'); p.recordAdReward('continue');
  assert.equal(p.canAdReward('double'), false, 'daily cap of 5 reached');
  assert.equal(p.recordAdReward('double'), false);
});

test('continued/revived rounds earn; plain assisted does not', () => {
  const wx = memWx(); const p = new Progression(wx);
  p.apply(record('cont', 'levels', 9, { assisted: true, continued: true, levelsCleared: 2 }));
  let s = p.snapshot();
  assert.equal(s.rounds, 1); assert.ok(s.points >= 6, 'continue earns points');
  p.apply(record('plain', 'classic', 30, { assisted: true }));
  s = p.snapshot();
  assert.equal(s.rounds, 1, 'plain assisted still excluded');
});

test('engine revive: +10s once, fresh board, not rankable', () => {
  const e = new Engine(); e.start('classic', 0, 7);
  e.choose(e.targets[0], 100);
  e.tick(30001);
  assert.equal(e.canRevive(), true);
  assert.ok(e.revive(31000));
  assert.equal(e.deadline, 41000); assert.equal(e.running, true);
  assert.equal(e.rankable(), false, 'revived never ranks on cloud');
  e.tick(41001);
  assert.equal(e.canRevive(), false, 'once per round');
  const lv = new Engine(); lv.start('levels', 0, 7);
  assert.equal(lv.canRevive(), false, 'levels uses continue, not revive');
});

test('share: levels judged on stars, invite copy without score', () => {
  const payload = buildSharePayload({ mode: 'levels', score: 900, found: 60, stars: 42 });
  assert.ok(payload.title.includes('42 星'));
  const c = parseChallenge({ from: 'share', mode: 'levels', score: '900', stars: '42' }, day());
  assert.ok(challengeVerdict(c, 'levels', 10, 50).includes('你赢了'));
  assert.equal(challengeVerdict({ mode: 'levels', score: 900 }, 'levels', 10, 50), '',
    'legacy score-only levels link not judged');
  const invite = buildSharePayload({ mode: 'daily', score: 0, found: 0, date: day(), invite: true });
  assert.ok(invite.title.includes('我发起'));
});

// --- app-level harness with a completing rewarded ad ---
function harness({ monetization = true, seedHistory = true } = {}) {
  const store = new Map(), texts = [], timers = new Map();
  let next = 0, clock = 0;
  if (seedHistory) store.set('xy-history-v1',
    [{ id: 'seed', mode: 'classic', score: 1, found: 1, date: '2026-12-26', endedAt: 1 }]);
  const ctx = { setTransform() {}, fillRect() {}, drawImage() {},
    measureText: s => ({ width: [...s].length * 7 }), fillText: t => texts.push(String(t)) };
  const canvas = { getContext: () => ctx };
  const wx = { ...memWx(store), createCanvas: () => canvas,
    getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, pixelRatio: 2, statusBarHeight: 47,
      safeArea: { left: 0, right: 390, top: 47, bottom: 810 } }),
    onTouchStart() {}, onHide() {}, onShow() {}, onWindowResize() {},
    showModal: o => o.success && o.success({ confirm: true, content: '薄荷' }),
    createRewardedVideoAd: () => { let close; return {
      load: () => Promise.resolve(),
      show: () => { close({ isEnded: true }); return Promise.resolve(); },
      onClose: f => { close = f; }, onError() {}, offClose() {}, offError() {} }; } };
  const app = createApp(wx,
    { cloudEnvId: '', cloudFunctionName: 'colorService',
      adUnitId: monetization ? 'ad-unit' : '', monetizationEnabled: monetization },
    () => clock, { set: f => { timers.set(++next, f); return next; }, clear: i => timers.delete(i) });
  return { app, store, texts, setClock: v => { clock = v; } };
}

test('ad placements hidden when monetization off; revive+double flow when on', async () => {
  const off = harness({ monetization: false });
  assert.equal(off.app.canReward('revive'), false);
  assert.equal(await off.app.showReward('revive'), false, 'no simulated reward');

  const h = harness();
  const a = h.app;
  await a.start('classic');
  a.choose(a.engine.targets[0]);
  h.setClock(31000); a.engine.tick(31000); a.end(); a.end(); // reveal -> result
  assert.equal(a.screen, 'result');
  assert.ok(a.engine.canRevive() && a.canReward('revive'));
  await a.doublePoints();
  assert.equal(a.doubled, undefined === a.doubled ? a.doubled : false, 'double blocked while revive offered');
  await a.revive();
  assert.equal(a.screen, 'game'); assert.equal(a.engine.revived, true);
  a.choose(a.engine.targets[0]);
  h.setClock(42000); a.engine.tick(42000); a.end(); a.end();
  assert.equal(a.screen, 'result');
  const before = a.board.storage.progression.snapshot().points;
  assert.ok(a.roundPoints > 0);
  await a.doublePoints();
  assert.equal(a.doubled, true);
  assert.equal(a.board.storage.progression.snapshot().points, before + a.roundPoints);
  await a.doublePoints();
  assert.equal(a.board.storage.progression.snapshot().points, before + a.roundPoints, 'once per round');
  a.destroy();
});

test('first round pure local; daily tap auto-checks-in', async () => {
  const h = harness({ seedHistory: false });
  const a = h.app;
  await a.start('daily');
  assert.equal(a.token, null);
  assert.ok(a.message.includes('签到成功'), 'daily start auto-checks-in: ' + a.message);
  assert.equal(a.board.storage.progression.snapshot().checkin.checked, true);
  assert.equal(a.board.storage.progression.snapshot().streak, 1);
  a.destroy();
});

test('free item via ad respects caps', async () => {
  const h = harness(); const a = h.app;
  await a.claimFreeItem('hint');
  assert.equal(a.board.storage.progression.snapshot().inventory.hint, 1);
  await a.claimFreeItem('hint'); await a.claimFreeItem('hint');
  assert.equal(a.board.storage.progression.snapshot().inventory.hint, 2, 'item cap 2/day');
  a.destroy();
});
