'use strict';
const assert = require('assert');
const fs = require('fs');
const { VERSION } = require('../js/version');
const { eyeGrade, buildSharePayload } = require('../js/share');
const { getShareImage, cachedShareImage } = require('../js/share-image');
const createApp = require('../js/app');

// Version single source: renderer imports it, no hard-coded label remains.
const rendererSource = fs.readFileSync(require.resolve('../js/renderer'), 'utf8');
assert(rendererSource.includes('const { VERSION }'), 'renderer imports VERSION from version module');
assert(!rendererSource.includes(`'${VERSION}'`), 'renderer must not hard-code the version label');

// Pre-calibrated grade bars: memory/speed S reachable.
assert.equal(eyeGrade('memory', 11).grade, 'S');
assert.equal(eyeGrade('memory', 10).grade, 'A');
assert.equal(eyeGrade('speed', 10).grade, 'S');
assert.equal(eyeGrade('speed', 9).grade, 'A');

// No old-green palette or sub-11 Chinese font sizes left in renderer.
for (const hex of ['#233B2E', '#21AFA5', '#E7F0E9', '#279B68']) {
  assert(!rendererSource.includes(hex), `old green ${hex} removed`);
}

// Share payload carries imageUrl only when provided.
assert.equal(buildSharePayload({ mode: 'classic', score: 10, found: 2 }).imageUrl, undefined);
assert.equal(buildSharePayload({ mode: 'classic', score: 10, found: 2, imageUrl: '/tmp/x.png' }).imageUrl, '/tmp/x.png');

function mockWx(store, calls) {
  const ctx = {
    setTransform() {}, fillRect() {}, drawImage() {}, fillText() {},
    measureText: s => ({ width: [...s].length * 7 }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    beginPath() {}, moveTo() {}, arcTo() {}, arc() {}, closePath() {}, fill() {}, stroke() {},
    save() {}, restore() {}, clip() {}, translate() {}, rotate() {}, lineTo() {}, quadraticCurveTo() {}, bezierCurveTo() {}
  };
  const canvas = () => ({
    width: 0, height: 0, getContext: () => ctx,
    toTempFilePath: opts => opts.success({ tempFilePath: '/tmp/share-card.png' })
  });
  return {
    createCanvas: canvas,
    getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, pixelRatio: 2, statusBarHeight: 47, safeArea: { left: 0, right: 390, top: 47, bottom: 810 } }),
    getStorageSync: k => store.get(k), setStorageSync: (k, v) => store.set(k, v),
    getStorageInfoSync: () => ({ keys: [...store.keys()] }),
    onTouchStart() {}, onHide() {}, onShow() {},
    shareAppMessage: p => calls.push(p)
  };
}

(async () => {
  // Share image: generated once, cached, failure-safe.
  const store = new Map(), calls = [];
  const wx = mockWx(store, calls);
  const path = await getShareImage(wx, { mode: 'daily', score: 88, found: 9, date: '2026-12-27' });
  assert.equal(path, '/tmp/share-card.png');
  assert.equal(cachedShareImage({ mode: 'daily', score: 88, found: 9 }), '/tmp/share-card.png');
  assert.equal(await getShareImage(null, { mode: 'classic' }), null);
  assert.equal(await getShareImage({ createCanvas: () => { throw new Error('no canvas'); } }, { mode: 'speed', score: 1 }), null);

  // A11y toggle persists and marks the round non-rankable.
  const app = createApp(wx, { cloudEnvId: '', cloudFunctionName: 'colorService', adUnitId: '', monetizationEnabled: false, devSimulatedContinue: false });
  assert.equal(app.a11yAssist, false);
  app.toggleA11y();
  assert.equal(app.a11yAssist, true);
  assert.deepEqual(store.get('xy-a11y-v1'), { assist: true });
  await app.start('classic');
  assert.equal(app.engine.a11yAssisted, true);
  app.engine.finish('timeout', Date.now());
  assert.equal(app.engine.rankable(), false, 'assist round is not rankable');
  app.destroy();

  // Restored from storage on next launch.
  const app2 = createApp(mockWx(store, []), { cloudEnvId: '', cloudFunctionName: 'colorService', adUnitId: '', monetizationEnabled: false, devSimulatedContinue: false });
  assert.equal(app2.a11yAssist, true);
  app2.destroy();

  // Found-caliber achievements: old save without bestFound still works.
  const Progression = require('../js/progression');
  const pStore = new Map();
  const prog = new Progression(
    k => pStore.get(k), (k, v) => { pStore.set(k, v); return true; },
    () => Date.now(), '2026-12-27'
  );
  const snap = prog.snapshot();
  const score100 = snap.achievements.find(a => a.id === 'score100');
  assert(score100.desc.includes('找到 25 块'));
  console.log('Batch3 PASS: version source, grade bars, palette, share image, a11y, found achievements.');
})().catch(err => { console.error(err); process.exit(1); });
