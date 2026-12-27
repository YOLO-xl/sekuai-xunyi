'use strict';

const KEY = 'xy-progression-v1';
const BACKUP_KEY = 'xy-progression-backup';
const HISTORY_KEY = 'xy-history-v1'; // owned by storage.js; read-only here for bestFound backfill
// Economy (gameplay batch 2): six purchasable board themes on a price
// ladder plus display-only cosmetics, so points keep a sink past day 4.
// mint stays the free default. Prices of already-owned themes never claw
// back: ownership is by id, only the sticker price changed.
const SHOP = Object.freeze({
  hint:{title:'提示道具',price:30,kind:'item'},freeze:{title:'时间冻结',price:45,kind:'item'},shield:{title:'错误保护',price:40,kind:'item'},
  mint:{title:'极光棋盘',price:0,kind:'theme'},
  sand:{title:'熔岩棋盘',price:120,kind:'theme'},sky:{title:'星云棋盘',price:200,kind:'theme'},
  peach:{title:'蜜桃棋盘',price:300,kind:'theme'},grape:{title:'葡萄棋盘',price:400,kind:'theme'},
  ocean:{title:'深海棋盘',price:500,kind:'theme'},aurora:{title:'极夜棋盘',price:600,kind:'theme'},
  frame_gold:{title:'称号金框',price:200,kind:'cosmetic',slot:'frame'},
  fx_sparkle:{title:'结算星光',price:350,kind:'cosmetic',slot:'effect'},
  fx_aurora:{title:'结算极光',price:500,kind:'cosmetic',slot:'effect'}
});
// Rewarded-ad budget: at most 5 rewarded completions per player per day
// across every placement; free items at most 2/day, streak repair 2/month.
const AD_DAILY_CAP = 5, AD_ITEM_DAILY_CAP = 2, AD_REPAIR_MONTHLY_CAP = 2;
const TASKS = Object.freeze([
  { id: 'play3', title: '完成 3 局挑战', target: 3, reward: 30, field: 'plays' },
  { id: 'combo20', title: '单局最高连击达到 12', target: 12, reward: 40, field: 'combo' },
  { id: 'levels2', title: '完成 2 次闯关挑战', target: 2, reward: 50, field: 'levels' }
]);

const RARITY = Object.freeze({
  common: { label: '普通', color: '#7D8798', bg: '#EEF1F5' },
  rare: { label: '稀有', color: '#2686C7', bg: '#E6F3FC' },
  epic: { label: '史诗', color: '#8656C7', bg: '#F1EAFE' },
  legendary: { label: '传说', color: '#C17B25', bg: '#FFF2D9' }
});
const ACHIEVEMENT_RARITY = Object.freeze({
  first:'common', combo5:'common', level1:'common', round10:'common', daily3total:'common',
  combo10:'rare', combo15:'rare', combo20:'rare', round25:'rare', round50:'rare', dailyTotal7:'rare',
  daily3:'rare', daily7:'rare', score100:'rare', speed10:'rare', memory10:'rare', chaos10:'rare',
  shape10:'rare', level5:'rare', items10:'rare', stars30:'rare',
  combo30:'epic', round100:'epic', level10:'epic', daily30total:'epic', daily14:'epic',
  score150:'epic', speed25:'epic', memory25:'epic', chaos25:'epic', shape25:'epic', stars75:'epic',
  combo50:'legendary', round200:'legendary', daily30:'legendary', score200:'legendary'
});
const TITLE_REWARDS = Object.freeze([
  {id:'title_first', achievementId:'first', name:'初见者', desc:'完成第一局挑战'},
  {id:'title_combo', achievementId:'combo10', name:'连击新星', desc:'单局最高连击达到 10'},
  {id:'title_color', achievementId:'combo30', name:'色彩大师', desc:'单局最高连击达到 30'},
  {id:'title_level', achievementId:'level5', name:'闯关先锋', desc:'完成 5 次闯关挑战'},
  {id:'title_daily', achievementId:'daily7', name:'每日行者', desc:'连续 7 天完成每日挑战'},
  {id:'title_speed', achievementId:'speed25', name:'极速猎手', desc:'完成 15 局极速挑战'},
  {id:'title_shape', achievementId:'shape25', name:'形态观察家', desc:'完成 15 局规则突变（含原形状寻异）'},
  {id:'title_legend', achievementId:'round200', name:'传奇观察者', desc:'累计完成 200 局'}
]);

const ACHIEVEMENTS = Object.freeze([
  { id: 'first', title: '初次发现', desc: '完成第一局挑战', type: 'rounds', target: 1, reward: 20 },
  { id: 'combo5', title: '眼力初现', desc: '单局最高连击达到 5', type: 'combo', target: 5, reward: 20 },
  { id: 'combo10', title: '眼疾手快', desc: '单局最高连击达到 10', type: 'combo', target: 10, reward: 30 },
  { id: 'combo30', title: '色彩达人', desc: '单局最高连击达到 30', type: 'combo', target: 30, reward: 60 },
  { id: 'level1', title: '初次突破', desc: '完成一次闯关挑战', type: 'levels', target: 1, reward: 30 },
  { id: 'round50', title: '持之以恒', desc: '累计完成 50 局', type: 'rounds', target: 50, reward: 100 },
  { id: 'dailyTotal7', title: '每日达人', desc: '累计完成 7 次每日挑战', type: 'daily', target: 7, reward: 80 },
  { id: 'score100', title: '高分玩家', desc: '单局找到 25 块', type: 'found', target: 25, reward: 60 },
  { id: 'speed10', title: '极速反应', desc: '完成 5 局极速挑战', type: 'mode', mode: 'speed', target: 5, reward: 50 },
  { id: 'memory10', title: '过目不忘', desc: '完成 5 局记忆挑战', type: 'mode', mode: 'memory', target: 5, reward: 50 },
  { id: 'chaos10', title: '规则大师', desc: '完成 5 局规则突变', type: 'mode', mode: 'chaos', target: 5, reward: 50 },
  { id: 'shape10', title: '形态观察家', desc: '完成 5 局规则突变（含原形状寻异）', type: 'mode', mode: 'chaos', target: 5, reward: 60 },
  { id: 'daily3', title: '三日同行', desc: '连续 3 天完成每日挑战', type: 'streak', target: 3, reward: 30 },
  { id: 'daily7', title: '一周坚持', desc: '连续 7 天完成每日挑战', type: 'streak', target: 7, reward: 80 },
  { id: 'round10', title: '渐入佳境', desc: '累计完成 10 局', type: 'rounds', target: 10, reward: 30 },
  { id: 'round25', title: '观察新秀', desc: '累计完成 25 局', type: 'rounds', target: 25, reward: 50 },
  { id: 'round100', title: '百局达人', desc: '累计完成 100 局', type: 'rounds', target: 100, reward: 120 },
  { id: 'round200', title: '专注大师', desc: '累计完成 200 局', type: 'rounds', target: 200, reward: 200 },
  { id: 'combo15', title: '连击进阶', desc: '单局最高连击达到 15', type: 'combo', target: 15, reward: 35 },
  { id: 'combo20', title: '连击高手', desc: '单局最高连击达到 20', type: 'combo', target: 20, reward: 50 },
  { id: 'combo50', title: '连击传奇', desc: '单局最高连击达到 50（闯关长局可达）', type: 'combo', target: 50, reward: 150 },
  { id: 'level5', title: '闯关熟手', desc: '完成 5 次闯关挑战', type: 'levels', target: 5, reward: 60 },
  { id: 'level10', title: '章节征服者', desc: '完成 10 次闯关挑战', type: 'levels', target: 10, reward: 100 },
  { id: 'daily3total', title: '每日常客', desc: '累计完成 3 次每日挑战', type: 'daily', target: 3, reward: 35 },
  { id: 'daily30total', title: '每日不缺席', desc: '累计完成 30 次每日挑战', type: 'daily', target: 30, reward: 150 },
  { id: 'score150', title: '高分突破', desc: '单局找到 30 块', type: 'found', target: 30, reward: 80 },
  { id: 'score200', title: '得分专家', desc: '单局找到 35 块', type: 'found', target: 35, reward: 120 },
  { id: 'speed25', title: '极速常胜军', desc: '完成 15 局极速挑战', type: 'mode', mode: 'speed', target: 15, reward: 100 },
  { id: 'memory25', title: '记忆训练家', desc: '完成 15 局记忆挑战', type: 'mode', mode: 'memory', target: 15, reward: 100 },
  { id: 'chaos25', title: '随机应变', desc: '完成 15 局规则突变', type: 'mode', mode: 'chaos', target: 15, reward: 100 },
  { id: 'shape25', title: '形态收藏家', desc: '完成 15 局规则突变（含原形状寻异）', type: 'mode', mode: 'chaos', target: 15, reward: 120 },
  { id: 'daily14', title: '半月同行', desc: '连续 14 天完成每日挑战', type: 'streak', target: 14, reward: 120 },
  { id: 'daily30', title: '月度坚守', desc: '连续 30 天完成每日挑战', type: 'streak', target: 30, reward: 300 },
  { id: 'stars30', title: '星光收集者', desc: '累计获得 30 颗闯关星星', type: 'stars', target: 30, reward: 80 },
  { id: 'stars75', title: '满星追寻者', desc: '累计获得 75 颗闯关星星', type: 'stars', target: 75, reward: 180 },
  { id: 'items10', title: '道具行家', desc: '累计使用 10 次辅助道具', type: 'items', target: 10, reward: 60 }
]);

function initial(date) {
  return { version: 1, xp: 0, points: 0, level: 1, rounds: 0, levelRounds: 0, dailyRounds: 0,
    bestCombo: 0, bestScore: 0, bestFound: 0, levelsCompleted:0, levelUnlocked:0, totalStars:0, levelBestStars:Array(45).fill(0), itemsUsed:0, inventory:{hint:0,freeze:0,shield:0}, themes:['mint'], theme:'mint', unlocked: [], equippedTitle:'', processed: [], modePlays:{speed:0,memory:0,chaos:0,shape:0,endless:0}, dailyStreak:0, bestDailyStreak:0, lastDailyDate:'', daily: { date, plays: 0, combo: 0, levels: 0, claimed: [] }, checkin:{lastDate:'',streak:0,bestStreak:0,milestones:[]}, weekly:{key:weekKey(Date.now()),plays:0,combo:0,daily:0,claimed:[]} };
}
function dayKey(ms) { return new Date(ms + 28800000).toISOString().slice(0, 10); }
function weekKey(ms) { const d = new Date(ms + 28800000); const day = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - day); return d.toISOString().slice(0,10); }
const WEEKLY_TASKS = Object.freeze([
  {id:'weekly_play',title:'本周完成 12 局挑战',target:12,reward:100,field:'plays'},
  {id:'weekly_combo',title:'本周累计最高连击达到 25',target:25,reward:80,field:'combo'},
  {id:'weekly_daily',title:'本周完成 3 次每日挑战',target:3,reward:120,field:'daily'}
]);
function xpForLevel(level) { return 100 + Math.max(0, level - 1) * 25; }
function shiftDay(date, delta) {
  const t = new Date(`${date}T00:00:00+08:00`).getTime() + delta * 86400000;
  return new Date(t + 28800000).toISOString().slice(0, 10);
}
// Round points (batch 2 economy): base 5 + found/5, speed capped at 8 so
// 15s rounds stop being the best farm, levels pay 3 per cleared level,
// daily practice pays a flat half (5). Zero-find rounds pay nothing.
function roundPoints(record) {
  if (!record || !record.result) return 0;
  const found = Number(record.result.found) || 0;
  if (!(found > 0)) return 0;
  if (record.status && record.status.practice) return record.mode === 'daily' ? 5 : 0;
  if (record.mode === 'levels') {
    const cleared = Number(record.result.levelsCleared);
    return 3 * (Number.isFinite(cleared) ? Math.max(0, Math.floor(cleared)) : 0);
  }
  const base = 5 + Math.floor(found / 5);
  return record.mode === 'speed' ? Math.min(8, base) : base;
}
function progressValue(state, achievement) {
  if (achievement.type === 'rounds') return state.rounds;
  if (achievement.type === 'combo') return state.bestCombo;
  if (achievement.type === 'levels') return state.levelRounds;
  if (achievement.type === 'daily') return state.dailyRounds;
  if (achievement.type === 'score') return state.bestScore;
  if (achievement.type === 'found') return state.bestFound || 0;
  if (achievement.type === 'mode') return state.modePlays && state.modePlays[achievement.mode] || 0;
  if (achievement.type === 'streak') return state.bestStreak || state.bestDailyStreak || state.streak || 0;
  if (achievement.type === 'stars') return state.totalStars || 0;
  if (achievement.type === 'items') return state.itemsUsed || 0;
  return 0;
}

class Progression {
  constructor(wx, now = () => Date.now()) { this.wx = wx; this.now = now; }
  read() {
    let raw;
    try { raw = this.wx.getStorageSync(KEY); } catch (_) {}
    let s;
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      if (raw.version !== 1) {
        // Unknown/future version: back the original up first, then merge
        // known fields onto a fresh state instead of wiping progress.
        try { this.wx.setStorageSync(BACKUP_KEY, raw); } catch (_) {}
        s = Object.assign(initial(dayKey(this.now())), raw, { version: 1 });
      } else s = raw;
    } else {
      if (raw !== undefined && raw !== null && raw !== '') {
        try { this.wx.setStorageSync(BACKUP_KEY, raw); } catch (_) {}
      }
      s = initial(dayKey(this.now()));
    }
    const today = dayKey(this.now());
    if (!s.daily || typeof s.daily !== 'object' || s.daily.date !== today) s.daily = { date: today, plays: 0, combo: 0, levels: 0, claimed: [] };
    s.daily.plays=Math.max(0,Number(s.daily.plays)||0);s.daily.combo=Math.max(0,Number(s.daily.combo)||0);s.daily.levels=Math.max(0,Number(s.daily.levels)||0);s.daily.claimed=Array.isArray(s.daily.claimed)?s.daily.claimed:[];
    s.checkin=s.checkin&&typeof s.checkin==='object'?s.checkin:{lastDate:'',streak:0,bestStreak:0,milestones:[]};s.checkin.milestones=Array.isArray(s.checkin.milestones)?s.checkin.milestones:[];s.checkin.streak=Math.max(0,Number(s.checkin.streak)||0);s.checkin.bestStreak=Math.max(0,Number(s.checkin.bestStreak)||0);
    const wk=weekKey(this.now());if(!s.weekly||s.weekly.key!==wk)s.weekly={key:wk,plays:0,combo:0,daily:0,claimed:[]};s.weekly.claimed=Array.isArray(s.weekly.claimed)?s.weekly.claimed:[];
    s.xp = Math.max(0, Number(s.xp) || 0); s.points = Math.max(0, Number(s.points) || 0);
    s.level = Math.max(1, Number(s.level) || 1);
    s.rounds = Math.max(0, Number(s.rounds) || 0); s.levelRounds = Math.max(0, Number(s.levelRounds) || 0);
    s.dailyRounds = Math.max(0, Number(s.dailyRounds) || 0); s.bestCombo = Math.max(0, Number(s.bestCombo) || 0);
    s.bestScore = Math.max(0, Number(s.bestScore) || 0);
    s.bestFound = Math.max(0, Math.floor(Number(s.bestFound) || 0));
    // Saves from before bestFound existed (or with it lost) backfill from
    // local history so found-caliber achievements keep their progress.
    // Practice/item-assisted/quit rows never counted toward it in apply().
    let backfilled = false;
    if (!s.bestFound) {
      try {
        const rows = this.wx.getStorageSync(HISTORY_KEY);
        if (Array.isArray(rows)) for (const row of rows) {
          if (!row || typeof row !== 'object') continue;
          const st = row.status || {};
          if (st.practice || st.itemAssisted || st.endReason === 'quit') continue;
          const found = Math.floor(Number(row.result ? row.result.found : row.found) || 0);
          if (found > s.bestFound) { s.bestFound = found; backfilled = true; }
        }
      } catch (_) {}
    }
    s.levelsCompleted=Math.max(0,Number(s.levelsCompleted)||0);s.levelUnlocked=Math.max(0,Math.min(45,Number(s.levelUnlocked)||0));s.totalStars=Math.max(0,Number(s.totalStars)||0);s.levelBestStars=Array.isArray(s.levelBestStars)?s.levelBestStars.slice(0,45):Array(45).fill(0);while(s.levelBestStars.length<45)s.levelBestStars.push(0);s.itemsUsed=Math.max(0,Number(s.itemsUsed)||0);s.inventory=s.inventory&&typeof s.inventory==='object'?s.inventory:{hint:0,freeze:0,shield:0};['hint','freeze','shield'].forEach(k=>s.inventory[k]=Math.max(0,Number(s.inventory[k])||0));s.themes=Array.isArray(s.themes)&&s.themes.length?s.themes:['mint'];if(!s.themes.includes(s.theme))s.theme='mint';
    s.unlocked = Array.isArray(s.unlocked) ? s.unlocked : []; s.equippedTitle = typeof s.equippedTitle === 'string' ? s.equippedTitle : ''; s.processed = Array.isArray(s.processed) ? s.processed : [];
    s.modePlays = s.modePlays && typeof s.modePlays === 'object' ? s.modePlays : {}; ['speed','memory','chaos','shape','endless'].forEach(k=>s.modePlays[k]=Math.max(0,Number(s.modePlays[k])||0));
    // Shape mode merged into chaos (batch 3): legacy shape plays fold into
    // the chaos counter once; shape stays as a frozen legacy display count.
    if(!s.shapeMerged){s.modePlays.chaos+=s.modePlays.shape;s.shapeMerged=true;}
    s.dailyStreak=Math.max(0,Number(s.dailyStreak)||0); s.bestDailyStreak=Math.max(0,Number(s.bestDailyStreak)||0); s.lastDailyDate=typeof s.lastDailyDate==='string'?s.lastDailyDate:'';
    // Unified streak (batch 2): check-in and daily challenge share one
    // consecutive-days counter. Migration from the two legacy counters
    // takes the max of each so nobody loses a streak they already had.
    if (s.streak === undefined || s.streak === null) {
      s.streak = Math.max(s.dailyStreak, s.checkin.streak);
      s.bestStreak = Math.max(s.bestDailyStreak, s.checkin.bestStreak, s.streak);
      s.lastStreakDate = [s.lastDailyDate, s.checkin.lastDate || ''].sort().pop() || '';
    }
    s.streak=Math.max(0,Number(s.streak)||0); s.bestStreak=Math.max(s.streak,Number(s.bestStreak)||0);
    s.lastStreakDate=typeof s.lastStreakDate==='string'?s.lastStreakDate:'';
    this.syncStreakMirrors(s);
    s.cosmetics=Array.isArray(s.cosmetics)?s.cosmetics.filter(id=>SHOP[id]&&SHOP[id].kind==='cosmetic'):[];
    s.equippedFrame=s.cosmetics.includes(s.equippedFrame)?s.equippedFrame:'';
    s.equippedEffect=s.cosmetics.includes(s.equippedEffect)?s.equippedEffect:'';
    const ad=s.adRewards&&typeof s.adRewards==='object'?s.adRewards:{};
    s.adRewards={date:typeof ad.date==='string'?ad.date:'',count:Math.max(0,Number(ad.count)||0),
      itemCount:Math.max(0,Number(ad.itemCount)||0),repairMonth:typeof ad.repairMonth==='string'?ad.repairMonth:'',
      repairCount:Math.max(0,Number(ad.repairCount)||0)};
    // Weekly rewards auto-grant (batch 2): completed-but-unclaimed tasks
    // from older versions pay out on first read instead of expiring.
    if (this.grantWeekly(s) || backfilled) this.write(s);
    return s;
  }
  write(s) { try { this.wx.setStorageSync(KEY, s); return true; } catch (_) { return false; } }
  addXp(s, amount) { s.xp += amount; while (s.xp >= xpForLevel(s.level)) { s.xp -= xpForLevel(s.level); s.level += 1; s.points += 25; } }
  // Legacy fields stay as mirrors of the unified streak for old readers.
  syncStreakMirrors(s) {
    s.dailyStreak = s.streak; s.bestDailyStreak = s.bestStreak; s.lastDailyDate = s.lastStreakDate;
    s.checkin.streak = s.streak; s.checkin.bestStreak = s.bestStreak;
  }
  // One touch per day from either check-in or the daily challenge.
  touchStreak(s, date) {
    if (!date || s.lastStreakDate === date) return false;
    s.streak = s.lastStreakDate === shiftDay(date, -1) ? s.streak + 1 : 1;
    s.lastStreakDate = date;
    s.bestStreak = Math.max(s.bestStreak, s.streak);
    this.syncStreakMirrors(s);
    return true;
  }
  // Repair is offered when exactly yesterday was missed and today has not
  // been touched yet: rewinding lastStreakDate to yesterday lets today's
  // check-in/daily continue the old streak instead of resetting it.
  canRepairStreak(s, today) {
    return s.streak > 0 && s.lastStreakDate === shiftDay(today, -2);
  }
  repairStreak() {
    const s = this.read(), today = dayKey(this.now());
    if (!this.canRepairStreak(s, today)) return { ok: false, reason: '当前没有可补签的连续天数' };
    s.lastStreakDate = shiftDay(today, -1);
    this.syncStreakMirrors(s);
    if (!this.write(s)) return { ok: false, reason: '保存失败，请重试' };
    return { ok: true, streak: s.streak, state: this.snapshot() };
  }
  grantWeekly(s) {
    let granted = false;
    WEEKLY_TASKS.forEach(task => {
      if ((s.weekly[task.field] || 0) >= task.target && !s.weekly.claimed.includes(task.id)) {
        s.weekly.claimed.push(task.id); s.points += task.reward; this.addXp(s, 20); granted = true;
      }
    });
    return granted;
  }
  adStatus(s) {
    const today = dayKey(this.now()), month = today.slice(0, 7), ad = s.adRewards;
    const count = ad.date === today ? ad.count : 0;
    const itemCount = ad.date === today ? ad.itemCount : 0;
    const repairCount = ad.repairMonth === month ? ad.repairCount : 0;
    return { count, left: Math.max(0, AD_DAILY_CAP - count),
      itemLeft: Math.max(0, AD_ITEM_DAILY_CAP - itemCount),
      repairLeft: Math.max(0, AD_REPAIR_MONTHLY_CAP - repairCount) };
  }
  canAdReward(kind) {
    const st = this.adStatus(this.read());
    if (st.left <= 0) return false;
    if (kind === 'item') return st.itemLeft > 0;
    if (kind === 'repair') return st.repairLeft > 0;
    return true;
  }
  // Recorded only after a rewarded ad actually completed (isEnded).
  recordAdReward(kind) {
    const s = this.read(), today = dayKey(this.now()), month = today.slice(0, 7);
    if (s.adRewards.date !== today) { s.adRewards.date = today; s.adRewards.count = 0; s.adRewards.itemCount = 0; }
    if (s.adRewards.repairMonth !== month) { s.adRewards.repairMonth = month; s.adRewards.repairCount = 0; }
    if (s.adRewards.count >= AD_DAILY_CAP) return false;
    if (kind === 'item' && s.adRewards.itemCount >= AD_ITEM_DAILY_CAP) return false;
    if (kind === 'repair' && s.adRewards.repairCount >= AD_REPAIR_MONTHLY_CAP) return false;
    s.adRewards.count += 1;
    if (kind === 'item') s.adRewards.itemCount += 1;
    if (kind === 'repair') s.adRewards.repairCount += 1;
    return this.write(s);
  }
  grantPoints(amount) {
    const n = Math.max(0, Math.floor(Number(amount) || 0));
    if (!n) return false;
    const s = this.read(); s.points += n;
    return this.write(s) ? s.points : false;
  }
  grantItem(id) {
    if (!['hint', 'freeze', 'shield'].includes(id)) return false;
    const s = this.read(); s.inventory[id] = (s.inventory[id] || 0) + 1;
    return this.write(s);
  }
  apply(record) {
    if (!record || !record.id || !record.result || !record.status || record.status.endReason === 'quit') return null;
    // Ad-earned continuations (levels continue / timed revive) earn normal
    // points, XP, stars and achievements; only the cloud board excludes
    // them. Any other assisted flag still earns nothing.
    if (record.status.assisted && !(record.status.continued || record.status.revived)) return null;
    const s = this.read(); if (s.processed.includes(record.id)) return s;
    const result = record.result, mode = record.mode;
    // Anti-farm: practice rounds and zero-find rounds earn no points/XP/task
    // or achievement progress. Daily streak still counts for practice so
    // showing up is not punished.
    const practice = record.status.practice === true;
    const zeroFind = !(Number(result.found) > 0);
    const earns = !practice && !zeroFind;
    // Daily practice: half points (flat 5) and daily/weekly task progress,
    // but no XP, achievements or round counters.
    const practiceEarns = practice && !zeroFind && mode === 'daily';
    s.processed.push(record.id); s.processed = s.processed.slice(-200);
    if (earns) {
      s.rounds += 1; s.bestCombo = Math.max(s.bestCombo, Number(result.maxCombo) || 0);
      s.bestScore = Math.max(s.bestScore, Number(result.score) || 0);
    s.bestFound = Math.max(s.bestFound || 0, Number(result.found) || 0);
      if (mode === 'levels' && record.status.completed) {s.levelRounds += 1;s.levelsCompleted+=1;}
      if(mode==='levels')s.levelUnlocked=Math.max(s.levelUnlocked,Math.max(0,Math.min(45,Number(result.levelReached)||0)));
      if(Array.isArray(result.levelStars))result.levelStars.slice(0,45).forEach((v,i)=>{s.levelBestStars[i]=Math.max(s.levelBestStars[i]||0,Math.max(0,Math.min(3,Number(v)||0)));});s.totalStars=s.levelBestStars.reduce((n,v)=>n+v,0);
    }
    if (mode === 'daily') {
      if (earns) s.dailyRounds += 1;
      this.touchStreak(s, record.date || dayKey(this.now()));
    }
    if (practiceEarns) {
      s.points += roundPoints(record);
      s.daily.plays += 1;
      s.daily.combo = Math.max(s.daily.combo, Number(result.maxCombo) || 0);
      s.weekly.plays += 1;
      s.weekly.combo = Math.max(s.weekly.combo, Number(result.maxCombo) || 0);
      s.weekly.daily += 1;
      const taskProgress = { play3: s.daily.plays, combo20: s.daily.combo, levels2: s.daily.levels };
      TASKS.forEach(task => {
        if (taskProgress[task.id] >= task.target && !s.daily.claimed.includes(task.id)) {
          s.daily.claimed.push(task.id); s.points += task.reward; this.addXp(s, 10);
        }
      });
      this.grantWeekly(s);
    }
    if (earns) {
      if (mode === 'shape') s.modePlays.chaos = (s.modePlays.chaos || 0) + 1; // legacy records count as chaos
      else if (['speed','memory','chaos','endless'].includes(mode)) s.modePlays[mode] = (s.modePlays[mode] || 0) + 1;
      const daily = s.daily; daily.plays += 1; daily.combo = Math.max(daily.combo, Number(result.maxCombo) || 0);
      s.weekly.plays+=1;s.weekly.combo=Math.max(s.weekly.combo,Number(result.maxCombo)||0);if(mode==='daily')s.weekly.daily+=1;
      if (mode === 'levels' && record.status.completed) daily.levels += 1;
      const baseXp = 10 + Math.min(20, Math.floor((Number(result.found) || 0) / 3));
      this.addXp(s, baseXp); s.points += roundPoints(record);
      const taskProgress = { play3: daily.plays, combo20: daily.combo, levels2: daily.levels };
      TASKS.forEach(task => {
        if (taskProgress[task.id] >= task.target && !daily.claimed.includes(task.id)) {
          daily.claimed.push(task.id); s.points += task.reward; this.addXp(s, 10);
        }
      });
      this.grantWeekly(s);
      ACHIEVEMENTS.forEach(item => {
        if (!s.unlocked.includes(item.id) && progressValue(s, item) >= item.target) {
          s.unlocked.push(item.id); s.points += item.reward; this.addXp(s, 20);
        }
      });
    }
    this.write(s); return s;
  }
  checkIn() {
    const s=this.read(),today=dayKey(this.now());if(s.checkin.lastDate===today)return {ok:false,reason:'今日已签到',state:this.snapshot()};
    this.touchStreak(s,today);s.checkin.lastDate=today;
    const base=20;s.points+=base;this.addXp(s,10);const milestones=[{days:3,reward:30},{days:7,reward:80},{days:14,reward:150},{days:30,reward:300}];let bonus=0;
    milestones.forEach(m=>{if(s.streak>=m.days&&!s.checkin.milestones.includes(m.days)){s.checkin.milestones.push(m.days);s.points+=m.reward;this.addXp(s,20);bonus+=m.reward;}});
    if(!this.write(s))return {ok:false,reason:'保存失败，请重试'};return {ok:true,reward:base,bonus,state:this.snapshot()};
  }
  claimWeekly(id) {
    const task=WEEKLY_TASKS.find(t=>t.id===id);if(!task)return {ok:false,reason:'任务不存在'};const s=this.read();if(s.weekly.claimed.includes(id))return {ok:false,reason:'奖励已领取'};
    const value=s.weekly[task.field]||0;if(value<task.target)return {ok:false,reason:'任务尚未完成'};s.weekly.claimed.push(id);s.points+=task.reward;this.addXp(s,20);if(!this.write(s))return {ok:false,reason:'保存失败，请重试'};return {ok:true,state:this.snapshot()};
  }
  purchase(id) {
    const item=SHOP[id];if(!item)return {ok:false,reason:'商品不存在'};const s=this.read();
    if(item.kind==='theme'&&s.themes.includes(id))return {ok:false,reason:'已拥有该主题'};
    if(item.kind==='cosmetic'&&s.cosmetics.includes(id))return {ok:false,reason:'已拥有该展示'};
    if(s.points<item.price)return {ok:false,reason:'积分不足'};
    s.points-=item.price;
    if(item.kind==='item')s.inventory[id]=(s.inventory[id]||0)+1;
    else if(item.kind==='theme')s.themes.push(id);
    else {s.cosmetics.push(id);if(item.slot==='frame')s.equippedFrame=id;else s.equippedEffect=id;}
    if(!this.write(s))return {ok:false,reason:'保存失败，请重试'};return {ok:true,state:s};
  }
  equipCosmetic(id){const s=this.read();const item=SHOP[id];if(!item||item.kind!=='cosmetic'||!s.cosmetics.includes(id))return false;
    if(item.slot==='frame')s.equippedFrame=s.equippedFrame===id?'':id;else s.equippedEffect=s.equippedEffect===id?'':id;
    return this.write(s);}
  equipTheme(id){const s=this.read();if(!s.themes.includes(id))return false;s.theme=id;return this.write(s);}
  equipTitle(id){const s=this.read();if(id && !TITLE_REWARDS.some(t=>t.id===id && s.unlocked.includes(t.achievementId)))return false;s.equippedTitle=id||'';return this.write(s);}
  consumeItem(id){if(!['hint','freeze','shield'].includes(id))return false;const s=this.read();if((s.inventory[id]||0)<1)return false;s.inventory[id]--;s.itemsUsed++;return this.write(s);}
  refundItem(id){const s=this.read();if(!['hint','freeze','shield'].includes(id))return false;s.inventory[id]=(s.inventory[id]||0)+1;s.itemsUsed=Math.max(0,s.itemsUsed-1);return this.write(s);}
  snapshot() {
    const s = this.read();
    const values = { play3: s.daily.plays, combo20: s.daily.combo, levels2: s.daily.levels };
    const today=dayKey(this.now());
    return { ...s, streak:s.streak, bestStreak:s.bestStreak, lastStreakDate:s.lastStreakDate,
      canRepairStreak:this.canRepairStreak(s,today), adRewards:this.adStatus(s),
      cosmetics:s.cosmetics.slice(), equippedFrame:s.equippedFrame, equippedEffect:s.equippedEffect,
      checkin:{...s.checkin,streak:s.streak,bestStreak:s.bestStreak,checked:s.checkin.lastDate===today}, weekly:{...s.weekly,tasks:WEEKLY_TASKS.map(t=>({...t,value:Math.min(t.target,s.weekly[t.field]||0),complete:(s.weekly[t.field]||0)>=t.target,claimed:s.weekly.claimed.includes(t.id)}))}, dailyStreak:s.dailyStreak, bestDailyStreak:s.bestDailyStreak, modePlays:{...s.modePlays}, shop:SHOP, xpNeeded: xpForLevel(s.level), tasks: TASKS.map(t => ({ ...t, value: Math.min(t.target, values[t.id]), complete: s.daily.claimed.includes(t.id) })),
      achievements: ACHIEVEMENTS.map(a => ({ ...a, rarity: ACHIEVEMENT_RARITY[a.id] || 'common', value: Math.min(a.target, progressValue(s, a)), unlocked: s.unlocked.includes(a.id) })),
      titles: TITLE_REWARDS.map(t => ({ ...t, unlocked: s.unlocked.includes(t.achievementId), rarity: ACHIEVEMENT_RARITY[t.achievementId] || 'common' })), equippedTitle: s.equippedTitle, currentTitle: TITLE_REWARDS.find(t => t.id === s.equippedTitle && s.unlocked.includes(t.achievementId)) || null }; 
  }
  static get KEY() { return KEY; }
  static get BACKUP_KEY() { return BACKUP_KEY; }
  static get SHOP(){return SHOP;}
  static get TASKS() { return TASKS; }
  static get WEEKLY_TASKS() { return WEEKLY_TASKS; }
  static get ACHIEVEMENTS() { return ACHIEVEMENTS; }
  static get TITLE_REWARDS() { return TITLE_REWARDS; }
  static get RARITY() { return RARITY; }
  static get AD_CAPS() { return { daily: AD_DAILY_CAP, item: AD_ITEM_DAILY_CAP, repair: AD_REPAIR_MONTHLY_CAP }; }
}
Progression.roundPoints = roundPoints;
module.exports = Progression;
