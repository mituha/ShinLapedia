import type { CommenterRecord } from '../../schema/commenter.js';
import {
  ENTRY_AUTHOR_LABELS,
  getEntryAuthor,
  getEntrySources,
  isAiSource,
  normalizeEntryId,
} from '../../schema/entry.js';
import { evaluateKanjiUsability } from '../../schema/kanji-usability.js';
import { normalizeEntryWorlds } from '../../schema/world.js';
import {
  NAME_CULTURE_LABELS,
  NAME_GENDER_LABELS,
  PLACE_TYPE_LABELS,
  type NameRecord,
  type PlacePartsConfig,
} from '../../schema/name.js';
import type { LoadedEntry } from './content-loader.js';

export interface MissingLinkStat {
  lemma: string;
  referencedBy: string[];
  count: number;
}

export interface MissingLinkAliasCandidate extends MissingLinkStat {
  matchedEntries: Array<{
    id: string;
    lemma: string;
    matchedBy: 'synonym' | 'reading';
  }>;
}

export interface NameWikiLinkStats {
  unlinkedNames: Array<{
    id: string;
    kind: 'surname' | 'given_name';
    text: string;
    reading: string;
    culture: string;
  }>;
  unlinkedPersonEntries: Array<{
    id: string;
    lemma: string;
    reading: string;
  }>;
  readingLinkCandidates: Array<{
    nameId: string;
    kind: 'surname' | 'given_name';
    text: string;
    reading: string;
    matchedEntries: Array<{ id: string; lemma: string }>;
  }>;
}

export interface CommentStats {
  entriesWithComments: number;
  entriesWithoutCommentsCount: number;
  totalComments: number;
  commentersCount: number;
  entriesWithoutComments: string[];
  entriesWithoutCommentsByWorld: Record<string, string[]>;
  entriesWithoutCommentsCountByWorld: Record<string, number>;
  commentersByWorld: Record<string, number>;
}

export interface WorkspaceStatsJson {
  entries: {
    total: number;
    published: number;
    draft: number;
    byCategory: Record<string, number>;
    byWorld: Record<string, number>;
    byAuthor: Record<string, number>;
  };
  missingLinks: MissingLinkStat[];
  missingLinkAliasCandidates: MissingLinkAliasCandidate[];
  names: {
    total: number;
    byKind: {
      surname: number;
      given_name: number;
      place: number;
    };
    tagsCount: number;
    byCulture: Record<string, number>;
    byGender: Record<string, number>;
    byPlaceType: Record<string, number>;
    placeParts?: {
      stems: number;
      affixes: number;
    };
    kanjiUsability: {
      usable: number;
      unusable: number;
      byKind: {
        surname: { usable: number; unusable: number };
        given_name: { usable: number; unusable: number };
        place: { usable: number; unusable: number };
      };
    };
  };
  nameWikiLinks: NameWikiLinkStats;
  comments: CommentStats;
  personFormat: {
    personEntries: number;
    entriesWithProfile: number;
    entriesWithRelations: number;
    totalRelations: number;
    relationsByType: Record<string, number>;
    personEntriesWithoutProfile: string[];
  };
  lexicalFormat: {
    entriesWithPartOfSpeech: number;
    entriesWithEtymologyType: number;
    partOfSpeechRate: number;
    etymologyTypeRate: number;
    byPartOfSpeech: Record<string, number>;
    byEtymologyType: Record<string, number>;
  };
}

export interface AnalyzedStats {
  json: WorkspaceStatsJson;
  sourceCounts: Map<string, number>;
  tagCounts: Map<string, number>;
  backlinkCounts: Map<string, number>;
}

function normalizeForMatch(value: string): string {
  return value
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

function mapToRecord(map: Map<string, number>): Record<string, number> {
  const entries = [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ja'));
  return Object.fromEntries(entries);
}

function countReaderComments(body: string): number {
  const lines = body.split(/\r?\n/);
  let inComments = false;
  let count = 0;
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^##\s+閲覧者コメント/.test(trimmed)) {
      inComments = true;
      continue;
    }
    if (inComments && /^##\s+/.test(trimmed)) {
      inComments = false;
      continue;
    }
    if (inComments && /^[-*+]\s+/.test(trimmed)) {
      count += 1;
    }
  }
  return count;
}

export function analyzeWorkspaceStats(
  entries: LoadedEntry[],
  nameRecords: NameRecord[],
  tagsCount: number,
  placeParts: PlacePartsConfig | null = null,
  commentersOrCount: CommenterRecord[] | number = 0,
): AnalyzedStats {
  const commenterRecords = Array.isArray(commentersOrCount) ? commentersOrCount : [];
  const commentersCount = Array.isArray(commentersOrCount)
    ? commentersOrCount.length
    : commentersOrCount;
  let publishedCount = 0;
  let draftCount = 0;
  const categoryCounts = new Map<string, number>();
  const worldCounts = new Map<string, number>();
  const authorCounts = new Map<string, number>();
  const sourceCounts = new Map<string, number>();
  const tagCounts = new Map<string, number>();
  const existingIds = new Set<string>();
  const existingLemmas = new Set<string>();

  // 既存記事の synonyms / reading 索引（未作成リンクの別名候補検出用）
  const synonymIndex = new Map<string, Array<{ id: string; lemma: string }>>();
  const readingIndex = new Map<string, Array<{ id: string; lemma: string }>>();

  for (const e of entries) {
    const fm = e.frontmatter;
    if (fm.status === 'published') publishedCount += 1;
    else draftCount += 1;

    existingIds.add(fm.id);
    existingLemmas.add(normalizeEntryId(fm.lemma));

    categoryCounts.set(fm.category, (categoryCounts.get(fm.category) ?? 0) + 1);
    const entryAuthor = getEntryAuthor(fm);
    const authorLabel = entryAuthor ? ENTRY_AUTHOR_LABELS[entryAuthor] : '(未指定)';
    authorCounts.set(authorLabel, (authorCounts.get(authorLabel) ?? 0) + 1);
    const entryWorlds = normalizeEntryWorlds(fm.world);
    if (entryWorlds.length === 0) {
      worldCounts.set('(未指定)', (worldCounts.get('(未指定)') ?? 0) + 1);
    } else {
      for (const wKey of entryWorlds) {
        worldCounts.set(wKey, (worldCounts.get(wKey) ?? 0) + 1);
      }
    }

    const entrySources = getEntrySources(fm);
    if (entrySources.length === 0) {
      sourceCounts.set('(出典なし)', (sourceCounts.get('(出典なし)') ?? 0) + 1);
    } else {
      for (const src of entrySources) {
        const srcLabel = isAiSource(src)
          ? `AI:${src.generator}/${src.model}`
          : (src.work ?? src.repo ?? src.url ?? '(出典)');
        sourceCounts.set(srcLabel, (sourceCounts.get(srcLabel) ?? 0) + 1);
      }
    }

    for (const tag of fm.tags) {
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    }

    for (const syn of fm.synonyms) {
      const key = normalizeEntryId(syn);
      const list = synonymIndex.get(key) ?? [];
      list.push({ id: fm.id, lemma: fm.lemma });
      synonymIndex.set(key, list);
    }

    if (fm.reading) {
      const rKey = normalizeForMatch(fm.reading);
      const list = readingIndex.get(rKey) ?? [];
      list.push({ id: fm.id, lemma: fm.lemma });
      readingIndex.set(rKey, list);
    }
  }

  // 被リンク・未作成リンク集計（1 記事あたり同一ターゲットは 1 カウント）
  const backlinkCounts = new Map<string, number>();
  const missingRefMap = new Map<string, Set<string>>();

  for (const e of entries) {
    const uniqueTargets = new Set<string>([
      ...e.references.links.map((l) => l.target),
      ...e.frontmatter.synonyms.map((s) => normalizeEntryId(s)),
      ...e.frontmatter.antonyms.map((a) => normalizeEntryId(a)),
      ...(e.frontmatter.relations ?? []).map((r) => normalizeEntryId(r.target)),
    ]);
    uniqueTargets.delete(e.frontmatter.id);

    for (const target of uniqueTargets) {
      if (existingIds.has(target) || existingLemmas.has(target)) {
        backlinkCounts.set(target, (backlinkCounts.get(target) ?? 0) + 1);
      } else {
        const refSet = missingRefMap.get(target) ?? new Set<string>();
        refSet.add(e.frontmatter.id);
        missingRefMap.set(target, refSet);
      }
    }
  }

  const missingLinks: MissingLinkStat[] = [];
  const missingLinkAliasCandidates: MissingLinkAliasCandidate[] = [];

  for (const [lemma, refSet] of missingRefMap.entries()) {
    const referencedBy = [...refSet].sort((a, b) => a.localeCompare(b, 'ja'));
    const stat: MissingLinkStat = {
      lemma,
      referencedBy,
      count: referencedBy.length,
    };

    const matchedEntries: MissingLinkAliasCandidate['matchedEntries'] = [];
    const seenMatched = new Set<string>();

    const synHits = synonymIndex.get(normalizeEntryId(lemma)) ?? [];
    for (const hit of synHits) {
      // 自身の synonyms からの参照のみで一致した場合は除外せず、別記事からも参照されていれば候補に含める
      const key = `${hit.id}:synonym`;
      if (!seenMatched.has(key)) {
        seenMatched.add(key);
        matchedEntries.push({ id: hit.id, lemma: hit.lemma, matchedBy: 'synonym' });
      }
    }

    const readHits = readingIndex.get(normalizeForMatch(lemma)) ?? [];
    for (const hit of readHits) {
      const key = `${hit.id}:reading`;
      if (!seenMatched.has(key)) {
        seenMatched.add(key);
        matchedEntries.push({ id: hit.id, lemma: hit.lemma, matchedBy: 'reading' });
      }
    }

    if (matchedEntries.length > 0) {
      missingLinkAliasCandidates.push({
        ...stat,
        matchedEntries,
      });
    } else {
      missingLinks.push(stat);
    }
  }

  const sortMissing = (a: MissingLinkStat, b: MissingLinkStat) =>
    b.count - a.count || a.lemma.localeCompare(b.lemma, 'ja');
  missingLinks.sort(sortMissing);
  missingLinkAliasCandidates.sort(sortMissing);

  // 名前データ統計
  const surnames = nameRecords.filter((r) => r.kind === 'surname');
  const givenNames = nameRecords.filter((r) => r.kind === 'given_name');
  const places = nameRecords.filter((r) => r.kind === 'place');

  const cultureCounts = new Map<string, number>();
  for (const r of nameRecords) {
    const label = NAME_CULTURE_LABELS[r.culture];
    cultureCounts.set(label, (cultureCounts.get(label) ?? 0) + 1);
  }
  const genderCounts = new Map<string, number>();
  for (const g of givenNames) {
    const label = NAME_GENDER_LABELS[g.gender];
    genderCounts.set(label, (genderCounts.get(label) ?? 0) + 1);
  }
  const placeTypeCounts = new Map<string, number>();
  for (const p of places) {
    const label = PLACE_TYPE_LABELS[p.place_type];
    placeTypeCounts.set(label, (placeTypeCounts.get(label) ?? 0) + 1);
  }

  // 戸籍名漢字使用可否の集計（派生情報）
  const kanjiUsability = {
    usable: 0,
    unusable: 0,
    byKind: {
      surname: { usable: 0, unusable: 0 },
      given_name: { usable: 0, unusable: 0 },
      place: { usable: 0, unusable: 0 },
    },
  };
  for (const r of nameRecords) {
    const res = evaluateKanjiUsability(r.text);
    if (res.usable) {
      kanjiUsability.usable += 1;
      kanjiUsability.byKind[r.kind].usable += 1;
    } else {
      kanjiUsability.unusable += 1;
      kanjiUsability.byKind[r.kind].unusable += 1;
    }
  }

  // 名前⇔記事の未連携一覧と読み一致連携候補（表示には使わず参考情報のみ）
  const personNameRecords = [...surnames, ...givenNames];
  const personNameTexts = new Set(personNameRecords.map((r) => normalizeEntryId(r.text)));

  const unlinkedNames: NameWikiLinkStats['unlinkedNames'] = [];
  const readingLinkCandidates: NameWikiLinkStats['readingLinkCandidates'] = [];

  for (const rec of personNameRecords) {
    const normText = normalizeEntryId(rec.text);
    const exactLinked =
      existingIds.has(normText) ||
      existingLemmas.has(normText) ||
      synonymIndex.has(normText);

    if (!exactLinked) {
      unlinkedNames.push({
        id: rec.id,
        kind: rec.kind,
        text: rec.text,
        reading: rec.reading,
        culture: rec.culture,
      });

      const readHits = readingIndex.get(normalizeForMatch(rec.reading)) ?? [];
      if (readHits.length > 0) {
        readingLinkCandidates.push({
          nameId: rec.id,
          kind: rec.kind,
          text: rec.text,
          reading: rec.reading,
          matchedEntries: readHits,
        });
      }
    }
  }

  const unlinkedPersonEntries: NameWikiLinkStats['unlinkedPersonEntries'] = [];
  for (const e of entries) {
    const fm = e.frontmatter;
    if (fm.category !== '人物') continue;
    const parts = [
      fm.id,
      fm.lemma,
      ...fm.synonyms,
      ...fm.lemma.split(/[・\s　]+/).filter(Boolean),
    ].map((s) => normalizeEntryId(s));

    const hasNameMatch = parts.some((p) => personNameTexts.has(p));
    if (!hasNameMatch) {
      unlinkedPersonEntries.push({
        id: fm.id,
        lemma: fm.lemma,
        reading: fm.reading,
      });
    }
  }

  // 閲覧者コメント統計（作品・世界観カテゴリ・draft はコメント未付与キューから除外）
  let entriesWithComments = 0;
  let totalComments = 0;
  const entriesWithoutComments: string[] = [];
  const withoutByWorldMap = new Map<string, string[]>();

  for (const e of entries) {
    const cCount = countReaderComments(e.body);
    if (cCount > 0) {
      entriesWithComments += 1;
      totalComments += cCount;
    } else if (
      e.frontmatter.status === 'published' &&
      e.frontmatter.category !== '作品' &&
      e.frontmatter.category !== '世界観'
    ) {
      entriesWithoutComments.push(e.frontmatter.id);
      const entryWorlds = normalizeEntryWorlds(e.frontmatter.world);
      const wKeys = entryWorlds.length > 0 ? entryWorlds : ['(未指定)'];
      for (const wKey of wKeys) {
        const list = withoutByWorldMap.get(wKey) ?? [];
        list.push(e.frontmatter.id);
        withoutByWorldMap.set(wKey, list);
      }
    }
  }
  entriesWithoutComments.sort((a, b) => a.localeCompare(b, 'ja'));

  const entriesWithoutCommentsByWorld: Record<string, string[]> = {};
  const withoutCountMap = new Map<string, number>();
  for (const [wKey, list] of [...withoutByWorldMap.entries()].sort(
    (a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'ja'),
  )) {
    const sortedList = [...list].sort((a, b) => a.localeCompare(b, 'ja'));
    entriesWithoutCommentsByWorld[wKey] = sortedList;
    withoutCountMap.set(wKey, sortedList.length);
  }

  // 人物記事フォーマット集計（profile / relations の整備状況）
  let personEntries = 0;
  let entriesWithProfile = 0;
  let entriesWithRelations = 0;
  let totalRelations = 0;
  const relationsByTypeMap = new Map<string, number>();
  const personEntriesWithoutProfile: string[] = [];
  for (const e of entries) {
    const fm = e.frontmatter;
    if (fm.category === '人物') {
      personEntries += 1;
      if (fm.status === 'published' && !fm.profile) {
        personEntriesWithoutProfile.push(fm.id);
      }
    }
    if (fm.profile) entriesWithProfile += 1;
    if (fm.relations && fm.relations.length > 0) {
      entriesWithRelations += 1;
      totalRelations += fm.relations.length;
      for (const rel of fm.relations) {
        const key = rel.type ?? '(未指定)';
        relationsByTypeMap.set(key, (relationsByTypeMap.get(key) ?? 0) + 1);
      }
    }
  }
  personEntriesWithoutProfile.sort((a, b) => a.localeCompare(b, 'ja'));

  const commentersByWorldMap = new Map<string, number>();
  for (const c of commenterRecords) {
    commentersByWorldMap.set(c.world, (commentersByWorldMap.get(c.world) ?? 0) + 1);
  }

  // 辞典メタデータ（lexical）の記入率集計（Issue #426）
  let entriesWithPartOfSpeech = 0;
  let entriesWithEtymologyType = 0;
  const byPartOfSpeechMap = new Map<string, number>();
  const byEtymologyTypeMap = new Map<string, number>();
  for (const e of entries) {
    const lex = e.frontmatter.lexical;
    if (lex?.part_of_speech) {
      entriesWithPartOfSpeech += 1;
      byPartOfSpeechMap.set(
        lex.part_of_speech,
        (byPartOfSpeechMap.get(lex.part_of_speech) ?? 0) + 1,
      );
    }
    if (lex?.etymology_type) {
      entriesWithEtymologyType += 1;
      byEtymologyTypeMap.set(
        lex.etymology_type,
        (byEtymologyTypeMap.get(lex.etymology_type) ?? 0) + 1,
      );
    }
  }
  const totalEntriesCount = entries.length;
  const partOfSpeechRate =
    totalEntriesCount > 0 ? Math.round((entriesWithPartOfSpeech / totalEntriesCount) * 1000) / 10 : 0;
  const etymologyTypeRate =
    totalEntriesCount > 0
      ? Math.round((entriesWithEtymologyType / totalEntriesCount) * 1000) / 10
      : 0;

  return {
    json: {
      entries: {
        total: entries.length,
        published: publishedCount,
        draft: draftCount,
        byCategory: mapToRecord(categoryCounts),
        byWorld: mapToRecord(worldCounts),
        byAuthor: mapToRecord(authorCounts),
      },
      missingLinks,
      missingLinkAliasCandidates,
      names: {
        total: nameRecords.length,
        byKind: {
          surname: surnames.length,
          given_name: givenNames.length,
          place: places.length,
        },
        tagsCount,
        byCulture: mapToRecord(cultureCounts),
        byGender: mapToRecord(genderCounts),
        byPlaceType: mapToRecord(placeTypeCounts),
        ...(placeParts
          ? {
              placeParts: {
                stems: placeParts.stems.length,
                affixes: placeParts.affixes.length,
              },
            }
          : {}),
        kanjiUsability,
      },
      nameWikiLinks: {
        unlinkedNames,
        unlinkedPersonEntries,
        readingLinkCandidates,
      },
      comments: {
        entriesWithComments,
        entriesWithoutCommentsCount: entriesWithoutComments.length,
        totalComments,
        commentersCount,
        entriesWithoutComments,
        entriesWithoutCommentsByWorld,
        entriesWithoutCommentsCountByWorld: mapToRecord(withoutCountMap),
        commentersByWorld: mapToRecord(commentersByWorldMap),
      },
      personFormat: {
        personEntries,
        entriesWithProfile,
        entriesWithRelations,
        totalRelations,
        relationsByType: mapToRecord(relationsByTypeMap),
        personEntriesWithoutProfile,
      },
      lexicalFormat: {
        entriesWithPartOfSpeech,
        entriesWithEtymologyType,
        partOfSpeechRate,
        etymologyTypeRate,
        byPartOfSpeech: mapToRecord(byPartOfSpeechMap),
        byEtymologyType: mapToRecord(byEtymologyTypeMap),
      },
    },
    sourceCounts,
    tagCounts,
    backlinkCounts,
  };
}
