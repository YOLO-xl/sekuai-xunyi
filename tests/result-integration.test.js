'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Storage = require('../js/storage');
const Board = require('../js/board');
const { createResult } = require('../js/result');

function wxMock(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    map,
    getStorageSync: key => map.get(key),
    setStorageSync: (key, value) => map.set(key, value),
    getStorageInfoSync: () => ({ keys: [...map.keys()] }),
    removeStorageSync: key => map.delete(key)
  };
}

test('persists standardized result objects and updates best using the start date', () => {
  const wx = wxMock();
  const storage = new Storage(wx);
  const engine = {
    mode: 'classic', date: '', startedAt: Date.UTC(2026, 10, 7, 15, 59, 50), endedAt: Date.UTC(2026, 10, 7, 16, 0, 20),
    score: 21, found: 19, maxCombo: 8, mistakes: 2, assisted: false, continueCount: 0,
    endReason: 'timeout', running: false, rankable: () => true
  };
  const result = createResult(engine, { id: 'round-standard-1' });
  const saved = storage.saveResult(result);
  assert.equal(saved.id, 'round-standard-1');
  assert.equal(saved.schemaVersion, 2);
  assert.equal(storage.history()[0].result.score, 21);
  assert.equal(storage.best('classic'), 21);
  assert.equal(storage.history()[0].date, '2026-11-07');
});

test('saveResult is idempotent and assisted results remain history-only', () => {
  const wx = wxMock();
  const storage = new Storage(wx);
  const engine = {
    mode: 'levels', date: '', startedAt: 100, endedAt: 200,
    score: 7, found: 7, maxCombo: 3, mistakes: 3, assisted: true, continueCount: 1,
    endReason: 'failed', running: false, rankable: () => false
  };
  const result = createResult(engine, { id: 'round-assisted-1' });
  storage.saveResult(result);
  storage.saveResult(result);
  assert.equal(storage.history().length, 1);
  assert.equal(storage.best('levels'), 0);
});

test('local board ranks only current-scale records and excludes assisted results', () => {
  const wx = wxMock({
    'xy-history-v1': [
      { id: 'legacy-1', mode: 'classic', date: '2026-11-08', score: 10, time: 100, rankable: true },
      { id: 'legacy-assisted', mode: 'classic', date: '2026-11-08', score: 99, time: 90, assisted: true, rankable: false }
    ]
  });
  const board = new Board(wx, { cloudEnvId: '' });
  const engine = {
    mode: 'classic', date: '', startedAt: 200, endedAt: 300,
    score: 12, found: 12, maxCombo: 5, mistakes: 0, assisted: false, continueCount: 0,
    endReason: 'timeout', running: false, rankable: () => true
  };
  board.storage.saveResult(createResult(engine, { id: 'standard-1' }));
  const data = board.local('classic', '', 0);
  assert.equal(data.total, 1, 'old-scale legacy score is not ranked against current scores');
  assert.deepEqual(data.rows.map(row => row.score), [12]);
});
