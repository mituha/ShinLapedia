import { loadAllEntries } from './lib/content-loader.js';
import { loadAndValidateNameData } from './lib/name-loader.js';
import { analyzeWorkspaceStats } from './lib/stats-analyzer.js';

function sortCountMap(map: Map<string, number>, limit?: number): [string, number][] {
  const sorted = [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ja'));
  return limit ? sorted.slice(0, limit) : sorted;
}

async function main() {
  const args = process.argv.slice(2);
  const isJsonMode = args.includes('--json');

  const rootDir = process.cwd();
  const [{ entries, errors }, nameData] = await Promise.all([
    loadAllEntries(rootDir),
    loadAndValidateNameData(rootDir),
  ]);

  if (errors.length > 0 && !isJsonMode) {
    console.warn(`⚠ スキーマエラーのため読み込みスキップされた記事: ${errors.length} 件`);
  }

  const analyzed = analyzeWorkspaceStats(
    entries,
    nameData.records,
    nameData.tagsConfig?.tags.length ?? 0,
    nameData.placeParts,
  );

  if (isJsonMode) {
    console.log(JSON.stringify(analyzed.json, null, 2));
    return;
  }

  const { json, sourceCounts, tagCounts, backlinkCounts } = analyzed;

  console.log('=== ShinLapedia コンテンツ統計 ===');
  console.log(
    `記事総数: ${json.entries.total} 件 (published: ${json.entries.published}, draft: ${json.entries.draft})`,
  );

  console.log('\n[カテゴリ別]');
  for (const [cat, count] of Object.entries(json.entries.byCategory)) {
    console.log(`  - ${cat}: ${count} 件`);
  }

  console.log('\n[出典別]');
  for (const [src, count] of sortCountMap(sourceCounts)) {
    console.log(`  - ${src}: ${count} 件`);
  }

  console.log('\n[タグ上位 15]');
  for (const [tag, count] of sortCountMap(tagCounts, 15)) {
    console.log(`  - #${tag}: ${count} 件`);
  }

  console.log('\n[被リンク上位 10]');
  for (const [target, count] of sortCountMap(backlinkCounts, 10)) {
    console.log(`  - ${target}: ${count} 記事から参照`);
  }

  console.log(
    `\n[未作成リンク（AI 生成キュー）総数: ${json.missingLinks.length} 件 / 上位 20]`,
  );
  for (const item of json.missingLinks.slice(0, 20)) {
    console.log(`  - ${item.lemma}: ${item.count} 記事から参照`);
  }

  if (json.missingLinkAliasCandidates.length > 0) {
    console.log(
      `\n[既存記事の別名の可能性（synonyms / reading 一致）: ${json.missingLinkAliasCandidates.length} 件]`,
    );
    for (const item of json.missingLinkAliasCandidates.slice(0, 15)) {
      const hints = item.matchedEntries
        .map((m) => `${m.id}(${m.matchedBy})`)
        .join(', ');
      console.log(`  - ${item.lemma} (${item.count} 記事参照) -> ${hints}`);
    }
  }

  console.log('\n=== 人名・地名データ統計 ===');
  console.log(
    `総数: ${json.names.total} 件 (姓 ${json.names.byKind.surname} / 名 ${json.names.byKind.given_name} / 地名 ${json.names.byKind.place} / 統制タグ ${json.names.tagsCount} 種)`,
  );
  if (json.names.placeParts) {
    console.log(
      `地名合成パーツ: 語幹 ${json.names.placeParts.stems} 種 / 接辞 ${json.names.placeParts.affixes} 種`,
    );
  }
  console.log('[文化圏別分布]');
  for (const [label, count] of Object.entries(json.names.byCulture)) {
    console.log(`  - ${label}: ${count} 件`);
  }
  console.log('[名の性別分布]');
  for (const [label, count] of Object.entries(json.names.byGender)) {
    console.log(`  - ${label}: ${count} 件`);
  }
  console.log('[地名の種別分布]');
  for (const [label, count] of Object.entries(json.names.byPlaceType)) {
    console.log(`  - ${label}: ${count} 件`);
  }
}

main().catch((err) => {
  console.error('統計集計でエラーが発生しました:', err);
  process.exit(1);
});
