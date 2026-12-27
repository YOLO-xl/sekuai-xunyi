'use strict';
const assert = require('assert');
const BoardLayout = require('../js/board-layout');
const { Engine } = require('../js/engine');

for (let size = 2; size <= 6; size++) {
  for (const type of BoardLayout.TYPES) {
    const cells = BoardLayout.calculate(size, type, {
      x: 20, y: 260, width: 335, height: 278, gap: size >= 6 ? 6 : 8
    });
    assert.strictEqual(cells.length, size * size, `${size}/${type}: preserve logical tile count`);
    for (const cell of cells) {
      assert(cell.x >= 20 - 0.01 && cell.x + cell.w <= 355.01, `${size}/${type}: horizontal bounds`);
      assert(cell.y >= 260 - 0.01 && cell.y + cell.h <= 538.01, `${size}/${type}: vertical bounds`);
      assert(cell.w > 0 && cell.h > 0, `${size}/${type}: positive tile dimensions`);
    }
    for (let i = 0; i < cells.length; i++) {
      for (let j = i + 1; j < cells.length; j++) {
        const a = cells[i], b = cells[j];
        const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        assert(!(overlapX > 0.01 && overlapY > 0.01), `${size}/${type}: tiles ${i}/${j} overlap`);
      }
    }
  }
}

function layoutSequence(mode, seed, date) {
  const engine = new Engine();
  engine.start(mode, 0, seed, date);
  const rows = [];
  for (let round = 0; round < 20 && engine.running; round++) {
    rows.push({ layout: engine.layoutType, size: engine.size, colors: engine.colors.slice(), targets: engine.targets.slice() });
    const currentRound = engine.roundIndex;
    while (engine.running && engine.roundIndex === currentRound && engine.targets.length) engine.choose(engine.targets[0], round);
  }
  return rows;
}
const dailyA = layoutSequence('daily', 12345, '2026-11-10');
const dailyB = layoutSequence('daily', 12345, '2026-11-10');
assert.deepStrictEqual(dailyA, dailyB, 'same daily seed must reproduce layouts, colors and targets');
for (let i = 1; i < dailyA.length; i++) {
  if (dailyA[i].size >= 3 && dailyA[i - 1].size >= 3) {
    assert.notStrictEqual(dailyA[i].layout, dailyA[i - 1].layout, 'consecutive rounds should avoid repeating a layout when alternatives exist');
  }
}
const classic = layoutSequence('classic', 9876, '');
assert(classic.some((round, i) => i > 0 && round.layout !== classic[i - 1].layout), 'classic mode should rotate layouts');

function saturation(hex) {
  const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(...rgb), min = Math.min(...rgb), delta = max - min;
  const light = (max + min) / 2;
  return delta === 0 ? 0 : delta / (1 - Math.abs(2 * light - 1));
}
const vivid = new Engine();
vivid.start('classic', 0, 24680);
assert(vivid.colors.every(color => /^#[0-9a-f]{6}$/i.test(color)), 'all generated tile colors remain Canvas-compatible hex');
assert(vivid.colors.every(color => saturation(color) >= 0.66), 'new tile palette should remain visibly saturated');

console.log('Board layout PASS: four layouts, 2x2–6x6 bounds, no overlaps, stable daily seeds and round-to-round variation.');
