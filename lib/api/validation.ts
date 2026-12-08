import { z } from 'zod';
import { EXPENSE_CATEGORIES } from '@/lib/money';
import { diffDays } from '@/lib/time';

export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

export const travelModeSchema = z.enum([
  'car',
  'bus',
  'train',
  'flight',
  'bike',
  'walk',
]);

export const expenseCategorySchema = z.enum(
  EXPENSE_CATEGORIES as [string, ...string[]],
);

export const createTripSchema = z
  .object({
    name: z.string().trim().min(1, 'Trip name is required').max(120),
    origin: z.string().trim().min(1, 'Origin is required').max(120),
    destination: z.string().trim().min(1, 'Destination is required').max(120),
    start_date: isoDateSchema,
    end_date: isoDateSchema,
    currency: z.string().trim().min(1, 'Currency is required').max(10),
    creator_name: z
      .string()
      .trim()
      .min(1, 'Your name is required')
      .max(40, 'Name must be 40 characters or fewer'),
  })
  .refine((data) => data.end_date >= data.start_date, {
    message: 'End date must be on or after start date',
    path: ['end_date'],
  })
  .refine((data) => diffDays(data.start_date, data.end_date) <= 60, {
    message: 'Trip cannot be longer than 60 days',
    path: ['end_date'],
  });

export const patchTripSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    start_date: isoDateSchema.optional(),
    end_date: isoDateSchema.optional(),
    currency: z.string().trim().min(1).max(10).optional(),
    large_expense_limit: z.string().nullable().optional(),
    large_expense_minor: z.number().int().positive().nullable().optional(),
    pinned_note: z.string().trim().max(300).nullable().optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.start_date !== undefined ||
      data.end_date !== undefined ||
      data.currency !== undefined ||
      data.large_expense_limit !== undefined ||
      data.large_expense_minor !== undefined ||
      data.pinned_note !== undefined,
    { message: 'At least one field must be provided.' },
  )
  .refine(
    (data) =>
      !data.start_date ||
      !data.end_date ||
      (data.end_date >= data.start_date && diffDays(data.start_date, data.end_date) <= 60),
    {
      message: 'End date must be on or after start date and at most 60 days later.',
      path: ['end_date'],
    },
  );

export const joinTripSchema = z.object({
  joinCode: z
    .string()
    .trim()
    .transform((s) => s.toUpperCase())
    .pipe(z.string().regex(/^[A-Z0-9]{6}$/, 'Join code must be 6 letters or digits')),
  name: z
    .string()
    .trim()
    .min(1, 'Display name is required')
    .max(40, 'Name must be 40 characters or fewer'),
  board_stop_id: z.string().uuid().nullable().optional(),
  alight_stop_id: z.string().uuid().nullable().optional(),
});

export const patchMemberSchema = z
  .object({
    joined_on: isoDateSchema.optional(),
    left_on: isoDateSchema.nullable().optional(),
    role: z.enum(['admin', 'member']).optional(),
    name: z
      .string()
      .trim()
      .min(1, 'Display name is required')
      .max(40, 'Name must be 40 characters or fewer')
      .optional(),
    board_stop_id: z.string().uuid().nullable().optional(),
    alight_stop_id: z.string().uuid().nullable().optional(),
  })
  .refine(
    (data) =>
      data.joined_on !== undefined ||
      data.left_on !== undefined ||
      data.role !== undefined ||
      data.name !== undefined ||
      data.board_stop_id !== undefined ||
      data.alight_stop_id !== undefined,
    { message: 'At least one field must be provided.' },
  );

export const createStopSchema = z.object({
  afterStopId: z.string().uuid('afterStopId must be a valid UUID'),
  name: z.string().trim().min(1, 'Stop name is required').max(120),
  arrive_at: z.string().datetime({ offset: true }).nullable().optional(),
  depart_at: z.string().datetime({ offset: true }).nullable().optional(),
  stay_minutes: z.number().int().min(0).nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
  lat: z.number().finite().nullable().optional(),
  lng: z.number().finite().nullable().optional(),
});

export const patchStopSchema = z.object({
  version: z.number().int().min(1, 'version is required'),
  name: z.string().trim().min(1).max(120).optional(),
  arrive_at: z.string().datetime({ offset: true }).nullable().optional(),
  depart_at: z.string().datetime({ offset: true }).nullable().optional(),
  stay_minutes: z.number().int().min(0).nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
  mode_to_next: travelModeSchema.nullable().optional(),
  lat: z.number().finite().nullable().optional(),
  lng: z.number().finite().nullable().optional(),
});

export const reorderStopSchema = z.object({
  stopId: z.string().uuid('stopId must be a valid UUID'),
  newPosition: z.number().int().min(0),
});

export const itemisedItemInputSchema = z.object({
  name: z.string().trim().min(1, 'Item name is required').max(60, 'Item name max 60 chars'),
  amount: z.string().min(1).optional(),
  amount_minor: z.number().int().positive().optional(),
  member_ids: z.array(z.string().uuid()).min(1, 'Select at least one member per item'),
});

export const expenseInputSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(160),
  amount: z.string().min(1).optional(),
  amount_minor: z.number().int().positive().optional(),
  category: expenseCategorySchema,
  expense_date: isoDateSchema,
  paid_by: z.string().uuid('paid_by must be a valid member UUID'),
  split_type: z.enum(['equal', 'exact', 'itemised', 'nights']),
  is_fixed: z.boolean().optional().default(false),
  participant_ids: z.array(z.string().uuid()).optional(),
  shares: z.record(z.string().uuid(), z.number().int().min(0)).optional(),
  items: z.array(itemisedItemInputSchema).min(1).max(30).optional(),
  extra: z.string().optional(),
  extra_minor: z.number().int().optional(),
  stay_from: isoDateSchema.optional(),
  stay_to: isoDateSchema.optional(),
  payment_method: z.enum(['cash', 'upi', 'card', 'other']).nullable().optional(),
  override: z.boolean().optional().default(false),
  requestId: z.string().trim().min(1).max(128).optional(),
});

export const createGuestSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Guest name is required')
    .max(40, 'Name must be 40 characters or fewer'),
  covered_by: z.string().uuid('covered_by must be a valid member UUID'),
  joined_on: isoDateSchema.optional(),
});

export const createPaymentSchema = z
  .object({
    from_member_id: z.string().uuid(),
    to_member_id: z.string().uuid(),
    amount: z.string().min(1).optional(),
    amount_minor: z.number().int().positive().optional(),
    kind: z.enum(['settlement', 'advance']).optional().default('settlement'),
    note: z.string().trim().max(140).nullable().optional(),
    auto_confirm: z.boolean().optional().default(false),
    requestId: z.string().trim().min(1).max(128).optional(),
  })
  .refine((d) => d.from_member_id !== d.to_member_id, {
    message: 'Sender and receiver must be different members.',
    path: ['to_member_id'],
  });

export const patchPaymentSchema = z.object({
  status: z.enum(['confirmed', 'rejected']),
});

export const createFlagSchema = z.object({
  note: z.string().trim().max(140, 'Note must be 140 characters or fewer').nullable().optional(),
});

export const resolveFlagSchema = z.object({
  flagId: z.string().uuid('flagId must be a valid UUID'),
});

export const patchExpenseSchema = expenseInputSchema.extend({
  version: z.number().int().min(1, 'version is required'),
});
