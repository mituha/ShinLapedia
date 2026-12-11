import fs from 'node:fs/promises';
import path from 'node:path';
import matter from 'gray-matter';
import YAML from 'yaml';
import {
  entryFrontmatterSchema,
  type EntryFrontmatter,
} from '../../schema/entry.js';
import { extractReferences, type ExtractedReferences } from '../../schema/links.js';
import { wikiConfigSchema, type WikiConfig } from '../../schema/wiki.js';

export interface LoadedEntry {
  fileName: string;
  filePath: string;
  frontmatter: EntryFrontmatter;
  body: string;
  raw: string;
  references: ExtractedReferences;
}

export interface EntryLoadError {
  fileName: string;
  filePath: string;
  messages: string[];
}

export interface LoadEntriesResult {
  entries: LoadedEntry[];
  errors: EntryLoadError[];
}

export async function loadWikiConfig(rootDir: string): Promise<WikiConfig> {
  const wikiPath = path.join(rootDir, 'content', 'wiki.yaml');
  const raw = await fs.readFile(wikiPath, 'utf-8');
  const parsed = YAML.parse(raw);
  return wikiConfigSchema.parse(parsed);
}

export async function loadAllEntries(rootDir: string): Promise<LoadEntriesResult> {
  const entriesDir = path.join(rootDir, 'content', 'entries');
  let dirEntries: string[];
  try {
    dirEntries = await fs.readdir(entriesDir);
  } catch (err) {
    throw new Error(`content/entries ディレクトリを読み込めません: ${entriesDir} (${String(err)})`);
  }

  const mdFiles = dirEntries.filter((f) => f.toLowerCase().endsWith('.md')).sort((a, b) => a.localeCompare(b, 'ja'));
  const entries: LoadedEntry[] = [];
  const errors: EntryLoadError[] = [];

  for (const fileName of mdFiles) {
    const filePath = path.join(entriesDir, fileName);
    try {
      const raw = await fs.readFile(filePath, 'utf-8');
      const parsed = matter(raw);
      const result = entryFrontmatterSchema.safeParse(parsed.data);
      if (!result.success) {
        errors.push({
          fileName,
          filePath,
          messages: result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
        });
        continue;
      }

      const body = parsed.content.trim();
      const references = extractReferences(body);
      entries.push({
        fileName,
        filePath,
        frontmatter: result.data,
        body,
        raw,
        references,
      });
    } catch (err) {
      errors.push({
        fileName,
        filePath,
        messages: [`ファイル読み込みまたはパースエラー: ${String(err)}`],
      });
    }
  }

  return { entries, errors };
}
