import type { EntryAuthor } from '../../schema/entry.js';

export interface StyleWarning {
  line: number;
  message: string;
  text: string;
}

const SKIP_BODY_SECTIONS = new Set([
  // 概要は辞典文体（常体・定義形、著者の語尾なし）。2026-12-12 決定で新規・修正分から適用し、
  // 既存記事の一括変換はしないため、概要内の「ぱう」「わん」有無は警告対象にしない
  '概要',
  '例文',
  // 人物記事のセリフ抜粋は原文ママのため語尾チェック対象外（解説は著者文体で書く運用）
  'セリフ・口癖',
  '関連項目',
  '類義語',
  '対義語',
  '出典',
  '参考',
  '閲覧者コメント',
  // フレーバーテキストは通常文体（著者の語尾なし）。2026-12-13 決定、tasks/add-flavor.md
  'フレーバーテキスト',
  'メモ',
  '追記メモ',
]);
const TARGET_BODY_SECTIONS = new Set([
  '説明',
  '意味',
  '解説',
  '詳細',
  '語源',
  // 人物記事フォーマットの本文節（docs/dev/09）
  '性格',
  '能力・特技',
  '弱点・苦手',
  '趣味・好物',
  '背景・経歴',
  '登場',
  '登場・初登場',
  '名前の由来',
]);

function isExcludedLine(trimmed: string): boolean {
  if (!trimmed) return true;
  if (/^#{1,6}\s/.test(trimmed)) return true; // 見出し
  if (/^[-*+]\s/.test(trimmed)) return true; // 箇条書き
  if (/^\d+[.)]\s/.test(trimmed)) return true; // 番号付き箇条書き
  if (/^>/.test(trimmed)) return true; // 引用
  if (/^\|/.test(trimmed)) return true; // テーブル
  if (/^([-*_])\1{2,}$/.test(trimmed)) return true; // 水平線
  if (/^!\[/.test(trimmed)) return true; // 画像
  if (/[：:]$/.test(trimmed)) return true; // コロン終わりの小見出し・ラベル行
  // リンク専用行（[[...]] または [...](...) のみ）
  if (/^(\[\[[^\]]+\]\]|\[[^\]]+\]\([^)]+\))$/.test(trimmed)) return true;
  return false;
}

/**
 * 末尾の句読点・感嘆符・閉じ括弧等を取り除いた文末コアを返す
 */
function stripTrailingPunctuation(line: string): string {
  return line.replace(/[。．.！!？?♪〜～\s」』）)\]]+$/u, '');
}

export interface CheckEntryStyleOptions {
  /** 本文の追記・修正に関わった別筆者（指定時は語尾混在を許容し破綻表現のみ検出） */
  contributors?: readonly EntryAuthor[];
}

/**
 * 記事の Markdown 原文と著者（author）に対して文体チェックを実行し、警告一覧を返す
 */
export function checkEntryStyle(
  rawMarkdown: string,
  author?: EntryAuthor,
  options?: CheckEntryStyleOptions,
): StyleWarning[] {
  const warnings: StyleWarning[] = [];
  const hasMultipleAuthors = (options?.contributors ?? []).some((c) => c !== author);
  const lines = rawMarkdown.split(/\r?\n/);

  let idx = 0;
  // 先頭 frontmatter ブロックをスキップ（行番号は 1-based で正確に保持）
  if (lines[0]?.trim() === '---') {
    idx = 1;
    while (idx < lines.length && lines[idx]?.trim() !== '---') {
      idx += 1;
    }
    if (idx < lines.length) {
      idx += 1; // 閉じ --- の次行へ
    }
  }

  let currentSection = '';
  let inCodeBlock = false;

  for (; idx < lines.length; idx += 1) {
    const lineNum = idx + 1;
    const rawLine = lines[idx] ?? '';
    const trimmed = rawLine.trim();

    if (/^```/.test(trimmed)) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (inCodeBlock) continue;

    const h2Match = trimmed.match(/^##\s+(.+)$/);
    if (h2Match) {
      currentSection = h2Match[1].trim();
      continue;
    }

    // 1. 「## 例文」節に「ぱう」が含まれていたら警告（author の有無に関わらず検出）
    if (currentSection === '例文') {
      if (trimmed && !/^#{1,6}\s/.test(trimmed) && trimmed.includes('ぱう')) {
        warnings.push({
          line: lineNum,
          message: '「## 例文」節に「ぱう」が含まれています（例文は通常文体で記述してください）',
          text: trimmed,
        });
      }
      continue;
    }

    // 2. 本文（概要・説明など）の語尾チェック（author が genja / nekono-wanta / merlin の記事が対象）
    if (!author || author === 'developer') continue;
    if (!currentSection) continue;

    // 複数著者（contributors あり）の場合は文体混在（ぱう／わん残存＋常体追記等）を許容し、
    // 明確な破綻表現（二重語尾・不自然な接続）のみ警告する
    if (hasMultipleAuthors) {
      const isTarget = currentSection === '概要' || TARGET_BODY_SECTIONS.has(currentSection);
      if (!isTarget || isExcludedLine(trimmed)) continue;
      const core = stripTrailingPunctuation(trimmed);
      if (!core) continue;
      if (/(だぱう|ですぱう)$/.test(core)) {
        warnings.push({
          line: lineNum,
          message: 'げんじゃ文体の二重語尾（だぱう／ですぱう）が検出されました',
          text: trimmed,
        });
      } else if (/わん[よね]$/.test(core)) {
        warnings.push({
          line: lineNum,
          message:
            '猫乃わん太文体の不自然な接続（わんよ／わんね）が検出されました（「〜わん。」の形に寄せてください）',
          text: trimmed,
        });
      }
      continue;
    }

    // merlin は辞典文体（常体）のため、概要および本文各節で「ぱう」「わん」語尾の混入のみ警告する
    if (author === 'merlin') {
      const isMerlinTarget =
        currentSection === '概要' || TARGET_BODY_SECTIONS.has(currentSection);
      if (!isMerlinTarget || isExcludedLine(trimmed)) continue;
      const core = stripTrailingPunctuation(trimmed);
      if (!core) continue;
      if (/(ぱう|わん)[ねよか]?$/.test(core)) {
        warnings.push({
          line: lineNum,
          message:
            'author: merlin の本文行にキャラクター語尾（ぱう／わん）が含まれています（辞典文体・常体で記述してください）',
          text: trimmed,
        });
      }
      continue;
    }

    if (SKIP_BODY_SECTIONS.has(currentSection)) continue;
    if (!TARGET_BODY_SECTIONS.has(currentSection)) continue;
    if (isExcludedLine(trimmed)) continue;

    const core = stripTrailingPunctuation(trimmed);
    if (!core) continue;

    if (author === 'genja') {
      if (/(だぱう|ですぱう)$/.test(core)) {
        warnings.push({
          line: lineNum,
          message: 'げんじゃ文体の二重語尾（だぱう／ですぱう）が検出されました',
          text: trimmed,
        });
      } else if (!/ぱう[ねよか]?$/.test(core)) {
        warnings.push({
          line: lineNum,
          message: 'author: genja の本文行が「ぱう」語尾で終わっていません',
          text: trimmed,
        });
      }
    } else if (author === 'nekono-wanta') {
      if (/わん[よね]$/.test(core)) {
        warnings.push({
          line: lineNum,
          message: '猫乃わん太文体の不自然な接続（わんよ／わんね）が検出されました（「〜わん。」の形に寄せてください）',
          text: trimmed,
        });
      } else if (!/わん[ねよか]?$/.test(core)) {
        warnings.push({
          line: lineNum,
          message: 'author: nekono-wanta の本文行が「わん」語尾で終わっていません',
          text: trimmed,
        });
      }
    }
  }

  return warnings;
}
