import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import { entryFrontmatterSchema } from '../../schema/entry.js';
import { nameRecordSchema } from '../../schema/name.js';

export interface EntryPromoteResult {
  updated: string;
  changed: boolean;
  previousStatus: string;
}

export interface NamePromoteResult {
  updated: string;
  promotedIds: string[];
  alreadyPublishedIds: string[];
}

export interface DraftSummary {
  entries: Array<{ id: string; lemma: string; category: string; filePath: string }>;
  names: Array<{ id: string; kind: string; text: string; reading: string; filePath: string }>;
}

const NAME_FILES = ['surnames.jsonl', 'given-names.jsonl', 'places.jsonl'] as const;

/**
 * Wiki 記事 Markdown の frontmatter 内の status を draft -> published へ昇格し、updated_at を更新する
 */
export function promoteEntryMarkdown(markdown: string, today: string): EntryPromoteResult {
  const parsed = matter(markdown);
  const validated = entryFrontmatterSchema.parse(parsed.data);

  if (validated.status === 'published') {
    return { updated: markdown, changed: false, previousStatus: 'published' };
  }

  const fmMatch = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fmMatch) {
    throw new Error('frontmatter ブロックが見つかりません');
  }

  const eol = markdown.includes('\r\n') ? '\r\n' : '\n';
  let fmBody = fmMatch[1];

  if (/^status:\s*.*$/m.test(fmBody)) {
    fmBody = fmBody.replace(/^status:\s*.*$/m, 'status: published');
  } else {
    fmBody = `${fmBody}${eol}status: published`;
  }

  if (/^updated_at:\s*.*$/m.test(fmBody)) {
    fmBody = fmBody.replace(/^updated_at:\s*.*$/m, `updated_at: "${today}"`);
  } else {
    fmBody = `${fmBody}${eol}updated_at: "${today}"`;
  }

  const updated = markdown.replace(fmMatch[0], `---${eol}${fmBody}${eol}---`);

  // 変換後もスキーマ適合であることを検証
  const reParsed = matter(updated);
  const reValidated = entryFrontmatterSchema.parse(reParsed.data);
  if (reValidated.status !== 'published') {
    throw new Error('status の published への更新に失敗しました');
  }

  return { updated, changed: true, previousStatus: validated.status };
}

/**
 * 名前データ JSONL 内の指定 ID を draft -> published へ昇格する
 */
export function promoteNameJsonl(jsonlText: string, targetIds: Set<string>): NamePromoteResult {
  const eol = jsonlText.includes('\r\n') ? '\r\n' : '\n';
  const hasTrailingNewline = jsonlText.endsWith('\n');
  const lines = jsonlText.split(/\r?\n/);
  const promotedIds: string[] = [];
  const alreadyPublishedIds: string[] = [];

  const updatedLines = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed) {
      return line;
    }
    const raw = JSON.parse(trimmed) as Record<string, unknown>;
    const record = nameRecordSchema.parse(raw);
    if (!targetIds.has(record.id)) {
      return line;
    }
    if (record.status === 'published') {
      alreadyPublishedIds.push(record.id);
      return line;
    }
    const nextRecord = { ...raw, status: 'published' };
    nameRecordSchema.parse(nextRecord);
    promotedIds.push(record.id);
    return JSON.stringify(nextRecord);
  });

  let updated = updatedLines.join(eol);
  if (hasTrailingNewline && !updated.endsWith('\n')) {
    updated += eol;
  }

  return { updated, promotedIds, alreadyPublishedIds };
}

/**
 * リポジトリ内の全 draft 記事・名前データを一覧取得する
 */
export function listDraftItems(repoRoot: string): DraftSummary {
  const entriesDir = path.join(repoRoot, 'content', 'entries');
  const entries: DraftSummary['entries'] = [];

  if (fs.existsSync(entriesDir)) {
    const files = fs
      .readdirSync(entriesDir)
      .filter((f) => f.endsWith('.md'))
      .sort((a, b) => a.localeCompare(b, 'ja'));

    for (const file of files) {
      const filePath = path.join(entriesDir, file);
      const content = fs.readFileSync(filePath, 'utf8');
      const parsed = matter(content);
      const data = entryFrontmatterSchema.parse(parsed.data);
      if (data.status === 'draft') {
        entries.push({
          id: data.id,
          lemma: data.lemma,
          category: data.category,
          filePath,
        });
      }
    }
  }

  const namesDir = path.join(repoRoot, 'data', 'names');
  const names: DraftSummary['names'] = [];

  for (const fileName of NAME_FILES) {
    const filePath = path.join(namesDir, fileName);
    if (!fs.existsSync(filePath)) continue;
    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const record = nameRecordSchema.parse(JSON.parse(trimmed));
      if (record.status === 'draft') {
        names.push({
          id: record.id,
          kind: record.kind,
          text: record.text,
          reading: record.reading,
          filePath,
        });
      }
    }
  }

  return { entries, names };
}
