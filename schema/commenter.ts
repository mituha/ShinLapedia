import { z } from 'zod';
import { NAME_CULTURES } from './name.js';
import { worldIdSchema } from './world.js';

export const COMMENTER_CULTURES = [...NAME_CULTURES, 'other'] as const;
export type CommenterCulture = (typeof COMMENTER_CULTURES)[number];

export const commenterNameRefsSchema = z.object({
  surname_id: z
    .string()
    .regex(/^sn-\d{3,}$/, 'surname_id は "sn-001" 形式で指定してください')
    .optional(),
  given_name_id: z
    .string()
    .regex(/^gn-\d{3,}$/, 'given_name_id は "gn-001" 形式で指定してください')
    .optional(),
});

export const commenterRecordSchema = z.object({
  id: z.string().regex(/^cm-\d{3,}$/, 'id は "cm-001" 形式で指定してください'),
  name: z
    .string()
    .min(1, 'name は必須です')
    .refine(
      (v) => v === v.normalize('NFC').trim(),
      'name は NFC 正規化済み・前後空白なしにしてください',
    ),
  reading: z
    .string()
    .regex(/^[\u3041-\u3096ー・\s]*$/, 'reading はひらがな（長音・中黒・空白含む）で指定してください')
    .optional()
    .default(''),
  title: z.string().min(1, 'title（肩書き・立場）は必須です'),
  culture: z.enum(COMMENTER_CULTURES).default('ja-modern'),
  world: worldIdSchema.default('common'),
  persona: z.string().min(1, 'persona（口調・性格・立ち位置メモ）は必須です'),
  is_anonymous: z.boolean().optional().default(false),
  name_refs: commenterNameRefsSchema.optional().default({}),
  status: z.enum(['published', 'draft']).default('published'),
});

export type CommenterRecord = z.infer<typeof commenterRecordSchema>;
