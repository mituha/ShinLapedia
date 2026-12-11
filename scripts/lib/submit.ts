import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

export const ALLOWED_SUBMIT_PATH_REGEX = /^(content\/|data\/names\/|reports\/)/;
export const DEFAULT_REPO = 'mituha/ShinLapedia';
export const DEFAULT_BASE_BRANCH = 'main';

export interface SubmitOptions {
  repoRoot: string;
  repo: string;
  baseBranch: string;
  branch: string;
  message: string;
  files: string[];
  createPr: boolean;
  prTitle?: string;
  prBody?: string;
  autoMerge: boolean;
  dryRun: boolean;
  token?: string;
  fetchImpl?: typeof fetch;
}

export interface SubmitPlan {
  repo: string;
  baseBranch: string;
  branch: string;
  message: string;
  files: string[];
  createPr: boolean;
  prTitle: string;
  prBody: string;
  autoMerge: boolean;
}

export interface SubmitResult {
  dryRun: boolean;
  plan: SubmitPlan;
  commitSha?: string;
  prUrl?: string;
  prNumber?: number;
  autoMergeEnabled?: boolean;
}

/**
 * パスをリポジトリ相対の POSIX 形式（/ 区切り・先頭 ./ 除去・NFC 正規化）へ正規化する
 */
export function normalizeSubmitPath(rawPath: string): string {
  return rawPath
    .normalize('NFC')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\//, '');
}

/**
 * 許可ディレクトリ（content/・data/names/・reports/）外のパスを検出し、違反一覧を返す
 */
export function validateSubmitPaths(paths: string[]): {
  normalized: string[];
  invalid: string[];
} {
  const seen = new Set<string>();
  const normalized: string[] = [];
  const invalid: string[] = [];

  for (const p of paths) {
    const norm = normalizeSubmitPath(p);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    normalized.push(norm);
    if (norm.includes('..') || path.isAbsolute(norm) || !ALLOWED_SUBMIT_PATH_REGEX.test(norm)) {
      invalid.push(norm);
    }
  }

  return { normalized, invalid };
}

/**
 * `git -c core.quotepath=false status --porcelain` の出力から変更・新規ファイル一覧を抽出する
 */
export function parsePorcelainOutput(output: string): string[] {
  const files: string[] = [];
  for (const line of output.split(/\r?\n/)) {
    if (!line.trim()) continue;
    // 先頭 3 文字はステータス（例: " M ", "?? ", "A  ", "R  old -> new"）
    const rest = line.slice(3).trim();
    if (!rest) continue;
    const renameIdx = rest.indexOf(' -> ');
    const target = renameIdx >= 0 ? rest.slice(renameIdx + 4).trim() : rest;
    if (target) {
      files.push(normalizeSubmitPath(target));
    }
  }
  return files;
}

/**
 * ローカルリポジトリの git status から変更ファイル一覧を取得する
 */
export function collectChangedFilesFromGit(repoRoot: string): string[] {
  const out = execFileSync(
    'git',
    ['-c', 'core.quotepath=false', 'status', '--porcelain', '-uall'],
    { cwd: repoRoot, encoding: 'utf8' },
  );
  return parsePorcelainOutput(out);
}

/**
 * GitHub API リクエストのラッパー（トークンをエラーメッセージへ絶対に漏らさない）
 */
async function githubRequest<T>(
  fetchImpl: typeof fetch,
  url: string,
  token: string,
  init: RequestInit = {},
): Promise<{ status: number; data: T }> {
  const res = await fetchImpl(url, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'ShinLapedia-Submit-Script',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers ?? {}),
    },
  });

  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }

  return { status: res.status, data: parsed as T };
}

function encodeBranchPath(branch: string): string {
  return branch
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

/**
 * 変更ファイルを GitHub Git Data API で 1 コミットにまとめてブランチ作成（および任意で PR / auto-merge）を実行する
 */
export async function submitBatchCommit(options: SubmitOptions): Promise<SubmitResult> {
  const fetchImpl = options.fetchImpl ?? fetch;

  if (!options.branch.trim()) {
    throw new Error('--branch は必須です（例: ai/add-entries-2026-12-12）');
  }
  if (options.branch.trim() === 'main' || options.branch.trim() === options.baseBranch) {
    throw new Error(`ベースブランチ（${options.baseBranch}）への直接提出は禁止されています`);
  }
  if (!options.message.trim()) {
    throw new Error('--message は必須です');
  }
  if (options.autoMerge && !options.createPr) {
    throw new Error('--auto-merge を使う場合は --pr も同時に指定してください');
  }

  const { normalized, invalid } = validateSubmitPaths(options.files);
  if (normalized.length === 0) {
    throw new Error('提出対象ファイルが 0 件です。ファイル引数または変更ファイルを用意してください');
  }
  if (invalid.length > 0) {
    throw new Error(
      `許可ディレクトリ（content/・data/names/・reports/）外のファイルが含まれています: ${invalid.join(', ')}`,
    );
  }

  const plan: SubmitPlan = {
    repo: options.repo,
    baseBranch: options.baseBranch,
    branch: options.branch.trim(),
    message: options.message.trim(),
    files: normalized,
    createPr: options.createPr,
    prTitle: (options.prTitle ?? options.message).trim(),
    prBody:
      options.prBody?.trim() ||
      `一括コミット提出スクリプト（\`npm run submit\`）による自動提出 PR です。\n\n対象ファイル (${normalized.length} 件):\n${normalized.map((f) => `- \`${f}\``).join('\n')}`,
    autoMerge: options.autoMerge,
  };

  if (options.dryRun) {
    return { dryRun: true, plan };
  }

  const token = options.token?.trim();
  if (!token) {
    throw new Error(
      '環境変数 GITHUB_TOKEN が設定されていません（Fine-grained PAT: Contents + Pull requests RW）',
    );
  }

  const [owner, repoName] = plan.repo.split('/');
  if (!owner || !repoName) {
    throw new Error(`--repo は "owner/repo" 形式で指定してください: ${plan.repo}`);
  }
  const apiBase = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}`;

  // 1. 既存ブランチの存在チェック（上書き禁止）
  const existingRef = await githubRequest<{ ref?: string }>(
    fetchImpl,
    `${apiBase}/git/ref/heads/${encodeBranchPath(plan.branch)}`,
    token,
  );
  if (existingRef.status === 200) {
    throw new Error(
      `ブランチ "${plan.branch}" は既にリモートに存在します。上書きを防ぐため中止しました`,
    );
  }
  if (existingRef.status !== 404) {
    throw new Error(`既存ブランチ確認に失敗しました (HTTP ${existingRef.status})`);
  }

  // 2. ベースブランチの HEAD コミットとツリー SHA を取得
  const baseRef = await githubRequest<{ object: { sha: string } }>(
    fetchImpl,
    `${apiBase}/git/ref/heads/${encodeBranchPath(plan.baseBranch)}`,
    token,
  );
  if (baseRef.status !== 200 || !baseRef.data?.object?.sha) {
    throw new Error(
      `ベースブランチ "${plan.baseBranch}" の取得に失敗しました (HTTP ${baseRef.status})`,
    );
  }
  const baseCommitSha = baseRef.data.object.sha;

  const baseCommit = await githubRequest<{ tree: { sha: string } }>(
    fetchImpl,
    `${apiBase}/git/commits/${encodeURIComponent(baseCommitSha)}`,
    token,
  );
  if (baseCommit.status !== 200 || !baseCommit.data?.tree?.sha) {
    throw new Error(`ベースコミットのツリー取得に失敗しました (HTTP ${baseCommit.status})`);
  }
  const baseTreeSha = baseCommit.data.tree.sha;

  // 3. 各ファイルを blob 化（削除されたファイルは sha: null でツリーから除外）
  const treeEntries: Array<{
    path: string;
    mode: '100644';
    type: 'blob';
    sha: string | null;
  }> = [];

  for (const relPath of plan.files) {
    const absPath = path.resolve(options.repoRoot, relPath);
    let contentBuf: Buffer | null = null;
    try {
      contentBuf = await fs.readFile(absPath);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === 'ENOENT') {
        contentBuf = null;
      } else {
        throw err;
      }
    }

    if (contentBuf === null) {
      treeEntries.push({ path: relPath, mode: '100644', type: 'blob', sha: null });
      continue;
    }

    const blobRes = await githubRequest<{ sha: string }>(fetchImpl, `${apiBase}/git/blobs`, token, {
      method: 'POST',
      body: JSON.stringify({
        content: contentBuf.toString('base64'),
        encoding: 'base64',
      }),
    });
    if (blobRes.status !== 201 || !blobRes.data?.sha) {
      throw new Error(`blob 作成に失敗しました (${relPath}, HTTP ${blobRes.status})`);
    }
    treeEntries.push({
      path: relPath,
      mode: '100644',
      type: 'blob',
      sha: blobRes.data.sha,
    });
  }

  // 4. 新しいツリーを作成（パスは UTF-8 のまま）
  const treeRes = await githubRequest<{ sha: string }>(fetchImpl, `${apiBase}/git/trees`, token, {
    method: 'POST',
    body: JSON.stringify({
      base_tree: baseTreeSha,
      tree: treeEntries,
    }),
  });
  if (treeRes.status !== 201 || !treeRes.data?.sha) {
    throw new Error(`ツリー作成に失敗しました (HTTP ${treeRes.status})`);
  }

  // 5. 単一コミットを作成
  const commitRes = await githubRequest<{ sha: string }>(
    fetchImpl,
    `${apiBase}/git/commits`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        message: plan.message,
        tree: treeRes.data.sha,
        parents: [baseCommitSha],
      }),
    },
  );
  if (commitRes.status !== 201 || !commitRes.data?.sha) {
    throw new Error(`コミット作成に失敗しました (HTTP ${commitRes.status})`);
  }
  const commitSha = commitRes.data.sha;

  // 6. 新規ブランチ Ref を作成
  const createRefRes = await githubRequest<{ ref: string }>(
    fetchImpl,
    `${apiBase}/git/refs`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        ref: `refs/heads/${plan.branch}`,
        sha: commitSha,
      }),
    },
  );
  if (createRefRes.status !== 201) {
    throw new Error(`ブランチ作成に失敗しました (${plan.branch}, HTTP ${createRefRes.status})`);
  }

  const result: SubmitResult = {
    dryRun: false,
    plan,
    commitSha,
  };

  // 7. 任意で PR 作成
  if (plan.createPr) {
    const prRes = await githubRequest<{ html_url: string; number: number; node_id: string }>(
      fetchImpl,
      `${apiBase}/pulls`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          title: plan.prTitle,
          head: plan.branch,
          base: plan.baseBranch,
          body: plan.prBody,
        }),
      },
    );
    if (prRes.status !== 201 || !prRes.data?.node_id) {
      throw new Error(`PR 作成に失敗しました (HTTP ${prRes.status})`);
    }
    result.prUrl = prRes.data.html_url;
    result.prNumber = prRes.data.number;

    // 8. 任意で auto-merge 有効化（GraphQL）
    if (plan.autoMerge) {
      const gqlRes = await githubRequest<{ errors?: Array<{ message: string }> }>(
        fetchImpl,
        'https://api.github.com/graphql',
        token,
        {
          method: 'POST',
          body: JSON.stringify({
            query: `mutation EnableAutoMerge($pullRequestId: ID!) {
              enablePullRequestAutoMerge(input: { pullRequestId: $pullRequestId, mergeMethod: SQUASH }) {
                pullRequest { number }
              }
            }`,
            variables: { pullRequestId: prRes.data.node_id },
          }),
        },
      );
      if (gqlRes.status !== 200 || (gqlRes.data?.errors && gqlRes.data.errors.length > 0)) {
        const msg = gqlRes.data?.errors?.map((e) => e.message).join('; ') ?? `HTTP ${gqlRes.status}`;
        throw new Error(`auto-merge の有効化に失敗しました: ${msg}`);
      }
      result.autoMergeEnabled = true;
    }
  }

  return result;
}
