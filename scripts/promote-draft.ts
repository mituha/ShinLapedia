import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  listDraftItems,
  promoteEntryMarkdown,
  promoteNameJsonl,
} from './lib/promote.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const NAME_FILES = ['surnames.jsonl', 'given-names.jsonl', 'places.jsonl'] as const;

function printUsage(): void {
  console.log(`使い方:
  npm run promote -- --list
  npm run promote -- --entry <ID1,ID2,...> [--dry-run]
  npm run promote -- --name <ID1,ID2,...> [--dry-run]

オプション:
  --list               現在の draft 記事・名前データ一覧を表示
  --entry <IDs>        指定した Wiki 記事 ID を status: published へ昇格（カンマ区切り可）
  --name <IDs>         指定した名前データ ID（sn-/gn-/pl-）を status: published へ昇格（カンマ区切り可）
  --dry-run            ファイルを書き換えず変更予定のみ表示
  --help               このヘルプを表示`);
}

function parseListArg(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.normalize('NFC').trim())
    .filter((s) => s.length > 0);
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function main(): void {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    printUsage();
    return;
  }

  const isDryRun = args.includes('--dry-run');
  const isList = args.includes('--list');

  const entryIds: string[] = [];
  const nameIds: string[] = [];

  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--entry') {
      entryIds.push(...parseListArg(args[i + 1]));
      i += 1;
    } else if (args[i] === '--name') {
      nameIds.push(...parseListArg(args[i + 1]));
      i += 1;
    }
  }

  if (isList) {
    const summary = listDraftItems(REPO_ROOT);
    console.log(`=== draft Wiki 記事 (${summary.entries.length} 件) ===`);
    if (summary.entries.length === 0) {
      console.log('  (なし)');
    } else {
      for (const e of summary.entries) {
        console.log(`  - ${e.id} [${e.category}] (${e.lemma})`);
      }
    }

    console.log(`\n=== draft 名前データ (${summary.names.length} 件) ===`);
    if (summary.names.length === 0) {
      console.log('  (なし)');
    } else {
      for (const n of summary.names) {
        console.log(`  - ${n.id} [${n.kind}] ${n.text}（${n.reading}）`);
      }
    }
    return;
  }

  if (entryIds.length === 0 && nameIds.length === 0) {
    console.error('❌ --list / --entry / --name のいずれかを指定してください。');
    printUsage();
    process.exitCode = 1;
    return;
  }

  const today = getTodayIso();
  let promotedCount = 0;
  let errorCount = 0;

  // 1. Wiki 記事の昇格
  for (const id of entryIds) {
    const filePath = path.join(REPO_ROOT, 'content', 'entries', `${id}.md`);
    if (!fs.existsSync(filePath)) {
      console.error(`❌ 記事が見つかりません: content/entries/${id}.md`);
      errorCount += 1;
      continue;
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    const result = promoteEntryMarkdown(raw, today);
    if (!result.changed) {
      console.log(`ℹ すでに published です: ${id}`);
      continue;
    }
    if (isDryRun) {
      console.log(`[dry-run] 昇格予定 (Wiki 記事): ${id} (updated_at: ${today})`);
    } else {
      fs.writeFileSync(filePath, result.updated, 'utf8');
      console.log(`✅ 昇格しました (Wiki 記事): ${id} (updated_at: ${today})`);
    }
    promotedCount += 1;
  }

  // 2. 名前データの昇格
  if (nameIds.length > 0) {
    const remaining = new Set(nameIds);
    for (const fileName of NAME_FILES) {
      const filePath = path.join(REPO_ROOT, 'data', 'names', fileName);
      if (!fs.existsSync(filePath)) continue;
      const raw = fs.readFileSync(filePath, 'utf8');
      const result = promoteNameJsonl(raw, remaining);

      for (const id of result.promotedIds) {
        remaining.delete(id);
        promotedCount += 1;
        console.log(
          `${isDryRun ? '[dry-run] 昇格予定' : '✅ 昇格しました'} (名前データ): ${id} (${fileName})`,
        );
      }
      for (const id of result.alreadyPublishedIds) {
        remaining.delete(id);
        console.log(`ℹ すでに published です: ${id} (${fileName})`);
      }

      if (!isDryRun && result.promotedIds.length > 0) {
        fs.writeFileSync(filePath, result.updated, 'utf8');
      }
    }

    for (const notFound of remaining) {
      console.error(`❌ 名前データ ID が見つかりません: ${notFound}`);
      errorCount += 1;
    }
  }

  if (errorCount > 0) {
    process.exitCode = 1;
    return;
  }

  if (promotedCount > 0 && !isDryRun) {
    console.log('\n昇格が完了しました。続けて `npm run validate` で整合性を確認してください。');
  }
}

main();
