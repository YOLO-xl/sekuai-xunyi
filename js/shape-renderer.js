'use strict';

const SHAPES = Object.freeze(['roundedSquare', 'circle', 'triangle', 'diamond', 'hexagon', 'star']);

function polygonPoints(shape, radius) {
  if (shape === 'triangle') return Array.from({ length: 3 }, (_, i) => {
    const a = -Math.PI / 2 + i * Math.PI * 2 / 3;
    return { x: Math.cos(a) * radius, y: Math.sin(a) * radius };
  });
  if (shape === 'diamond') return [
    { x: 0, y: -radius }, { x: radius * .78, y: 0 },
    { x: 0, y: radius }, { x: -radius * .78, y: 0 }
  ];
  if (shape === 'hexagon') return Array.from({ length: 6 }, (_, i) => {
    const a = -Math.PI / 6 + i * Math.PI / 3;
    return { x: Math.cos(a) * radius, y: Math.sin(a) * radius };
  });
  if (shape === 'star') return Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + i * Math.PI / 5;
    const r = radius * (i % 2 ? .46 : 1);
    return { x: Math.cos(a) * r, y: Math.sin(a) * r };
  });
  return [];
}

function draw(ctx, shape, cx, cy, size, color, stroke, rotation = 0, scale = 1) {
  if (!ctx || !ctx.beginPath) return false;
  // Lightweight test/fallback canvas implementations may expose only fillRect.
  // Keep rendering fail-safe there; real WeChat Canvas provides the full path API.
  if ((!ctx.moveTo || !ctx.lineTo || !ctx.closePath) && !ctx.arc) {
    if (ctx.fillRect && color) { ctx.fillStyle = color; ctx.fillRect(cx-size/2, cy-size/2, size, size); return true; }
    return false;
  }
  const radius = Math.max(1, size * .44 * Math.max(.2, Math.min(1.2, scale)));
  ctx.save && ctx.save();
  ctx.translate && ctx.translate(cx, cy);
  if (rotation && ctx.rotate) ctx.rotate(rotation * Math.PI / 180);
  ctx.beginPath();
  if (shape === 'circle' && ctx.arc) {
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
  } else if (shape === 'roundedSquare') {
    const r = Math.min(radius * .27, radius);
    if (ctx.arcTo) {
      ctx.moveTo(-radius + r, -radius); ctx.arcTo(radius, -radius, radius, radius, r);
      ctx.arcTo(radius, radius, -radius, radius, r); ctx.arcTo(-radius, radius, -radius, -radius, r);
      ctx.arcTo(-radius, -radius, radius, -radius, r);
    } else if (ctx.rect) {
      ctx.rect(-radius, -radius, radius * 2, radius * 2);
    } else {
      ctx.moveTo(-radius, -radius); ctx.lineTo(radius, -radius);
      ctx.lineTo(radius, radius); ctx.lineTo(-radius, radius); ctx.closePath();
    }
  } else {
    const points = polygonPoints(shape, radius);
    if (!points.length) {
      if (ctx.rect) ctx.rect(-radius, -radius, radius * 2, radius * 2);
      else { ctx.moveTo(-radius, -radius); ctx.lineTo(radius, -radius); ctx.lineTo(radius, radius); ctx.lineTo(-radius, radius); ctx.closePath(); }
    }
    else {
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
      ctx.closePath();
    }
  }
  if (color) { ctx.fillStyle = color; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = Math.max(1, size * .025); ctx.stroke(); }
  ctx.restore && ctx.restore();
  return true;
}

function contains(shape, x, y, rect, rotation = 0, scale = 1) {
  const cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;
  const angle = -(rotation || 0) * Math.PI / 180;
  const dx = x - cx, dy = y - cy;
  const lx = dx * Math.cos(angle) - dy * Math.sin(angle);
  const ly = dx * Math.sin(angle) + dy * Math.cos(angle);
  const radius = Math.max(1, Math.min(rect.w, rect.h) * .44 * Math.max(.2, Math.min(1.2, scale || 1)));
  if (shape === 'circle') return lx * lx + ly * ly <= radius * radius;
  if (shape === 'roundedSquare') return Math.abs(lx) <= radius && Math.abs(ly) <= radius;
  const points = polygonPoints(shape, radius);
  if (!points.length) return Math.abs(lx) <= radius && Math.abs(ly) <= radius;
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i], b = points[j];
    const intersects = ((a.y > ly) !== (b.y > ly)) &&
      (lx < (b.x - a.x) * (ly - a.y) / ((b.y - a.y) || 1e-9) + a.x);
    if (intersects) inside = !inside;
  }
  return inside;
}

module.exports = { SHAPES, polygonPoints, draw, contains };
