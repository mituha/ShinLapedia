import { loadAndValidateCommenters } from './lib/commenter-loader.js';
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
  const commenterData = await loadAndValidateCommenters(rootDir, nameData.records);

  if (errors.length > 0 && !isJsonMode) {
    console.warn(`⚠ スキーマエラーのため読み込みスキップされた記事: ${errors.length} 件`);
  }

  const analyzed = analyzeWorkspaceStats(
    entries,
    nameData.records,
    nameData.tagsConfig?.tags.length ?? 0,
    nameData.placeParts,
    commenterData.records,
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

  console.log('\n[世界観別]（※複数世界観を持つ記事は各世界観に計上）');
  for (const [world, count] of Object.entries(json.entries.byWorld)) {
    console.log(`  - ${world}: ${count} 件`);
  }

  console.log('\n[著者別]');
  for (const [author, count] of Object.entries(json.entries.byAuthor)) {
    console.log(`  - ${author}: ${count} 件`);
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
  const ku = json.names.kanjiUsability;
  console.log('[戸籍名漢字 使用可否（派生集計）]');
  console.log(
    `  - 全体: 使用可 ${ku.usable} 件 / 使用不可の字を含む ${ku.unusable} 件 (計 ${json.names.total} 件)`,
  );
  console.log(
    `  - 姓: 使用可 ${ku.byKind.surname.usable} 件 / 不可含む ${ku.byKind.surname.unusable} 件`,
  );
  console.log(
    `  - 名: 使用可 ${ku.byKind.given_name.usable} 件 / 不可含む ${ku.byKind.given_name.unusable} 件`,
  );
  console.log(
    `  - 地名: 使用可 ${ku.byKind.place.usable} 件 / 不可含む ${ku.byKind.place.unusable} 件`,
  );

  console.log('\n=== 名前⇔記事 連携状況 ===');
  console.log(
    `未連携の人名データ（記事なし姓・名）: ${json.nameWikiLinks.unlinkedNames.length} 件`,
  );
  console.log(
    `未連携の人物記事（名前データなし）: ${json.nameWikiLinks.unlinkedPersonEntries.length} 件`,
  );
  for (const p of json.nameWikiLinks.unlinkedPersonEntries.slice(0, 15)) {
    console.log(`  - ${p.id} (${p.reading || '読み未設定'})`);
  }
  if (json.nameWikiLinks.readingLinkCandidates.length > 0) {
    console.log(
      `読み一致による連携候補（参考のみ・表示非使用）: ${json.nameWikiLinks.readingLinkCandidates.length} 件`,
    );
    for (const c of json.nameWikiLinks.readingLinkCandidates.slice(0, 10)) {
      console.log(
        `  - ${c.text}（${c.reading}） -> ${c.matchedEntries.map((m) => m.id).join(', ')}`,
      );
    }
  }

  console.log('\n=== 人物記事フォーマット統計 ===');
  console.log(
    `人物記事: ${json.personFormat.personEntries} 件 / profile あり: ${json.personFormat.entriesWithProfile} 件 / relations あり: ${json.personFormat.entriesWithRelations} 件（延べ関係 ${json.personFormat.totalRelations} 件） / profile 未整備の公開人物記事: ${json.personFormat.personEntriesWithoutProfile.length} 件`,
  );
  if (Object.keys(json.personFormat.relationsByType).length > 0) {
    console.log('[関係 type 別]');
    for (const [type, count] of Object.entries(json.personFormat.relationsByType)) {
      console.log(`  - ${type}: ${count} 件`);
    }
  }

  console.log('\n=== 辞典メタデータ（lexical）統計 ===');
  console.log(
    `品詞（part_of_speech）記入: ${json.lexicalFormat.entriesWithPartOfSpeech} / ${json.entries.total} 件 (${json.lexicalFormat.partOfSpeechRate}%) / 語種（etymology_type）記入: ${json.lexicalFormat.entriesWithEtymologyType} / ${json.entries.total} 件 (${json.lexicalFormat.etymologyTypeRate}%)`,
  );
  if (Object.keys(json.lexicalFormat.byPartOfSpeech).length > 0) {
    console.log('[品詞別]');
    for (const [pos, count] of Object.entries(json.lexicalFormat.byPartOfSpeech)) {
      console.log(`  - ${pos}: ${count} 件`);
    }
  }
  if (Object.keys(json.lexicalFormat.byEtymologyType).length > 0) {
    console.log('[語種別]');
    for (const [et, count] of Object.entries(json.lexicalFormat.byEtymologyType)) {
      console.log(`  - ${et}: ${count} 件`);
    }
  }

  console.log('\n=== 閲覧者コメント統計 ===');
  console.log(
    `コメント付き記事: ${json.comments.entriesWithComments} 件 / 未付与記事（公開・作品/世界観除く）: ${json.comments.entriesWithoutCommentsCount} 件 / 延べコメント数: ${json.comments.totalComments} 件 / 登録閲覧者: ${json.comments.commentersCount} 名`,
  );
  if (Object.keys(json.comments.commentersByWorld).length > 0) {
    console.log('[閲覧者 世界観別]');
    for (const [world, count] of Object.entries(json.comments.commentersByWorld)) {
      console.log(`  - ${world}: ${count} 名`);
    }
  }
  if (Object.keys(json.comments.entriesWithoutCommentsCountByWorld).length > 0) {
    console.log('[コメント未付与記事 世界観別]');
    for (const [world, count] of Object.entries(json.comments.entriesWithoutCommentsCountByWorld)) {
      console.log(`  - ${world}: ${count} 件`);
    }
  }
}

main().catch((err) => {
  console.error('統計集計でエラーが発生しました:', err);
  process.exit(1);
});
