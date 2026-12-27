'use strict';
// Share-card image: an offscreen 500x400 (5:4) board graphic generated once
// per challenge state and cached. Any failure resolves to null and sharing
// falls back to the platform default screenshot. No assets are bundled.
const cache = new Map();
const PALETTES = [
  ['#7C6CF0', '#5B8DEF'], ['#F2789F', '#F24E8C'], ['#36BEDC', '#238FCB'],
  ['#FFB45E', '#F08A55'], ['#48C9A9', '#26AFC8']
];
function keyOf(state) {
  return `${(state && state.mode) || 'classic'}:${(state && state.score) || 0}:${(state && state.found) || 0}:${(state && state.title) || ''}`;
}
function paint(ctx, state) {
  const W = 500, H = 400;
  const grad = ctx.createLinearGradient ? ctx.createLinearGradient(0, 0, W, H) : null;
  if (grad) { grad.addColorStop(0, '#F4F1FF'); grad.addColorStop(1, '#EAF7FF'); ctx.fillStyle = grad; }
  else ctx.fillStyle = '#F4F1FF';
  ctx.fillRect(0, 0, W, H);
  // 4x4 board, one tile different (deterministic from score so the card
  // matches the challenge it advertises).
  const seed = ((state && state.score) || 0) + ((state && state.found) || 0) * 7;
  const palette = PALETTES[Math.abs(seed) % PALETTES.length];
  const odd = Math.abs(seed * 5 + 3) % 16;
  const cell = 62, gap = 10, x0 = (W - (cell * 4 + gap * 3)) / 2, y0 = 96;
  for (let i = 0; i < 16; i++) {
    const x = x0 + (i % 4) * (cell + gap), y = y0 + Math.floor(i / 4) * (cell + gap);
    ctx.fillStyle = i === odd ? palette[1] : palette[0];
    if (ctx.beginPath && ctx.arcTo && ctx.moveTo) {
      const r = 14; ctx.beginPath();
      ctx.moveTo(x + r, y); ctx.arcTo(x + cell, y, x + cell, y + cell, r);
      ctx.arcTo(x + cell, y + cell, x, y + cell, r); ctx.arcTo(x, y + cell, x, y, r);
      ctx.arcTo(x, y, x + cell, y, r); ctx.closePath(); ctx.fill();
    } else ctx.fillRect(x, y, cell, cell);
  }
  ctx.fillStyle = '#292653'; ctx.textAlign = 'center';
  ctx.font = '700 34px sans-serif';
  ctx.fillText('色块寻异', W / 2, 58);
  const titleName = state && typeof state.title === 'string' ? state.title.trim().slice(0, 12) : '';
  if (titleName) { ctx.font = '600 20px sans-serif'; ctx.fillStyle = '#C14E91'; ctx.fillText(`称号 · ${titleName}`, W / 2, 88); }
  ctx.font = '500 19px sans-serif'; ctx.fillStyle = '#6254D9';
  const score = (state && state.score) || 0;
  ctx.fillText(score > 0 ? `我得了 ${score} 分，你能超过我吗？` : '找出不一样的那一块', W / 2, H - 26);
  ctx.textAlign = 'left';
}
function getShareImage(wx, state, mainCanvas) {
  const key = keyOf(state);
  if (cache.has(key)) return Promise.resolve(cache.get(key));
  return new Promise(resolve => {
    const done = path => { cache.set(key, path || null); resolve(path || null); };
    try {
      if (!wx || !wx.createCanvas) return done(null);
      const canvas = wx.createCanvas();
      // Never resize the on-screen canvas if the host hands it back.
      if (!canvas || !canvas.getContext || canvas === mainCanvas) return done(null);
      canvas.width = 500; canvas.height = 400;
      paint(canvas.getContext('2d'), state || {});
      const opts = {
        x: 0, y: 0, width: 500, height: 400, destWidth: 500, destHeight: 400,
        success: r => done(r && r.tempFilePath),
        fail: () => done(null)
      };
      if (canvas.toTempFilePath) canvas.toTempFilePath(opts);
      else if (wx.canvasToTempFilePath) wx.canvasToTempFilePath(Object.assign({ canvas }, opts));
      else done(null);
    } catch (_) { done(null); }
  });
}
function cachedShareImage(state) { return cache.get(keyOf(state)) || null; }
module.exports = { getShareImage, cachedShareImage, _cache: cache };
