'use strict';
const assert = require('assert');
const test = require('node:test');
const { createService, dailySeed } = require('../cloudfunctions/colorService/service');
const { Engine } = require('../js/engine');
const { parseChallenge } = require('../js/share');
const Storage = require('../js/storage');

function mockDB() {
  let data = {}, queue = Promise.resolve();
  const command = { gt: n => ({ gt: n }), lt: n => ({ lt: n }) };
  function collection(name, source) {
    function query(filter = {}, sort = [], skip = 0, limit = 100) {
      const rows = () => Object.entries(source()[name] || {}).map(([id, d]) => ({ ...structuredClone(d), _id: id }))
        .filter(d => Object.entries(filter).every(([k, v]) => v && typeof v === 'object' && 'gt' in v ? d[k] > v.gt : v && typeof v === 'object' && 'lt' in v ? d[k] < v.lt : d[k] === v))
        .sort((a, b) => { for (const [k, dir] of sort) { if (a[k] !== b[k]) return (a[k] > b[k] ? 1 : -1) * (dir === 'desc' ? -1 : 1); } return 0; });
      return { where: f => query(f, sort, skip, limit), orderBy: (k, d) => query(filter, [...sort, [k, d]], skip, limit),
        skip: n => query(filter, sort, n, limit), limit: n => query(filter, sort, skip, n),
        async count() { return { total: rows().length }; }, async get() { return { data: rows().slice(skip, skip + limit) }; } };
    }
    return { ...query(), doc(id) { return {
      async get() { const d = (source()[name] || {})[id]; return { data: d ? { ...structuredClone(d), _id: id } : null }; },
      async set({ data: d }) { source()[name] ??= {}; source()[name][id] = structuredClone(d); },
      async remove() { if (source()[name]) delete source()[name][id]; } }; } };
  }
  return { command, collection: n => collection(n, () => data),
    runTransaction(fn) { const t = queue.then(async () => { const snap = structuredClone(data);
      const r = await fn({ collection: n => collection(n, () => snap) }); data = snap; return r; });
      queue = t.catch(() => {}); return t; }, dump: () => structuredClone(data) };
}
const A = { OPENID: 'alice', APPID: 'app' };

test('seed salt changes daily seed; no salt keeps legacy', () => {
  assert.notEqual(dailySeed('2026-12-27', 's3cret'), dailySeed('2026-12-27'));
  assert.equal(dailySeed('2026-12-27', 's3cret'), dailySeed('2026-12-27', 's3cret'));
});

test('submit speed/mistakes caps tightened', async () => {
  const db = mockDB(); let now = Date.parse('2026-12-27T00:00:00Z');
  const run = createService(db, { now: () => now, seedSalt: 'x', ownerSalt: 'y' });
  const s = await run({ action: 'session', mode: 'classic' }, A);
  now += 1000; // 250ms/found => at most 6
  await assert.rejects(() => run({ action: 'submit', token: s.token, nickname: 'a', score: 8, found: 8, maxCombo: 8, mistakes: 0, assisted: false }, A));
  const s2 = await run({ action: 'session', mode: 'classic' }, A);
  now += 30000;
  await assert.rejects(() => run({ action: 'submit', token: s2.token, nickname: 'a', score: 5, found: 5, maxCombo: 5, mistakes: 61, assisted: false }, A));
});

test('cleanup removes expired sessions, rejects client calls', async () => {
  const db = mockDB(); let now = Date.parse('2026-12-27T00:00:00Z');
  const run = createService(db, { now: () => now });
  await run({ action: 'session', mode: 'classic' }, A);
  await run({ action: 'session', mode: 'daily' }, A);
  await assert.rejects(() => run({ action: 'cleanup' }, A));
  assert.equal((await run({ action: 'cleanup' }, {})).removed, 0);
  now += 7200001;
  assert.equal((await run({ action: 'cleanup' }, {})).removed, 2);
  assert.equal(Object.keys(db.dump().xy_sessions || {}).length, 0);
});

test('double target re-click is free; useItem guards', () => {
  const e = new Engine(); e.start('classic', 0, 42);
  e.roundType = 'double'; e.targets = [0, 1]; e.selectedTargets = [];
  assert.equal(e.choose(0, 100), true);
  assert.equal(e.choose(0, 200), true);
  assert.equal(e.mistakes, 0);
  const e2 = new Engine(); e2.start('classic', 0, 7); e2.finish('timeout');
  assert.equal(e2.useItem('hint', 100), false);
  const e3 = new Engine(); e3.start('classic', 0, 7);
  assert.equal(e3.useItem('freeze', 999999), false);
});

test('chaos rule/round combos are not locked', () => {
  const combos = new Set();
  for (let seed = 1; seed <= 60; seed++) {
    const e = new Engine(); e.start('chaos', 0, seed);
    for (let i = 0; i < 12; i++) { combos.add(e.roundType + '/' + e.ruleType); e.roundIndex++; e.round(i * 1000); }
  }
  assert(combos.size >= 6, [...combos].join(','));
});

test('share score capped, fake date rejected', () => {
  assert.equal(parseChallenge({ from: 'share', mode: 'classic', score: '999999' }).score, 1200);
  assert.equal(parseChallenge({ from: 'share', mode: 'daily', score: '10', date: '2026-99-99' }).date, '');
  assert.equal(parseChallenge({ from: 'share', mode: 'daily', score: '10', date: '2026-02-30' }).date, '');
});

test('claimDailyOfficial: bad date and write failure return false', () => {
  const store = new Map();
  const wx = { getStorageSync: k => store.get(k), setStorageSync: (k, v) => store.set(k, v) };
  const st = new Storage(wx);
  assert.equal(st.claimDailyOfficial('2026-99-99'), false);
  assert.equal(st.claimDailyOfficial('2026-12-27'), true);
  assert.equal(st.claimDailyOfficial('2026-12-27'), false);
  const wxFail = { getStorageSync: k => store.get(k), setStorageSync: () => { throw Error('quota'); } };
  assert.equal(new Storage(wxFail).claimDailyOfficial('2026-12-28'), false);
});
