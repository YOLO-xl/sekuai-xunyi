'use strict';
// Share payloads carry only mode + score, never identity or storage data.
const MODE_LABELS = { classic: '经典挑战', levels: '闯关挑战', daily: '每日挑战', speed: '极速挑战', memory: '记忆挑战', chaos: '规则突变', shape: '形状寻异' };
function buildSharePayload(state) {
  const mode = MODE_LABELS[state && state.mode] ? state.mode : 'classic';
  const score = Math.max(0, Math.floor(Number(state && state.score) || 0));
  const found = Math.max(0, Math.floor(Number(state && state.found) || 0));
  const title = score > 0
    ? `我在《色块寻异》${MODE_LABELS[mode]}找到 ${found} 块、得了 ${score} 分，你能超过我吗？`
    : '《色块寻异》：在一堆色块里，找出不一样的那一块';
  return { title, query: `from=share&mode=${mode}&score=${score}&found=${found}` };
}
function parseChallenge(query) {
  if (!query || query.from !== 'share') return null;
  const mode = MODE_LABELS[query.mode] ? query.mode : 'classic';
  const score = Math.max(0, Math.floor(Number(query.score) || 0));
  return { mode, score, label: MODE_LABELS[mode] };
}
module.exports = { buildSharePayload, parseChallenge, MODE_LABELS };
