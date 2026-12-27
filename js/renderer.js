'use strict';

const BoardLayout = require('./board-layout');
const ShapeRenderer = require('./shape-renderer');
const { VERSION } = require('./version');
const RARITY_META = {common:{label:'普通',color:'#7D8798',bg:'#EEF1F5'},rare:{label:'稀有',color:'#2686C7',bg:'#E6F3FC'},epic:{label:'史诗',color:'#8656C7',bg:'#F1EAFE'},legendary:{label:'传说',color:'#C17B25',bg:'#FFF2D9'}};
function ProgressionRarity(key){return RARITY_META[key]||RARITY_META.common;}

class Renderer {
  constructor(canvas, info, createCanvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.createCanvas = createCanvas || null;
    this._bgCache = null; this._snapCache = null; this._histCache = null;
    this.resize(info);
  }
  // Per-frame dedupe + short TTL: snapshot()/history() re-read storage and
  // rebuild 36 achievements; at 60fps that is pure waste. Touch invalidates.
  snap(a) {
    const now = Date.now();
    if (this._snapCache && now - this._snapCache.at < 250) return this._snapCache.value;
    const value = a.board.storage.progression.snapshot();
    this._snapCache = { at: now, value }; return value;
  }
  histLen(a) {
    const now = Date.now();
    if (this._histCache && now - this._histCache.at < 250) return this._histCache.value;
    let value = 0; try { value = (a.board.storage.history() || []).length; } catch (_) {}
    this._histCache = { at: now, value }; return value;
  }

  resize(info) {
    const safe = info.safeArea || {
      left: 0, right: info.windowWidth, top: 0, bottom: info.windowHeight
    };
    this.dpr = info.pixelRatio || 1;
    this.canvas.width = Math.round(info.windowWidth * this.dpr);
    this.canvas.height = Math.round(info.windowHeight * this.dpr);
    const top = Math.max(safe.top, info.statusBarHeight || 0) + 12;
    const availableH = Math.max(1, safe.bottom - top - 8);
    this.scale = Math.max(.1, Math.min(
      (safe.right - safe.left) / 375, availableH / 740
    ));
    this.x = safe.left + (safe.right - safe.left - 375 * this.scale) / 2;
    this.y = top;
    this.buttons = []; this._bgCache = null;
    // Capsule (menu button) avoidance: keep the version pill left of it.
    let menu = info.menuButton || null;
    if (!menu) { try { const g = typeof wx !== 'undefined' ? wx : null; if (g && g.getMenuButtonBoundingClientRect) menu = g.getMenuButtonBoundingClientRect(); } catch (_) {} }
    this.menuButton = menu && Number.isFinite(menu.left) ? menu : null;
    this.versionPillX = 314;
    if (this.menuButton) {
      const capsuleDesignX = (this.menuButton.left - this.x) / this.scale;
      this.versionPillX = Math.max(196, Math.min(314, capsuleDesignX - 49));
    }
  }

  rounded(x, y, w, h, r, color, stroke) {
    const c = this.ctx;
    const radius = Math.min(r, w / 2, h / 2);
    if (!c.beginPath || !c.arcTo) {
      if (color) { c.fillStyle = color; c.fillRect(x, y, w, h); }
      return;
    }
    c.beginPath();
    c.moveTo(x + radius, y);
    c.arcTo(x + w, y, x + w, y + h, radius);
    c.arcTo(x + w, y + h, x, y + h, radius);
    c.arcTo(x, y + h, x, y, radius);
    c.arcTo(x, y, x + w, y, radius);
    c.closePath();
    if (color) { c.fillStyle = color; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = 1; c.stroke(); }
  }

  text(value, x, y, size = 16, color = '#202B28', max = 335, weight = 400, align = 'left') {
    const c = this.ctx;
    c.font = `${weight} ${size}px sans-serif`;
    c.fillStyle = color;
    c.textAlign = align;
    let str = String(value);
    while (str.length && c.measureText(str).width > max) str = str.slice(0, -1);
    if (str !== String(value)) str = str.slice(0, -1) + '…';
    c.fillText(str, x, y);
    c.textAlign = 'left';
  }

  gradient(x, y, w, h, from, to, vertical = false) {
    const c = this.ctx;
    if (!c.createLinearGradient) { this.box(x, y, w, h, from); return; }
    const g = vertical ? c.createLinearGradient(x, y, x, y + h) : c.createLinearGradient(x, y, x + w, y);
    g.addColorStop(0, from); g.addColorStop(1, to);
    c.fillStyle = g; c.fillRect(x, y, w, h);
  }

  roundedGradient(x, y, w, h, r, from, to, vertical = false) {
    const c = this.ctx;
    if (!c.save || !c.clip || !c.arcTo) { this.rounded(x, y, w, h, r, from); return; }
    c.save(); c.beginPath(); c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); c.clip();
    this.gradient(x, y, w, h, from, to, vertical); c.restore();
  }

  pill(label, x, y, w, bg = '#E9E8FF', fg = '#5547C8') {
    this.rounded(x, y, w, 25, 11, bg);
    this.text(label, x + w / 2, y + 17, 11, fg, w - 12, 700, 'center');
  }

  button(label, x, y, w, h, action, enabled = true, secondary = false) {
    const fg = !enabled ? '#A6AEC4' : secondary ? '#5147A8' : '#FFFFFF';
    if (!enabled) this.rounded(x, y, w, h, 15, '#E8EAF3');
    else if (secondary) {
      this.rounded(x, y, w, h, 15, '#F4F2FF', '#DCD9FA');
      this.roundedGradient(x + 1, y + 1, w - 2, h - 2, 14, '#FFFFFF', '#F0EEFF', true);
    } else {
      this.rounded(x, y + 2, w, h, 15, '#5142B7');
      this.roundedGradient(x, y, w, h - 2, 15, '#7867F2', '#4B8CEB');
    }
    const fontSize = w < 80 ? 11 : w < 110 ? 12 : 14;
    this.text(label, x + w / 2, y + h / 2 + 5, fontSize, fg, w - 10, 700, 'center');
    if (enabled) {
      const hitH = Math.max(40, h);
      this.buttons.push({ x, y: y - (hitH - h) / 2, w, h: hitH, action });
    }
  }

  card(x, y, w, h, fill = '#FFFFFF') {
    this.rounded(x, y + 2, w, h, 20, '#DCE0F2');
    this.rounded(x, y, w, h, 20, fill, '#E2E5F4');
  }

  background() {
    const c = this.ctx;
    if (this._bgCache && c.drawImage) { c.drawImage(this._bgCache, 0, 0); return; }
    if (this.createCanvas && c.drawImage) {
      try {
        const off = this.createCanvas(); off.width = this.canvas.width; off.height = this.canvas.height;
        const oc = off.getContext('2d'); const main = this.ctx; this.ctx = oc;
        this.paintBackground(); this.ctx = main; this._bgCache = off;
        c.drawImage(off, 0, 0); return;
      } catch (_) { this.ctx = c; }
    }
    this.paintBackground();
  }
  paintBackground() {
    const c = this.ctx;
    this.gradient(0, 0, this.canvas.width, this.canvas.height, '#F4F1FF', '#EAF7FF', true);
    if (c.createRadialGradient) {
      const glow = (x, y, r, a, b) => {
        const g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, a); g.addColorStop(1, b);
        c.fillStyle = g; c.fillRect(x-r, y-r, r*2, r*2);
      };
      glow(this.canvas.width * .88, this.canvas.height * .12, this.canvas.width * .46, 'rgba(125,105,245,0.16)', 'rgba(125,105,245,0)');
      glow(this.canvas.width * .05, this.canvas.height * .68, this.canvas.width * .38, 'rgba(54,190,220,0.12)', 'rgba(54,190,220,0)');
    }
  }

  box(x, y, w, h, color) {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(x, y, w, h);
  }

  header(subtitle) {
    this.rounded(20, 7, 38, 38, 11, '#5144C8');
    this.roundedGradient(20, 7, 38, 38, 11, '#8A69F4', '#36BDE2');
    this.text('异', 39, 33, 20, '#FFFFFF', 28, 700, 'center');
    this.text('色块寻异', 68, 23, 17, '#25234F', 190, 700);
    this.text(subtitle || 'COLOR FINDER', 68, 40, 9, '#77799D', 190, 700);
    const vx = this.versionPillX === undefined ? 314 : this.versionPillX;
    this.rounded(vx, 12, 41, 25, 11, '#FFFFFF', '#E3E2F8');
    this.text(VERSION, vx + 20.5, 29, 11, '#6659C9', 37, 700, 'center');
  }

  draw(a) {
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    this.background();
    c.setTransform(this.dpr * this.scale, 0, 0, this.dpr * this.scale,
      this.x * this.dpr, this.y * this.dpr);
    this.buttons = [];
    this.header(a.screen === 'game' ? 'CHALLENGE IN PROGRESS' :
      a.screen === 'board' ? 'YOUR RECORDS' :
      a.screen === 'achievementGallery' ? 'ACHIEVEMENT COLLECTION' : a.screen === 'titleGallery' ? 'TITLE COLLECTION' : a.screen === 'retention' ? 'DAILY & WEEKLY GOALS' : 'A LITTLE TEST OF VISION');

    if (a.screen === 'menu') this.drawMenu(a);
    if (a.screen === 'game') this.drawGame(a);
    if (a.screen === 'modes') this.drawModes(a);
    if (a.screen === 'result') this.drawResult(a);
    if (a.screen === 'board') this.drawBoard(a);
    if (a.screen === 'records') this.drawRecords(a);
    if (a.screen === 'recordDetail') this.drawRecordDetail(a);
    if (a.screen === 'progression') this.drawProgression(a);
    if (a.screen === 'shop') this.drawShop(a);
    if (a.screen === 'achievementGallery') this.drawAchievementGallery(a);
    if (a.screen === 'titleGallery') this.drawTitleGallery(a);
    if (a.screen === 'retention') this.drawRetention(a);
  }

  drawMenu(a) {
    const history = { length: this.histLen(a) };
    const isNew = history.length === 0;
    if (a.challenge && a.message) {
      this.text(a.message, 20, 74, 12, '#C14E91', 215, 700);
      this.pill(a.challenge.expired ? '玩今天的同题' : '一键挑战', 243, 56, 112, '#C14E91', '#FFFFFF');
    }
    this.text('发现不同，点亮观察力', 20, 106, 27, '#292653', 335, 700);
    this.text('在一堆色块里，找出不一样的那一块', 20, 128, 12, '#777B9D', 335);
    // New-player guide (disappears after the first finished round).
    this.rounded(20, 140, 335, 26, 11, isNew ? '#FFF0F6' : '#F0EEFF', isNew ? '#F6C9DD' : '#E0DCFA');
    this.text(isNew ? '新手引导：找出颜色不一样的那一块，点它' : '连击越高倍率越高，好友挑战在下方发起',
      187.5, 157, 11, isNew ? '#C14E91' : '#6254D9', 320, 600, 'center');
    // Daily hero card.
    this.rounded(20, 176, 335, 78, 20, '#5144C8');
    this.roundedGradient(20, 176, 335, 78, 20, '#6C55DE', '#238FCB');
    this.pill('DAILY COLOR QUEST', 36, 186, 126, 'rgba(255,255,255,0.2)', '#FFFFFF');
    const snapMenu = this.snap(a) || {};
    const streak = snapMenu.streak || snapMenu.dailyStreak || 0;
    const checkedIn = !!(snapMenu.checkin && snapMenu.checkin.checked);
    this.text(streak ? `连续 ${streak} 天 · ${checkedIn ? '今日已签到' : '今日未签到'}` : '每日同题 · 45 秒', 36, 232, 15, '#FFFFFF', 215, 700);
    this.text(checkedIn ? '每天同一道题，和好友比眼力' : '点击自动签到并开局，和好友比眼力', 36, 248, 11, '#E7E8FF', 230);
    if (!checkedIn && this.ctx.beginPath && this.ctx.arc) {
      const c = this.ctx; c.beginPath(); c.arc(340, 190, 7, 0, Math.PI * 2);
      c.fillStyle = '#F24E8C'; c.fill(); c.beginPath(); c.arc(340, 190, 7, 0, Math.PI * 2);
      c.strokeStyle = '#FFFFFF'; c.lineWidth = 2; c.stroke();
    }
    const previews = [
      ['circle', '#FFB45E'], ['triangle', '#FFB45E'], ['hexagon', '#48E4D4'],
      ['diamond', '#48E4D4'], ['star', '#FFB45E'], ['roundedSquare', '#48E4D4']
    ];
    previews.forEach(([shape, color], i) => {
      ShapeRenderer.draw(this.ctx, shape, 278 + (i % 3) * 22, 204 + Math.floor(i / 3) * 27, 18, color, 'rgba(255,255,255,0.75)');
    });
    // Primary CTA (pink-orange, the only one on screen). Pushed first so the
    // first tappable button always starts classic mode.
    this.rounded(20, 266, 335, 54, 20, 'rgba(242,78,140,0.35)');
    this.roundedGradient(20, 262, 335, 54, 20, '#F24E8C', '#FF9A3D');
    this.text('▶ 开始游戏', 187.5, 290, 20, '#FFFFFF', 300, 700, 'center');
    this.text('经典挑战 · 30 秒限时', 187.5, 307, 11, 'rgba(255,255,255,0.9)', 300, 500, 'center');
    this.buttons.push({ x: 20, y: 262, w: 335, h: 54, action: () => a.start('classic') });
    this.buttons.push({ x: 20, y: 176, w: 335, h: 78, action: () => a.start('daily') });
    if (a.challenge) this.buttons.push({ x: 243, y: 49, w: 112, h: 40, action: () => a.startChallenge() });
    this.text('选择挑战模式', 20, 342, 15, '#302D5B', 200, 700);
    // Classic lives only on the main CTA and daily only on its hero card;
    // the card row carries the differentiated entries (batch 3).
    const modes = [
      { title: '闯关挑战', desc: '45 个关卡 · 三章成长挑战', tag: 'LEVELS', color: '#FFE8D9', accent: '#F08A55', mode: 'levels', icon: '45' },
      { title: '无尽挑战', desc: '无时限 · 3 条命 · 难度持续爬升', tag: 'ENDLESS', color: '#E7E2FF', accent: '#725CEB', mode: 'endless', icon: '∞' },
      { title: '特殊玩法', desc: '极速 · 记忆 · 规则突变', tag: 'SPECIAL', color: '#DDF5FA', accent: '#26AFC8', mode: 'special', icon: '变' }
    ];
    modes.forEach((m, i) => {
      const y = 352 + i * 57;
      this.card(20, y, 335, 50);
      this.rounded(32, y + 8, 34, 34, 11, m.color);
      this.text(m.icon, 49, y + 31, 14, m.accent, 32, 700, 'center');
      this.text(m.title, 80, y + 22, 14, '#292653', 170, 700);
      this.text(m.desc, 80, y + 39, 11, '#777B9D', 210);
      this.pill(m.tag, 279, y + 12, 62, m.color, m.accent);
      this.buttons.push({ x: 20, y, w: 335, h: 50, action: () => m.mode === 'special' ? a.openModes() : a.start(m.mode) });
    });
    // Friend challenge first-level entry (official friend-interaction incentive).
    this.rounded(18, 522, 339, 56, 20, 'rgba(54,190,220,0.35)');
    this.rounded(20, 524, 335, 52, 20, '#FFFFFF', '#BFE9F5');
    this.rounded(34, 534, 32, 32, 11, '#FCE4F2');
    this.text('战', 50, 556, 15, '#C14E91', 28, 700, 'center');
    this.text('好友挑战', 80, 546, 14, '#292653', 170, 700);
    this.text('发起挑战，和好友比谁找得更多', 80, 564, 11, '#777B9D', 220);
    this.pill('发起', 293, 537, 48, '#C14E91', '#FFFFFF');
    this.buttons.push({ x: 20, y: 524, w: 335, h: 52, action: () => (a.shareFriendChallenge || a.share) && (a.shareFriendChallenge || a.share)() });
    this.button('排行榜', 20, 588, 162, 46, () => a.openBoard(), !a.busy, true);
    this.button('成长中心', 193, 588, 162, 46, () => a.openProgression('menu'), !a.busy, true);
    this.text(a.board.enabled ? '云端排行榜已配置' : '离线模式 · 成绩仅保存在当前设备',
      187.5, 656, 11, '#6B6E8F', 335, 400, 'center');
    this.text('玩法与隐私说明', 100, 686, 11, '#6B6E8F', 160, 500, 'center');
    this.buttons.push({ x: 20, y: 664, w: 160, h: 40, action: () => a.help() });
    this.text(a.a11yAssist ? '色觉辅助：开' : '色觉辅助：关', 275, 686, 11, a.a11yAssist ? '#C14E91' : '#6B6E8F', 160, 600, 'center');
    this.buttons.push({ x: 195, y: 664, w: 160, h: 40, action: () => a.toggleA11y && a.toggleA11y() });
  }

  drawModes(a) {
    const p=this.snap(a);
    this.text('特殊玩法',20,103,25,'#292653',335,700);
    this.text('三种规则，三种观察方式；成绩保存在本机。',20,127,11,'#6B6E8F',335);
    const modes=[
      {mode:'speed',title:'极速挑战',desc:'15 秒倒计时 · 连续刷新棋盘',color:'#FFE8D9',accent:'#E87945',tag:'15 SEC'},
      {mode:'memory',title:'记忆挑战',desc:'记住发光的位置，凭记忆点出',color:'#E5E2FF',accent:'#715CEB',tag:'MEMORY'},
      {mode:'chaos',title:'规则突变',desc:'颜色、形状、大小轮换（形状寻异已并入）',color:'#DDF5FA',accent:'#269DB6',tag:'CHAOS'}
    ];
    modes.forEach((m,i)=>{
      const y=151+i*91;
      this.card(20,y,335,80);
      this.rounded(34,y+14,48,48,14,m.color);
      this.text(['闪','忆','变'][i],58,y+45,20,m.accent,40,700,'center');
      this.text(m.title,96,y+27,15,'#292653',160,700);
      this.text(m.desc,96,y+46, 11,'#777B9D',220);
      const best=a.board.storage.best?a.board.storage.best(m.mode):0;
      this.text(`最佳 ${best} 分 · ${(p.modePlays&&p.modePlays[m.mode])||0}/5 局`,96,y+65, 11,'#6B6E8F',220);
      this.pill(m.tag,275,y+12,65,m.color,m.accent);
      this.buttons.push({x:20,y,w:335,h:80,action:()=>a.start(m.mode)});
    });
    this.card(20,528,335,72,'#F0EEFF');
    this.text('挑战目标',36,551,13,'#39365F',120,700);
    this.text('每种特殊玩法累计完成 5 局，可解锁专属成就与积分。',36,571, 11,'#777B9D',300);
    this.text(`连续 ${(p.streak||p.dailyStreak)||0} 天 · 历史最佳 ${(p.bestStreak||p.bestDailyStreak)||0} 天`,36,588, 11,'#6254D9',300,600);
    this.button('返回首页',20,620,335,42,()=>a.backModes(),true,true);
  }

  drawGame(a) {
    const e = a.engine;
    this.pill(e.mode === 'levels' ? `LEVEL CHALLENGE · CH ${Math.floor(e.levelIndex/15)+1}` : e.mode === 'daily' ? 'DAILY CHALLENGE' : e.mode === 'endless' ? 'ENDLESS CHALLENGE' : e.mode === 'speed' ? 'SPEED CHALLENGE' : e.mode === 'memory' ? 'MEMORY CHALLENGE' : e.mode === 'chaos' ? 'CHAOS CHALLENGE' : 'CLASSIC CHALLENGE',
      20, 68, 142);
    this.card(20, 105, 335, 83);
    let left = null;
    if (e.mode === 'endless') {
      this.text('剩余生命', 38, 132, 11, '#6B6E8F', 100);
      this.text(`${'♥'.repeat(Math.max(0, e.lives))}`, 38, 165, 25, '#E5484D', 130, 700);
      this.text(`已找到 ${e.found} 块`, 38, 183, 11, '#6B6E8F', 150);
      this.text('当前得分', 210, 132, 11, '#6B6E8F', 100);
      this.text(`${e.score}`, 210, 165, 25, '#6254D9', 100, 700);
    } else if (e.mode === 'levels') {
      this.text('当前关卡', 38, 132, 11, '#6B6E8F', 100);
      this.text(`${Math.min(45,e.levelIndex+1)} / 45`, 38, 165, 25, '#292653', 130, 700);
      this.text(`累计星星 ${e.totalStars} / 135`, 38, 183, 11, '#6B6E8F', 150);
      this.text('剩余机会', 210, 132, 11, '#6B6E8F', 100);
      this.text(`${e.lives}`, 210, 165, 25, '#E57B55', 100, 700);
    } else {
      left = Math.max(0, e.deadline - a.now()) / 1000;
      this.text('剩余时间', 38, 132, 11, '#6B6E8F', 100);
      const urgent = left < 5;
      this.text(`${left.toFixed(1)}s`, 38, 165, 25,
        urgent ? (Math.floor(a.now() / 250) % 2 ? '#E5484D' : '#FF8A8A') : left <= 8 ? '#E76E72' : '#292653', 130, 700);
      this.text('当前得分', 210, 132, 11, '#6B6E8F', 100);
      this.text(`${e.score}`, 210, 165, 25, '#6254D9', 100, 700);
      // A quiet progress rail adds urgency without changing the restrained palette.
      this.rounded(38, 176, 299, 4, 2, '#E4E5F3');
      this.rounded(38, 176, 299 * Math.max(0, Math.min(1, left / (e.mode === 'daily' ? 45 : e.mode === 'speed' ? 15 : 30))), 4, 2,
        urgent ? '#E5484D' : left <= 10 ? '#D58A72' : '#36BEDC');
    }
    const previewing=e.mode==='memory'&&e.phase==='preview';
    const instruction=previewing?'记住发光的位置':e.mode==='chaos'?(e.ruleType==='shape'?'找出形状不同的图案':e.ruleType==='size'?'找出大小不同的图案':e.roundType==='double'?'找出两块颜色不同的色块':'找出颜色不同的色块'):e.roundType==='double'?'找出两块颜色不同的色块':'找出颜色不同的色块';
    this.text(instruction, 187.5, 222, 17, '#302D5B', 335, 700, 'center');
    const isNewPlayer = this.histLen(a) === 0;
    const levelHint=e.mode==='levels'
      ? (e.chapterIntro&&e.levelRoundCount===0?`第 ${e.chapterIntro} 章开始 · 难度重新爬升，3 星需 0 失误且 ${Math.round((e.levelTimeLimitMs||0)/1000)} 秒内完成`
        : `3 星：0 失误且 ${Math.round((e.levelTimeLimitMs||0)/1000)} 秒内完成本关（软计时，超时仍可过关）`)
      : '';
    this.text(levelHint||(previewing?'高亮消失后棋盘恢复均匀，凭记忆点出刚才的位置':isNewPlayer && e.found === 0 ? '找出颜色不一样的那一块，点它' : e.mode==='chaos'?(e.ruleType==='shape'?'颜色相同，比较图案轮廓':e.ruleType==='size'?'形状相同，比较图案大小':'本轮规则：颜色辨识'):e.roundType==='decoy'?'注意：有一块相近色干扰项，选差得最多的那块':'仔细观察，点击你认为不同的一格'), 187.5, 245, 11, '#6B6E8F', 335, 400, 'center');

    // The board is constrained to its own 278×278 viewport. Every grid size
    // (2×2 through 6×6) is fitted inside it, leaving a guaranteed gap above stats.
    const boardTop = 260;
    const boardSize = 278;
    const theme=a.board&&a.board.storage&&a.board.storage.progression?this.snap(a).theme:'mint';
    const frame=({sand:'#FFE3D1',sky:'#D8F4FF',peach:'#FFE0EC',grape:'#E9DEFF',ocean:'#D6F0FA',aurora:'#DDE8FF'})[theme]||'#E3DEFF';
    const cells=BoardLayout.calculate(e.size,e.layoutType||'classic',{x:20,y:boardTop,width:335,height:boardSize,gap:e.size>=6?6:8});
    const minX=Math.min(...cells.map(cell=>cell.x)),minY=Math.min(...cells.map(cell=>cell.y));
    const maxX=Math.max(...cells.map(cell=>cell.x+cell.w)),maxY=Math.max(...cells.map(cell=>cell.y+cell.h));
    if (e.combo >= 5) {
      // Pre-drawn glow: layered translucent strokes instead of shadowBlur.
      this.rounded(minX-11,minY-11,maxX-minX+22,maxY-minY+22,23,null,'rgba(54,190,220,0.18)');
      this.rounded(minX-9,minY-9,maxX-minX+18,maxY-minY+18,21,null,'rgba(54,190,220,0.35)');
      this.rounded(minX-8,minY-8,maxX-minX+16,maxY-minY+16,20,null,'#36BEDC');
    }
    this.rounded(minX-7,minY-7,maxX-minX+14,maxY-minY+14,20,'#C9C5EA');
    this.rounded(minX-5,minY-9,maxX-minX+10,maxY-minY+14,17,frame,'#FFFFFF');
    const boardColors=previewing&&Array.isArray(e.previewColors)?e.previewColors:e.colors;
    boardColors.forEach((color, i) => {
      const rect=cells[i];
      const x=rect.x,y=rect.y,cell=rect.w;
      const feedback = a.feedback && a.feedback.index === i ? a.feedback : null;
      const age = feedback ? a.now() - feedback.at : Infinity;
      const active = feedback && age >= 0 && age < 420;
      const variant=(e.tileVariants&&e.tileVariants[i])||{shape:'roundedSquare',scale:1,rotation:0};
      const shape=ShapeRenderer.SHAPES.includes(variant.shape)?variant.shape:'roundedSquare';
      const pulse=active&&feedback.kind==='hit'?1+0.11*Math.sin((age/420)*Math.PI):1;
      const shake=active&&feedback.kind==='miss'?Math.sin(age/28)*3*(1-age/420):0;
      const drawScale=(variant.scale||1)*pulse;
      const cx=x+cell/2+shake;
      if(active&&feedback.kind==='hit')ShapeRenderer.draw(this.ctx,shape,cx,y+cell/2,cell,null,'rgba(54,190,220,0.9)',variant.rotation||0,drawScale+0.16*(age/420));
      ShapeRenderer.draw(this.ctx,shape,cx,y+cell/2,cell,'#6A68A0',null,variant.rotation||0,drawScale*.96);
      ShapeRenderer.draw(this.ctx,shape,cx,y+cell/2-1,cell,color,'rgba(255,255,255,0.38)',variant.rotation||0,drawScale);
      if(active&&feedback.kind==='miss')ShapeRenderer.draw(this.ctx,shape,cx,y+cell/2,cell,`rgba(229,72,77,${0.45*(1-age/420)})`,null,variant.rotation||0,drawScale);
      if(a.reveal&&a.reveal.targets.includes(i)){
        ShapeRenderer.draw(this.ctx,shape,x+cell/2,y+cell/2,cell,null,'#F24E8C',variant.rotation||0,1.14);
        ShapeRenderer.draw(this.ctx,shape,x+cell/2,y+cell/2,cell,null,'rgba(242,78,140,0.45)',variant.rotation||0,1.26);
      }
      if(e.effects&&e.effects.hint===i)ShapeRenderer.draw(this.ctx,shape,x+cell/2,y+cell/2,cell,null,'#F4C45E',variant.rotation||0,Math.min(1.15,drawScale+0.12));
      if(previewing&&e.targets&&e.targets.includes(i)){
        // True-memory preview: glow ring + corner dot mark the position to
        // remember; both vanish with the preview, leaving a uniform board.
        ShapeRenderer.draw(this.ctx,shape,cx,y+cell/2,cell,null,'rgba(244,196,94,0.45)',variant.rotation||0,drawScale+0.22);
        ShapeRenderer.draw(this.ctx,shape,cx,y+cell/2,cell,null,'#F4C45E',variant.rotation||0,drawScale+0.1);
        const c=this.ctx;if(c.beginPath&&c.arc){c.beginPath();c.arc(x+cell-7,y+7,4,0,Math.PI*2);c.fillStyle='#F4C45E';c.fill();}
      }
      if(a.a11yAssist&&e.mode!=='memory'&&e.targets&&e.targets.includes(i)){
        // Color-vision assist: white corner dot + ring on the odd tile.
        // Rounds played with assist are marked non-rankable in app.start.
        ShapeRenderer.draw(this.ctx,shape,cx,y+cell/2,cell,null,'rgba(255,255,255,0.95)',variant.rotation||0,drawScale+0.08);
        const c=this.ctx;if(c.beginPath&&c.arc){c.beginPath();c.arc(x+cell-7,y+7,4,0,Math.PI*2);c.fillStyle='#FFFFFF';c.fill();c.beginPath();c.arc(x+cell-7,y+7,2.2,0,Math.PI*2);c.fillStyle='#C14E91';c.fill();}
      }
      if(e.selectedTargets&&e.selectedTargets.includes(i))ShapeRenderer.draw(this.ctx,shape,x+cell/2,y+cell/2,cell,null,'#FFFFFF',variant.rotation||0,Math.min(1.18,drawScale+0.18));
      if(active&&this.ctx.globalAlpha!==undefined){ShapeRenderer.draw(this.ctx,shape,x+cell/2,y+cell/2,cell,null,feedback.kind==='hit'?'#FFFFFF':'#E76E72',variant.rotation||0,drawScale+0.1);}
      this.buttons.push({ x, y, w: cell, h: cell, board: true, cx: x + cell / 2, cy: y + cell / 2, action: () => a.choose(i) });
    });
    if (a.reveal) this.text('正确答案在这里', 187.5, 252, 13, '#C14E91', 335, 700, 'center');
    if (e.lastPenalty && a.now() - e.lastPenalty.at >= 0 && a.now() - e.lastPenalty.at < 600) {
      // Wrong-tap time penalty floater, rising and fading over ~600ms.
      const p = e.lastPenalty;
      const rect = cells[p.index];
      if (rect) {
        const age = a.now() - p.at;
        const alpha = Math.max(0, 1 - age / 600).toFixed(2);
        this.text(p.life ? '-1 命' : p.amountMs === 500 ? '-0.5s' : '-1s', rect.x + rect.w / 2,
          rect.y - 5 - age / 30, 15, `rgba(229,72,77,${alpha})`, 70, 700, 'center');
      }
    }
    if (a.feedback && a.now() - a.feedback.at < 420 && a.feedback.kind === 'hit') {
      const f = a.feedback;
      const rect=cells[f.index];
      const x=rect.x+rect.w/2;
      const y=rect.y;
      const age = Math.max(0, a.now() - f.at);
      this.text(`+${f.points}`, x, y - 5 - age / 35, 14, '#6254D9', 60, 700, 'center');
    }

    // Fixed footer begins below the board viewport; it can never cover a tile.
    this.card(20, 552, 335, 62);
    this.text('连续命中', 38, 576, 11, '#6B6E8F', 100);
    if (e.combo >= 5) this.rounded(34, 580, 86, 26, 11, 'rgba(54,190,220,0.16)', '#36BEDC');
    this.text(`${e.combo} 连击`, 38, 599, 17, e.combo >= 10 ? '#E58B45' : e.combo >= 5 ? '#238FCB' : '#6254D9', 120, 700);
    this.text(`倍率 ×${e.multiplier().toString().replace('.5','½')}`, 128, 599, 12, e.combo >= 5 ? '#E58B45' : '#6B6E8F', 80, 700);
    this.text('本轮最高', 230, 576, 11, '#6B6E8F', 100);
    this.text(`${e.maxCombo}`, 230, 599, 17, '#302D5B', 80, 700);
    const inv=a.board&&a.board.storage&&a.board.storage.progression?this.snap(a).inventory:{hint:0,freeze:0,shield:0};
    this.button(`提示 ${inv.hint||0}`,20,620,101,29,()=>a.useItem('hint'),!a.busy,true);
    this.button(`冻结 ${inv.freeze||0}`,137,620,101,29,()=>a.useItem('freeze'),!a.busy&&e.mode!=='levels'&&e.mode!=='endless',true);
    this.button(`保护 ${inv.shield||0}`,254,620,101,29,()=>a.useItem('shield'),!a.busy,true);
    const noItems = !(inv.hint || inv.freeze || inv.shield);
    const footerMsg = noItems && !(a.message || '').includes('签到')
      ? `道具库存为 0 · 成长中心商店兑换${a.canReward && a.canReward('item') ? '或看广告免费领' : ''}`
      : a.message;
    if (footerMsg) this.text(footerMsg, 187.5, 660, 11, '#77799D', 330, 400, 'center');
    this.button('结束本轮', 20, 678, 335, 35, () => a.end(), !a.busy, true);
  }

  drawResult(a) {
    const e = a.engine;
    this.pill(e.practice || e.assisted ? 'PRACTICE ROUND' : 'ROUND COMPLETE', 20, 72, 132);
    this.text(e.mode === 'levels' && e.levelIndex >= 45 ? '全部 45 关完成！' : '挑战结束', 20, 137, 28, '#292653', 335, 700);
    this.card(20, 163, 335, 154);
    const snapResult = this.snap(a) || {};
    if (snapResult.equippedFrame === 'frame_gold') this.rounded(20, 163, 335, 154, 20, null, '#F4C45E');
    if (snapResult.equippedEffect === 'fx_aurora') this.roundedGradient(20, 163, 335, 10, 5, '#36BEDC', '#F24E8C');
    if (snapResult.equippedEffect === 'fx_sparkle') {
      [[52, 196], [150, 182], [238, 200], [320, 300], [60, 300]].forEach(([x, y]) =>
        this.text('★', x, y, 13, '#F4C45E', 20, 700, 'center'));
    }
    const grade = require('./share').eyeGrade(e.mode, e.found);
    this.rounded(282, 178, 56, 56, 16, grade.grade === 'S' ? '#FFF2D9' : '#F0EEFF', grade.grade === 'S' ? '#F4C45E' : '#DCD9FA');
    this.text(grade.grade, 310, 212, 26, grade.grade === 'S' ? '#C17B25' : '#6254D9', 48, 700, 'center');
    this.text(grade.label, 310, 228, 11, '#6B6E8F', 54, 600, 'center');
    if (a.newRecord) {
      this.rounded(196, 116, 159, 28, 11, 'rgba(244,196,94,0.25)', '#F4C45E');
      this.text('★ 新纪录', 275.5, 135, 13, '#C17B25', 145, 700, 'center');
    }
    this.text('本轮得分', 38, 194, 11, '#6B6E8F', 120);
    if (snapResult.currentTitle) this.text(`称号 · ${snapResult.currentTitle.name}`, 120, 194, 11, '#C14E91', 150, 700);
    this.text(`${e.score}`, 38, 253, 52, '#6254D9', 250, 700);
    this.text(`找到 ${e.found} 块`, 210, 225, 14, '#302D5B', 120, 600);
    if(e.mode==='levels')this.text(`累计星星 ${e.totalStars} / 135`,210,273,11,'#E58B45',130,600);
    this.text(`最高连击 ${e.maxCombo}`, 210, 251, 12, '#6B6E8F', 130);
    this.rounded(38, 274, 299, 1, 1, '#E4E5F3');
    this.text(e.mode==='levels'?`最近关卡 ${e.levelIndex?e.levelStars[e.levelIndex-1]:0} 星 · 累计 ${e.totalStars}/135 星`:e.practice?'每日练习局 · 今日正式成绩已记录，不计排行榜':e.itemAssisted?'道具辅助局 · 不计排行榜':e.assisted ? '看广告续命/续关 · 计本机最佳，不进云榜' : (a.newRecord ? `新纪录！超过此前最佳 ${a.bestBefore} 分` : `本机最佳 ${a.best()} 分`), 38, 299, 11, a.newRecord ? '#6254D9' : '#77799D', 300, a.newRecord ? 700 : 400);
    const canContinueAd = e.canContinue() && a.canReward && a.canReward('continue');
    const canReviveAd = e.canRevive && e.canRevive() && a.canReward && a.canReward('revive');
    const canEndlessAd = e.canEndlessRevive && e.canEndlessRevive() && a.canReward && a.canReward('revive');
    const canDoubleAd = !canContinueAd && !canReviveAd && !canEndlessAd && !a.doubled && a.roundPoints > 0
      && a.canReward && a.canReward('double');
    if (canContinueAd || canReviveAd || canEndlessAd) {
      this.card(20, 331, 335, 82, '#F8F4EC');
      this.text(canEndlessAd ? '无尽之旅还没结束？' : canReviveAd ? '差一点！再给你 10 秒？' : '再给自己一次机会？', 36, 359, 14, '#75583A', 250, 700);
      this.text(canEndlessAd
        ? '看完整激励视频 +1 命继续 · 计本机最佳与积分'
        : canReviveAd
        ? '看完整激励视频 +10 秒 · 计本机最佳与积分，不进云榜'
        : '看完整激励视频恢复 1 次机会 · 积分星星照常计，不进云榜', 36, 382, 11, '#9B8060', 305);
      this.button(canEndlessAd ? '看广告 +1 命' : canReviveAd ? '看广告 +10 秒' : '看广告续关', 205, 388, 134, 40,
        () => (canEndlessAd ? a.endlessRevive() : canReviveAd ? a.revive() : a.continue()), !a.busy);
    } else {
      // No ad offer: fill the gap with a round summary instead of blank.
      this.card(20, 331, 335, 82, '#F5F2FF');
      this.text('本局小结', 36, 357, 13, '#39365F', 120, 700);
      const modeLabel = ({classic:'经典挑战',levels:'闯关挑战',daily:'每日挑战',speed:'极速挑战',memory:'记忆挑战',chaos:'规则突变',endless:'无尽挑战',shape:'形状寻异（旧）'})[e.mode] || '挑战';
      this.text(`${modeLabel} · 找到 ${e.found} 块 · 最高连击 ${e.maxCombo} · 眼力 ${grade.grade} 级`, 36, 380, 11, '#6B6E8F', 305);
      this.text(e.mode==='levels' ? `累计星星 ${e.totalStars} / 135` : `本模式最佳 ${a.best()} 分${a.newRecord ? '（本局刷新）' : ''}`, 36, 400, 11, '#6254D9', 190, 600);
      if (canDoubleAd) this.button(`看广告积分翻倍 +${a.roundPoints}`, 196, 374, 143, 40,
        () => a.doublePoints(), !a.busy, true);
      else if (a.doubled) this.text('积分已翻倍', 332, 400, 11, '#C17B25', 110, 700, 'right');
    }
    const verdict=require('./share').challengeVerdict(a.challenge,e.mode,e.score,e.totalStars);
    if(verdict)this.text(verdict,187.5,425,13,'#C14E91',335,700,'center');
    this.button('再来一局', 20, 435, 215, 52, () => a.start(e.mode), !a.busy);
    this.button('返回首页', 250, 435, 105, 52, () => a.home(), !a.busy, true);
    const needPrivacy = a.board.enabled && !a.token && e.rankable() && a.privacyAgreed && !a.privacyAgreed();
    this.button(e.practice?'每日练习局 · 不计排行榜':e.itemAssisted?'道具辅助局 · 不参与共享榜单':needPrivacy?'授权隐私后可提交排行榜':a.board.enabled ? '确认昵称并提交个人最佳' : '本机记录 · 未开启云端榜单',
      20, 500, 335, 47, () => a.submit(), !a.busy && ((!!a.token && e.rankable()) || needPrivacy), true);
    this.button('排行榜', 20, 561, 100, 47,
      () => a.openBoard(e.mode), !a.busy, true);
    this.button(verdict?'回挑战好友':'分享挑战好友', 130, 561, 125, 47,
      () => a.share(), !a.busy, true);
    this.button('个人成绩', 265, 561, 90, 47,
      () => a.openRecords('result'), !a.busy, true);
    const earned = a.newAchievements || [];
    if (earned.length) {
      const first = earned[0], rarity = ProgressionRarity(first.rarity);
      this.rounded(20, 615, 335, 43, 11, rarity.bg, rarity.color);
      this.text(`成就解锁 · ${rarity.label}`, 34, 632, 11, rarity.color, 120, 700);
      this.text(`${first.title}  +${first.reward} 积分${earned.length > 1 ? `  · 另解锁 ${earned.length - 1} 项` : ''}`, 34, 649, 11, '#39365F', 305, 700);
    } else { this.text(a.message, 187.5, 642, 11, '#77799D', 330, 400, 'center'); }
    const streakNow = snapResult.streak || snapResult.dailyStreak || 0;
    this.text(streakNow
      ? `明日预告：新同题 45 秒 · 已连续 ${streakNow} 天，明天签到或打每日延续`
      : '明日预告：新同题 45 秒 · 点每日卡签到，开始你的连续天数',
      187.5, 686, 11, '#6254D9', 335, 600, 'center');
  }

  drawRecords(a) {
    const storage = a.board.storage;
    const mode = a.recordMode;
    const labels = [{ key: '', label: '全部' }, { key: 'classic', label: '经典' },
      { key: 'levels', label: '闯关' }, { key: 'daily', label: '每日' }, { key: 'special', label: '特殊' }];
    this.text('个人成绩', 20, 101, 25, '#292653', 335, 700);
    this.text('本机历史 · 最多保留最近 120 局', 20, 124, 11, '#6B6E8F', 335);
    labels.forEach((item, i) => {
      const x = 20 + i * 67;
      this.button(item.label, x, 146, 62, 36, () => a.changeRecordMode(item.key), true, mode !== item.key);
    });
    const modes = mode === 'special' ? ['speed','memory','chaos','endless'] : mode ? [mode] : ['classic', 'levels', 'daily'];
    const bests = modes.map(key => ({
      key,
      label: ({classic:'经典最佳',levels:'闯关最佳',daily:'每日最佳',speed:'极速最佳',memory:'记忆最佳',chaos:'突变最佳',endless:'无尽最佳'})[key] || '最佳',
      score: storage.best(key, key === 'daily' ? require('./engine').day() : ''),
      legacy: storage.legacyBest ? storage.legacyBest(key) : 0
    }));
    const cardY = 198;
    this.card(20, cardY, 335, 84);
    const colW = 315 / bests.length;
    bests.forEach((item, i) => {
      const x = 36 + i * colW;
      if (i) this.rounded(x - 10, cardY + 18, 1, 48, 1, '#E4E5F3');
      this.text(item.label, x, cardY + 31, 11, '#6B6E8F', colW - 10);
      this.text(`${item.score} 分`, x, cardY + 59, 19, '#6254D9', colW - 10, 700);
      if (item.legacy > 0) this.text(`历史最佳 ${item.legacy} 分`, x, cardY + 76, 11, '#9B9EBD', colW - 10);
    });
    this.text(`历史记录 · ${a.recordData.total} 局`, 20, 311, 15, '#302D5B', 220, 700);
    const rows = a.recordData.rows || [];
    if (!rows.length) {
      this.card(20, 329, 335, 250);
      this.text('还没有成绩记录', 187.5, 432, 17, '#6B6E8F', 260, 600, 'center');
      this.text('完成一局挑战后，成绩会保存在这里。', 187.5, 458, 11, '#6B6E8F', 290, 400, 'center');
    } else {
      rows.forEach((row, i) => {
        const y = 329 + i * 72;
        this.card(20, y, 335, 64);
        const isNew = row.schemaVersion === 2 && row.result;
        const score = isNew ? row.result.score : row.score;
        const found = isNew ? row.result.found : row.found;
        const assisted = isNew ? row.status.assisted : row.assisted;
        const label = ({classic:'经典挑战',levels:'闯关挑战',daily:'每日挑战',speed:'极速挑战',memory:'记忆挑战',chaos:'规则突变',endless:'无尽挑战',shape:'形状寻异（旧）'})[row.mode] || '挑战';
        const date = row.date || '日期未知';
        const stamp = Number(row.endedAt || row.time || 0);
        const time = stamp ? new Date(stamp).toLocaleString() : '';
        const duration = isNew ? row.duration : Math.max(0, stamp - Number(row.startedAt || stamp));
        this.text(`${label}  ·  ${date}`, 34, y + 23, 12, '#39365F', 220, 600);
        this.text(`${found || 0} 次发现  ·  ${(duration / 1000).toFixed(1)} 秒${assisted ? '  ·  辅助练习' : ''}`, 34, y + 46, 11, assisted ? '#A87950' : '#6B6E8F', 205);
        this.text(`${score} 分`, 267, y + 28, 15, '#6254D9', 70, 700, 'right');
        this.button('详情', 278, y + 34, 61, 25, () => a.openRecordDetail(row.id), true, true);
      });
    }
    this.text(`第 ${a.recordPage + 1} 页`, 20, 637, 11, '#6B6E8F', 100);
    this.button('上一页', 20, 650, 100, 38, () => a.pageRecords(-1), a.recordPage > 0, true);
    this.button('下一页', 137, 650, 100, 38, () => a.pageRecords(1), !!a.recordData.hasNext, true);
    this.button('返回', 255, 650, 100, 38, () => a.backRecords(), true, true);
  }

  drawRecordDetail(a) {
    const row = a.selectedRecord;
    if (!row) { this.button('返回历史', 20, 650, 335, 42, () => a.backRecordDetail()); return; }
    const modern = row.schemaVersion === 2 && row.result;
    const result = modern ? row.result : row;
    const status = modern ? row.status : row;
    const mode = ({classic:'经典挑战',levels:'闯关挑战',daily:'每日挑战',speed:'极速挑战',memory:'记忆挑战',chaos:'规则突变',endless:'无尽挑战',shape:'形状寻异（旧）'})[row.mode] || '挑战';
    const endReason = status.endReason || (status.failed ? 'failed' : 'legacy');
    const reasonLabel = ({ timeout: '时间结束', failed: '挑战失败', completed: '完成挑战', quit: '主动结束', legacy: '旧版记录' })[endReason] || '其他';
    const start = Number(row.startedAt) || 0;
    const end = Number(row.endedAt || row.time) || 0;
    const duration = modern ? row.duration : Math.max(0, end - start);
    this.text('成绩详情', 20, 101, 25, '#292653', 335, 700);
    this.pill(mode, 20, 121, 92);
    this.card(20, 165, 335, 170);
    this.text('本局得分', 38, 195, 11, '#6B6E8F', 120);
    this.text(`${result.score || 0}`, 38, 255, 48, '#6254D9', 250, 700);
    this.text(`${result.found || 0} 次发现`, 38, 286, 13, '#39365F', 120);
    this.text(`最高连击 ${result.maxCombo || 0}`, 190, 286, 12, '#6B6E8F', 140);
    const rows = [
      ['挑战日期', row.date || '未知'],
      ['开始时间', start ? new Date(start).toLocaleString() : '未知'],
      ['结束时间', end ? new Date(end).toLocaleString() : '未知'],
      ['本局用时', `${(duration / 1000).toFixed(1)} 秒`],
      ['失误次数', `${result.mistakes || 0}`],
      ['结束原因', reasonLabel],
      ['成绩资格', status.assisted ? '辅助练习 · 不计个人最佳' : status.rankable === false ? '不参与排行榜' : '有效成绩']
    ];
    rows.forEach((item, i) => {
      const y = 371 + i * 35;
      this.text(item[0], 24, y, 11, '#6B6E8F', 95);
      this.text(item[1], 128, y, 11, '#39365F', 220, 500);
    });
    this.button('删除这条成绩', 20, 630, 160, 45, () => a.deleteRecord(row.id), true, true);
    this.button('返回历史', 195, 630, 160, 45, () => a.backRecordDetail());
  }

  drawProgression(a) {
    const p = this.snap(a);
    this.text('成长中心', 20, 101, 25, '#292653', 335, 700);
    this.text('每一局都能积累经验与积分', 20, 124, 11, '#6B6E8F', 335);
    this.card(20, 146, 335, 112);
    this.rounded(36, 166, 62, 62, 20, '#F0EEFF');
    this.text(`Lv.${p.level}`, 67, 203, 17, '#6254D9', 55, 700, 'center');
    this.text(`等级 ${p.level}`, 115, 180, 15, '#302D5B', 180, 700);
    this.text(`${p.xp} / ${p.xpNeeded} EXP`, 115, 201, 11, '#6B6E8F', 180);
    this.rounded(115, 214, 214, 9, 5, '#E4E5F3');
    this.rounded(115, 214, 214 * Math.min(1, p.xp / p.xpNeeded), 9, 5, '#6254D9');
    this.text(`${p.points} 积分`, 329, 180, 13, '#E58B45', 75, 700, 'right');
    this.text(`累计完成 ${p.rounds} 局 · 最高连击 ${p.bestCombo}`, 36, 244, 11, '#6B6E8F', 295);
    if (p.equippedFrame === 'frame_gold') this.rounded(30, 239, 230, 24, 11, null, '#F4C45E');
    this.text(p.currentTitle ? `当前称号：${p.currentTitle.name}` : '称号尚未解锁 · 完成成就可获得专属身份', 36, 257, 11, '#6254D9', 295, 600);

    this.text('闯关章节',20,280,15,'#302D5B',180,700);
    for(let ch=0;ch<3;ch++){
      const x=20+ch*114,stars=(p.levelBestStars||[]).slice(ch*15,(ch+1)*15).reduce((n,v)=>n+v,0);
      this.rounded(x,290,105,34,11,'#FFFFFF','#E2E5F4');
      this.text(`第 ${ch+1} 章`,x+9,312,11,'#39365F',48,600);
      this.text(`${stars}/45 星`,x+96,312, 11,'#E58B45',55,600,'right');
    }
    this.text(`已推进至第 ${Math.min(45,(p.levelUnlocked||0)+1)} / 45 关`,20,337, 11,'#6B6E8F',335);
    this.text('每日任务',20,365,15,'#302D5B',180,700);
    this.button('签到 / 周任务',230,345,125,29,()=>a.openRetention(),true,true);
    p.tasks.forEach((task,i)=>{
      const y=376+i*52;
      this.card(20,y,335,46,'#FFFFFF');
      this.text(task.title,34,y+19,12,'#39365F',210,600);
      this.text(`${task.value}/${task.target}`,34,y+36, 11,'#6B6E8F',80);
      this.text(task.complete?'已领取':`+${task.reward}`,337,y+28,11,task.complete?'#6254D9':'#E58B45',65,700,'right');
    });
    this.text('成就',20,548,15,'#302D5B',180,700);
    const visible=p.achievements.slice(0,4);
    visible.forEach((item,i)=>{
      const col=i%2,row=Math.floor(i/2),x=20+col*171,y=558+row*45;
      this.rounded(x,y,164,39,10,item.unlocked?'#F0EEFF':'#F5F7F4');
      this.text(item.unlocked?'已解锁':`${item.value}/${item.target}`,x+8,y+14, 11,item.unlocked?'#6254D9':'#6B6E8F',55,600);
      this.text(item.title,x+8,y+30,11,'#39365F',145,600);
    });
    this.text(`已解锁 ${p.unlocked.length}/${p.achievements.length} 项成就 · 已使用道具 ${p.itemsUsed||0} 次`,20,655, 11,'#6B6E8F',335);
    const titleLabel = p.currentTitle ? `称号：${p.currentTitle.name}` : '尚未佩戴称号';
    this.text(titleLabel, 20, 671, 11, '#6254D9', 335, 600);
    this.button('成就图鉴', 20, 681, 66, 36, () => a.openAchievementGallery(), true, true);
    this.button('称号馆', 90, 681, 66, 36, () => a.openTitleGallery(), true, true);
    this.button('个人成绩', 160, 681, 66, 36, () => a.openRecords('progression'), true, true);
    this.button('道具商店', 230, 681, 66, 36, () => a.openShop('progression'), true, true);
    this.button('返回', 300, 681, 55, 36, () => a.backProgression(), true, true);
  }


  drawRetention(a) {
    const p=this.snap(a),c=p.checkin||{},w=p.weekly||{};
    const streak=p.streak||c.streak||0;
    this.text('每日签到 · 每周目标',20,101,24,'#292653',335,700);
    this.text('签到与每日挑战共用一个连续天数，任一完成即延续',20,125, 11,'#6B6E8F',335);
    this.card(20,145,335,140,'#F5F2FF');
    this.text('连续天数',36,172,13,'#6254D9',120,700);
    this.text(`${streak} 天`,36,220,31,'#302D5B',150,700);
    this.text(`历史最佳 ${p.bestStreak||c.bestStreak||0} 天`,180,173, 11,'#6B6E8F',150);
    this.text('每日签到 +20 积分 / +10 EXP',180,195, 11,'#6254D9',160);
    this.button(c.checked?'今日已签到':'立即签到',180,208,145,39,()=>a.checkIn(),!c.checked,true);
    if (p.canRepairStreak && a.canReward && a.canReward('repair')) {
      this.text(`昨天断签了，连续 ${streak} 天可补回`,36,262,11,'#C14E91',190,600);
      this.button('看广告补签',230,242,109,40,()=>a.repairStreak(),!a.busy,true);
    } else {
      this.text(c.checked?'今天已延续，明天见':'点首页每日卡也会自动签到',36,262,11,'#6B6E8F',260);
    }
    this.text('连续里程碑',20,312,15,'#302D5B',180,700);
    [{d:3,r:30},{d:7,r:80},{d:14,r:150},{d:30,r:300}].forEach((m,i)=>{
      const x=20+i*85,done=(c.milestones||[]).includes(m.d);
      this.rounded(x,322,79,50,10,done?'#F0EEFF':'#FFFFFF',done?'#E0DCFA':'#E4E5F2');
      this.text(`${m.d} 天`,x+39,342,12,done?'#6254D9':'#39365F',70,700,'center');
      this.text(done?'已领取':`+${m.r}`,x+39,360, 11,done?'#6254D9':'#E58B45',70,600,'center');
    });
    this.text('本周任务（完成自动发放）',20,398,15,'#302D5B',220,700);
    this.text(`周周期起始 ${w.key||''}`,355,398, 11,'#6B6E8F',160,400,'right');
    (w.tasks||[]).forEach((t,i)=>{
      const y=410+i*64;this.card(20,y,335,56);
      this.text(t.title,33,y+20,11,'#39365F',215,600);
      this.text(`${t.value}/${t.target} · 奖励 ${t.reward} 积分`,33,y+40, 11,'#6B6E8F',210);
      this.rounded(33,y+47,190,5,3,'#E8E7F2');this.rounded(33,y+47,190*(t.value/t.target),5,3,'#8171E8');
      this.text(t.claimed?'已自动发放':t.complete?'已自动发放':`+${t.reward}`,341,y+32,11,t.claimed?'#6254D9':'#E58B45',95,700,'right');
    });
    this.text('周任务每周一 00:00（UTC+8）刷新，奖励完成即到账。',20,622, 11,'#6B6E8F',335);
    if(a.message)this.text(a.message,187.5,646,11,'#6254D9',335,500,'center');
    this.button('返回成长中心',20,665,155,42,()=>{a.screen='progression';a.draw()},true,true);
    this.button('返回首页',190,665,165,42,()=>{a.screen='menu';a.draw()},true,true);
  }

  drawAchievementGallery(a) {
    const p = this.snap(a);
    const categories = [
      {id:'all', label:'全部'},
      {id:'rounds', label:'累计成长'},
      {id:'combo', label:'连击挑战'},
      {id:'levels', label:'闯关挑战'},
      {id:'daily', label:'每日挑战'},
      {id:'mode', label:'特殊玩法'},
      {id:'score', label:'高分挑战'},
      {id:'collect', label:'收集养成'}
    ];
    const category = a.achievementCategory || 'all';
    const categoryOf = item => {
      if (item.type === 'rounds') return 'rounds';
      if (item.type === 'combo') return 'combo';
      if (item.type === 'levels') return 'levels';
      if (item.type === 'daily' || item.type === 'streak') return 'daily';
      if (item.type === 'mode') return 'mode';
      if (item.type === 'score' || item.type === 'found') return 'score';
      return 'collect';
    };
    const all = p.achievements.filter(item => category === 'all' || categoryOf(item) === category);
    const unlocked = all.filter(item => item.unlocked).length;
    const pageSize = 5;
    const pages = Math.max(1, Math.ceil(all.length / pageSize));
    const page = Math.max(0, Math.min(pages - 1, a.achievementPage || 0));
    this.text('成就图鉴', 20, 91, 24, '#292653', 230, 700);
    this.text(`${p.unlocked.length}/${p.achievements.length} 已解锁`, 355, 91, 11, '#6659C9', 130, 700, 'right');
    this.rounded(20, 105, 335, 42, 11, '#FFFFFF', '#E4E2F8');
    this.text(`当前分类 ${unlocked}/${all.length} 项完成`, 34, 131, 11, '#6254D9', 190, 700);
    this.text(`当前积分 ${p.points}`, 341, 131, 11, '#E58B45', 125, 600, 'right');
    categories.forEach((item, i) => {
      const col = i % 4, row = Math.floor(i / 4);
      const x = 20 + col * 85, y = 154 + row * 40;
      const active = category === item.id;
      this.rounded(x, y + 6, 79, 27, 9, active ? '#6254D9' : '#FFFFFF', active ? '#6254D9' : '#E2E2F2');
      this.text(item.label, x + 39.5, y + 24, 11, active ? '#FFFFFF' : '#65658B', 69, 700, 'center');
      this.buttons.push({x, y, w:79, h:40, action:() => { a.achievementCategory=item.id; a.achievementPage=0; a.draw(); }});
    });
    const visible = all.slice(page * pageSize, page * pageSize + pageSize);
    visible.forEach((item, i) => {
      const y = 242 + i * 79;
      const done = item.unlocked;
      this.rounded(20, y, 335, 70, 13, done ? '#F5F2FF' : '#FFFFFF', done ? '#E0DCFA' : '#E4E5F2');
      this.rounded(31, y + 13, 42, 42, 12, done ? '#E5E2FF' : '#F0EEFA');
      this.text(done ? '✓' : '◇', 52, y + 40, 21, done ? '#6254D9' : '#827AB7', 30, 700, 'center');
      const rarity = ProgressionRarity(item.rarity);
      this.text(item.title, 84, y + 21, 12, '#302D5B', 190, 700);
      this.text(`${rarity.label} · ${item.desc}`, 84, y + 39, 11, rarity.color, 245, 500);
      this.text(done ? '已解锁' : `${item.value}/${item.target}`, 341, y + 21, 11, done ? '#6254D9' : '#6254D9', 90, 700, 'right');
      this.text(`奖励 +${item.reward} 积分`, 341, y + 51, 11, '#E58B45', 110, 600, 'right');
      const barX=84, barY=y+51, barW=165;
      this.rounded(barX, barY-7, barW, 5, 3, '#E8E7F2');
      this.rounded(barX, barY-7, barW * (done ? 1 : Math.min(1, item.value / item.target)), 5, 3, done ? '#8171E8' : '#8171E8');
    });
    if (!visible.length) this.text('该分类暂无成就', 187, 390, 13, '#6B6E8F', 250, 600, 'center');
    this.text(`第 ${page + 1}/${pages} 页 · ${all.length} 项成就`, 187, 641, 11, '#6B6E8F', 200, 500, 'center');
    this.button('上一页', 20, 655, 96, 39, () => { a.achievementPage=Math.max(0,page-1); a.draw(); }, page > 0, true);
    this.button('返回成长中心', 126, 655, 123, 39, () => a.closeAchievementGallery(), true, true);
    this.button('下一页', 259, 655, 96, 39, () => { a.achievementPage=Math.min(pages-1,page+1); a.draw(); }, page < pages-1, true);
  }

  drawTitleGallery(a) {
    const p = this.snap(a);
    const titles = p.titles || [];
    const unlocked = titles.filter(t => t.unlocked);
    this.text('称号馆', 20, 101, 25, '#292653', 335, 700);
    this.text(`已获得 ${unlocked.length}/${titles.length} 个称号`, 20, 126, 11, '#6B6E8F', 335);
    this.card(20, 145, 335, 62, '#F3F0FF');
    this.text('当前佩戴', 34, 169, 11, '#6B6E8F', 90);
    this.text(p.currentTitle ? p.currentTitle.name : '暂无称号', 34, 192, 17, '#6254D9', 230, 700);
    this.text(p.currentTitle ? ProgressionRarity(p.currentTitle.rarity).label : '完成成就解锁专属称号', 337, 187, 11, '#6B6E8F', 105, 500, 'right');
    titles.forEach((item, i) => {
      const y = 220 + i * 57;
      const rarity = ProgressionRarity(item.rarity);
      const active = p.equippedTitle === item.id && item.unlocked;
      this.rounded(20, y, 335, 49, 11, item.unlocked ? rarity.bg : '#F5F6FA', item.unlocked ? rarity.color : '#E4E5F2');
      this.text(item.unlocked ? '★' : '◇', 36, y + 30, 18, item.unlocked ? rarity.color : '#A5A8B8', 24, 700, 'center');
      this.text(item.name, 58, y + 21, 12, item.unlocked ? '#302D5B' : '#9296A7', 155, 700);
      this.text(`${rarity.label} · ${item.desc}`, 58, y + 37, 11, '#6B6E8F', 190);
      if (item.unlocked) {
        this.button(active ? '已佩戴' : '佩戴', 269, y + 9, 72, 31, () => a.equipTitle(active ? '' : item.id), !active, true);
      } else {
        this.text('未解锁', 337, y + 29, 11, '#A0A4B5', 72, 600, 'right');
      }
    });
    this.button('取消佩戴', 20, 690, 145, 38, () => a.equipTitle(''), !!p.currentTitle, true);
    this.button('返回成长中心', 180, 690, 175, 38, () => a.closeTitleGallery(), true, true);
  }

  drawShop(a) {
    const p=this.snap(a);
    const shop=p.shop||{};
    this.text('道具商店',20,101,25,'#292653',335,700);
    this.text(`可用积分：${p.points}`,20,126,12,'#E58B45',335,600);
    this.text('消耗品',20,152,15,'#302D5B',180,700);
    const items=[['hint','提示','标记目标'],['freeze','冻结','限时 +5 秒'],['shield','保护','抵消错误']];
    const freeItem=a.canReward&&a.canReward('item');
    items.forEach((it,i)=>{
      const x=20+i*114,price=(shop[it[0]]||{}).price||0;
      this.card(x,160,105,104);
      this.text(it[1],x+52,182,14,'#39365F',90,700,'center');
      this.text(it[2],x+52,200,11,'#6B6E8F',95,400,'center');
      this.text(`库存 ${(p.inventory||{})[it[0]]||0}`,x+52,217,11,'#6254D9',90,600,'center');
      this.button(`${price} 积分兑换`,x+6,224,93,34,()=>a.buyShop(it[0]),true,true);
      if(freeItem)this.button('看广告免费领',x+6,262,93,34,()=>a.claimFreeItem(it[0]),!a.busy,true);
    });
    const themeY=freeItem?312:282;
    this.text('棋盘主题',20,themeY,15,'#302D5B',180,700);
    this.text('默认极光已拥有',355,themeY,11,'#6B6E8F',140,400,'right');
    const themes=[['mint','极光','#DDF5FA','#26AFC8'],['sand','熔岩','#FFE0D1','#F07855'],['sky','星云','#E3DEFF','#7664E8'],
      ['peach','蜜桃','#FFE0EC','#E85D9E'],['grape','葡萄','#E9DEFF','#8B5CF6'],['ocean','深海','#D6F0FA','#1D7FB8'],['aurora','极夜','#DDE8FF','#3D5AFE']];
    themes.forEach((it,i)=>{
      const x=20+(i%4)*86,y=themeY+12+Math.floor(i/4)*84,owned=(p.themes||[]).includes(it[0]);
      const price=(shop[it[0]]||{}).price||0;
      this.rounded(x,y,78,46,11,it[2]);this.rounded(x+6,y+6,66,5,3,it[3]);
      this.text(it[1],x+39,y+30,12,it[3],70,700,'center');
      this.button(owned?(p.theme===it[0]?'使用中':'装备'):`${price} 分`,x,y+50,78,32,
        ()=>owned?a.equipTheme(it[0]):a.buyShop(it[0]),owned||p.points>=price,true);
    });
    const cosY=themeY+12+2*84+16;
    this.text('展示消耗',20,cosY,15,'#302D5B',180,700);
    const cosmetics=[['frame_gold','称号金框','称号描金边'],['fx_sparkle','结算星光','结算页星光'],['fx_aurora','结算极光','结算页极光带']];
    cosmetics.forEach((it,i)=>{
      const x=20+i*114,owned=(p.cosmetics||[]).includes(it[0]);
      const price=(shop[it[0]]||{}).price||0;
      const equipped=p.equippedFrame===it[0]||p.equippedEffect===it[0];
      this.card(x,cosY+10,105,78);
      this.text(it[1],x+52,cosY+32,12,'#39365F',95,700,'center');
      this.text(it[2],x+52,cosY+49,11,'#6B6E8F',95,400,'center');
      this.button(owned?(equipped?'已装备':'装备'):`${price} 分`,x+6,cosY+54,93,30,
        ()=>owned?a.equipCosmetic(it[0]):a.buyShop(it[0]),owned||p.points>=price,true);
    });
    const noteY=cosY+104;
    this.text('道具局不进共享排行榜；主题与展示只影响外观。',20,noteY, 11,'#6B6E8F',335);
    if(a.message)this.text(a.message,187.5,noteY+24,11,'#6254D9',335,500,'center');
    this.button('返回',255,674,100,40,()=>{a.screen=a.returnScreen;a.message='';a.draw()},true,true);
  }

  drawBoard(a) {
    // Privacy declined: rows below are local history, so the page must not
    // present itself as the cloud leaderboard; offer re-authorization.
    const declined = a.board.enabled && a.privacyState === 'declined';
    const cloudBoard = a.board.enabled && !declined;
    this.text(declined ? '本机记录' : a.board.enabled ? '排行榜' : '本机挑战记录', 20, 101, 25, '#292653', 335, 700);
    this.text(declined ? '未授权隐私 · 仅显示本机记录' : a.board.enabled ? '看看自己在挑战中的表现' : '本机记录 · 非跨设备排名',
      20, 124, 11, '#6B6E8F', declined ? 210 : 335);
    if (declined) this.button('授权看云榜', 240, 84, 115, 40, () => a.reauthorizePrivacy(), !a.busy);
    const labels = ['经典', '闯关', '每日'];
    labels.forEach((label, i) => {
      const x = 20 + i * 114;
      const active = a.rankMode === ['classic', 'levels', 'daily'][i];
      this.button(label, x, 146, 107, 39, () => a.changeBoard(['classic', 'levels', 'daily'][i]),
        !a.busy, !active);
    });
    if (a.rankMode === 'daily') this.text(`挑战日期：${a.rankDate}`, 20, 211, 11, '#6B6E8F', 335);
    this.card(20, 226, 335, 350);
    this.text('排名', 38, 256, 11, '#6B6E8F', 55, 600);
    this.text('玩家', 91, 256, 11, '#6B6E8F', 150, 600);
    this.text('成绩', 318, 256, 11, '#6B6E8F', 55, 600, 'right');
    if (a.rankState === 'loading') {
      this.text('正在读取成绩…', 187.5, 393, 15, '#6B6E8F', 280, 500, 'center');
    } else if (a.rankState === 'error') {
      this.text('读取失败', 187.5, 355, 19, '#A45E48', 280, 700, 'center');
      this.text(a.rankError || '请稍后重试', 187.5, 382, 11, '#6B6E8F', 280, 400, 'center');
      this.button('重试', 112, 415, 150, 42, () => a.loadBoard(), !a.busy);
    } else {
      const rows = a.rankData.rows || [];
      if (!rows.length) {
        // Empty state: mini board graphic (one odd tile) + copy.
        const tileColors = ['#7C6CF0','#7C6CF0','#7C6CF0','#7C6CF0','#7C6CF0','#F24E8C','#7C6CF0','#7C6CF0','#7C6CF0'];
        tileColors.forEach((color, i) => {
          this.rounded(147 + (i % 3) * 30, 300 + Math.floor(i / 3) * 30, 24, 24, 11, color);
        });
        this.text('还没有挑战记录', 187.5, 430, 16, '#6B6E8F', 260, 600, 'center');
        this.text('完成一局游戏，成为这里的第一位玩家。', 187.5, 454, 11, '#6B6E8F', 290, 400, 'center');
      }
      rows.slice(0, 5).forEach((row, i) => {
        const y = 271 + i * 54;
        this.rounded(31, y, 313, 45, 11, i % 2 ? '#FAF9FF' : '#F0EEFF');
        this.text(row.rank, 48, y + 28, 14, i < 3 ? '#6254D9' : '#6B6E8F', 30, 700, 'center');
        if (row.title) {
          this.text(row.nickname, 91, y + 20, 13, '#39365F', 160, 600);
          this.text(`称号 · ${row.title}`, 91, y + 38, 11, '#C14E91', 160, 600);
        } else this.text(row.nickname, 91, y + 27, 13, '#39365F', 160, 600);
        this.text(`${row.score} 分`, 325, y + 27, 13, '#6254D9', 65, 700, 'right');
      });
      this.text(a.rankData.mine ? `我的最佳：${a.rankData.mine.score} 分` +
        (a.rankData.mine.rank ? ` · 排名 ${a.rankData.mine.rank}` : ' · 暂未进入前列')
        : '我的成绩：暂无已提交记录', 38, 551, 11, '#6B6E8F', 295);
    }
    this.text(`第 ${a.rankPage + 1} 页 · ${cloudBoard ? '最多展示前 20 名' : '本机历史记录'}`,
      20, 600, 10, '#6B6E8F', 335);
    this.button('上一页', 20, 615, 100, 39, () => a.page(-1), !a.busy && a.rankPage > 0, true);
    this.button('刷新', 137, 615, 100, 39, () => a.loadBoard(), !a.busy, true);
    this.button('下一页', 255, 615, 100, 39, () => a.page(1), !a.busy && !!a.rankData.hasNext, true);
    this.button('返回', 20, 668, 160, 42, () => a.backBoard(), true, true);
    this.button('删除我的记录', 195, 668, 160, 42, () => a.deleteMine(), !a.busy, true);
    if (a.message) this.text(a.message, 187.5, 730, 11, '#6B6E8F', 330, 400, 'center');
  }

  touch(event) { this._snapCache = null; this._histCache = null;
    const touch = event.touches && event.touches[0];
    if (!touch) return;
    const x = (touch.clientX - this.x) / this.scale;
    const y = (touch.clientY - this.y) / this.scale;
    // Board taps resolve to the nearest cell center (gaps included); the
    // shape silhouette is draw-only. Board bbox is expanded by half a gap.
    const boardButtons = this.buttons.filter(b => b.board);
    if (boardButtons.length) {
      const pad = 6;
      const minX = Math.min(...boardButtons.map(b => b.x)) - pad;
      const maxX = Math.max(...boardButtons.map(b => b.x + b.w)) + pad;
      const minY = Math.min(...boardButtons.map(b => b.y)) - pad;
      const maxY = Math.max(...boardButtons.map(b => b.y + b.h)) + pad;
      if (x >= minX && x < maxX && y >= minY && y < maxY) {
        let nearest = boardButtons[0], bestDist = Infinity;
        for (const b of boardButtons) {
          const d = (b.cx - x) * (b.cx - x) + (b.cy - y) * (b.cy - y);
          if (d < bestDist) { bestDist = d; nearest = b; }
        }
        nearest.action();
        return;
      }
    }
    const target = this.buttons.find(b =>
      !b.board && (b.contains ? b.contains(x,y) : x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h)
    );
    if (target) target.action();
  }
}

module.exports = Renderer;
