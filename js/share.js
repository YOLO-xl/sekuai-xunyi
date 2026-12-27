'use strict';
// Share payloads carry only mode + score (+ daily date), never identity or storage data.
// Challenge scores are entertainment-grade: they travel in the query and are not server-verified.
const MODE_LABELS = { classic: '经典挑战', levels: '闯关挑战', daily: '每日挑战', speed: '极速挑战', memory: '记忆挑战', chaos: '规则突变', shape: '形状寻异' };
function buildSharePayload(state) {
  const mode = MODE_LABELS[state && state.mode] ? state.mode : 'classic';
  const score = Math.max(0, Math.floor(Number(state && state.score) || 0));
  const found = Math.max(0, Math.floor(Number(state && state.found) || 0));
  const date = mode === 'daily' && validDate(String(state && state.date || '')) ? state.date : '';
  const title = score > 0
    ? `我在《色块寻异》${MODE_LABELS[mode]}找到 ${found} 块、得了 ${score} 分，你能超过我吗？`
    : '《色块寻异》：在一堆色块里，找出不一样的那一块';
  const payload = { title, query: `from=share&mode=${mode}&score=${score}&found=${found}${date ? `&date=${date}` : ''}` };
  if (state && typeof state.imageUrl === 'string' && state.imageUrl) payload.imageUrl = state.imageUrl;
  return payload;
}
// Caps scaled to the batch-1 scoring (base = round(size^2/4), combo up to
// x4): a perfect classic run scores ~449 at found 30 and ~1169 at found 50,
// daily ~1529 at found 60, speed ~400 at found 25, memory ~137 at found 20,
// levels max out at 4417 for a flawless 189-found clear. Caps sit above
// those strong-play totals as an anti-forgery clamp, not a target.
const SCORE_CAPS = { classic: 1200, daily: 1800, speed: 700, memory: 400, chaos: 1200, shape: 1200, levels: 5000 };
function validDate(d) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const t = Date.parse(d + 'T00:00:00Z');
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === d;
}
function parseChallenge(query, today) {
  if (!query || query.from !== 'share') return null;
  const mode = MODE_LABELS[query.mode] ? query.mode : 'classic';
  const score = Math.min(SCORE_CAPS[mode], Math.max(0, Math.floor(Number(query.score) || 0)));
  const found = Math.min(200, Math.max(0, Math.floor(Number(query.found) || 0)));
  const date = validDate(String(query.date || '')) ? query.date : '';
  const expired = mode === 'daily' && !!date && !!today && date !== today;
  return { mode, score, found, date, expired, label: MODE_LABELS[mode] };
}
// Verdict line for the result screen when this round answers a friend's challenge.
function challengeVerdict(challenge, mode, score) {
  if (!challenge || challenge.expired || challenge.mode !== mode || !(challenge.score > 0)) return '';
  if (score > challenge.score) return `你 ${score} 分 vs 好友 ${challenge.score} 分 · 你赢了！`;
  if (score === challenge.score) return `你 ${score} 分 vs 好友 ${challenge.score} 分 · 打平`;
  return `你 ${score} 分 vs 好友 ${challenge.score} 分 · 还差 ${challenge.score - score} 分`;
}
// Eye grade for the result screen, by tiles found within each mode's clock.
// Pre-calibrated by reachability (2026-12-27, no live data yet): memory S
// 16->11 (preview time eats ~half the clock) and speed S 14->10 (15s clock)
// were near-unreachable. Re-calibrate against real distributions post-launch.
const GRADE_BARS = { classic: [25, 18, 11], daily: [32, 24, 15], speed: [10, 7, 4],
  memory: [11, 8, 5], chaos: [22, 15, 9], shape: [22, 15, 9], levels: [60, 36, 18] };
const GRADE_LABELS = { S: '火眼金睛', A: '眼力出众', B: '观察入微', C: '初露锋芒' };
function eyeGrade(mode, found) {
  const bars = GRADE_BARS[mode] || GRADE_BARS.classic;
  const n = Math.max(0, Math.floor(Number(found) || 0));
  const grade = n >= bars[0] ? 'S' : n >= bars[1] ? 'A' : n >= bars[2] ? 'B' : 'C';
  return { grade, label: GRADE_LABELS[grade] };
}
module.exports = { buildSharePayload, parseChallenge, challengeVerdict, eyeGrade, MODE_LABELS };
