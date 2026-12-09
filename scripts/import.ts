import fs from 'node:fs/promises';
import path from 'node:path';
import { formatEntryMarkdown, parseLegacyMarkdown } from './lib/legacy-parser.js';

interface CliOptions {
  sourceDir: string;
  repo: string;
  pathPrefix: string;
  outDir: string;
  updatedAt: string;
  status: 'published' | 'draft';
  includeFiles?: string[];
  excludeRegex: RegExp;
  dryRun: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  const args = new Map<string, string>();
  let dryRun = false;

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--dry-run') {
      dryRun = true;
      continue;
    }
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const value = argv[i + 1];
      if (value && !value.startsWith('--')) {
        args.set(key, value);
        i++;
      }
    }
  }

  const sourceDir = args.get('source');
  const repo = args.get('repo');
  if (!sourceDir || !repo) {
    console.error(
      '使い方: npm run import -- --source <取り込み元ディレクトリ> --repo <リポジトリ名> [--path-prefix <相対パス接頭辞>] [--include <file1,file2>] [--exclude <regex>] [--updated-at YYYY-MM-DD] [--status published|draft] [--dry-run]',
    );
    process.exit(1);
  }

  const today = new Date().toISOString().slice(0, 10);
  const statusRaw = args.get('status') ?? 'published';
  if (statusRaw !== 'published' && statusRaw !== 'draft') {
    throw new Error(`--status は published または draft を指定してください: ${statusRaw}`);
  }

  const includeRaw = args.get('include');
  const excludeRaw = args.get('exclude') ?? '\\(旧\\)|_old|^GEMINI\\.md$|^README\\.md$';

  return {
    sourceDir: path.resolve(sourceDir),
    repo,
    pathPrefix: (args.get('path-prefix') ?? '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, ''),
    outDir: path.resolve(args.get('out') ?? path.join(process.cwd(), 'content', 'entries')),
    updatedAt: args.get('updated-at') ?? today,
    status: statusRaw,
    includeFiles: includeRaw
      ? includeRaw
          .split(',')
          .map((s) => s.trim().replace(/\\/g, '/'))
          .filter(Boolean)
      : undefined,
    excludeRegex: new RegExp(excludeRaw, 'i'),
    dryRun,
  };
}

async function collectMarkdownFiles(dir: string, baseDir: string = dir): Promise<string[]> {
  const items = await fs.readdir(dir, { withFileTypes: true });
  const results: string[] = [];
  for (const item of items) {
    if (item.name.startsWith('.')) continue;
    const fullPath = path.join(dir, item.name);
    if (item.isDirectory()) {
      results.push(...(await collectMarkdownFiles(fullPath, baseDir)));
    } else if (item.isFile() && item.name.toLowerCase().endsWith('.md')) {
      results.push(path.relative(baseDir, fullPath).replace(/\\/g, '/'));
    }
  }
  return results.sort((a, b) => a.localeCompare(b, 'ja'));
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const allRelFiles = await collectMarkdownFiles(opts.sourceDir);

  const targetFiles = allRelFiles.filter((relPath) => {
    const baseName = path.posix.basename(relPath);
    if (opts.includeFiles) {
      return opts.includeFiles.includes(relPath) || opts.includeFiles.includes(baseName);
    }
    return !opts.excludeRegex.test(baseName) && !opts.excludeRegex.test(relPath);
  });

  if (!opts.dryRun) {
    await fs.mkdir(opts.outDir, { recursive: true });
  }

  let imported = 0;
  const skipped: string[] = [];

  for (const relPath of targetFiles) {
    const fullPath = path.join(opts.sourceDir, relPath);
    const raw = await fs.readFile(fullPath, 'utf-8');
    const sourcePath = opts.pathPrefix ? `${opts.pathPrefix}/${relPath}` : relPath;
    const fileName = path.posix.basename(relPath);

    const parsed = parseLegacyMarkdown(raw, {
      fileName,
      repo: opts.repo,
      sourcePath,
      updatedAt: opts.updatedAt,
      defaultStatus: opts.status,
    });

    const outPath = path.join(opts.outDir, `${parsed.frontmatter.id}.md`);
    const content = formatEntryMarkdown(parsed.frontmatter, parsed.body);

    if (opts.dryRun) {
      console.log(
        `[DRY-RUN] ${relPath} -> ${parsed.frontmatter.id}.md (category: ${parsed.frontmatter.category}, tags: ${parsed.frontmatter.tags.length})`,
      );
    } else {
      await fs.writeFile(outPath, content, 'utf-8');
    }
    imported++;
  }

  for (const relPath of allRelFiles) {
    if (!targetFiles.includes(relPath)) {
      skipped.push(relPath);
    }
  }

  console.log(`\n取り込み完了: ${imported} 件 (除外: ${skipped.length} 件, repo: ${opts.repo})`);
  if (skipped.length > 0) {
    console.log(`除外ファイル: ${skipped.join(', ')}`);
  }
}

main().catch((err) => {
  console.error('インポート処理でエラーが発生しました:', err);
  process.exit(1);
});
