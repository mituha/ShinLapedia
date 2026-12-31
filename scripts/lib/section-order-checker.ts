export interface SectionOrderWarning {
  line: number;
  message: string;
  text: string;
}

/**
 * 記事節の標準順序（2026-12-13 開発者決定、tasks/add-entries.md）。
 * 辞典として提供される項目を先に、閲覧者コメントやげんじゃメモは後ろに置く。
 * 概要 → 説明／意味 → 各論の節 → 例文（人物はセリフ・口癖）
 *   → フレーバーテキスト → 関連項目 → 閲覧者コメント → げんじゃメモ
 *
 * 未知の見出しは各論として扱い、警告対象にしない（記事固有の節を妨げないため）。
 * 鑑定結果は説明と同格とし、概要の直後に置いてよい（アンメモ鑑定風ブロック）。
 */
const SECTION_RANKS = new Map<string, number>([
  ['概要', 0],
  ['解説', 1],
  ['説明', 1],
  ['意味', 1],
  ['鑑定結果', 1],
  // 各論の節（既知のもののみ。未知の見出しは警告対象外）
  ['詳細', 2],
  ['語源', 2],
  ['性格', 2],
  ['能力・特技', 2],
  ['弱点・苦手', 2],
  ['弱点・対処法', 2],
  ['趣味・好物', 2],
  ['背景・経歴', 2],
  ['登場', 2],
  ['登場・初登場', 2],
  ['名前の由来', 2],
  ['対応作品', 2],
  ['公開ページ（カクヨム）', 2],
  ['例文', 3],
  ['セリフ・口癖', 3],
  ['フレーバーテキスト', 4],
  ['関連項目', 5],
  ['類義語', 5],
  ['対義語', 5],
  ['出典', 5],
  ['参考', 5],
  ['閲覧者コメント', 6],
  ['メモ', 7],
  ['げんじゃメモ', 7],
  ['追記メモ', 7],
]);

const RANK_LABELS = [
  '概要',
  '解説／説明',
  '各論の節',
  '例文／セリフ・口癖',
  'フレーバーテキスト',
  '関連項目',
  '閲覧者コメント',
  'メモ',
];

export function sectionRank(heading: string): number | null {
  const rank = SECTION_RANKS.get(heading);
  if (rank !== undefined) return rank;
  // 世界観ごとの解説・語義節は「解説／説明」と同格
  if (heading.startsWith('解説（') || heading.startsWith('意味（')) return 1;
  // モンスター／アイテム推奨項目の複合見出しは各論
  if (heading.startsWith('分類・') || heading.startsWith('種別・')) return 2;
  return null;
}

/**
 * 記事 Markdown の H2 節順序が標準順序から大きく外れていないか警告する。
 * 既知の節同士の逆転のみを対象とし、未知の見出しは無視する。
 */
export function checkEntrySectionOrder(rawMarkdown: string): SectionOrderWarning[] {
  const warnings: SectionOrderWarning[] = [];
  const lines = rawMarkdown.split(/\r?\n/);

  let idx = 0;
  if (lines[0]?.trim() === '---') {
    idx = 1;
    while (idx < lines.length && lines[idx]?.trim() !== '---') idx += 1;
    if (idx < lines.length) idx += 1;
  }

  let inCodeBlock = false;
  let maxRank = -1;
  let maxHeading = '';

  for (; idx < lines.length; idx += 1) {
    const trimmed = (lines[idx] ?? '').trim();
    if (/^```/.test(trimmed) || /^~~~/.test(trimmed)) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (inCodeBlock) continue;

    const h2Match = trimmed.match(/^##\s+(.+)$/);
    if (!h2Match) continue;
    const heading = h2Match[1].trim();
    const rank = sectionRank(heading);
    if (rank === null) continue;

    if (rank < maxRank) {
      warnings.push({
        line: idx + 1,
        message:
          `節順序が標準順序から外れています（「## ${heading}」は「## ${maxHeading}」より前に置いてください。` +
          `標準順序: ${RANK_LABELS.join(' → ')}）`,
        text: trimmed,
      });
    } else {
      maxRank = rank;
      maxHeading = heading;
    }
  }

  return warnings;
}
