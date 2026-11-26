import { describe, expect, it } from 'vitest';

import type { TrendPoint } from '@/lib/buckets';

import { buildCalendar, heatStyle } from './calendar';

function month(
  ym: string,
  days: number,
  amounts: number[] = [],
  field: 'expense' | 'income' = 'expense',
): TrendPoint[] {
  return Array.from({ length: days }, (_, i) => {
    const key = `${ym}-${String(i + 1).padStart(2, '0')}`;
    const amount = amounts[i] ?? 0;
    return {
      key,
      income: field === 'income' ? amount : 0,
      expense: field === 'expense' ? amount : 0,
    };
  });
}

const TODAY = '2026-11-26';

describe('buildCalendar', () => {
  it('pads Nov 2026 with six blanks because the 1st is a Sunday', () => {
    const grid = buildCalendar(month('2026-11', 30), 'out', TODAY);
    expect(grid.leading).toBe(6);
    expect(grid.cells).toHaveLength(30);
  });

  it('has no blanks for Feb 2027 because the 1st is a Monday', () => {
    const grid = buildCalendar(month('2027-02', 28), 'out', TODAY);
    expect(grid.leading).toBe(0);
    expect(grid.cells).toHaveLength(28);
  });

  it('assigns heat levels relative to the busiest day', () => {
    const amounts = [0, 100, 199, 200, 449, 450, 749, 750, 1000];
    const grid = buildCalendar(month('2026-10', 31, amounts), 'out', TODAY);
    expect(grid.cells.slice(0, 9).map((c) => c.level)).toEqual([
      0, 1, 1, 2, 2, 3, 3, 4, 4,
    ]);
  });

  it('reads the amount for the requested type', () => {
    const points = month('2026-10', 31, [500], 'income');
    expect(buildCalendar(points, 'in', TODAY).cells[0]).toMatchObject({
      amount: 500,
      level: 4,
    });
    expect(buildCalendar(points, 'out', TODAY).cells[0]).toMatchObject({
      amount: 0,
      level: 0,
    });
  });

  it('handles an all-zero month without NaN', () => {
    const grid = buildCalendar(month('2026-10', 31), 'out', TODAY);
    expect(grid.cells.every((c) => c.level === 0)).toBe(true);
    expect(grid.total).toBe(0);
    expect(grid.average).toBe(0);
  });

  it('marks today and future days and averages over elapsed days', () => {
    const amounts = Array.from({ length: 26 }, (_, i) => (i + 1) * 1000);
    const grid = buildCalendar(month('2026-11', 30, amounts), 'out', TODAY);
    const total = amounts.reduce((a, b) => a + b, 0);
    expect(grid.cells.filter((c) => c.isToday).map((c) => c.day)).toEqual([26]);
    expect(grid.cells.filter((c) => c.isFuture).map((c) => c.day)).toEqual([
      27, 28, 29, 30,
    ]);
    expect(grid.total).toBe(total);
    expect(grid.average).toBe(Math.round(total / 26));
  });

  it('averages a past month over all its days', () => {
    const amounts = [3100, 0, 2000];
    const grid = buildCalendar(month('2026-10', 31, amounts), 'out', TODAY);
    expect(grid.cells.some((c) => c.isToday || c.isFuture)).toBe(false);
    expect(grid.cells[2]).toMatchObject({ date: '2026-10-03', day: 3 });
    expect(grid.average).toBe(Math.round(5100 / 31));
  });
});

describe('heatStyle', () => {
  it('leaves level 0 unstyled', () => {
    expect(heatStyle(0, 'out')).toEqual({});
  });

  it('tints with the per-theme heat token and keeps default text below level 4', () => {
    expect(heatStyle(3, 'in')).toEqual({
      background: 'color-mix(in oklch, var(--heat-in) 60%, transparent)',
    });
  });

  it('switches to the type-specific text color only on the darkest step', () => {
    expect(heatStyle(4, 'in')).toEqual({
      background: 'color-mix(in oklch, var(--heat-in) 90%, transparent)',
      color: 'var(--heat-in-text)',
    });
    expect(heatStyle(4, 'out').color).toBe('var(--heat-out-text)');
  });
});
