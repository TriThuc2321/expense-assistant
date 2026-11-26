import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ unstable_rethrow: vi.fn() }));
vi.mock('@/server/auth/session', () => ({
  requireSession: vi.fn(async () => ({ user: { id: 'u1' } })),
}));
vi.mock('@/server/services/transactions', () => ({
  listTransactions: vi.fn(),
}));

import { refresh } from 'next/cache';

import { listTransactions } from '@/server/services/transactions';

import { getDayTxAction } from './actions';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('getDayTxAction', () => {
  it('lists the day for the session user without refreshing', async () => {
    vi.mocked(listTransactions).mockResolvedValue([]);
    expect(await getDayTxAction({ day: '2026-11-21', type: 'out' })).toEqual({
      ok: true,
      data: [],
    });
    expect(listTransactions).toHaveBeenCalledWith('u1', {
      from: '2026-11-21',
      to: '2026-11-21',
      type: 'out',
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  it.each(['2026-13-45', '2026-02-30', 'abc', ''])(
    'rejects day %s',
    async (day) => {
      expect(await getDayTxAction({ day, type: 'out' })).toEqual({
        ok: false,
        error: 'invalid_input',
      });
      expect(listTransactions).not.toHaveBeenCalled();
    },
  );

  it('rejects an unknown type', async () => {
    expect(
      await getDayTxAction({ day: '2026-11-21', type: 'x' as 'out' }),
    ).toEqual({ ok: false, error: 'invalid_input' });
  });
});
