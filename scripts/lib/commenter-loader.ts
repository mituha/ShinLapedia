import fs from 'node:fs/promises';
import path from 'node:path';
import { commenterRecordSchema, type CommenterRecord } from '../../schema/commenter.js';
import type { NameRecord } from '../../schema/name.js';

export interface CommenterValidationResult {
  records: CommenterRecord[];
  errors: string[];
}

export async function loadAndValidateCommenters(
  rootDir: string,
  nameRecords: NameRecord[] = [],
): Promise<CommenterValidationResult> {
  const filePath = path.join(rootDir, 'data', 'commenters.jsonl');
  const records: CommenterRecord[] = [];
  const errors: string[] = [];

  let raw: string;
  try {
    raw = await fs.readFile(filePath, 'utf-8');
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'ENOENT') {
      return { records, errors };
    }
    errors.push(`[data/commenters.jsonl] ファイルを読み込めません: ${String(err)}`);
    return { records, errors };
  }

  const surnameIds = new Set(nameRecords.filter((r) => r.kind === 'surname').map((r) => r.id));
  const givenNameIds = new Set(nameRecords.filter((r) => r.kind === 'given_name').map((r) => r.id));
  const idMap = new Map<string, string>();

  const lines = raw.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]?.trim() ?? '';
    if (!line) continue;
    const loc = `data/commenters.jsonl:${i + 1}`;

    let jsonObj: unknown;
    try {
      jsonObj = JSON.parse(line);
    } catch (err) {
      errors.push(`[${loc}] JSON パースエラー: ${String(err)}`);
      continue;
    }

    const parsed = commenterRecordSchema.safeParse(jsonObj);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        errors.push(`[${loc}] ${issue.path.join('.') || '(root)'}: ${issue.message}`);
      }
      continue;
    }

    const rec = parsed.data;
    if (idMap.has(rec.id)) {
      errors.push(`[${loc}] id "${rec.id}" が ${idMap.get(rec.id)} と重複しています`);
    } else {
      idMap.set(rec.id, loc);
    }

    if (nameRecords.length > 0) {
      if (rec.name_refs.surname_id && !surnameIds.has(rec.name_refs.surname_id)) {
        errors.push(
          `[${loc}] name_refs.surname_id "${rec.name_refs.surname_id}" が data/names/surnames.jsonl に存在しません`,
        );
      }
      if (rec.name_refs.given_name_id && !givenNameIds.has(rec.name_refs.given_name_id)) {
        errors.push(
          `[${loc}] name_refs.given_name_id "${rec.name_refs.given_name_id}" が data/names/given-names.jsonl に存在しません`,
        );
      }
    }

    records.push(rec);
  }

  return { records, errors };
}
