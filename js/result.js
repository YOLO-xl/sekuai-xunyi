'use strict';

const { day } = require('./engine');

const SCHEMA_VERSION = 2;
const END_REASONS = Object.freeze({
  TIMEOUT: 'timeout',
  FAILED: 'failed',
  COMPLETED: 'completed',
  QUIT: 'quit'
});

function makeId(mode, endedAt) {
  return `${mode}-${endedAt}-${Math.random().toString(36).slice(2, 11)}`;
}

function inferEndReason(engine) {
  if (engine.failed) return END_REASONS.FAILED;
  if (engine.mode === 'levels' && engine.levelIndex >= 45) return END_REASONS.COMPLETED;
  return END_REASONS.TIMEOUT;
}

function createResult(engine, options = {}) {
  if (!engine || !['classic', 'levels', 'daily', 'speed', 'memory', 'chaos', 'endless', 'shape'].includes(engine.mode)) {
    throw new TypeError('无法生成成绩：游戏模式无效');
  }

  const endedAt = Number.isFinite(options.endedAt) ? options.endedAt : Date.now();
  const startedAt = Number.isFinite(options.startedAt)
    ? options.startedAt
    : Number.isFinite(engine.startedAt) ? engine.startedAt : endedAt;
  const duration = Math.max(0, endedAt - startedAt);
  const endReason = Object.values(END_REASONS).includes(options.endReason)
    ? options.endReason
    : inferEndReason(engine);
  const assisted = engine.assisted === true;
  const practice = engine.practice === true;
  const engineRankable = typeof engine.rankable === 'function' ? engine.rankable() : !engine.running;
  const date = engine.mode === 'daily' && /^\d{4}-\d{2}-\d{2}$/.test(engine.date || '')
    ? engine.date
    : day(startedAt);

  const record = {
    id: typeof options.id === 'string' && options.id ? options.id : makeId(engine.mode, endedAt),
    schemaVersion: SCHEMA_VERSION,
    mode: engine.mode,
    date,
    startedAt,
    endedAt,
    duration,
    result: {
      score: finiteNonNegative(engine.score),
      found: finiteNonNegative(engine.found),
      maxCombo: finiteNonNegative(engine.maxCombo),
      mistakes: finiteNonNegative(engine.mistakes),
      levelStars: Array.isArray(engine.levelStars)?engine.levelStars.slice():[],
      levelReached: Number.isFinite(engine.levelIndex)?engine.levelIndex:0,
      levelsCleared: finiteNonNegative(engine.levelsCleared)
    },
    status: {
      endReason,
      completed: endReason === END_REASONS.TIMEOUT || endReason === END_REASONS.COMPLETED,
      failed: endReason === END_REASONS.FAILED,
      assisted,
      continued: engine.continued === true,
      revived: engine.revived === true,
      itemAssisted: engine.itemAssisted === true,
      practice,
      rankable: engineRankable && endReason !== END_REASONS.QUIT && !assisted && !practice
    },
    extra: {
      continueCount: finiteNonNegative(options.continueCount ?? engine.continueCount ?? (engine.continued ? 1 : 0)),
      // Scoring scale marker (gameplay batch 1): records without it are on
      // the old scale and only count toward the legacy best.
      scoreVersion: 2
    }
  };

  validateResult(record);
  return record;
}

function finiteNonNegative(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, number) : 0;
}

function validateResult(record) {
  if (!record || record.schemaVersion !== SCHEMA_VERSION) throw new TypeError('成绩版本无效');
  if (!['classic', 'levels', 'daily', 'speed', 'memory', 'chaos', 'endless', 'shape'].includes(record.mode)) throw new TypeError('成绩模式无效');
  if (!record.id || !/^\d{4}-\d{2}-\d{2}$/.test(record.date)) throw new TypeError('成绩标识或日期无效');
  if (!Number.isFinite(record.startedAt) || !Number.isFinite(record.endedAt) || record.endedAt < record.startedAt) {
    throw new TypeError('成绩时间无效');
  }
  for (const key of ['score', 'found', 'maxCombo', 'mistakes']) {
    if (!Number.isFinite(record.result[key]) || record.result[key] < 0) throw new TypeError(`成绩字段无效：${key}`);
  }
  if (!Object.values(END_REASONS).includes(record.status.endReason)) throw new TypeError('结束原因无效');
  return true;
}

module.exports = { createResult, validateResult, END_REASONS, SCHEMA_VERSION };
