'use server';

import { z } from 'zod';

import { defineAction } from '@/server/action';
import { listTransactions } from '@/server/services/transactions';

const daySchema = z.object({
  day: z.iso.date(),
  type: z.enum(['out', 'in']),
});

const listDay = defineAction(
  daySchema,
  (userId, { day, type }) =>
    listTransactions(userId, { from: day, to: day, type }),
  { refresh: false },
);

export async function getDayTxAction(input: z.input<typeof daySchema>) {
  return listDay(input);
}
