'use strict';
// Pre-submission regression sweep, low-severity items:
// share mode whitelist / NaN guard, declined-privacy board page,
// packOptions exclusions, bestFound history backfill.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { buildSharePayload, parseChallenge, challengeVerdict, eyeGrade } = require('../js/share');
const Progression = require('../js/progression');
const Renderer = require('../js/renderer');

// 1) Inherited-property modes fall back to classic; score never NaN.
for (const mode of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', '', null, 42]) {
  const c = parseChallenge({ from: 'share', mode, score: '88', found: '9' });
  assert.equal(c.mode, 'classic', `mode ${String(mode)}`);
  assert.equal(c.score, 88);
  assert.equal(c.label, '经典挑战');
  assert(buildSharePayload({ mode, score: 10, found: 2 }).query.includes('mode=classic'));
}
for (const score of ['abc', NaN, Infinity, -Infinity, undefined, null, {}]) {
  const c = parseChallenge({ from: 'share', mode: 'classic', score, found: score, stars: score });
  assert.equal(c.score, 0); assert.equal(c.found, 0); assert.equal(c.stars, 0);
  const p = buildSharePayload({ mode: 'classic', score, found: score });
  assert(!/NaN|Infinity/.test(p.query + p.title), p.query);
}
assert.equal(parseChallenge({ from: 'share', mode: 'classic', score: '999999' }).score, 1200);
assert.equal(challengeVerdict({ mode: 'classic', score: 100 }, 'classic', NaN), '你 0 分 vs 好友 100 分 · 还差 100 分');
assert.equal(eyeGrade('__proto__', 30).grade, 'S'); // classic bars
assert.equal(eyeGrade('constructor', 0).grade, 'C');

// 2) Declined privacy: board page is 本机记录 with a re-authorize entry.
const texts = [];
const ctx = { setTransform() {}, fillRect() {}, drawImage() {},
  measureText: s => ({ width: String(s).length * 7 }),
  fillText: s => texts.push(String(s)) };
const renderer = new Renderer({ getContext: () => ctx },
  { windowWidth: 390, windowHeight: 844, pixelRatio: 2, statusBarHeight: 47,
    safeArea: { left: 0, right: 390, top: 47, bottom: 810 } });
let reauthorized = 0;
const boardApp = { board: { enabled: true }, privacyState: 'declined', busy: false,
  rankMode: 'classic', rankDate: '2026-12-27', rankPage: 0, rankState: 'empty',
  rankData: { rows: [], mine: null, hasNext: false }, message: '',
  changeBoard() {}, loadBoard() {}, page() {}, backBoard() {}, deleteMine() {},
  reauthorizePrivacy: () => { reauthorized += 1; } };
renderer.buttons = [];
renderer.drawBoard(boardApp);
assert(texts.includes('本机记录'), texts.join('|'));
assert(!texts.includes('排行榜'));
assert(texts.some(s => s.includes('未授权隐私')));
assert(texts.some(s => s.includes('本机历史记录')));
assert(texts.includes('授权看云榜'));
const reauth = renderer.buttons.find(b => b.x === 240 && b.y === 84);
assert(reauth, 're-authorize button present');
reauth.action();
assert.equal(reauthorized, 1);
// Agreed users keep the cloud leaderboard title and no re-auth button.
texts.length = 0; renderer.buttons = [];
renderer.drawBoard({ ...boardApp, privacyState: 'agreed' });
assert(texts.includes('排行榜'));
assert(!texts.includes('授权看云榜'));

// 3) packOptions keeps dev-only files out of the submission package.
const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'project.config.json'), 'utf8'));
const ignored = cfg.packOptions.ignore.map(e => e.value);
for (const v of ['.gitignore', 'package.json', 'tests', 'cloudfunctions', '\\.md$']) {
  assert(ignored.includes(v), `packOptions ignores ${v}`);
}

// 4) bestFound backfills from history when the save predates the field.
function fakeWx(store) {
  return { getStorageSync: k => store.get(k), setStorageSync: (k, v) => store.set(k, v) };
}
const store = new Map();
store.set('xy-history-v1', [
  { id: 'a', mode: 'classic', result: { found: 27, score: 300 }, status: { endReason: 'timeout' } },
  { id: 'b', mode: 'daily', result: { found: 40, score: 400 }, status: { practice: true, endReason: 'timeout' } },
  { id: 'c', mode: 'classic', result: { found: 35, score: 0 }, status: { endReason: 'quit' } },
  { id: 'd', mode: 'speed', found: 12, status: {} },
  null, 'junk',
]);
store.set('xy-progression-v1', { version: 1, points: 50, rounds: 9 }); // no bestFound
const prog = new Progression(fakeWx(store));
assert.equal(prog.read().bestFound, 27);
assert.equal(store.get('xy-progression-v1').bestFound, 27); // persisted once
// Existing bestFound is authoritative and never lowered by history.
store.set('xy-progression-v1', { version: 1, bestFound: 33 });
assert.equal(prog.read().bestFound, 33);
// No history: stays 0, no crash.
store.delete('xy-history-v1');
store.set('xy-progression-v1', { version: 1 });
assert.equal(prog.read().bestFound, 0);

console.log('Regression-low PASS: share whitelist/NaN, declined board page, packOptions, bestFound backfill.');
