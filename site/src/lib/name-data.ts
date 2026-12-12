import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { evaluateKanjiUsability, type KanjiUsability } from '../../../schema/kanji-usability.js';
import {
  givenNameRecordSchema,
  nameTagsConfigSchema,
  placePartsConfigSchema,
  placeRecordSchema,
  surnameRecordSchema,
  type GivenNameRecord,
  type NameTagDefinition,
  type PlacePartsConfig,
  type PlaceRecord,
  type SurnameRecord,
} from '../../../schema/name.js';

export type EnrichedSurnameRecord = SurnameRecord & { kanjiUsability?: KanjiUsability };
export type EnrichedGivenNameRecord = GivenNameRecord & { kanjiUsability?: KanjiUsability };
export type EnrichedPlaceRecord = PlaceRecord & { kanjiUsability?: KanjiUsability };
export type EnrichedNameRecord =
  | EnrichedSurnameRecord
  | EnrichedGivenNameRecord
  | EnrichedPlaceRecord;

export interface NameDataset {
  tags: NameTagDefinition[];
  surnames: EnrichedSurnameRecord[];
  givenNames: EnrichedGivenNameRecord[];
  places: EnrichedPlaceRecord[];
  placeParts: PlacePartsConfig;
}

function resolveRepoRoot(): string {
  const candidates = [
    process.cwd(),
    path.resolve(process.cwd(), '..'),
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..'),
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..'),
  ];
  for (const dir of candidates) {
    if (existsSync(path.join(dir, 'data', 'names', 'tags.yaml'))) {
      return dir;
    }
  }
  return path.resolve(process.cwd(), '..');
}

async function readJsonl<T>(filePath: string, parse: (raw: unknown) => T): Promise<T[]> {
  const content = await fs.readFile(filePath, 'utf-8');
  const results: T[] = [];
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    results.push(parse(JSON.parse(trimmed)));
  }
  return results;
}

let cachedDataset: Promise<NameDataset> | null = null;

/**
 * リポジトリルートの data/names/ から公開済み（status === 'published'）の名前データを読み込む
 */
export function loadNameDataset(repoRoot?: string): Promise<NameDataset> {
  if (!repoRoot && cachedDataset) {
    return cachedDataset;
  }

  const loader = (async () => {
    const resolvedRoot = repoRoot ?? resolveRepoRoot();
    const namesDir = path.join(resolvedRoot, 'data', 'names');

    const [rawTags, rawPlaceParts, surnames, givenNames, places] = await Promise.all([
      fs.readFile(path.join(namesDir, 'tags.yaml'), 'utf-8'),
      fs.readFile(path.join(namesDir, 'place-parts.yaml'), 'utf-8'),
      readJsonl(path.join(namesDir, 'surnames.jsonl'), (o) => surnameRecordSchema.parse(o)),
      readJsonl(path.join(namesDir, 'given-names.jsonl'), (o) => givenNameRecordSchema.parse(o)),
      readJsonl(path.join(namesDir, 'places.jsonl'), (o) => placeRecordSchema.parse(o)),
    ]);

    const tagsConfig = nameTagsConfigSchema.parse(YAML.parse(rawTags));
    const placeParts = placePartsConfigSchema.parse(YAML.parse(rawPlaceParts));

    return {
      tags: tagsConfig.tags,
      surnames: surnames
        .filter((r) => r.status === 'published')
        .map((r) => ({ ...r, kanjiUsability: evaluateKanjiUsability(r.text) })),
      givenNames: givenNames
        .filter((r) => r.status === 'published')
        .map((r) => ({ ...r, kanjiUsability: evaluateKanjiUsability(r.text) })),
      places: places
        .filter((r) => r.status === 'published')
        .map((r) => ({ ...r, kanjiUsability: evaluateKanjiUsability(r.text) })),
      placeParts,
    };
  })();

  if (!repoRoot) {
    cachedDataset = loader;
  }
  return loader;
}
