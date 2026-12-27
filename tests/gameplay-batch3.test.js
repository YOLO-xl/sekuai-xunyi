'use strict';
// Gameplay review batch 3 (structure): shape merged into chaos, endless
// mode, levels soft-timer stars + chapter intro + earlier hard zone,
// title circulation, achievement de-grind, menu dedupe.
const test = require('node:test');
const assert = require('node:assert');
const { Engine, curveFor, specialChance, sizeScale, shapeTargetFor, random } = require('../js/engine');
const { LEVELS, starsForLevel } = require('../js/level-config');
const Progression = require('../js/progression');
const { buildSharePayload, parseChallenge, eyeGrade } = require('../js/share');
const { createResult } = require('../js/result');
const Storage = require('../js/storage');
const Renderer = require('../js/renderer');
const { createService } = require('../cloudfunctions/colorService/service');
const { mockDB } = require('./cloud.test');

function memWx(store = new Map()) {
  return {
    store,
    getStorageSync: k => store.get(k),
    setStorageSync: (k, v) => store.set(k, JSON.parse(JSON.stringify(v))),
    getStorageInfoSync: () => ({ keys: [...store.keys()] }),
    removeStorageSync: k => store.delete(k),
  };
}
const wrongIndex = e => e.colors.findIndex((_, i) => !e.targets.includes(i) && !(e.selectedTargets || []).includes(i));

test('endless: no clock, wrong tap costs a life and keeps combo, 3 lives end it', () => {
  const e = new Engine(); e.start('endless', 1000, 42, '', 1000);
  assert.equal(e.deadline, Infinity);
  assert.equal(e.lives, 3);
  e.tick(10 ** 9); assert.ok(e.running, 'no timeout in endless');
  assert.ok(e.choose(e.targets[0], 2000));
  assert.equal(e.combo, 1);
  assert.equal(e.choose(wrongIndex(e), 2100), false);
  assert.equal(e.lives, 2); assert.equal(e.combo, 1, 'combo survives a life loss');
  assert.equal(e.lastPenalty.life, true);
  e.choose(wrongIndex(e), 2200); assert.equal(e.lives, 1);
  e.choose(wrongIndex(e), 2300);
  assert.equal(e.running, false); assert.equal(e.endReason, 'failed');
  assert.ok(e.canEndlessRevive());
  assert.ok(e.reviveLife());
  assert.equal(e.lives, 1); assert.ok(e.running); assert.equal(e.assisted, true);
  assert.equal(e.rankable(), false);
  e.choose(wrongIndex(e), 2400);
  assert.equal(e.running, false);
  assert.equal(e.canEndlessRevive(), false, 'ad life once per round');
});

test('endless curve: diff floor 7, special chance ramps to 35%', () => {
  assert.equal(curveFor('endless', 60).diff, 7);
  assert.equal(curveFor('classic', 60).diff, 9);
  assert.equal(curveFor('endless', 21).size, 6);
  assert.ok(Math.abs(specialChance('endless', 55, 6) - 0.35) < 1e-9);
  assert.ok(Math.abs(specialChance('classic', 55, 6) - 0.25) < 1e-9);
  const e = new Engine(); e.start('endless', 0, 7, '', 0);
  assert.equal(e.useItem('freeze', 0), false, 'freeze meaningless without a clock');
  const rec = createResult(Object.assign(e, { running: false, endReason: 'failed' }), { startedAt: 0, endedAt: 1000 });
  assert.equal(rec.mode, 'endless');
  const st = new Storage(memWx());
  assert.ok(st.saveResult(rec));
  assert.equal(st.records('special', 0, 5).total, 1);
  assert.equal(eyeGrade('endless', 40).grade, 'S');
});

test('chaos shape/size difficulty grows with found', () => {
  assert.equal(sizeScale(0), 0.62);
  assert.ok(Math.abs(sizeScale(10) - 0.72) < 1e-9);
  assert.equal(sizeScale(23), 0.85);
  assert.equal(sizeScale(99), 0.85);
  const rng = random(123);
  for (let i = 0; i < 50; i++) {
    const t = shapeTargetFor('circle', 20, rng);
    assert.ok(['hexagon', 'roundedSquare'].includes(t), 'late shape rounds use lookalikes');
  }
  // Integration: a late chaos size round uses the tightened scale.
  const e = new Engine();
  for (let seed = 1; seed < 300 && e.ruleType !== 'size'; seed++) { e.start('chaos', 0, seed, '', 0); e.found = 20; e.round(0); }
  assert.equal(e.ruleType, 'size');
  assert.ok(Math.abs(e.tileVariants[e.targets[0]].scale - 0.82) < 1e-9);
});

test('levels: soft-timer stars, chapter intro, diff-9 from level 39', () => {
  assert.equal(LEVELS.length, 45);
  assert.equal(LEVELS[37].diff, 11);
  assert.equal(LEVELS[38].diff, 9, 'chapter 3 midpoint reaches diff 9');
  assert.equal(LEVELS[44].diff, 9);
  const lv = LEVELS[0];
  assert.equal(starsForLevel(0, lv.threeStarMs, lv), 3);
  assert.equal(starsForLevel(0, lv.threeStarMs + 1, lv), 2, 'slow flawless drops to 2');
  assert.equal(starsForLevel(1, 1000, lv), 2);
  assert.equal(starsForLevel(2, 1000, lv), 1);
  // Engine: fast flawless level = 3 stars, slow flawless = 2.
  const fast = new Engine(); fast.start('levels', 0, 5, '', 0, 0);
  assert.equal(fast.chapterIntro, 1);
  for (let r = 0; r < 3; r++) [...fast.targets].forEach(t => fast.choose(t, 1000 + r * 100));
  assert.equal(fast.levelStars[0], 3);
  const slow = new Engine(); slow.start('levels', 0, 5, '', 0, 0);
  for (let r = 0; r < 3; r++) [...slow.targets].forEach(t => slow.choose(t, 60000 + r * 100));
  assert.equal(slow.levelStars[0], 2);
  const ch2 = new Engine(); ch2.start('levels', 0, 5, '', 0, 15);
  assert.equal(ch2.chapterIntro, 2);
});

test('achievements de-grind + legacy shape plays fold into chaos once', () => {
  const byId = Object.fromEntries(Progression.ACHIEVEMENTS.map(a => [a.id, a]));
  assert.equal(byId.speed10.target, 5); assert.equal(byId.memory10.target, 5);
  assert.equal(byId.chaos10.target, 5); assert.equal(byId.shape10.target, 5);
  assert.equal(byId.speed25.target, 15); assert.equal(byId.shape25.target, 15);
  assert.equal(byId.shape25.mode, 'chaos');
  assert.equal(byId.score200.target, 35); assert.equal(byId.score150.target, 30);
  assert.equal(Progression.TASKS.find(t => t.id === 'combo20').target, 12);
  // Legacy save with 7 shape plays: folds into chaos, not double-counted.
  const store = new Map(); const wx = memWx(store);
  const legacy = new Progression(wx).snapshot();
  legacy.modePlays = { speed: 0, memory: 0, chaos: 3, shape: 7 };
  delete legacy.shapeMerged;
  store.set(Progression.KEY, legacy);
  const p = new Progression(wx);
  assert.equal(p.snapshot().modePlays.chaos, 10);
  assert.equal(p.snapshot().modePlays.chaos, 10, 'migration idempotent across reads');
  assert.ok(p.snapshot().achievements.find(a => a.id === 'shape10').value >= 5);
});

test('title circulates: share copy, legacy shape link lands on chaos', () => {
  const payload = buildSharePayload({ mode: 'classic', score: 100, found: 20, title: '色彩大师' });
  assert.ok(payload.title.startsWith('【色彩大师】'));
  assert.ok(!payload.query.includes('色彩大师'), 'title stays out of the query');
  const plain = buildSharePayload({ mode: 'classic', score: 100, found: 20 });
  assert.ok(!plain.title.startsWith('【'));
  assert.equal(parseChallenge({ from: 'share', mode: 'shape', score: '50' }, '2026-12-27').mode, 'chaos');
  assert.equal(parseChallenge({ from: 'share', mode: 'endless', score: '99999' }, '2026-12-27').score, 8000);
});

test('cloud: title stored on submit, returned on leaderboard, bad title dropped', async () => {
  const db = mockDB(); let now = Date.parse('2026-12-27T00:00:00Z'), n = 0;
  const run = createService(db, { now: () => now, token: () => 't' + (++n) });
  const A = { OPENID: 'a', APPID: 'app' };
  const s1 = await run({ action: 'session', mode: 'classic' }, A); now += 3000;
  await run({ action: 'submit', token: s1.token, nickname: '薄荷', title: '色彩大师', score: 10, found: 10, maxCombo: 10, mistakes: 0, assisted: false }, A);
  let board = await run({ action: 'leaderboard', mode: 'classic' }, A);
  assert.equal(board.rows[0].title, '色彩大师');
  assert.equal(board.mine.title, '色彩大师');
  // Lower score with a new title still refreshes the displayed title.
  const s2 = await run({ action: 'session', mode: 'classic' }, A); now += 3000;
  await run({ action: 'submit', token: s2.token, nickname: '薄荷', title: '连击新星', score: 5, found: 5, maxCombo: 5, mistakes: 0, assisted: false }, A);
  board = await run({ action: 'leaderboard', mode: 'classic' }, A);
  assert.equal(board.rows[0].score, 10); assert.equal(board.rows[0].title, '连击新星');
  // Sensitive title is dropped, submission still succeeds.
  const s3 = await run({ action: 'session', mode: 'classic' }, A); now += 6000;
  const ok = await run({ action: 'submit', token: s3.token, nickname: '薄荷', title: '加微信123456', score: 20, found: 20, maxCombo: 20, mistakes: 0, assisted: false }, A);
  assert.equal(ok.saved, true);
  board = await run({ action: 'leaderboard', mode: 'classic' }, A);
  assert.equal(board.rows[0].title, '');
});

test('menu dedupe: classic/daily once, cards are levels/endless/special', () => {
  const texts = [];
  const ctx = { setTransform() {}, fillRect() {}, fillText(v) { texts.push(String(v)); },
    measureText: s => ({ width: String(s).length * 7 }), beginPath() {}, arc() {}, arcTo() {},
    moveTo() {}, lineTo() {}, closePath() {}, fill() {}, stroke() {}, save() {}, restore() {},
    translate() {}, rotate() {}, createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }) };
  const renderer = new Renderer({ getContext: () => ctx },
    { windowWidth: 390, windowHeight: 844, pixelRatio: 2, statusBarHeight: 24 });
  const started = [];
  const board = { enabled: false, storage: { progression: { snapshot: () => ({ theme: 'mint', streak: 0, checkin: {} }) }, history: () => [] } };
  renderer.draw({ screen: 'menu', board, busy: false, a11yAssist: false,
    start: m => started.push(m), openModes: () => started.push('special'),
    openBoard() {}, openProgression() {}, help() {}, toggleA11y() {}, shareFriendChallenge() {} });
  assert.equal(texts.filter(t => t === '经典挑战').length, 0, 'no duplicate classic card');
  assert.equal(texts.filter(t => t === '每日挑战').length, 0, 'no duplicate daily card');
  for (const label of ['闯关挑战', '无尽挑战', '特殊玩法', '好友挑战']) assert.ok(texts.includes(label), label);
  // First button still starts classic (main CTA).
  renderer.buttons[0].action();
  assert.deepEqual(started, ['classic']);
});
