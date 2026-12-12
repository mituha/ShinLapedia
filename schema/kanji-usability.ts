import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface KanjiUsability {
  /** 全文字が戸籍の「名」に使用可能なら true */
  usable: boolean;
  /** 使用不可の文字（重複除去・出現順） */
  unusableChars: string[];
}

export interface KanjiUsabilityDetail extends KanjiUsability {
  /** 漢字・かな・踊り字以外の文字（記号・英字等。validate の警告対象） */
  nonStandardChars: string[];
}

export interface KanjiTableMeta {
  joyoCount: number;
  joyoVariantsCount: number;
  jinmeiyoCount: number;
  totalCount: number;
  lastAmended: string;
  fetchedAt: string;
  sources: Array<{ name: string; url: string }>;
  note: string;
}

interface JinmeiyoKanjiFile {
  meta: KanjiTableMeta;
  joyo: string[];
  joyoVariants: string;
  jinmeiyo: string[];
}

function resolveKanjiDataPath(): string {
  const candidates = [
    fileURLToPath(new URL('../data/kanji/jinmeiyo-kanji.json', import.meta.url)),
    path.join(process.cwd(), 'data', 'kanji', 'jinmeiyo-kanji.json'),
    path.resolve(process.cwd(), '..', 'data', 'kanji', 'jinmeiyo-kanji.json'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error(`人名漢字参照データが見つかりません: ${candidates.join(', ')}`);
}

const rawFile = JSON.parse(fs.readFileSync(resolveKanjiDataPath(), 'utf-8')) as JinmeiyoKanjiFile;

const JOYO_SET = new Set<string>([...rawFile.joyo.join('')]);
const JOYO_VARIANT_SET = new Set<string>([...rawFile.joyoVariants]);
const JINMEIYO_SET = new Set<string>([...rawFile.jinmeiyo.join('')]);
const ALLOWED_KANJI_SET = new Set<string>([...JOYO_SET, ...JOYO_VARIANT_SET, ...JINMEIYO_SET]);

/**
 * ひらがな・カタカナ・長音符「ー」・踊り字の判定
 * - 戸籍法施行規則第60条第4号により、ひらがな・カタカナ・長音符「ー」および
 *   繰り返し符号「々」「ゝ」「ゞ」「ヽ」「ヾ」は戸籍の名に使用可能とされている
 *   （実務上は先頭文字不可などの細則があるが、本ツールでは文字種として使用可として扱う）。
 */
const ALLOWED_KANA_OR_ITERATION_REGEX = /^[\u3041-\u3096\u30A1-\u30F6ー々ゝゞヽヾ]$/u;

/** CJK 統合漢字（拡張領域含む）の判定 */
const HAN_CHAR_REGEX = /^\p{Script=Han}$/u;

export function getKanjiTableMeta(): KanjiTableMeta {
  return rawFile.meta;
}

export function getKanjiSets(): {
  joyo: ReadonlySet<string>;
  joyoVariants: ReadonlySet<string>;
  jinmeiyo: ReadonlySet<string>;
  allAllowed: ReadonlySet<string>;
} {
  return {
    joyo: JOYO_SET,
    joyoVariants: JOYO_VARIANT_SET,
    jinmeiyo: JINMEIYO_SET,
    allAllowed: ALLOWED_KANJI_SET,
  };
}

/**
 * 名前表記（text）の各文字について、日本の戸籍の「名」として使用可能かを詳細判定する
 */
export function evaluateKanjiUsabilityDetail(text: string): KanjiUsabilityDetail {
  const normalized = text.normalize('NFC');
  const unusableChars: string[] = [];
  const nonStandardChars: string[] = [];
  const seenUnusable = new Set<string>();
  const seenNonStandard = new Set<string>();

  for (const ch of normalized) {
    if (ALLOWED_KANA_OR_ITERATION_REGEX.test(ch)) {
      continue;
    }
    if (HAN_CHAR_REGEX.test(ch)) {
      if (!ALLOWED_KANJI_SET.has(ch) && !seenUnusable.has(ch)) {
        seenUnusable.add(ch);
        unusableChars.push(ch);
      }
      continue;
    }
    // 記号・英字・スペース等の想定外文字（使用不可扱い＋validate 警告対象）
    if (!seenUnusable.has(ch)) {
      seenUnusable.add(ch);
      unusableChars.push(ch);
    }
    if (!seenNonStandard.has(ch)) {
      seenNonStandard.add(ch);
      nonStandardChars.push(ch);
    }
  }

  return {
    usable: unusableChars.length === 0,
    unusableChars,
    nonStandardChars,
  };
}

/**
 * 名前表記（text）の戸籍「名」使用可否（配信・UI 用の簡潔な結果）を返す
 */
export function evaluateKanjiUsability(text: string): KanjiUsability {
  const { usable, unusableChars } = evaluateKanjiUsabilityDetail(text);
  return { usable, unusableChars };
}
