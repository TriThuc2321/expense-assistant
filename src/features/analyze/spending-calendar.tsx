'use client';

import type { CSSProperties } from 'react';

import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';

import type { TrendPoint } from '@/lib/buckets';
import type { TxType } from '@/lib/types';

import { formatShortVnd, formatVnd } from '@/lib/format';

import type { CalendarCell, HeatLevel } from './calendar';

import { buildCalendar } from './calendar';
import { DaySheet } from './day-sheet';

const FILL: Record<TxType, string> = {
  out: 'var(--viz-1)',
  in: 'var(--success-text)',
};

const MIX: Record<HeatLevel, number> = { 0: 0, 1: 15, 2: 35, 3: 60, 4: 90 };

function heatStyle(level: HeatLevel, type: TxType): CSSProperties {
  if (level === 0) return {};
  return {
    background: `color-mix(in oklch, ${FILL[type]} ${MIX[level]}%, transparent)`,
    color: level >= 3 ? 'var(--text-on-accent)' : undefined,
  };
}

export function SpendingCalendar({
  points,
  type,
  today,
}: {
  points: TrendPoint[];
  type: TxType;
  today: string;
}) {
  const t = useTranslations('analyze');
  const format = useFormatter();
  const grid = buildCalendar(points, type, today);
  const weekdays = t.raw('weekdays') as string[];
  const [selected, setSelected] = useState<CalendarCell | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  const label = (cell: CalendarCell) =>
    t(type === 'out' ? 'dayCellOut' : 'dayCellIn', {
      date: format.dateTime(new Date(`${cell.date}T00:00:00Z`), {
        day: 'numeric',
        month: 'long',
        timeZone: 'UTC',
      }),
      amount: formatVnd(cell.amount),
    });

  return (
    <section className="bg-card border-subtle rounded-card flex flex-col gap-3 border p-4 shadow-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="type-h4 text-strong">
          {type === 'out' ? t('calendarExpense') : t('calendarIncome')}
        </h2>
        <p className="type-caption text-subtle flex gap-3">
          <span>
            {t(type === 'out' ? 'calendarTotalOut' : 'calendarTotalIn', {
              amount: formatShortVnd(grid.total),
            })}
          </span>
          <span>
            {t('calendarAverage', { amount: formatShortVnd(grid.average) })}
          </span>
        </p>
      </div>

      <div className="grid grid-cols-7 gap-1">
        {weekdays.map((d) => (
          <div
            key={d}
            className="type-caption text-subtle py-0.5 text-center font-medium"
          >
            {d}
          </div>
        ))}
        {Array.from({ length: grid.leading }, (_, i) => (
          <div key={`blank-${i}`} aria-hidden />
        ))}
        {grid.cells.map((cell) => (
          <button
            key={cell.date}
            type="button"
            disabled={cell.isFuture}
            aria-label={label(cell)}
            onClick={() => {
              setSelected(cell);
              setIsOpen(true);
            }}
            style={cell.isFuture ? undefined : heatStyle(cell.level, type)}
            className={`border-subtle hover:border-strong flex min-h-11 flex-col justify-between rounded-md border px-1 py-0.5 text-left transition-colors disabled:cursor-default disabled:opacity-40 ${
              cell.isToday ? 'outline-accent outline-2 -outline-offset-1' : ''
            }`}
          >
            <span className="text-[10px] leading-none opacity-75">
              {cell.day}
            </span>
            <span className="self-end text-[11px] leading-tight font-semibold tabular-nums">
              {cell.isFuture
                ? ''
                : cell.amount
                  ? formatShortVnd(cell.amount)
                  : '–'}
            </span>
          </button>
        ))}
      </div>

      <div
        className="type-caption text-subtle flex items-center gap-1 self-end"
        aria-hidden
      >
        <span className="mr-1">{t('legendLess')}</span>
        {([1, 2, 3, 4] as const).map((level) => (
          <span
            key={level}
            className="inline-block h-2.5 w-3.5 rounded-sm"
            style={heatStyle(level, type)}
          />
        ))}
        <span className="ml-1">{t('legendMore')}</span>
      </div>

      <DaySheet
        day={selected?.date ?? null}
        isOpen={isOpen}
        type={type}
        total={selected?.amount ?? 0}
        today={today}
        onClose={() => setIsOpen(false)}
      />
    </section>
  );
}
