'use strict';
const assert = require('assert');
const Progression = require('../js/progression');
const list = Progression.ACHIEVEMENTS;
assert.strictEqual(list.length, 36, 'should expose 36 achievements');
assert.strictEqual(new Set(list.map(x => x.id)).size, 36, 'achievement ids must be unique');
for (const a of list) {
  assert(a.title && a.desc && a.reward > 0 && a.target > 0, `invalid achievement ${a.id}`);
}
assert(list.some(a => a.type === 'stars'));
assert(list.some(a => a.type === 'items'));
console.log('Achievement expansion PASS: 36 unique achievements, valid targets/rewards, stars and item-use progress supported.');
