import { z } from 'zod';

/**
 * content/wiki.yaml のスキーマ（単一 Wiki 全体設定）
 */
export const wikiConfigSchema = z.object({
  title: z.string().min(1, 'title は必須です'),
  subtitle: z.string().optional().default(''),
  description: z.string().min(1, 'description は必須です'),
  author: z.object({
    name: z.string().min(1, 'author.name は必須です'),
    description: z.string().optional().default(''),
  }),
  // フッターの編纂表記に並べる名前（未指定時は author.name のみ）
  editors: z.array(z.string().min(1)).optional().default([]),
  base_path: z
    .string()
    .min(1)
    .refine((v) => v.startsWith('/') && v.endsWith('/'), {
      message: 'base_path は先頭と末尾を "/" で囲んでください（例: /ShinLapedia/）',
    })
    .default('/ShinLapedia/'),
});

export type WikiConfig = z.infer<typeof wikiConfigSchema>;
