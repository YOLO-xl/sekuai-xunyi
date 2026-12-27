'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createResult, validateResult, END_REASONS, SCHEMA_VERSION } = require('../js/result');

test('creates a standard classic result with UTC+8 start date and duration', () => {
  const engine = { mode: 'classic', date: '', score: 18, found: 16, maxCombo: 7, mistakes: 2, assisted: false, running: false, rankable: () => true };
  const record = createResult(engine, { startedAt: Date.UTC(2026, 10, 7, 15, 59, 50), endedAt: Date.UTC(2026, 10, 7, 16, 0, 20), id: 'test-1' });
  assert.equal(record.schemaVersion, SCHEMA_VERSION);
  assert.equal(record.date, '2026-11-07');
  assert.equal(record.duration, 30000);
  assert.equal(record.result.score, 18);
  assert.equal(record.status.rankable, true);
  assert.equal(validateResult(record), true);
});

test('keeps daily challenge date and excludes assisted results from ranking', () => {
  const engine = { mode: 'daily', date: '2026-11-08', score: 9, found: 9, maxCombo: 4, mistakes: 1, assisted: true, continued: true, running: false, rankable: () => false };
  const record = createResult(engine, { startedAt: 100, endedAt: 200 });
  assert.equal(record.date, '2026-11-08');
  assert.equal(record.status.assisted, true);
  assert.equal(record.status.rankable, false);
  assert.equal(record.extra.continueCount, 1);
});

test('distinguishes timeout, failure, completion and quit', () => {
  const base = { mode: 'levels', date: '', score: 36, found: 135, levelIndex:45, maxCombo: 8, mistakes: 2, assisted: false, running: false, rankable: () => true };
  assert.equal(createResult(base, { startedAt: 1, endedAt: 2 }).status.endReason, END_REASONS.COMPLETED);
  assert.equal(createResult({ ...base, failed: true, found: 12 }, { startedAt: 1, endedAt: 2 }).status.endReason, END_REASONS.FAILED);
  assert.equal(createResult({ ...base, mode: 'classic', found: 12 }, { startedAt: 1, endedAt: 2 }).status.endReason, END_REASONS.TIMEOUT);
  const quit = createResult(base, { startedAt: 1, endedAt: 2, endReason: END_REASONS.QUIT });
  assert.equal(quit.status.completed, false);
  assert.equal(quit.status.rankable, false);
});

test('rejects invalid modes and malformed result records', () => {
  assert.throws(() => createResult({ mode: 'unknown' }), /模式无效/);
  const record = createResult({ mode: 'classic', score: 1, found: 1, maxCombo: 1, mistakes: 0, assisted: false, running: false, rankable: () => true }, { startedAt: 10, endedAt: 20 });
  record.endedAt = 5;
  assert.throws(() => validateResult(record), /时间无效/);
});
