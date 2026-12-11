import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildReportMarkdown,
  collectReportChangesFromGit,
  resolveReportFileName,
} from './lib/report-generator.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function printUsage(): void {
  console.log(`使い方:
  npm run report -- --task <task-name> [options]

オプション:
  --task <name>        タスク名（必須。例: add-entries / add-names / maintain-names / daily）
  --date <YYYY-MM-DD>  実行日（省略時は当日）
  --executor <name>    実行者（既定: muse）
  --model <name>       使用モデル（既定: gemini-2.5-pro）
  --dry-run            ファイルを書き込まず、出力先パスと本文プレビューのみ表示
  --help               このヘルプを表示`);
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

  let task = '';
  let dateStr = getTodayIso();
  let executor = 'muse';
  let model = 'gemini-2.5-pro';
  let dryRun = false;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--task') {
      task = args[++i] ?? '';
    } else if (arg === '--date') {
      dateStr = args[++i] ?? dateStr;
    } else if (arg === '--executor') {
      executor = args[++i] ?? executor;
    } else if (arg === '--model') {
      model = args[++i] ?? model;
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg.startsWith('-')) {
      throw new Error(`不明なオプションです: ${arg}`);
    }
  }

  if (!task.trim()) {
    throw new Error('--task は必須です（例: --task add-entries）');
  }

  const reportsDir = path.join(REPO_ROOT, 'reports');
  const existing = new Set(
    fs.existsSync(reportsDir) ? fs.readdirSync(reportsDir).filter((f) => f.endsWith('.md')) : [],
  );
  const fileName = resolveReportFileName(existing, dateStr, task);
  const outPath = path.join(reportsDir, fileName);

  const changes = collectReportChangesFromGit(REPO_ROOT);
  const markdown = buildReportMarkdown({
    task,
    dateStr,
    executor,
    model,
    changes,
  });

  if (dryRun) {
    console.log(`=== [dry-run] 出力先: reports/${fileName} ===\n`);
    console.log(markdown);
    return;
  }

  fs.mkdirSync(reportsDir, { recursive: true });
  fs.writeFileSync(outPath, markdown, 'utf8');
  console.log(`✅ レポート雛形を生成しました: reports/${fileName}`);
}

try {
  main();
} catch (err) {
  console.error(`❌ レポート生成エラー: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
