'use client';

import { Button, Spinner } from '@heroui/react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import type { Locale } from '@/i18n';
import type { TxType } from '@/lib/types';
import type { TxView } from '@/server/services/transactions';

import { ResponsiveSheet } from '@/components/ui/responsive-sheet';
import { TxRow } from '@/features/transactions/tx-row';
import { dateLabel, formatVnd } from '@/lib/format';

import { getDayTxAction } from './actions';

type Loaded =
  | { openId: number; ok: true; txs: TxView[] }
  | { openId: number; ok: false };

export function DaySheet({
  day,
  isOpen,
  openId,
  type,
  total,
  today,
  onClose,
}: {
  day: string | null;
  isOpen: boolean;
  // Bumped on every tap so a reopened day never shows the previous open's list.
  openId: number;
  type: TxType;
  total: number;
  today: string;
  onClose: () => void;
}) {
  const t = useTranslations('analyze');
  const locale = useLocale() as Locale;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!isOpen || day === null) return;
    let stale = false;
    getDayTxAction({ day, type })
      .then((res) => {
        if (stale) return;
        setLoaded(
          res.ok ? { openId, ok: true, txs: res.data } : { openId, ok: false },
        );
      })
      .catch(() => {
        if (!stale) setLoaded({ openId, ok: false });
      });
    return () => {
      stale = true;
    };
  }, [day, isOpen, openId, type, attempt]);

  const current = loaded && loaded.openId === openId ? loaded : null;
  const retry = () => {
    setLoaded(null);
    setAttempt((n) => n + 1);
  };

  let body;
  if (!current) {
    body = (
      <div className="flex justify-center py-8">
        <Spinner />
      </div>
    );
  } else if (!current.ok) {
    body = (
      <div className="flex flex-col items-center gap-3 py-6">
        <p className="type-body-sm text-subtle">{t('dayError')}</p>
        <Button variant="secondary" onPress={retry}>
          {t('retry')}
        </Button>
      </div>
    );
  } else if (current.txs.length === 0) {
    body = (
      <p className="type-body-sm text-subtle py-6 text-center">
        {type === 'out' ? t('dayEmptyOut') : t('dayEmptyIn')}
      </p>
    );
  } else {
    body = (
      <div className="-mx-[18px] [&>button:first-child]:border-t-0">
        {current.txs.map((tx) => (
          <TxRow key={tx.id} tx={tx} today={today} onOpen={onClose} />
        ))}
      </div>
    );
  }

  return (
    <ResponsiveSheet
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={
        day ? `${dateLabel(day, today, locale)} · ${formatVnd(total)}` : ''
      }
    >
      {body}
    </ResponsiveSheet>
  );
}
