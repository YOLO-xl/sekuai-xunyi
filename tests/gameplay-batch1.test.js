'use strict';
// Gameplay review batch 1 (2026-12-27): wrong-tap time penalty, true
// memory, speed/classic difficulty curves, board-size scoring, decoy
// same-direction, hue difficulty correction, diamond layout gate, and
// the best-score cache generation bump (xy-best-v2 + legacy best).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { Engine, curveFor, specialChance, hueFactor, adjustedDiff, baseScore, previewMs } = require('../js/engine');
const Storage = require('../js/storage');
const Renderer = require('../js/renderer');
const { parseChallenge } = require('../js/share');

const wrongIndex = e => e.colors.findIndex((_, i) => !e.targets.includes(i));
const luminance = hex => {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
};

test('wrong tap costs 1s in timed modes, 0.5s in speed, nothing in levels or under shield', () => {
  const classic = new Engine(); classic.start('classic', 0, 7);
  assert.equal(classic.choose(wrongIndex(classic), 100), false);
  assert.equal(classic.deadline, 29000);
  assert.deepEqual(classic.lastPenalty, { amountMs: 1000, at: 100, index: classic.lastPenalty.index });
  assert.equal(classic.mistakes, 1);

  const daily = new Engine(); daily.start('daily', 0, 7, '2026-12-27');
  daily.choose(wrongIndex(daily), 100);
  assert.equal(daily.deadline, 44000);

  const speed = new Engine(); speed.start('speed', 0, 7);
  speed.choose(wrongIndex(speed), 100);
  assert.equal(speed.deadline, 14500);
  assert.equal(speed.lastPenalty.amountMs, 500);

  const levels = new Engine(); levels.start('levels', 0, 7);
  const levelsDeadline = levels.deadline;
  levels.choose(wrongIndex(levels), 100);
  assert.equal(levels.deadline, levelsDeadline, 'levels loses a life, not time');
  assert.equal(levels.lives, 2);
  assert.equal(levels.lastPenalty, null);

  const shielded = new Engine(); shielded.start('classic', 0, 7);
  shielded.useItem('shield', 0);
  shielded.choose(wrongIndex(shielded), 100);
  assert.equal(shielded.deadline, 30000, 'shield blocks the time penalty');
  assert.equal(shielded.mistakes, 0);
  assert.equal(shielded.lastPenalty, null);

  // A penalty that pushes the deadline into the past ends the round.
  const dying = new Engine(); dying.start('speed', 0, 7);
  dying.choose(wrongIndex(dying), 14800);
  assert.equal(dying.running, false);
  assert.equal(dying.endReason, 'timeout');
});

test('penalty floater renders -1s / -0.5s in game', () => {
  const texts = [];
  const ctx = {
    setTransform() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
    arcTo() {}, arc() {}, rect() {}, closePath() {}, fill() {}, stroke() {},
    save() {}, restore() {}, clip() {}, translate() {}, rotate() {},
    fillText: t => texts.push(String(t)),
    measureText: s => ({ width: String(s).length * 7 }),
    createLinearGradient: () => ({ addColorStop() {} })
  };
  const renderer = new Renderer({ getContext: () => ctx },
    { windowWidth: 375, windowHeight: 740, pixelRatio: 2, statusBarHeight: 20 });
  const board = { storage: { history: () => [], progression: { snapshot: () => ({ theme: 'mint', inventory: {} }) } } };
  for (const [mode, label] of [['classic', '-1s'], ['speed', '-0.5s']]) {
    const e = new Engine(); e.start(mode, 0, 7);
    e.choose(wrongIndex(e), 100);
    texts.length = 0;
    renderer.drawGame({ engine: e, board, now: () => 300, feedback: null, reveal: null,
      busy: false, message: '', a11yAssist: false, useItem() {}, end() {} });
    assert.ok(texts.includes(label), `${mode} floater shows ${label}`);
  }
});

test('memory is true memory: glow preview, uniform find board, 900->600ms, 3x3 start', () => {
  const e = new Engine(); e.start('memory', 2000, 11, '', 2000);
  assert.equal(e.size, 3);
  assert.equal(e.phase, 'preview');
  assert.equal(e.previewUntil, 2900);
  assert.ok(e.previewColors.every(c => c === e.previewColors[0]));
  assert.ok(e.colors.every(c => c === e.colors[0]), 'find board fully uniform');
  const target = e.targets[0];
  assert.equal(e.choose(target, 2100), false, 'preview tap ignored');
  assert.equal(e.mistakes, 0, 'preview tap is not a miss');
  assert.equal(e.deadline, 32000, 'preview tap costs no time');
  e.tick(2900);
  assert.equal(e.phase, 'find');
  assert.ok(e.colors.every(c => c === e.colors[0]), 'still uniform after preview');
  assert.equal(e.choose(target, 2950), true, 'remembered position scores');
  assert.equal(e.phase, 'preview', 'next round previews again');

  assert.equal(previewMs(0), 900);
  assert.equal(previewMs(10), 700);
  assert.equal(previewMs(15), 600);
  assert.equal(previewMs(40), 600, 'preview floor is 600ms');
  e.found = 20; e.round(5000);
  assert.equal(e.previewUntil, 5600);
  assert.ok(e.size >= 3);
});

test('difficulty curves: speed dedicated, classic staggered, special ramp at 6x6', () => {
  // Classic/daily: 2x2 only for found 0-2, +1 size per 6 finds, diff 25 -> 9.
  assert.deepEqual([0, 2, 3, 8, 9, 14, 15, 20, 21, 40].map(f => curveFor('classic', f).size),
    [2, 2, 3, 3, 4, 4, 5, 5, 6, 6]);
  assert.deepEqual([0, 1, 2, 10, 31, 32, 60].map(f => curveFor('classic', f).diff),
    [25, 25, 24, 20, 10, 9, 9]);
  assert.deepEqual(curveFor('daily', 21), curveFor('classic', 21));
  assert.deepEqual(curveFor('chaos', 9), curveFor('classic', 9));
  assert.deepEqual(curveFor('shape', 9), curveFor('classic', 9));
  // Memory shares the classic curve but never below 3x3.
  assert.equal(curveFor('memory', 0).size, 3);
  assert.equal(curveFor('memory', 21).size, 6);
  // Speed: 3x3 start, +1 per 3 finds, 6x6 at found 9, diff 22 -> 12.
  assert.deepEqual([0, 2, 3, 5, 6, 8, 9, 30].map(f => curveFor('speed', f).size),
    [3, 3, 4, 4, 5, 5, 6, 6]);
  assert.deepEqual([0, 2, 10, 19, 20, 40].map(f => curveFor('speed', f).diff),
    [22, 21, 17, 13, 12, 12]);
  // Double/decoy chance: 18% before 6x6, ramps to a 25% cap after it.
  assert.equal(specialChance('classic', 20, 5), 0.18);
  assert.equal(specialChance('classic', 21, 6), 0.18);
  assert.ok(Math.abs(specialChance('classic', 28, 6) - 0.215) < 1e-9);
  assert.equal(specialChance('classic', 35, 6), 0.25);
  assert.equal(specialChance('classic', 90, 6), 0.25);
  assert.equal(specialChance('speed', 9, 6), 0.18);
  assert.equal(specialChance('speed', 23, 6), 0.25);
  // Engine integration: speed opens on a 3x3 board at nominal diff 22.
  const speed = new Engine(); speed.start('speed', 0, 3);
  assert.equal(speed.size, 3);
  assert.equal(speed.nominalDiff, 22);
});

test('scoring scales with board size; x4 combo threshold is 25', () => {
  assert.deepEqual([2, 3, 4, 5, 6].map(baseScore), [1, 2, 4, 6, 9]);
  const e = new Engine(); e.start('classic', 0, 5);
  assert.equal(e.multiplier(24), 3);
  assert.equal(e.multiplier(25), 4);
  e.size = 6; e.combo = 24; e.score = 0;
  e.choose(e.targets[0], 10);
  assert.equal(e.combo, 25);
  assert.equal(e.score, 36, '6x6 base 9 x combo multiplier 4');
  // Share challenge caps follow the new scale.
  assert.equal(parseChallenge({ from: 'share', mode: 'classic', score: '999999' }).score, 1200);
  assert.equal(parseChallenge({ from: 'share', mode: 'daily', score: '999999', date: '2026-12-27' }).score, 1800);
  assert.equal(parseChallenge({ from: 'share', mode: 'speed', score: '999999' }).score, 700);
  assert.equal(parseChallenge({ from: 'share', mode: 'memory', score: '999999' }).score, 400);
  assert.equal(parseChallenge({ from: 'share', mode: 'levels', score: '999999' }).score, 5000);
});

test('decoy steps in the same direction as the target, forming a gradient', () => {
  let seen = 0;
  for (let seed = 1; seed <= 400 && seen < 12; seed++) {
    const e = new Engine(); e.start('classic', 0, seed);
    e.found = 9; // 4x4, nominal diff 21
    for (let r = 0; r < 30 && e.roundType !== 'decoy'; r++) { e.roundIndex++; e.round(r); }
    if (e.roundType !== 'decoy') continue;
    seen++;
    assert.equal(e.decoyDirection, e.targetDirection);
    const base = e.colors.find((_, i) => i !== e.odd && i !== e.decoy);
    const [b, d, t] = [luminance(base), luminance(e.colors[e.decoy]), luminance(e.colors[e.odd])];
    if (e.targetDirection > 0) assert.ok(b < d && d < t, `gradient up: ${b} < ${d} < ${t}`);
    else assert.ok(b > d && d > t, `gradient down: ${b} > ${d} > ${t}`);
  }
  assert.ok(seen >= 8, `exercised ${seen} decoy rounds`);
  // Guidance copy teaches the rule.
  const app = fs.readFileSync(path.join(__dirname, '../js/app.js'), 'utf8');
  const renderer = fs.readFileSync(path.join(__dirname, '../js/renderer.js'), 'utf8');
  assert.ok(app.includes('选差得最多的那块'), 'help copy');
  assert.ok(renderer.includes('选差得最多的那块'), 'in-game decoy hint');
});

test('hue difficulty correction: yellow-green x1.3, blue-purple x0.85', () => {
  assert.equal(hueFactor(45), 1.3);
  assert.equal(hueFactor(90), 1.3);
  assert.equal(hueFactor(44), 1);
  assert.equal(hueFactor(91), 1);
  assert.equal(hueFactor(210), 0.85);
  assert.equal(hueFactor(270), 0.85);
  assert.equal(hueFactor(271), 1);
  assert.equal(adjustedDiff(25, 60), 33);
  assert.equal(adjustedDiff(25, 240), 21);
  assert.equal(adjustedDiff(25, 0), 25);
  assert.equal(adjustedDiff(9, 240), 8, 'floor keeps the step readable');
  // Engine rounds expose the corrected diff for their hue.
  for (let seed = 1; seed <= 60; seed++) {
    const e = new Engine(); e.start('classic', 0, seed);
    assert.equal(e.diff, adjustedDiff(e.nominalDiff, e.hue));
  }
});

test('diamond layout only enters the pool at nominal diff >= 15', () => {
  let diamonds = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const e = new Engine(); e.start('classic', 0, seed);
    e.found = 3; e.previousLayoutType = ''; e.round(0); // 3x3, nominal diff 24
    if (e.layoutType === 'diamond') diamonds++;
    const late = new Engine(); late.start('classic', 0, seed);
    late.found = 23; late.previousLayoutType = ''; late.round(0); // 6x6, nominal diff 14
    assert.equal(late.nominalDiff, 14);
    assert.notEqual(late.layoutType, 'diamond', 'no diamond below nominal diff 15');
  }
  assert.ok(diamonds > 0, 'diamond still appears while diff is high');
});

test('best cache generation bump: v2 starts fresh, v1 kept as legacy best', () => {
  const map = new Map(Object.entries({
    'xy-history-v1': [
      { id: 'old-1', mode: 'classic', date: '2026-12-20', score: 50, found: 20, time: 100, rankable: true },
      { id: 'old-daily', mode: 'daily', date: '2026-12-26', score: 44, found: 18, time: 90, rankable: true }
    ],
    'xy-storage-v1:migrated': true,
    'xy-sync-queue-v1': [],
    'xy-best-v1:classic:': 68,
    'xy-best-v1:daily:2026-12-26': 40
  }));
  const wx = { getStorageSync: k => map.get(k), setStorageSync: (k, v) => map.set(k, v),
    getStorageInfoSync: () => ({ keys: [...map.keys()] }), removeStorageSync: k => map.delete(k) };
  const st = new Storage(wx);
  assert.equal(st.bestKey('classic'), 'xy-best-v2:classic:');
  assert.equal(st.best('classic'), 0, 'old-scale best does not carry into v2');
  assert.equal(st.legacyBest('classic'), 68, 'legacy best from untouched v1 cache');
  assert.equal(st.legacyBest('daily'), 44, 'all-time legacy daily best incl. history');
  assert.equal(st.legacyBest('daily', '2026-12-26'), 44);
  assert.equal(st.legacyBest('daily', '2026-12-27'), 0);
  assert.equal(st.history().length, 2, 'old history rows preserved as-is');
  assert.equal(st.history().find(r => r.id === 'old-1').score, 50);

  const record = { id: 'new-1', schemaVersion: 2, mode: 'classic', date: '2026-12-27',
    startedAt: 10, endedAt: 20, duration: 10,
    result: { score: 269, found: 25, maxCombo: 25, mistakes: 0 },
    status: { endReason: 'timeout', completed: true, failed: false, assisted: false, rankable: true },
    extra: { continueCount: 0, scoreVersion: 2 } };
  assert.ok(st.saveResult(record));
  assert.equal(st.best('classic'), 269);
  assert.equal(map.get('xy-best-v2:classic:'), 269);
  assert.equal(map.get('xy-best-v1:classic:'), 68, 'v1 cache untouched');
  assert.equal(st.legacyBest('classic'), 68);

  assert.equal(st.deleteRecord('new-1'), true);
  assert.equal(st.best('classic'), 0, 'deleting the only current record resets v2 best');
  assert.equal(st.legacyBest('classic'), 68, 'legacy best survives');

  assert.equal(st.clear(), true);
  assert.ok(![...map.keys()].some(k => k.startsWith('xy-best-v1:') || k.startsWith('xy-best-v2:')),
    'clear removes both best generations');
});
