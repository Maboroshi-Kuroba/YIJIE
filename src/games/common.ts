import type { ViewLine } from '../types';

export const cellId = (r: number, c: number) => `${r},${c}`;
export const parseCell = (id: string): [number, number] => {
  const [r, c] = id.split(',').map(Number);
  return [r, c];
};

export function gridLines(
  cols: number, rows: number, cell: number, ox: number, oy: number,
  color = '#d7dce4', width = 1
): ViewLine[] {
  const lines: ViewLine[] = [];
  for (let c = 0; c < cols; c++) lines.push({ x1: ox + c * cell, y1: oy, x2: ox + c * cell, y2: oy + (rows - 1) * cell, color, width });
  for (let r = 0; r < rows; r++) lines.push({ x1: ox, y1: oy + r * cell, x2: ox + (cols - 1) * cell, y2: oy + r * cell, color, width });
  return lines;
}

export function inBounds(r: number, c: number, rows: number, cols: number) {
  return r >= 0 && r < rows && c >= 0 && c < cols;
}

export const clone = <T,>(x: T): T => structuredClone(x);
