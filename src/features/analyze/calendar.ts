import type { CSSProperties } from 'react';

import type { TrendPoint } from '@/lib/buckets';
import type { TxType } from '@/lib/types';

export type HeatLevel = 0 | 1 | 2 | 3 | 4;

export type CalendarCell = {
  date: string;
  day: number;
  amount: number;
  level: HeatLevel;
  isToday: boolean;
  isFuture: boolean;
};

export type CalendarGrid = {
  leading: number;
  cells: CalendarCell[];
  total: number;
  average: number;
};

function heatLevel(amount: number, max: number): HeatLevel {
  if (amount <= 0 || max <= 0) return 0;
  const ratio = amount / max;
  if (ratio < 0.2) return 1;
  if (ratio < 0.45) return 2;
  if (ratio < 0.75) return 3;
  return 4;
}

function mondayIndex(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

export function buildCalendar(
  points: TrendPoint[],
  type: TxType,
  today: string,
): CalendarGrid {
  const amounts = points.map((p) => (type === 'out' ? p.expense : p.income));
  const max = Math.max(0, ...amounts);
  const cells = points.map((p, i) => ({
    date: p.key,
    day: Number(p.key.slice(8, 10)),
    amount: amounts[i],
    level: heatLevel(amounts[i], max),
    isToday: p.key === today,
    isFuture: p.key > today,
  }));
  const total = amounts.reduce((sum, a) => sum + a, 0);
  const elapsed = cells.filter((c) => !c.isFuture).length;
  return {
    leading: points.length ? mondayIndex(points[0].key) : 0,
    cells,
    total,
    average: elapsed ? Math.round(total / elapsed) : 0,
  };
}

const MIX: Record<HeatLevel, number> = { 0: 0, 1: 15, 2: 35, 3: 60, 4: 90 };

// Only the darkest step swaps text color; lighter steps read fine with the default text in both themes.
export function heatStyle(level: HeatLevel, type: TxType): CSSProperties {
  if (level === 0) return {};
  const style: CSSProperties = {
    background: `color-mix(in oklch, var(--heat-${type}) ${MIX[level]}%, transparent)`,
  };
  if (level === 4) style.color = `var(--heat-${type}-text)`;
  return style;
}
