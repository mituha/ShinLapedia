import fs from 'node:fs/promises';
import path from 'node:path';
import YAML from 'yaml';
import { evaluateKanjiUsabilityDetail } from '../../schema/kanji-usability.js';
import {
  nameRecordSchema,
  nameTagsConfigSchema,
  placePartsConfigSchema,
  type NameKind,
  type NameRecord,
  type NameTagsConfig,
  type PlacePartsConfig,
} from '../../schema/name.js';

export interface KanjiUsabilityKindCount {
  usable: number;
  unusable: number;
}

export interface KanjiUsabilitySummary {
  usable: number;
  unusable: number;
  byKind: {
    surname: KanjiUsabilityKindCount;
    given_name: KanjiUsabilityKindCount;
    place: KanjiUsabilityKindCount;
  };
}

export interface NameDataValidationResult {
  tagsConfig: NameTagsConfig | null;
  records: NameRecord[];
  placeParts: PlacePartsConfig | null;
  errors: string[];
  warnings: string[];
  kanjiUsability: KanjiUsabilitySummary;
}

const NAME_FILES: { file: string; expectedKind: NameKind }[] = [
  { file: 'surnames.jsonl', expectedKind: 'surname' },
  { file: 'given-names.jsonl', expectedKind: 'given_name' },
  { file: 'places.jsonl', expectedKind: 'place' },
];

export async function loadAndValidateNameData(rootDir: string): Promise<NameDataValidationResult> {
  const namesDir = path.join(rootDir, 'data', 'names');
  const errors: string[] = [];
  const warnings: string[] = [];
  const kanjiUsability: KanjiUsabilitySummary = {
    usable: 0,
    unusable: 0,
    byKind: {
      surname: { usable: 0, unusable: 0 },
      given_name: { usable: 0, unusable: 0 },
      place: { usable: 0, unusable: 0 },
    },
  };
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

      const ku = evaluateKanjiUsabilityDetail(rec.text);
      if (ku.usable) {
        kanjiUsability.usable += 1;
        kanjiUsability.byKind[rec.kind].usable += 1;
      } else {
        kanjiUsability.unusable += 1;
        kanjiUsability.byKind[rec.kind].unusable += 1;
      }
      if (ku.nonStandardChars.length > 0) {
        warnings.push(
          `[${loc}] 表記 "${rec.text}" に漢字・かな以外の文字（${ku.nonStandardChars.join(', ')}）が含まれています`,
        );
      }

      records.push(rec);
    }
  }

  // 3. place-parts.yaml の検証（存在する場合）
  let placeParts: PlacePartsConfig | null = null;
  const placePartsPath = path.join(namesDir, 'place-parts.yaml');
  try {
    const rawParts = await fs.readFile(placePartsPath, 'utf-8');
    const parsedParts = placePartsConfigSchema.parse(YAML.parse(rawParts));
    placeParts = parsedParts;

    const stemIds = new Set<string>();
    for (const st of parsedParts.stems) {
      if (stemIds.has(st.id)) {
        errors.push(`[data/names/place-parts.yaml] 語幹 id "${st.id}" が重複しています`);
      } else {
        stemIds.add(st.id);
      }
      if (allowedTags.size > 0) {
        for (const tag of st.tags) {
          if (!allowedTags.has(tag)) {
            errors.push(`[data/names/place-parts.yaml] 語幹 "${st.id}" に未定義タグ "${tag}" が使用されています`);
          }
        }
      }
    }

    const affixIds = new Set<string>();
    for (const af of parsedParts.affixes) {
      if (affixIds.has(af.id)) {
        errors.push(`[data/names/place-parts.yaml] 接辞 id "${af.id}" が重複しています`);
      } else {
        affixIds.add(af.id);
      }
      if (allowedTags.size > 0) {
        for (const tag of af.tags) {
          if (!allowedTags.has(tag)) {
            errors.push(`[data/names/place-parts.yaml] 接辞 "${af.id}" に未定義タグ "${tag}" が使用されています`);
          }
        }
        for (const tag of af.required_stem_tags) {
          if (!allowedTags.has(tag)) {
            errors.push(
              `[data/names/place-parts.yaml] 接辞 "${af.id}" の required_stem_tags に未定義タグ "${tag}" が使用されています`,
            );
          }
        }
        for (const tag of af.excluded_stem_tags) {
          if (!allowedTags.has(tag)) {
            errors.push(
              `[data/names/place-parts.yaml] 接辞 "${af.id}" の excluded_stem_tags に未定義タグ "${tag}" が使用されています`,
            );
          }
        }
      }
      if (
        af.min_stem_length !== undefined &&
        af.max_stem_length !== undefined &&
        af.min_stem_length > af.max_stem_length
      ) {
        errors.push(
          `[data/names/place-parts.yaml] 接辞 "${af.id}" の min_stem_length (${af.min_stem_length}) が max_stem_length (${af.max_stem_length}) を超えています`,
        );
      }
    }
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code !== 'ENOENT') {
      errors.push(`[data/names/place-parts.yaml] 読み込み・検証エラー: ${String(err)}`);
    }
  }

  return { tagsConfig, records, placeParts, errors, warnings, kanjiUsability };
}
