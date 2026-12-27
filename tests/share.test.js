'use strict';
const assert = require('assert');
const { buildSharePayload, parseChallenge } = require('../js/share');
const createApp = require('../js/app');

const payload = buildSharePayload({ mode: 'daily', score: 1234, found: 18 });
assert(payload.title.includes('每日挑战') && payload.title.includes('1234'));
assert.equal(payload.query, 'from=share&mode=daily&score=1234&found=18');
assert(buildSharePayload({}).title.includes('色块寻异'));
assert.equal(parseChallenge({ from: 'share', mode: 'speed', score: '88' }).score, 88);
assert.equal(parseChallenge({ from: 'other' }), null);
assert.equal(parseChallenge(null), null);

// App registers share handlers and the result share action calls wx.shareAppMessage.
const store = new Map(); const calls = [];
const canvas = { getContext: () => ({ setTransform() {}, fillRect() {}, drawImage() {}, measureText: s => ({ width: [...s].length * 7 }), fillText() {} }) };
const wx = {
  createCanvas: () => canvas,
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, pixelRatio: 2, statusBarHeight: 47, safeArea: { left: 0, right: 390, top: 47, bottom: 810 } }),
  getStorageSync: k => store.get(k), setStorageSync: (k, v) => store.set(k, v), getStorageInfoSync: () => ({ keys: [...store.keys()] }),
  onTouchStart() {}, onHide() {}, onShow() {},
  showShareMenu: o => calls.push(['menu', o.menus.join(',')]),
  onShareAppMessage: f => calls.push(['onShare', typeof f]),
  shareAppMessage: p => calls.push(['share', p.query]),
  getLaunchOptionsSync: () => ({ query: { from: 'share', mode: 'classic', score: '150' } })
};
const app = createApp(wx, { cloudEnvId: '', cloudFunctionName: 'colorService', adUnitId: '', monetizationEnabled: false, devSimulatedContinue: false });
assert(calls.some(c => c[0] === 'menu'));
assert(calls.some(c => c[0] === 'onShare'));
assert.equal(app.challenge.score, 150);
app.share();
assert(calls.some(c => c[0] === 'share'));
console.log('Share PASS: payload, challenge parse, menu/handler registration, launch challenge.');

// v1.3 closure: daily date, expiry, verdict, one-tap challenge start.
const { challengeVerdict } = require('../js/share');
assert.equal(buildSharePayload({ mode: 'daily', score: 10, found: 2, date: '2026-12-27' }).query,
  'from=share&mode=daily&score=10&found=2&date=2026-12-27');
assert.equal(parseChallenge({ from: 'share', mode: 'daily', score: '10', date: '2026-12-26' }, '2026-12-27').expired, true);
assert.equal(parseChallenge({ from: 'share', mode: 'daily', score: '10', date: '2026-12-27' }, '2026-12-27').expired, false);
assert(challengeVerdict({ mode: 'classic', score: 500 }, 'classic', 600).includes('你赢了'));
assert(challengeVerdict({ mode: 'classic', score: 500 }, 'classic', 400).includes('还差 100'));
assert.equal(challengeVerdict({ mode: 'classic', score: 500 }, 'daily', 600), '');
app.startChallenge();
assert.equal(app.screen, 'game');
assert.equal(app.engine.mode, 'classic');
console.log('Share closure PASS: date/expiry/verdict/one-tap start.');

app.destroy();
