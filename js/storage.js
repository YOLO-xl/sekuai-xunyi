'use strict';

const { day } = require('./engine');
const { validateResult, SCHEMA_VERSION } = require('./result');
const Progression = require('./progression');

const HISTORY_KEY = 'xy-history-v1';
const MIGRATION_KEY = 'xy-storage-v1:migrated';
const QUEUE_KEY = 'xy-sync-queue-v1';
const DAILY_OFFICIAL_KEY = 'xy-daily-official-v1';
const HISTORY_BACKUP_KEY = 'xy-history-backup-v1';
const LIMIT = 120;
const MODES = ['classic', 'levels', 'daily', 'speed', 'memory', 'chaos', 'endless', 'shape']; // shape: legacy records only

class Storage {
  constructor(wx) {
    this.wx = wx;
    this.progression = new Progression(wx);
    this.migrate();
  }

  read(key, fallback) {
    try {
      const value = this.wx.getStorageSync(key);
      return value === undefined || value === null ? fallback : value;
    } catch (_) { return fallback; }
  }

  write(key, value) {
    try { this.wx.setStorageSync(key, value); return true; }
    catch (_) { return false; }
  }

  // Scoring changed scale in gameplay batch 1 (2026-12-27): base score now
  // scales with board size, so old and new bests are not comparable. The
  // best cache moved to xy-best-v2; xy-best-v1 values are kept untouched
  // and exposed via legacyBest() as the historical best. New records carry
  // scoreVersion 2 (result.extra.scoreVersion / row.scoreVersion) so the
  // history-derived best never mixes the two scales.
  bestKey(mode, date = '') {
    return `xy-best-v2:${mode}:${mode === 'daily' ? date : ''}`;
  }

  legacyBestKey(mode, date = '') {
    return `xy-best-v1:${mode}:${mode === 'daily' ? date : ''}`;
  }

  isCurrentScore(row) {
    return !!row && ((row.extra && row.extra.scoreVersion >= 2) || row.scoreVersion >= 2);
  }

  scoreOf(row) {
    return row && row.schemaVersion === SCHEMA_VERSION && row.result
      ? row.result.score : Number(row && row.score) || 0;
  }

  isEligible(row) {
    if (!row) return false;
    if (row.schemaVersion === SCHEMA_VERSION && row.status) {
      if (row.status.practice === true || row.status.itemAssisted === true) return false;
      // Local best/board: ad-continued/revived rounds count here; the
      // cloud board is gated separately by status.rankable + server state.
      return row.status.rankable === true
        || (row.status.assisted === true && (row.status.continued === true || row.status.revived === true));
    }
    return row.rankable !== false && row.assisted !== true;
  }

  best(mode, date = '') {
    if (!MODES.includes(mode)) return 0;
    const key = this.bestKey(mode, date);
    const stored = Number(this.read(key, 0));
    const validStored = Number.isFinite(stored) && stored > 0 ? stored : 0;
    // Best cache is authoritative once written: history is capped at 120
    // rows, so a derived-only best would drop when old records age out.
    // deleteRecord() explicitly recomputes and rewrites the cache, which is
    // the only path allowed to lower it.
    const derived = this.history().reduce((max, row) => {
      const dateMatches = mode !== 'daily' || row.date === date;
      return row.mode === mode && dateMatches && this.isEligible(row) && this.isCurrentScore(row)
        ? Math.max(max, this.scoreOf(row)) : max;
    }, 0);
    const best = Math.max(validStored, derived);
    if (best !== validStored) this.write(key, best);
    return best;
  }

  // Pre-batch-1 best on the old scoring scale, for display as 历史最佳.
  // Reads the untouched xy-best-v1 cache plus old-scale history rows.
  // Daily with no date means the all-time legacy best (old daily bests
  // were stored per day, so scan those keys when storage info is available).
  legacyBest(mode, date = '') {
    if (!MODES.includes(mode)) return 0;
    let best = 0;
    if (mode !== 'daily' || date) {
      const stored = Number(this.read(this.legacyBestKey(mode, date), 0));
      if (Number.isFinite(stored) && stored > 0) best = stored;
    } else {
      try {
        const info = this.wx.getStorageInfoSync();
        const keys = Array.isArray(info && info.keys) ? info.keys : [];
        keys.filter(key => key.startsWith('xy-best-v1:daily:')).forEach(key => {
          const stored = Number(this.read(key, 0));
          if (Number.isFinite(stored) && stored > best) best = stored;
        });
      } catch (_) { /* history-derived value below still applies */ }
    }
    return this.history().reduce((max, row) => {
      const dateMatches = mode !== 'daily' || !date || row.date === date;
      return row.mode === mode && dateMatches && this.isEligible(row) && !this.isCurrentScore(row)
        ? Math.max(max, this.scoreOf(row)) : max;
    }, best);
  }

  setBest(mode, date, score) {
    if (!MODES.includes(mode)) return false;
    const current = Number(this.read(this.bestKey(mode, date), 0)) || 0;
    const next = Math.max(current, Number(score) || 0);
    return this.write(this.bestKey(mode, date), next) ? next : false;
  }

  // Daily anti-farming: the first daily round started each day is the
  // official one; later same-day rounds are practice and never rank.
  claimDailyOfficial(date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !Number.isFinite(Date.parse(date + 'T00:00:00Z'))
      || new Date(Date.parse(date + 'T00:00:00Z')).toISOString().slice(0, 10) !== date) return false;
    if (this.read(DAILY_OFFICIAL_KEY, '') === date) return false;
    const played = this.history().some(row => row.mode === 'daily' && row.date === date
      && !(row.status && row.status.practice === true));
    if (!this.write(DAILY_OFFICIAL_KEY, date)) return false; // write failed: practice, never a free official retry
    return !played;
  }

  normalize(row) {
    if (!row || !MODES.includes(row.mode)) return null;
    if (row.schemaVersion === SCHEMA_VERSION && row.result && row.status) {
      try {
        validateResult(row);
        return row;
      } catch (_) { return null; }
    }
    const score = Number(row.score);
    if (!Number.isFinite(score) || score < 0) return null;
    const rawTime = Number.isFinite(row.endedAt) ? row.endedAt : Number.isFinite(row.time) ? row.time : Date.now();
    const time = Math.max(0, rawTime);
    const startedAt = Number.isFinite(row.startedAt) && row.startedAt >= 0 ? row.startedAt : time;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(row.date || '') ? row.date : day(startedAt);
    return {
      id: typeof row.id === 'string' && row.id ? row.id : `legacy-${row.mode}-${time}-${score}`,
      schemaVersion: 1,
      mode: row.mode,
      date,
      startedAt,
      endedAt: time,
      score,
      found: finite(row.found),
      maxCombo: finite(row.maxCombo),
      mistakes: finite(row.mistakes),
      scoreVersion: row.scoreVersion >= 2 ? 2 : 1,
      assisted: row.assisted === true,
      failed: row.failed === true,
      rankable: row.rankable !== false && row.assisted !== true,
      time
    };
  }

  sortRows(rows) {
    return rows.sort((a, b) => {
      const at = Number(a.endedAt) || Number(a.time) || 0;
      const bt = Number(b.endedAt) || Number(b.time) || 0;
      return bt - at;
    }).slice(0, LIMIT);
  }

  saveResult(record) {
    try { validateResult(record); } catch (_) { return null; }
    const rows = this.history();
    const existing = rows.find(item => item.id === record.id);
    if (existing) { this.progression.apply(existing); return existing; }
    const next = this.sortRows([record, ...rows]);
    if (!this.write(HISTORY_KEY, next)) return null;
    this.progression.apply(record);
    if (this.isEligible(record)) this.setBest(record.mode, record.date, record.result.score);
    return record;
  }

  deleteRecord(id) {
    if (typeof id !== 'string' || !id) return false;
    const rows = this.history();
    const deleted = rows.find(row => row.id === id);
    const remaining = rows.filter(row => row.id !== id);
    if (remaining.length === rows.length) return false;
    if (!this.write(HISTORY_KEY, this.sortRows(remaining))) return false;
    // 历史记录是个人最佳的权威来源；best() 会按剩余记录即时重算。
    // 尝试同步缓存，但缓存写入失败不应把已经成功的历史删除误报为失败。
    try {
      const info = this.wx.getStorageInfoSync();
      const keys = Array.isArray(info && info.keys) ? info.keys : [];
      keys.filter(key => key.startsWith('xy-best-v1:') || key.startsWith('xy-best-v2:')).forEach(key => {
        const parts = key.split(':');
        const mode = parts[1];
        const date = parts.slice(2).join(':');
        if (!MODES.includes(mode)) return;
        const current = key.startsWith('xy-best-v2:');
        // Only the deleted record's own mode/era cache can change; deleting
        // a current-scale record must not recompute (and lower) a legacy
        // best whose peak record already aged out of history.
        if (mode !== deleted.mode || current !== this.isCurrentScore(deleted)) return;
        if (mode === 'daily' && date !== deleted.date) return;
        const best = remaining.reduce((max, row) => row.mode === mode && (mode !== 'daily' || row.date === date) && this.isEligible(row) && this.isCurrentScore(row) === current
          ? Math.max(max, this.scoreOf(row)) : max, 0);
        this.write(key, best);
      });
    } catch (_) { /* best() 仍会从历史重新计算 */ }
    return true;
  }

  records(mode = '', page = 0, pageSize = 4) {
    const validMode = mode === '' || mode === 'special' || MODES.includes(mode);
    if (!validMode) return { rows: [], total: 0, page: 0, hasNext: false };
    const specialModes = ['speed','memory','chaos','endless','shape'];
    const rows = this.history().filter(row => !mode || (mode === 'special' ? specialModes.includes(row.mode) : row.mode === mode));
    const safePageSize = Math.max(1, Math.min(10, Number(pageSize) || 4));
    const total = rows.length;
    const maxPage = Math.max(0, Math.ceil(total / safePageSize) - 1);
    const currentPage = Math.max(0, Math.min(maxPage, Math.floor(Number(page) || 0)));
    return {
      rows: rows.slice(currentPage * safePageSize, (currentPage + 1) * safePageSize),
      total,
      page: currentPage,
      hasNext: (currentPage + 1) * safePageSize < total
    };
  }

  history() {
    const raw = this.read(HISTORY_KEY, []);
    if (!Array.isArray(raw)) {
      // Preserve the corrupted payload for recovery instead of losing it.
      if (raw !== undefined && raw !== null) this.write(HISTORY_BACKUP_KEY, raw);
      return [];
    }
    const seen = new Set();
    const rows = [];
    for (const item of raw) {
      const row = this.normalize(item);
      if (!row || seen.has(row.id)) continue;
      seen.add(row.id);
      rows.push(row);
    }
    return this.sortRows(rows);
  }

  migrate() {
    // 迁移标记最后写入：任一前置写入失败，下次启动仍会重试。
    if (this.read(MIGRATION_KEY, false) === true) {
      if (!Array.isArray(this.read(QUEUE_KEY, null))) this.write(QUEUE_KEY, []);
      return;
    }
    const raw = this.read(HISTORY_KEY, []);
    if (!Array.isArray(raw) && raw !== undefined && raw !== null) this.write(HISTORY_BACKUP_KEY, raw);
    const rows = Array.isArray(raw) ? raw : [];
    const normalized = [];
    const seen = new Set();
    for (const item of rows) {
      const row = this.normalize(item);
      if (!row || seen.has(row.id)) continue;
      seen.add(row.id);
      normalized.push(row);
    }
    if (!this.write(HISTORY_KEY, this.sortRows(normalized))) return;
    const queue = this.read(QUEUE_KEY, []);
    if (!Array.isArray(queue) && !this.write(QUEUE_KEY, [])) return;
    this.write(MIGRATION_KEY, true);
  }

  saveRound(engine, startedAt, endedAt = Date.now()) {
    if (!engine || engine.assisted || !MODES.includes(engine.mode)) return null;
    const mode = engine.mode;
    const date = mode === 'daily' ? engine.date : day(startedAt);
    const record = this.normalize({
      id: `${mode}-${endedAt}-${Math.random().toString(36).slice(2, 9)}`,
      mode, date, startedAt, endedAt, time: endedAt,
      scoreVersion: 2,
      score: finite(engine.score), found: finite(engine.found), maxCombo: finite(engine.maxCombo),
      mistakes: finite(engine.mistakes), assisted: engine.assisted,
      failed: engine.failed, rankable: typeof engine.rankable === 'function' ? engine.rankable() : true
    });
    if (!record) return null;
    const rows = this.history();
    if (!this.write(HISTORY_KEY, this.sortRows([record, ...rows]))) return null;
    if (this.isEligible(record)) this.setBest(mode, date, record.score);
    return record;
  }

  syncQueue() {
    const queue = this.read(QUEUE_KEY, []);
    return Array.isArray(queue) ? queue.filter(item => item && typeof item.id === 'string') : [];
  }

  enqueue(record) {
    if (!record || typeof record.id !== 'string' || !record.id) return false;
    const queue = this.syncQueue().filter(item => item.id !== record.id);
    queue.push({ id: record.id, createdAt: Date.now(), status: 'pending' });
    return this.write(QUEUE_KEY, queue.slice(-LIMIT));
  }

  clear() {
    try {
      const info = this.wx.getStorageInfoSync();
      const keys = Array.isArray(info && info.keys) ? info.keys : [];
      const targets = keys.filter(key => key === HISTORY_KEY || key === MIGRATION_KEY || key === QUEUE_KEY || key === DAILY_OFFICIAL_KEY || key === HISTORY_BACKUP_KEY || key === 'xy-progression-backup' || key === 'xy-share-open-v1' || key === Progression.KEY || key === 'xy-telemetry-v1' || (key.startsWith('xy-best-v1:') || key.startsWith('xy-best-v2:')));
      for (const key of targets) this.wx.removeStorageSync(key);
      const remaining = this.wx.getStorageInfoSync().keys || [];
      return !remaining.some(key => key === HISTORY_KEY || key === MIGRATION_KEY || key === QUEUE_KEY || key === DAILY_OFFICIAL_KEY || key === HISTORY_BACKUP_KEY || key === 'xy-progression-backup' || key === 'xy-share-open-v1' || key === Progression.KEY || key === 'xy-telemetry-v1' || (key.startsWith('xy-best-v1:') || key.startsWith('xy-best-v2:')));
    } catch (_) { return false; }
  }
}

function finite(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, number) : 0;
}

Storage.KEYS = { HISTORY_KEY, MIGRATION_KEY, QUEUE_KEY, LIMIT };
module.exports = Storage;
