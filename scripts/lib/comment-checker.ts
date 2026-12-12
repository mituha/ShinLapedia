import type { CommenterRecord } from '../../schema/commenter.js';
import { isSpecificWorld, normalizeEntryWorlds, type WorldId } from '../../schema/world.js';
import type { LoadedEntry } from './content-loader.js';

export interface UnregisteredSignerIssue {
  fileName: string;
  entryId: string;
  signer: string;
}

export interface CrossWorldCommentInfo {
  fileName: string;
  entryId: string;
  entryWorlds: WorldId[];
  commenterName: string;
  commenterWorld: WorldId;
}

export interface CommentCheckResult {
  unregisteredSigners: UnregisteredSignerIssue[];
  crossWorldComments: CrossWorldCommentInfo[];
}

/**
 * カクヨム記法のルビ（|漢字《ルビ》 / 漢字《ルビ》）を除去して比較用文字列へ正規化する
 */
function stripRubyForMatch(text: string): string {
  return text
    .replace(/\|([^|《》\n]+)《[^《》\n]+》/g, '$1')
    .replace(/《[^《》\n]+》/g, '')
    .normalize('NFC')
    .trim();
}

/**
 * 記事本文の `## 閲覧者コメント` 節から署名文字列（`--` の右側）を抽出する
 */
export function extractCommentSigners(body: string): string[] {
  const lines = body.split(/\r?\n/);
  let inComments = false;
  const signers: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^##\s+閲覧者コメント/.test(trimmed)) {
      inComments = true;
      continue;
    }
    if (inComments && /^##\s+/.test(trimmed)) {
      inComments = false;
      continue;
    }
    if (inComments && /^[-*+]\s+/.test(trimmed)) {
      const m = trimmed.match(/\s(?:--|\u2014)\s+(.+)$/);
      if (m && m[1]) {
        signers.push(m[1].trim());
      }
    }
  }
  return signers;
}

/**
 * 記事群の閲覧者コメント署名を名簿と照合し、
 * - 名簿未登録署名（警告対象。匿名表記は除外）
 * - 記事 world と閲覧者 world の不一致（情報表示対象。common/unknown は除外）
 * を検出する
 */
export function checkReaderCommentsAgainstRoster(
  entries: LoadedEntry[],
  commenters: CommenterRecord[],
): CommentCheckResult {
  const unregisteredSigners: UnregisteredSignerIssue[] = [];
  const crossWorldComments: CrossWorldCommentInfo[] = [];

  // 名前の長い順にソートして部分一致の誤爆を防ぐ
  const prepared = commenters
    .map((c) => ({
      record: c,
      rawName: c.name.normalize('NFC').trim(),
      plainName: stripRubyForMatch(c.name),
    }))
    .sort((a, b) => b.plainName.length - a.plainName.length);

  for (const entry of entries) {
    const signers = extractCommentSigners(entry.body);
    if (signers.length === 0) continue;

    for (const signer of signers) {
      const normSigner = signer.normalize('NFC').trim();
      const plainSigner = stripRubyForMatch(signer);

      // 匿名・匿名希望を含む署名は匿名枠として未登録警告から除外
      if (/匿名/.test(plainSigner)) {
        continue;
      }

      const matched = prepared.find(
        (c) =>
          normSigner.endsWith(c.rawName) ||
          plainSigner.endsWith(c.plainName),
      );

      if (!matched) {
        unregisteredSigners.push({
          fileName: entry.fileName,
          entryId: entry.frontmatter.id,
          signer: normSigner,
        });
        continue;
      }

      const entrySpecificWorlds = normalizeEntryWorlds(entry.frontmatter.world).filter(
        isSpecificWorld,
      );
      const commenterWorld = matched.record.world;
      if (
        entrySpecificWorlds.length > 0 &&
        isSpecificWorld(commenterWorld) &&
        !entrySpecificWorlds.includes(commenterWorld)
      ) {
        crossWorldComments.push({
          fileName: entry.fileName,
          entryId: entry.frontmatter.id,
          entryWorlds: entrySpecificWorlds,
          commenterName: matched.record.name,
          commenterWorld,
        });
      }
    }
  }

  return { unregisteredSigners, crossWorldComments };
}
