import { getPrimaryReading, normalizeEntryId } from '../../../schema/entry.js';
import { normalizeEntryWorlds, type WorldId } from '../../../schema/world.js';
import { stripDuplicateHeader } from './markdown.js';
import { stripRuby } from './ruby.js';
import type { WikiEntry } from './wiki-data.js';

export interface PersonDirectoryRow {
  id: string;
  lemma: string;
  reading: string;
  affiliation: string;
  role: string;
  relationCount: number;
  summary: string;
}

export interface PersonDirectoryGroup {
  affiliation: string;
  members: PersonDirectoryRow[];
}

export interface PersonDirectoryResult {
  totalCount: number;
  groups: PersonDirectoryGroup[];
}

export interface BuildPersonDirectoryOptions {
  /** 指定するとその世界観に属する人物のみ抽出（配列 world の複数所属に対応）。省略時は全世界観横断 */
  worldId?: WorldId;
  /** 概要の最大文字数（既定: 72） */
  maxSummaryLength?: number;
}

const OTHER_AFFILIATION = 'その他';

function cleanPlainText(raw: string): string {
  let text = raw;
  // リンク記法を表示テキストへ展開
  text = text.replace(/!\[\[[^\]]+\]\]/g, ' ');
  text = text.replace(/!\[[^\]]*\]\([^)]+\)/g, ' ');
  text = text.replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?\|([^\]]+)\]\]/g, '$2');
  text = text.replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?\]\]/g, '$1');
  text = text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  // Markdown 装飾記号を除去
  text = text.replace(/^>\s?/gm, '');
  text = text.replace(/[*_`~]/g, '');
  // カクヨム記法ルビ・傍点記号を除去
  text = stripRuby(text);
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * 人物記事の「## 概要」節（なければ冒頭段落）から冒頭 1 文を抽出する。
 * 本文が空の場合は profile.role / profile.affiliation からフォールバックする。
 */
export function extractEntrySummary(entry: WikiEntry, maxLength = 72): string {
  const cleanedBody = stripDuplicateHeader(entry.body, entry.frontmatter.lemma);
  const lines = cleanedBody.split(/\r?\n/);

  // 1. 「## 概要」節の本文行を優先抽出
  let inSummary = false;
  const summaryLines: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^##\s+概要\b/.test(trimmed)) {
      inSummary = true;
      continue;
    }
    if (inSummary) {
      if (/^##\s+/.test(trimmed)) break;
      if (trimmed && !/^[-*+]\s+/.test(trimmed)) {
        summaryLines.push(trimmed);
      } else if (summaryLines.length > 0) {
        break;
      }
    }
  }

  // 2. 「## 概要」が見つからなければ最初の非見出し段落を使う
  let rawParagraph = summaryLines.join(' ');
  if (!rawParagraph) {
    const fallbackLines: string[] = [];
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        if (fallbackLines.length > 0) break;
        continue;
      }
      if (/^#{1,6}\s+/.test(trimmed) || /^[-*+]\s+/.test(trimmed) || /^---+$/.test(trimmed)) {
        if (fallbackLines.length > 0) break;
        continue;
      }
      fallbackLines.push(trimmed);
    }
    rawParagraph = fallbackLines.join(' ');
  }

  let plain = cleanPlainText(rawParagraph);

  // 3. 本文が取れなければ profile からフォールバック
  if (!plain) {
    const fallbackParts = [entry.frontmatter.profile?.role, entry.frontmatter.profile?.affiliation]
      .filter((v): v is string => Boolean(v && v.trim()))
      .map((v) => v.trim());
    plain = fallbackParts.join(' / ');
  }

  if (!plain) return '';

  // 最初の「。」までを 1 文として切り出す
  const periodIdx = plain.indexOf('。');
  const firstSentence = periodIdx >= 0 ? plain.slice(0, periodIdx + 1) : plain;

  if (firstSentence.length <= maxLength) {
    return firstSentence;
  }
  return `${firstSentence.slice(0, maxLength)}…`;
}

/**
 * 公開記事群から人物一覧（所属グループ別・関係数降順→五十音順）を構築する再利用可能な純粋関数
 * - worldId 指定時はその世界観に属する人物のみ抽出（world 配列の複数所属に対応）
 * - 関係数は相関図と整合させるため、本人の relations＋対象集合内の他人物から本人への relations の
 *   双方向ユニーク相手数として算出する
 */
export function buildPersonDirectory(
  entries: WikiEntry[],
  options: BuildPersonDirectoryOptions = {},
): PersonDirectoryResult {
  const { worldId, maxSummaryLength = 72 } = options;

  const targetPersons = entries.filter((e) => {
    if (e.frontmatter.status !== 'published') return false;
    if (e.frontmatter.category !== '人物') return false;
    if (worldId) {
      return normalizeEntryWorlds(e.frontmatter.world).includes(worldId);
    }
    return true;
  });

  if (targetPersons.length === 0) {
    return { totalCount: 0, groups: [] };
  }

  // 双方向ユニーク関係相手セットを構築（相関図の接続数と整合）
  const targetIdSet = new Set(targetPersons.map((p) => p.frontmatter.id));
  const peerMap = new Map<string, Set<string>>();
  for (const p of targetPersons) {
    peerMap.set(p.frontmatter.id, new Set());
  }

  for (const p of targetPersons) {
    const selfId = p.frontmatter.id;
    const selfPeers = peerMap.get(selfId)!;
    for (const rel of p.frontmatter.relations ?? []) {
      const peerId = normalizeEntryId(rel.target);
      if (!peerId || peerId === selfId) continue;
      selfPeers.add(peerId);
      // 相手も対象人物に含まれる場合は逆方向の接続もカウント
      if (targetIdSet.has(peerId)) {
        peerMap.get(peerId)?.add(selfId);
      }
    }
  }

  // 所属（profile.affiliation）ごとにグルーピング
  const groupMap = new Map<string, PersonDirectoryRow[]>();
  for (const p of targetPersons) {
    const fm = p.frontmatter;
    const rawAff = fm.profile?.affiliation?.trim() ?? '';
    const groupKey = rawAff || OTHER_AFFILIATION;
    const row: PersonDirectoryRow = {
      id: fm.id,
      lemma: fm.lemma,
      reading: getPrimaryReading(fm, p.body),
      affiliation: rawAff,
      role: fm.profile?.role?.trim() ?? '',
      relationCount: peerMap.get(fm.id)?.size ?? 0,
      summary: extractEntrySummary(p, maxSummaryLength),
    };
    const list = groupMap.get(groupKey) ?? [];
    list.push(row);
    groupMap.set(groupKey, list);
  }

  // グループ内ソート: 関係数降順 → 五十音順（reading || lemma）
  const sortKey = (r: PersonDirectoryRow) => (r.reading || r.lemma).normalize('NFC');
  for (const list of groupMap.values()) {
    list.sort((a, b) => b.relationCount - a.relationCount || sortKey(a).localeCompare(sortKey(b), 'ja'));
  }

  // グループ順: 人数降順 → 五十音順。ただし「その他」は常に末尾
  const groups: PersonDirectoryGroup[] = [...groupMap.entries()]
    .sort(([affA, listA], [affB, listB]) => {
      if (affA === OTHER_AFFILIATION && affB !== OTHER_AFFILIATION) return 1;
      if (affB === OTHER_AFFILIATION && affA !== OTHER_AFFILIATION) return -1;
      return listB.length - listA.length || affA.localeCompare(affB, 'ja');
    })
    .map(([affiliation, members]) => ({ affiliation, members }));

  return {
    totalCount: targetPersons.length,
    groups,
  };
}
