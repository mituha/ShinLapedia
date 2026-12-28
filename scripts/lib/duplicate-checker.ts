import { getPrimaryReading, normalizeEntryId } from '../../schema/entry.js';
import type { NameRecord } from '../../schema/name.js';
import type { LoadedEntry } from './content-loader.js';

function normalizeReading(value: string): string {
  return value
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

/**
 * 記事間の重複・類似（同カテゴリ内 reading 重複、synonyms と別記事 lemma/id の衝突、
 * synonyms への自己参照・自分の読みの混入）を検出し警告を返す
 */
export function checkEntryDuplicates(entries: LoadedEntry[]): string[] {
  const warnings: string[] = [];

  // 1. 同カテゴリ内の代表読み（主読み）重複
  const catReadingMap = new Map<string, string>();
  for (const entry of entries) {
    const { category } = entry.frontmatter;
    const reading = getPrimaryReading(entry.frontmatter, entry.body);
    if (!reading) continue;
    const key = `${category}:${normalizeReading(reading)}`;
    const prev = catReadingMap.get(key);
    if (prev) {
      warnings.push(
        `[${entry.fileName}] 同カテゴリ（${category}）内で reading "${reading}" が ${prev} と重複しています`,
      );
    } else {
      catReadingMap.set(key, entry.fileName);
    }
  }

  // 2. synonyms と別記事の lemma / id の衝突
  const lemmaToFile = new Map<string, { fileName: string; id: string }>();
  for (const entry of entries) {
    const { id, lemma } = entry.frontmatter;
    lemmaToFile.set(normalizeEntryId(id), { fileName: entry.fileName, id });
    lemmaToFile.set(normalizeEntryId(lemma), { fileName: entry.fileName, id });
  }

  for (const entry of entries) {
    for (const syn of entry.frontmatter.synonyms) {
      const normSyn = normalizeEntryId(syn);
      const hit = lemmaToFile.get(normSyn);
      if (hit && hit.id !== entry.frontmatter.id) {
        warnings.push(
          `[${entry.fileName}] synonym "${syn}" が別記事 ${hit.fileName} の見出し語/ID と衝突しています`,
        );
      }
    }
  }

  // 3. synonyms への自己参照（自分の id / lemma）・自分の代表読みの混入
  for (const entry of entries) {
    const { id, lemma } = entry.frontmatter;
    const reading = getPrimaryReading(entry.frontmatter, entry.body);
    const selfIds = new Set([normalizeEntryId(id), normalizeEntryId(lemma)]);
    for (const syn of entry.frontmatter.synonyms) {
      if (selfIds.has(normalizeEntryId(syn))) {
        warnings.push(
          `[${entry.fileName}] synonym "${syn}" が自分自身（id/lemma）を指しています`,
        );
      } else if (reading && normalizeReading(syn) === normalizeReading(reading)) {
        warnings.push(
          `[${entry.fileName}] synonym "${syn}" が自分の reading "${reading}" と重複しています`,
        );
      }
    }
  }

  return warnings;
}

/**
 * 名前データの重複・類似（同種別内 text 重複、reading + kind の重複）を検出し警告を返す
 */
export function checkNameDuplicates(records: NameRecord[]): string[] {
  const warnings: string[] = [];
  const kindTextMap = new Map<string, string>();
  const kindReadingMap = new Map<string, { id: string; text: string }>();

  for (const rec of records) {
    const textKey = `${rec.kind}:${rec.text.normalize('NFC').trim()}`;
    const prevText = kindTextMap.get(textKey);
    if (prevText) {
      warnings.push(
        `[data/names/${rec.id}] 同種別（${rec.kind}）内で text "${rec.text}" が ${prevText} と重複しています`,
      );
    } else {
      kindTextMap.set(textKey, rec.id);
    }

    const readingKey = `${rec.kind}:${normalizeReading(rec.reading)}`;
    const prevReading = kindReadingMap.get(readingKey);
    if (prevReading) {
      warnings.push(
        `[data/names/${rec.id}] 同種別（${rec.kind}）内で reading "${rec.reading}"（${rec.text}）が ${prevReading.id}（${prevReading.text}）と重複しています`,
      );
    } else {
      kindReadingMap.set(readingKey, { id: rec.id, text: rec.text });
    }
  }

  return warnings;
}
