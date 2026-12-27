'use strict';

const TYPES = Object.freeze(['classic', 'wide', 'staggered', 'diamond']);

function centeredRow(count, row, rows) {
  const offset = (rows - count) / 2;
  return Array.from({ length: count }, (_, col) => ({ x: offset + col, y: row }));
}

function positions(size, type) {
  const count = size * size;
  if (type === 'wide' && size >= 3) {
    const cols = size + 2;
    const rows = Math.ceil(count / cols);
    const base = Math.floor(count / rows);
    let extra = count % rows;
    const result = [];
    for (let row = 0; row < rows; row++) {
      const rowCount = base + (extra-- > 0 ? 1 : 0);
      result.push(...centeredRow(rowCount, row, cols));
    }
    return result;
  }
  if (type === 'staggered' && size >= 3) {
    return Array.from({ length: count }, (_, i) => {
      const row = Math.floor(i / size);
      const col = i % size;
      return { x: col + (row % 2 ? 0.32 : 0), y: row };
    });
  }
  if (type === 'diamond' && size >= 3) {
    const rows = size + 2;
    const counts = Array(rows).fill(Math.floor(count / rows));
    let remaining = count - counts.reduce((a, b) => a + b, 0);
    const order = Array.from({ length: rows }, (_, i) => i)
      .sort((a, b) => Math.abs(a - (rows - 1) / 2) - Math.abs(b - (rows - 1) / 2));
    for (let i = 0; i < remaining; i++) counts[order[i]]++;
    const result = [];
    counts.forEach((n, row) => result.push(...centeredRow(n, row, Math.max(...counts))));
    return result;
  }
  return Array.from({ length: count }, (_, i) => ({ x: i % size, y: Math.floor(i / size) }));
}

function calculate(size, type = 'classic', board) {
  const width = board.width;
  const height = board.height;
  const gap = board.gap === undefined ? (size >= 6 ? 6 : 8) : board.gap;
  const points = positions(size, TYPES.includes(type) ? type : 'classic');
  const minX = Math.min(...points.map(p => p.x));
  const maxX = Math.max(...points.map(p => p.x));
  const minY = Math.min(...points.map(p => p.y));
  const maxY = Math.max(...points.map(p => p.y));
  const rangeX = maxX - minX;
  const rangeY = maxY - minY;
  const cell = Math.max(1, Math.min(
    (width - gap * rangeX) / (rangeX + 1),
    (height - gap * rangeY) / (rangeY + 1)
  ));
  const step = cell + gap;
  const usedW = rangeX * step + cell;
  const usedH = rangeY * step + cell;
  const startX = board.x + (width - usedW) / 2;
  const startY = board.y + (height - usedH) / 2;
  return points.map(p => ({
    x: startX + (p.x - minX) * step,
    y: startY + (p.y - minY) * step,
    w: cell,
    h: cell
  }));
}

module.exports = { TYPES, positions, calculate };
