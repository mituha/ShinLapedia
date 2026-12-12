import { normalizeEntryId } from '../schema/entry.js';
import { WORLD_LABELS, type WorldId } from '../schema/world.js';
import { loadAllEntries, type LoadedEntry } from './lib/content-loader.js';
import {
  buildLinkCandidateRanking,
  findLinkCandidatesForTarget,
  findOutgoingLinkCandidates,
  type LinkCandidateOptions,
} from './lib/link-candidates.js';

interface CliArgs {
  targets: string[];
  fromTargets: string[];
  ranking: boolean;
  top: number;
  json: boolean;
  minLength: number;
  excludeTerms: Set<string>;
  includeDrafts: boolean;
  includeHeadings: boolean;
  unlinkedOnly: boolean;
  sameWorldOnly: boolean;
  maxPerEntry: number;
  help: boolean;
}

function parsePositiveInt(raw: string | undefined, fallback: number, flag: string): number {
  if (!raw) {
    throw new Error(`${flag} には数値を指定してください`);
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`${flag} には 0 以上の整数を指定してください: ${raw}`);
  }
  return parsed;
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = {
    targets: [],
    fromTargets: [],
    ranking: false,
    top: 20,
    json: false,
    minLength: 2,
    excludeTerms: new Set<string>(),
    includeDrafts: false,
    includeHeadings: false,
    unlinkedOnly: false,
    sameWorldOnly: false,
    maxPerEntry: 3,
    help: false,
  };

  let inFromMode = false;

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--help' || token === '-h') {
      args.help = true;
    } else if (token === '--ranking' || token === '--all') {
      args.ranking = true;
    } else if (token === '--json') {
      args.json = true;
    } else if (token === '--include-drafts') {
      args.includeDrafts = true;
    } else if (token === '--include-headings') {
      args.includeHeadings = true;
    } else if (token === '--unlinked-only') {
      args.unlinkedOnly = true;
    } else if (token === '--same-world-only') {
      args.sameWorldOnly = true;
    } else if (token === '--from') {
      inFromMode = true;
      const next = argv[i + 1];
      if (next && !next.startsWith('-')) {
        args.fromTargets.push(next);
        i++;
      }
    } else if (token === '--top') {
      args.top = parsePositiveInt(argv[++i], 20, '--top');
    } else if (token === '--min-length') {
      args.minLength = Math.max(1, parsePositiveInt(argv[++i], 2, '--min-length'));
    } else if (token === '--max-per-entry') {
      args.maxPerEntry = parsePositiveInt(argv[++i], 3, '--max-per-entry');
    } else if (token === '--exclude') {
      const raw = argv[++i] ?? '';
      for (const part of raw.split(',')) {
        const norm = part.normalize('NFC').trim();
        if (norm) args.excludeTerms.add(norm);
      }
    } else if (token.startsWith('-')) {
      throw new Error(`不明なオプションです: ${token}`);
    } else if (inFromMode) {
      args.fromTargets.push(token);
    } else {
      args.targets.push(token);
    }
  }

  return args;
}

function printHelp(): void {
  console.log(`使い方:
  # 1. 既存記事 → 指定記事 の未リンク言及を検出（基本モード）
  npm run link-candidates -- <記事名> [記事名2 ...]

  # 2. 逆方向: 指定記事自身の本文 → 既存記事 のリンク付け忘れ候補を検出
  npm run link-candidates -- --from <記事名> [記事名2 ...]

  # 3. 全記事横断で未リンク言及が多い記事をランキング表示
  npm run link-candidates -- --ranking [--top 20]

オプション:
  --json               機械可読 JSON 形式で出力
  --unlinked-only      既に別箇所で対象記事へリンク済みの記事を除外
  --same-world-only    共通の固有世界観（world）を持つ記事のみに絞り込む
  --min-length <N>     検索語の最小文字数（既定: 2）
  --exclude <語1,語2>  除外する一般語（カンマ区切り）
  --max-per-entry <N>  人間向け出力での 1 記事あたり最大表示箇所数（既定: 3、0 で全件）
  --include-headings   見出し行（# ...）も検出対象に含める
  --include-drafts     draft 記事も対象に含める
  --top <N>            ランキングモードの表示件数（既定: 20）
`);
}

function resolveEntry(query: string, entries: readonly LoadedEntry[]): LoadedEntry | null {
  const cleaned = query.replace(/\.md$/i, '').replace(/^content[/\\]entries[/\\]/i, '');
  const norm = normalizeEntryId(cleaned);
  return (
    entries.find((e) => normalizeEntryId(e.frontmatter.id) === norm) ??
    entries.find((e) => normalizeEntryId(e.frontmatter.lemma) === norm) ??
    null
  );
}

function formatWorlds(worlds: readonly WorldId[]): string {
  if (worlds.length === 0) return '世界観未指定';
  return worlds.map((w) => WORLD_LABELS[w] ?? w).join(' / ');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || (!args.ranking && args.targets.length === 0 && args.fromTargets.length === 0)) {
    printHelp();
    process.exit(args.help ? 0 : 1);
  }

  const rootDir = process.cwd();
  const { entries, errors } = await loadAllEntries(rootDir);

  if (errors.length > 0 && !args.json) {
    console.warn(`⚠ スキーマエラーのため読み込みスキップされた記事: ${errors.length} 件`);
  }

  const options: LinkCandidateOptions = {
    minLength: args.minLength,
    excludeTerms: args.excludeTerms,
    includeDrafts: args.includeDrafts,
    includeHeadings: args.includeHeadings,
    unlinkedOnly: args.unlinkedOnly,
    sameWorldOnly: args.sameWorldOnly,
  };

  // モード 1: 全体ランキング
  if (args.ranking) {
    const ranking = buildLinkCandidateRanking(entries, { ...options, top: args.top });
    if (args.json) {
      console.log(
        JSON.stringify(
          {
            mode: 'ranking',
            options: {
              minLength: args.minLength,
              top: args.top,
              unlinkedOnly: args.unlinkedOnly,
              sameWorldOnly: args.sameWorldOnly,
            },
            ranking,
          },
          null,
          2,
        ),
      );
      return;
    }

    console.log(`=== 未リンク言及ランキング（上位 ${ranking.length} 件 / 最小文字数: ${args.minLength}）===`);
    if (ranking.length === 0) {
      console.log('該当する候補はありません。');
      return;
    }
    ranking.forEach((item, idx) => {
      const rank = String(idx + 1).padStart(2, ' ');
      console.log(
        `${rank}. ${item.targetLemma} [${item.targetCategory} / ${formatWorlds(item.targetWorlds)}] — 未リンク記事 ${item.unlinkedEntryCount} 件（全言及記事 ${item.candidateEntryCount} 件 / 計 ${item.totalOccurrenceCount} 箇所）`,
      );
    });
    return;
  }

  // モード 2: 逆方向（指定記事自身の本文 → 既存記事）
  if (args.fromTargets.length > 0) {
    const results = [];
    for (const q of args.fromTargets) {
      const source = resolveEntry(q, entries);
      if (!source) {
        console.error(`❌ 記事が見つかりません: ${q}`);
        process.exit(1);
      }
      results.push(findOutgoingLinkCandidates(source, entries, options));
    }

    if (args.json) {
      console.log(
        JSON.stringify(
          {
            mode: 'outgoing',
            results,
          },
          null,
          2,
        ),
      );
      return;
    }

    for (const res of results) {
      console.log(
        `=== リンク付け忘れ候補（逆方向）: ${res.sourceLemma} [${formatWorlds(res.sourceWorlds)}] ===`,
      );
      console.log(
        `候補先記事: ${res.candidateTargetCount} 件（うち未リンク先: ${res.unlinkedTargetCount} 件 / 計 ${res.totalOccurrenceCount} 箇所）`,
      );
      if (res.candidates.length === 0) {
        console.log('  該当する未リンク言及はありません。\n');
        continue;
      }

      for (const c of res.candidates) {
        const linkBadge = c.alreadyLinkedInSource ? '別箇所でリンク済' : '未リンク';
        const worldBadge = c.sameWorld ? '・同世界観' : '';
        console.log(
          `\n  ▶ [[${c.targetId}]] (${c.targetCategory} / ${formatWorlds(c.targetWorlds)}) [${linkBadge}${worldBadge}] (${c.occurrences.length} 箇所)`,
        );
        const shown =
          args.maxPerEntry > 0 ? c.occurrences.slice(0, args.maxPerEntry) : c.occurrences;
        for (const occ of shown) {
          console.log(`     L${occ.line}: ${occ.context}  (語: ${occ.term} [${occ.termSource}])`);
        }
        if (shown.length < c.occurrences.length) {
          console.log(`     ... 他 ${c.occurrences.length - shown.length} 箇所`);
        }
      }
      console.log('');
    }
    return;
  }

  // モード 3: 基本（既存記事 → 指定記事）
  const results = [];
  for (const q of args.targets) {
    const target = resolveEntry(q, entries);
    if (!target) {
      console.error(`❌ 記事が見つかりません: ${q}`);
      process.exit(1);
    }
    results.push(findLinkCandidatesForTarget(target, entries, options));
  }

  if (args.json) {
    console.log(
      JSON.stringify(
        {
          mode: 'incoming',
          results,
        },
        null,
        2,
      ),
    );
    return;
  }

  for (const res of results) {
    const termList = res.terms.map((t) => `${t.term}(${t.source})`).join(', ');
    console.log(`=== リンク候補: ${res.targetLemma} [${formatWorlds(res.targetWorlds)}] ===`);
    console.log(`検索語: ${termList || '(なし)'}`);
    if (res.skippedShortTerms.length > 0) {
      console.log(`短語のため除外: ${res.skippedShortTerms.join(', ')}`);
    }
    console.log(
      `候補記事: ${res.candidateEntryCount} 件（うち未リンク記事: ${res.unlinkedEntryCount} 件 / 計 ${res.totalOccurrenceCount} 箇所）`,
    );

    if (res.candidates.length === 0) {
      console.log('  該当する未リンク言及はありません。\n');
      continue;
    }

    for (const c of res.candidates) {
      const linkBadge = c.alreadyLinkedInEntry ? '別箇所でリンク済' : '未リンク';
      const worldBadge = c.sameWorld ? '・同世界観' : '';
      console.log(
        `\n  ▶ ${c.sourceFile} (${c.sourceCategory} / ${formatWorlds(c.sourceWorlds)}) [${linkBadge}${worldBadge}] (${c.occurrences.length} 箇所)`,
      );
      const shown =
        args.maxPerEntry > 0 ? c.occurrences.slice(0, args.maxPerEntry) : c.occurrences;
      for (const occ of shown) {
        console.log(`     L${occ.line}: ${occ.context}  (語: ${occ.term} [${occ.termSource}])`);
      }
      if (shown.length < c.occurrences.length) {
        console.log(`     ... 他 ${c.occurrences.length - shown.length} 箇所`);
      }
    }
    console.log('');
  }
}

main().catch((err) => {
  console.error(`❌ エラー: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
