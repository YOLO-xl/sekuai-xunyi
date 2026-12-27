'use strict';
// Share payloads carry only mode + score (+ daily date), never identity or storage data.
// Challenge scores are entertainment-grade: they travel in the query and are not server-verified.
const MODE_LABELS = { classic: '经典挑战', levels: '闯关挑战', daily: '每日挑战', speed: '极速挑战', memory: '记忆挑战', chaos: '规则突变', endless: '无尽挑战', shape: '形状寻异' };
// Own-property whitelist: plain lookup would accept inherited keys like
// '__proto__'/'constructor', whose missing score cap turned score into NaN.
const isMode = mode => typeof mode === 'string' && Object.prototype.hasOwnProperty.call(MODE_LABELS, mode);
// Finite clamp: NaN/Infinity/non-numeric input collapses to 0, never NaN out.
const clampNum = (value, cap) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(cap, Math.max(0, Math.floor(n))) : 0;
};
function buildSharePayload(state) {
  const mode = isMode(state && state.mode) ? state.mode : 'classic';
  const score = clampNum(state && state.score, SCORE_CAPS[mode]);
  const found = clampNum(state && state.found, 200);
  const date = mode === 'daily' && validDate(String(state && state.date || '')) ? state.date : '';
  // Levels scores are not comparable across progress points, so levels
  // challenges travel and are judged on total stars instead.
  const stars = mode === 'levels' ? clampNum(state && state.stars, 135) : 0;
  // Equipped title rides in the share copy (display name only, no identity).
  const titleName = state && typeof state.title === 'string'
    ? state.title.replace(/[\[\]【】]/g, '').trim().slice(0, 12) : '';
  const prefix = titleName ? `【${titleName}】` : '';
  const title = prefix + (state && state.invite
    ? `我发起《色块寻异》${MODE_LABELS[mode]}，来和我比谁找得更多`
    : mode === 'levels' && stars > 0
      ? `我在《色块寻异》闯关累计 ${stars} 星，你能超过我吗？`
      : score > 0
        ? `我在《色块寻异》${MODE_LABELS[mode]}找到 ${found} 块、得了 ${score} 分，你能超过我吗？`
        : '《色块寻异》：在一堆色块里，找出不一样的那一块');
  const payload = { title, query: `from=share&mode=${mode}&score=${score}&found=${found}${stars ? `&stars=${stars}` : ''}${date ? `&date=${date}` : ''}` };
  if (state && typeof state.imageUrl === 'string' && state.imageUrl) payload.imageUrl = state.imageUrl;
  return payload;
}
// Caps scaled to the batch-1 scoring (base = round(size^2/4), combo up to
// x4): a perfect classic run scores ~449 at found 30 and ~1169 at found 50,
// daily ~1529 at found 60, speed ~400 at found 25, memory ~137 at found 20,
// levels max out at 4417 for a flawless 189-found clear. Caps sit above
// those strong-play totals as an anti-forgery clamp, not a target.
const SCORE_CAPS = { classic: 1200, daily: 1800, speed: 700, memory: 400, chaos: 1200, endless: 8000, shape: 1200, levels: 5000 };
function validDate(d) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const t = Date.parse(d + 'T00:00:00Z');
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === d;
}
function parseChallenge(query, today) {
  if (!query || query.from !== 'share') return null;
  // Legacy shape-mode links land on chaos, where shape rounds now live.
  const mode = query.mode === 'shape' ? 'chaos' : isMode(query.mode) ? query.mode : 'classic';
  const score = clampNum(query.score, SCORE_CAPS[mode]);
  const found = clampNum(query.found, 200);
  const date = validDate(String(query.date || '')) ? query.date : '';
  const expired = mode === 'daily' && !!date && !!today && date !== today;
  const stars = clampNum(query.stars, 135);
  return { mode, score, found, stars, date, expired, label: MODE_LABELS[mode] };
}
// Verdict line for the result screen when this round answers a friend's challenge.
function challengeVerdict(challenge, mode, score, stars) {
  if (!challenge || challenge.expired || challenge.mode !== mode) return '';
  if (mode === 'levels') {
    if (!(challenge.stars > 0)) return ''; // legacy score-only links: not comparable
    const mine = clampNum(stars, 135);
    if (mine > challenge.stars) return `你累计 ${mine} 星 vs 好友 ${challenge.stars} 星 · 你赢了！`;
    if (mine === challenge.stars) return `你累计 ${mine} 星 vs 好友 ${challenge.stars} 星 · 打平`;
    return `你累计 ${mine} 星 vs 好友 ${challenge.stars} 星 · 还差 ${challenge.stars - mine} 星`;
  }
  if (!(challenge.score > 0)) return '';
  score = clampNum(score, SCORE_CAPS[mode] || SCORE_CAPS.classic);
  if (score > challenge.score) return `你 ${score} 分 vs 好友 ${challenge.score} 分 · 你赢了！`;
  if (score === challenge.score) return `你 ${score} 分 vs 好友 ${challenge.score} 分 · 打平`;
  return `你 ${score} 分 vs 好友 ${challenge.score} 分 · 还差 ${challenge.score - score} 分`;
}
// Eye grade for the result screen, by tiles found within each mode's clock.
// Pre-calibrated by reachability (2026-12-27, no live data yet): memory S
// 16->11 (preview time eats ~half the clock) and speed S 14->10 (15s clock)
// were near-unreachable. Re-calibrate against real distributions post-launch.
const GRADE_BARS = { classic: [25, 18, 11], daily: [32, 24, 15], speed: [10, 7, 4],
  memory: [11, 8, 5], chaos: [22, 15, 9], endless: [40, 25, 12], shape: [22, 15, 9], levels: [60, 36, 18] };
const GRADE_LABELS = { S: '火眼金睛', A: '眼力出众', B: '观察入微', C: '初露锋芒' };
function eyeGrade(mode, found) {
  const bars = isMode(mode) ? GRADE_BARS[mode] : GRADE_BARS.classic;
  const n = clampNum(found, 200);
  const grade = n >= bars[0] ? 'S' : n >= bars[1] ? 'A' : n >= bars[2] ? 'B' : 'C';
  return { grade, label: GRADE_LABELS[grade] };
}
module.exports = { buildSharePayload, parseChallenge, challengeVerdict, eyeGrade, MODE_LABELS };
