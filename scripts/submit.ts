import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  collectChangedFilesFromGit,
  DEFAULT_BASE_BRANCH,
  DEFAULT_REPO,
  submitBatchCommit,
} from './lib/submit.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function printUsage(): void {
  console.log(`使い方:
  npm run submit -- --branch <ai/...> --message "<msg>" [options] [files...]

オプション:
  --branch <name>      提出先ブランチ名（必須。既存ブランチは上書き不可）
  --message <msg>      コミットメッセージ（必須）
  --base <branch>      ベースブランチ（既定: ${DEFAULT_BASE_BRANCH}）
  --repo <owner/repo>  対象リポジトリ（既定: ${DEFAULT_REPO}）
  --pr                 ブランチ作成後に Pull Request を作成する
  --pr-title <title>   PR タイトル（省略時は --message と同じ）
  --pr-body <body>     PR 本文
  --auto-merge         --pr と併用して auto-merge (SQUASH) を有効化する
  --dry-run            API を呼ばず、対象ファイル・パスガード・予定内容のみ表示
  --help               このヘルプを表示

環境変数:
  GITHUB_TOKEN         Fine-grained PAT (Contents + Pull requests RW)。--dry-run 時は不要。`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    printUsage();
    return;
  }

  let branch = '';
  let message = '';
  let baseBranch = DEFAULT_BASE_BRANCH;
  let repo = DEFAULT_REPO;
  let createPr = false;
  let prTitle: string | undefined;
  let prBody: string | undefined;
  let autoMerge = false;
  let dryRun = false;
  const positionalFiles: string[] = [];

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--branch') {
      branch = args[++i] ?? '';
    } else if (arg === '--message' || arg === '-m') {
      message = args[++i] ?? '';
    } else if (arg === '--base') {
      baseBranch = args[++i] ?? DEFAULT_BASE_BRANCH;
    } else if (arg === '--repo') {
      repo = args[++i] ?? DEFAULT_REPO;
    } else if (arg === '--pr') {
      createPr = true;
    } else if (arg === '--pr-title') {
      prTitle = args[++i] ?? '';
    } else if (arg === '--pr-body') {
      prBody = args[++i] ?? '';
    } else if (arg === '--auto-merge') {
      autoMerge = true;
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg.startsWith('-')) {
      throw new Error(`不明なオプションです: ${arg}`);
    } else {
      positionalFiles.push(arg);
    }
  }

  const files =
    positionalFiles.length > 0 ? positionalFiles : collectChangedFilesFromGit(REPO_ROOT);

  const result = await submitBatchCommit({
    repoRoot: REPO_ROOT,
    repo,
    baseBranch,
    branch,
    message,
    files,
    createPr,
    prTitle,
    prBody,
    autoMerge,
    dryRun,
    token: process.env.GITHUB_TOKEN,
  });

  if (result.dryRun) {
    console.log('=== [dry-run] 一括コミット提出プラン ===');
    console.log(`リポジトリ    : ${result.plan.repo}`);
    console.log(`ベース        : ${result.plan.baseBranch}`);
    console.log(`提出ブランチ  : ${result.plan.branch}`);
    console.log(`コミット文    : ${result.plan.message}`);
    console.log(`PR 作成       : ${result.plan.createPr ? 'あり' : 'なし'}`);
    console.log(`auto-merge    : ${result.plan.autoMerge ? 'あり' : 'なし'}`);
    console.log(`対象ファイル (${result.plan.files.length} 件):`);
    for (const f of result.plan.files) {
      console.log(`  - ${f}`);
    }
    return;
  }

  console.log(`✅ 1 コミットでブランチを作成しました: ${result.plan.branch} (${result.commitSha})`);
  if (result.prUrl) {
    console.log(`✅ PR を作成しました (#${result.prNumber}): ${result.prUrl}`);
  }
  if (result.autoMergeEnabled) {
    console.log('✅ auto-merge (SQUASH) を有効化しました。');
  }
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`❌ 提出エラー: ${message}`);
  process.exit(1);
});
