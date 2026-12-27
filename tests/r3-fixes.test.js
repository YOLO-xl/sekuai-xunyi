'use strict';
const assert = require('assert');
const createApp = require('../js/app');
const { Engine, day } = require('../js/engine');
const { createService } = require('../cloudfunctions/colorService/service');

function mockDB(){let data={},queue=Promise.resolve();const command={gt:n=>({gt:n})};function collection(name,source){return{doc(id){return{async get(){const d=(source()[name]||{})[id];return{data:d?{...structuredClone(d),_id:id}:null}},async set({data:d}){source()[name]??={};source()[name][id]=structuredClone(d)},async remove(){if(source()[name])delete source()[name][id]}}}}}const db={command,collection:n=>collection(n,()=>data),runTransaction(fn){const task=queue.then(async()=>{let snapshot=structuredClone(data);const result=await fn({collection:n=>collection(n,()=>snapshot)});data=snapshot;return result});queue=task.catch(()=>{});return task},dump:()=>structuredClone(data)};return db}

function harness({ privacy } = {}) {
  const store = new Map(); const calls = []; const texts = [];
  const canvas = { getContext: () => ({ setTransform() {}, fillRect() {}, drawImage() {}, measureText: s => ({ width: [...s].length * 7 }), fillText: t => texts.push(String(t)) }) };
  const wx = {
    createCanvas: () => canvas,
    getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, pixelRatio: 2, statusBarHeight: 47, safeArea: { left: 0, right: 390, top: 47, bottom: 810 } }),
    getStorageSync: k => store.get(k), setStorageSync: (k, v) => store.set(k, v),
    getStorageInfoSync: () => ({ keys: [...store.keys()] }), removeStorageSync: k => store.delete(k),
    onTouchStart() {}, onHide() {}, onShow() {}, vibrateShort() {},
    showShareMenu() {}, onShareAppMessage() {},
    shareAppMessage: p => calls.push(['share', p]),
    showModal: o => { calls.push(['modal', o.title]); if (o.success) o.success({ confirm: privacy !== 'decline', content: '薄荷' }); },
    cloud: { init() {}, async callFunction({ data }) { calls.push(['cloud', data.action, data.name || data.mode || '']);
      return { result: { ok: true, data: data.action === 'session' ? { token: 'tok', seed: 42, date: day() } : data.action === 'leaderboard' ? { rows: [], page: 0, total: 0, mine: null, hasNext: false } : { counted: true } } }; } },
    getLaunchOptionsSync: () => ({ query: {} })
  };
  if (privacy) {
    wx.onNeedPrivacyAuthorization = cb => { wx._needPrivacy = cb; };
    wx.requirePrivacyAuthorize = ({ success, fail }) => {
      calls.push(['requirePrivacy']);
      // Official flow: platform asks developer to show the agreement popup.
      wx._needPrivacy(result => { if (result.event === 'agree') success(); else fail({ errMsg: 'requirePrivacyAuthorize:fail' }); });
    };
  }
  const app = createApp(wx, { cloudEnvId: 'env', cloudFunctionName: 'colorService', adUnitId: '', monetizationEnabled: false, devSimulatedContinue: false });
  return { app, wx, store, calls, texts };
}

(async () => {
  // R3-01 decline: no aggregate upload, no cloud session, pure local play.
  {
    const { app, calls, store } = harness({ privacy: 'decline' });
    assert.equal(app.privacyAgreed(), false);
    assert(!calls.some(c => c[0] === 'cloud'), 'app_open not uploaded before agreement');
    await app.start('classic');
    assert.equal(app.screen, 'game');
    assert.equal(app.token, null, 'first round is purely local, no prompt yet');
    assert.equal(calls.filter(c => c[0] === 'requirePrivacy').length, 0, 'no privacy prompt in first round');
    app.end(); app.home(); await app.start('classic');
    assert.equal(app.token, null, 'no cloud session after decline');
    assert(!calls.some(c => c[0] === 'cloud' && c[1] === 'session'));
    assert.equal(store.get('xy-privacy-v1'), 'declined');
    assert(app.message.includes('纯本地'));
    // Later starts do not re-prompt.
    const prompts = calls.filter(c => c[0] === 'requirePrivacy').length;
    app.home(); await app.start('classic');
    assert.equal(calls.filter(c => c[0] === 'requirePrivacy').length, prompts, 'decline not re-prompted at start');
  }
  // R3-01 agree: session + uploads flow; state persisted.
  {
    const { app, calls, store } = harness({ privacy: 'agree' });
    store.set('xy-history-v1',[{id:'seed',mode:'classic',score:1,found:1,date:'2026-12-26',endedAt:1}]);
    await app.start('classic');
    assert.equal(app.screen, 'game', 'local round starts without waiting for cloud');
    await app.sessionPromise;
    assert.equal(app.token, 'tok');
    assert.equal(store.get('xy-privacy-v1'), 'agreed');
    assert(calls.some(c => c[0] === 'cloud' && c[1] === 'event' && c[2] === 'game_start'), 'funnel uploads after agreement');
  }
  // R3-01 no privacy APIs: behavior unchanged (cloud session directly).
  {
    const { app, store } = harness();
    assert.equal(app.privacyAgreed(), true);
    store.set('xy-history-v1',[{id:'seed',mode:'classic',score:1,found:1,date:'2026-12-26',endedAt:1}]);
    await app.start('classic');
    await app.sessionPromise;
    assert.equal(app.token, 'tok');
  }

  // R3-03 daily: first round official, retry practice and unrankable.
  {
    const { app, texts } = harness();
    await app.start('daily');
    assert.equal(app.engine.practice, false, 'first daily is official');
    app.engine.finish('timeout', Date.now()); app.finishRound();
    assert.equal(app.screen, 'result');
    await app.start('daily');
    assert.equal(app.engine.practice, true, 'same-day retry is practice');
    assert(app.message.includes('练习局'));
    app.engine.finish('timeout', Date.now());
    assert.equal(app.engine.rankable(), false, 'practice never ranks');
    app.finishRound();
    assert(texts.some(t => t.includes('每日练习局')), 'result screen labels practice');
    // Classic unaffected.
    await app.start('classic');
    assert.equal(app.engine.practice, false);
    // Engine-level guard.
    const e = new Engine(); e.start('daily', 0, 1, day(), Date.now()); e.practice = true; e.finish('timeout', Date.now());
    assert.equal(e.rankable(), false);
  }

  // R3-04 friend entry: daily payload with today's best, no stale state.
  {
    const { app, calls } = harness();
    await app.start('classic'); app.home(); // stale classic state present
    app.shareFriendChallenge();
    let payload = calls.filter(c => c[0] === 'share').pop()[1];
    assert(payload.query.includes('mode=daily') && payload.query.includes(`date=${day()}`), payload.query);
    assert(payload.title.includes('色块寻异'));
    // After an official daily round, payload carries today's score.
    await app.start('daily');
    app.choose(app.engine.targets[0]);
    const score = app.engine.score;
    app.engine.finish('timeout', Date.now()); app.finishRound(); app.home();
    app.shareFriendChallenge();
    payload = calls.filter(c => c[0] === 'share').pop()[1];
    assert(payload.query.includes(`score=${score}`), payload.query);
    assert(app.telemetry.snapshot().events['share_attempt:daily'] >= 2, 'share_attempt tracked');
    assert(!app.telemetry.snapshot().events.share_click, 'share_click renamed');
  }

  // R3-06 share_open dedupe per distinct link.
  {
    const { app } = harness();
    const q = { from: 'share', mode: 'daily', score: '250', found: '9', date: day() };
    app.applyChallenge(q); app.applyChallenge(q); app.applyChallenge({ ...q, score: '260' });
    assert.equal(app.telemetry.snapshot().events.share_open, 2, 'same link counted once');
  }

  // R3-02 cloud event rate limit (30/min) + sharding + share_attempt name.
  {
    const db = mockDB();
    let now = Date.parse('2026-12-27T04:00:00Z');
    const run = createService(db, { now: () => now });
    const A = { OPENID: 'alice-secret', APPID: 'app' };
    for (let i = 0; i < 30; i++) await run({ action: 'event', name: 'share_attempt' }, A);
    await assert.rejects(() => run({ action: 'event', name: 'share_attempt' }, A), /频繁/);
    // Other actions keep their own window; another user unaffected.
    await run({ action: 'event', name: 'app_open' }, { OPENID: 'bob-secret', APPID: 'app' });
    now += 61000;
    await run({ action: 'event', name: 'share_attempt' }, A);
    const dump = db.dump();
    const rows = Object.values(dump.xy_events);
    assert.equal(rows.reduce((n, r) => n + r.count, 0), 32);
    assert(rows.every(r => Number.isInteger(r.shard)));
    assert(!JSON.stringify(dump.xy_events).includes('secret'));
    assert(!JSON.stringify(dump.xy_users).includes('secret'), 'only owner hash stored');
    assert(Object.values(dump.xy_users).every(u => !('name' in u)), 'no event content in rate record');
    // Legacy share_click still accepted from old clients.
    await run({ action: 'event', name: 'share_click' }, { OPENID: 'carol', APPID: 'app' });
  }

  console.log('R3 fixes PASS: privacy gate, event rate limit + shards, daily practice, friend daily challenge, share_open dedupe.');
})().catch(e => { console.error(e); process.exit(1); });
