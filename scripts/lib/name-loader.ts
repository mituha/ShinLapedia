import fs from 'node:fs/promises';
import path from 'node:path';
import YAML from 'yaml';
import {
  nameRecordSchema,
  nameTagsConfigSchema,
  type NameKind,
  type NameRecord,
  type NameTagsConfig,
} from '../../schema/name.js';

export interface NameDataValidationResult {
  tagsConfig: NameTagsConfig | null;
  records: NameRecord[];
  errors: string[];
}

const NAME_FILES: { file: string; expectedKind: NameKind }[] = [
  { file: 'surnames.jsonl', expectedKind: 'surname' },
  { file: 'given-names.jsonl', expectedKind: 'given_name' },
  { file: 'places.jsonl', expectedKind: 'place' },
];

export async function loadAndValidateNameData(rootDir: string): Promise<NameDataValidationResult> {
  const namesDir = path.join(rootDir, 'data', 'names');
  const errors: string[] = [];
  let tagsConfig: NameTagsConfig | null = null;
  const allowedTags = new Set<string>();

  // 1. tags.yaml の検証
  try {
    const rawTags = await fs.readFile(path.join(namesDir, 'tags.yaml'), 'utf-8');
    const parsed = nameTagsConfigSchema.parse(YAML.parse(rawTags));
    tagsConfig = parsed;
    for (const t of parsed.tags) {
      if (allowedTags.has(t.name)) {
        errors.push(`[data/names/tags.yaml] タグ "${t.name}" が重複しています`);
      } else {
        allowedTags.add(t.name);
      }
    }
  } catch (err) {
    errors.push(`[data/names/tags.yaml] 読み込み・検証エラー: ${String(err)}`);
  }

  // 2. JSONL ファイル群の検証
  const records: NameRecord[] = [];
  const idMap = new Map<string, string>();
  const keyMap = new Map<string, string>();

  for (const { file, expectedKind } of NAME_FILES) {
    const fullPath = path.join(namesDir, file);
    let raw: string;
    try {
      raw = await fs.readFile(fullPath, 'utf-8');
    } catch (err) {
      errors.push(`[data/names/${file}] ファイルを読み込めません: ${String(err)}`);
      continue;
    }

    const lines = raw.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      const loc = `data/names/${file}:${i + 1}`;

      let jsonObj: unknown;
      try {
        jsonObj = JSON.parse(line);
      } catch (err) {
        errors.push(`[${loc}] JSON パースエラー: ${String(err)}`);
        continue;
      }

      const parsed = nameRecordSchema.safeParse(jsonObj);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          errors.push(`[${loc}] ${issue.path.join('.') || '(root)'}: ${issue.message}`);
        }
        continue;
      }

      const rec = parsed.data;
      if (rec.kind !== expectedKind) {
        errors.push(`[${loc}] kind="${rec.kind}" は ${file}（期待: ${expectedKind}）と一致しません`);
      }

      if (idMap.has(rec.id)) {
        errors.push(`[${loc}] id "${rec.id}" が ${idMap.get(rec.id)} と重複しています`);
      } else {
        idMap.set(rec.id, loc);
      }

      const dupKey = `${rec.kind}:${rec.text}:${rec.reading}`;
      if (keyMap.has(dupKey)) {
        errors.push(`[${loc}] 重複レコード (${dupKey}) が ${keyMap.get(dupKey)} に存在します`);
      } else {
        keyMap.set(dupKey, loc);
      }

      if (allowedTags.size > 0) {
        for (const tag of rec.tags) {
          if (!allowedTags.has(tag)) {
            errors.push(`[${loc}] 未定義タグ "${tag}" が使用されています`);
          }
        }
      }

      records.push(rec);
    }
  }

  return { tagsConfig, records, errors };
}
