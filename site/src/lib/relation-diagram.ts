import { normalizeEntryId } from '../../../schema/entry.js';
import { RELATION_TYPE_LABELS } from '../../../schema/person.js';
import { normalizeEntryWorlds, type WorldId } from '../../../schema/world.js';
import type { WikiEntry } from './wiki-data.js';

function escapeDslString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ').trim();
}

/**
 * 人物記事の frontmatter.relations から novelaidraw relation DSL を自動生成する
 * - 中心人物＋直接の relations 相手をノード化し、相手記事に定義された図内ノード間の関係も 1-hop 結線する
 */
export function buildEntryRelationDsl(
  entry: WikiEntry,
  entryById: ReadonlyMap<string, WikiEntry>,
): string | null {
  const relations = entry.frontmatter.relations ?? [];
  if (relations.length === 0) return null;

  const nodeIdByEntryId = new Map<string, string>();
  const nodeLines: string[] = [];
  const registerNode = (
    rawId: string,
    displayLabel: string,
    role?: string,
    isCenter = false,
  ): string => {
    const key = normalizeEntryId(rawId);
    const existing = nodeIdByEntryId.get(key);
    if (existing) return existing;
    const nodeId = `p${nodeIdByEntryId.size}`;
    nodeIdByEntryId.set(key, nodeId);

    const attrs: string[] = [];
    if (role) attrs.push(`role: "${escapeDslString(role)}"`);
    if (isCenter) attrs.push(`color: "#38bdf8"`);
    const attrStr = attrs.length > 0 ? ` [${attrs.join(', ')}]` : '';
    nodeLines.push(`${nodeId} "${escapeDslString(displayLabel)}"${attrStr}`);
    return nodeId;
  };

  // 1. 中心人物を登録
  const centerNodeId = registerNode(
    entry.frontmatter.id,
    entry.frontmatter.lemma,
    entry.frontmatter.profile?.role,
    true,
  );

  // 2. 直接の relations 相手を登録＆エッジ生成
  const edgeLines: string[] = [];
  const seenEdges = new Set<string>();

  const addEdge = (
    fromNodeId: string,
    toNodeId: string,
    label?: string,
    type?: string,
  ): void => {
    if (fromNodeId === toNodeId) return;
    const edgeKey = `${fromNodeId}->${toNodeId}:${label ?? ''}:${type ?? ''}`;
    if (seenEdges.has(edgeKey)) return;
    seenEdges.add(edgeKey);

    const safeLabel = label ? escapeDslString(label) : '';
    const labelPart = safeLabel ? ` : "${safeLabel}"` : '';
    const typePart = type ? ` [type: ${type}]` : '';
    edgeLines.push(`${fromNodeId} --> ${toNodeId}${labelPart}${typePart}`);
  };

  const targetEntryIds: string[] = [];
  for (const rel of relations) {
    const targetKey = normalizeEntryId(rel.target);
    const targetEntry = entryById.get(targetKey);
    const targetNodeId = registerNode(
      targetKey,
      targetEntry?.frontmatter.lemma ?? rel.target,
      targetEntry?.frontmatter.profile?.role,
      false,
    );
    targetEntryIds.push(targetKey);

    const edgeLabel = rel.label ?? (rel.type ? RELATION_TYPE_LABELS[rel.type] : undefined);
    addEdge(centerNodeId, targetNodeId, edgeLabel, rel.type);
  }

  // 3. 相手記事が公開済みで relations を持つ場合、この図内のノード間エッジも自動補完
  for (const tId of targetEntryIds) {
    const targetEntry = entryById.get(tId);
    if (!targetEntry) continue;
    const fromNodeId = nodeIdByEntryId.get(tId);
    if (!fromNodeId) continue;

    for (const subRel of targetEntry.frontmatter.relations ?? []) {
      const subTargetKey = normalizeEntryId(subRel.target);
      const toNodeId = nodeIdByEntryId.get(subTargetKey);
      if (!toNodeId) continue;
      const edgeLabel =
        subRel.label ?? (subRel.type ? RELATION_TYPE_LABELS[subRel.type] : undefined);
      addEdge(fromNodeId, toNodeId, edgeLabel, subRel.type);
    }
  }

  if (edgeLines.length === 0) return null;

  return [
    '---',
    `title: ${escapeDslString(entry.frontmatter.lemma)} 人物相関図`,
    '---',
    'relation',
    '',
    ...nodeLines,
    '',
    ...edgeLines,
  ].join('\n');
}

/**
 * 指定された世界観（worldId）に属する全記事の frontmatter.relations を集約し、
 * 世界観全体の人物相関図 DSL を生成する（エッジが 0 本なら null）
 */
export function buildWorldRelationDsl(
  worldId: WorldId,
  worldLabel: string,
  entries: WikiEntry[],
): string | null {
  const entryById = new Map<string, WikiEntry>(entries.map((e) => [e.frontmatter.id, e]));
  const worldEntries = entries.filter(
    (e) =>
      normalizeEntryWorlds(e.frontmatter.world).includes(worldId) &&
      (e.frontmatter.relations?.length ?? 0) > 0,
  );
  if (worldEntries.length === 0) return null;

  const nodeIdByEntryId = new Map<string, string>();
  const nodeLines: string[] = [];
  const registerNode = (rawId: string, displayLabel: string, role?: string): string => {
    const key = normalizeEntryId(rawId);
    const existing = nodeIdByEntryId.get(key);
    if (existing) return existing;
    const nodeId = `p${nodeIdByEntryId.size}`;
    nodeIdByEntryId.set(key, nodeId);

    const attrStr = role ? ` [role: "${escapeDslString(role)}"]` : '';
    nodeLines.push(`${nodeId} "${escapeDslString(displayLabel)}"${attrStr}`);
    return nodeId;
  };

  const edgeLines: string[] = [];
  const seenEdges = new Set<string>();

  for (const e of worldEntries) {
    const fromNodeId = registerNode(
      e.frontmatter.id,
      e.frontmatter.lemma,
      e.frontmatter.profile?.role,
    );
    for (const rel of e.frontmatter.relations ?? []) {
      const targetKey = normalizeEntryId(rel.target);
      const targetEntry = entryById.get(targetKey);
      const toNodeId = registerNode(
        targetKey,
        targetEntry?.frontmatter.lemma ?? rel.target,
        targetEntry?.frontmatter.profile?.role,
      );
      if (fromNodeId === toNodeId) continue;

      const edgeLabel = rel.label ?? (rel.type ? RELATION_TYPE_LABELS[rel.type] : undefined);
      const edgeKey = `${fromNodeId}->${toNodeId}:${edgeLabel ?? ''}:${rel.type ?? ''}`;
      if (seenEdges.has(edgeKey)) continue;
      seenEdges.add(edgeKey);

      const safeLabel = edgeLabel ? escapeDslString(edgeLabel) : '';
      const labelPart = safeLabel ? ` : "${safeLabel}"` : '';
      const typePart = rel.type ? ` [type: ${rel.type}]` : '';
      edgeLines.push(`${fromNodeId} --> ${toNodeId}${labelPart}${typePart}`);
    }
  }

  if (edgeLines.length === 0) return null;

  return [
    '---',
    `title: ${escapeDslString(worldLabel)} 人物相関図`,
    '---',
    'relation',
    '',
    ...nodeLines,
    '',
    ...edgeLines,
  ].join('\n');
}
