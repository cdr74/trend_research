import { QECategory, RadarItem, RadarRing, ThemeBlip, TrackType } from "../types";

const median = (values: number[]): number => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
};

/**
 * Aggregate filtered RadarItems into macro (Theme, Pillar, Ring) blips (ADR-0030).
 *
 * Each converged dynamic theme renders as at most one macro blip per (Pillar, Ring) cell,
 * preserving strict native pillar isolation (ADR-0029) so toggling one pillar never mutates
 * or teleports blips in another pillar when switching between Themes, Top 3, and All Signals.
 */
export function aggregateThemeBlips(
  items: RadarItem[],
  topicSummaries?: Record<string, string>
): ThemeBlip[] {
  const groups = new Map<
    string,
    { topicName: string; category: QECategory; ring: RadarRing; members: RadarItem[] }
  >();

  for (const item of items) {
    const rawTopic = (item.topic_name || "").trim();
    const isIndependent =
      !rawTopic || rawTopic.toLowerCase() === "independent innovation";

    // Keep independent singletons distinct rather than mashing unrelated tools together
    const groupKey = isIndependent
      ? `singleton::${item.id}`
      : `theme::${rawTopic.toLowerCase()}::${item.category}::${item.recommended_ring}`;

    const existing = groups.get(groupKey);
    if (existing) {
      existing.members.push(item);
    } else {
      groups.set(groupKey, {
        topicName: isIndependent ? "Independent Innovation" : rawTopic,
        category: item.category,
        ring: item.recommended_ring,
        members: [item],
      });
    }
  }

  const blips: ThemeBlip[] = [];

  for (const [groupKey, group] of groups.entries()) {
    const { topicName, category, ring, members } = group;

    // Sort members: canonical first, then highest viability, then highest velocity
    const sortedMembers = [...members].sort((a, b) => {
      const ca = a.is_canonical !== false ? 1 : 0;
      const cb = b.is_canonical !== false ? 1 : 0;
      if (cb !== ca) return cb - ca;
      if (b.viability_score !== a.viability_score) {
        return b.viability_score - a.viability_score;
      }
      return (b.velocity_score || 0) - (a.velocity_score || 0);
    });

    const categoryCounts: Partial<Record<QECategory, number>> = {
      [category]: sortedMembers.length,
    };
    const dominantCategory: QECategory = category;

    // Track rollup
    const tracks = new Set<TrackType>(
      sortedMembers.map((m) => m.track || "testing")
    );
    const track: TrackType | "mixed" =
      tracks.size === 1 ? Array.from(tracks)[0] : "mixed";

    // Canonical exemplars for this (Theme, Ring) slice (diverse top 3–5 members)
    const canonicalMembers = pickDiverseTopMembers(sortedMembers, 3);

    // Aggregate metrics
    const viabilities = sortedMembers.map((m) => m.viability_score);
    const hypes = sortedMembers.map((m) => m.hype_score);
    const maxViability = Math.max(...viabilities);
    const medianViability = median(viabilities);
    const medianHype = median(hypes);

    const uniqueSources = new Set<string>();
    for (const m of sortedMembers) {
      if (m.source_url) uniqueSources.add(m.source_url);
      for (const s of m.corroborating_sources || []) {
        if (s) uniqueSources.add(s);
      }
    }
    const totalCorroboration = Math.max(uniqueSources.size, sortedMembers.length);

    // Mean UMAP coordinates across members
    const validCoords = sortedMembers.filter(
      (m) => typeof m.cluster_x === "number" && typeof m.cluster_y === "number"
    );
    const cluster_x =
      validCoords.length > 0
        ? validCoords.reduce((acc, m) => acc + (m.cluster_x as number), 0) /
          validCoords.length
        : undefined;
    const cluster_y =
      validCoords.length > 0
        ? validCoords.reduce((acc, m) => acc + (m.cluster_y as number), 0) /
          validCoords.length
        : undefined;

    const isSingle = sortedMembers.length === 1;
    const displayName = isSingle ? sortedMembers[0].name : topicName;
    const summary =
      (topicSummaries && topicSummaries[topicName]) ||
      canonicalMembers[0]?.key_innovation ||
      "";

    blips.push({
      id: groupKey,
      topicName,
      displayName,
      recommended_ring: ring,
      category: dominantCategory,
      categoryCounts,
      track,
      summary,
      memberCount: sortedMembers.length,
      maxViability,
      medianViability,
      medianHype,
      totalCorroboration,
      cluster_x,
      cluster_y,
      canonicalMembers,
      allMembers: sortedMembers,
      singleItem: isSingle ? sortedMembers[0] : undefined,
    });
  }

  // Deterministic ordering: Ring priority -> memberCount desc -> topicName asc
  const ringOrder: Record<RadarRing, number> = {
    Adopt: 0,
    Trial: 1,
    Assess: 2,
    Hold: 3,
  };
  return blips.sort((a, b) => {
    if (ringOrder[a.recommended_ring] !== ringOrder[b.recommended_ring]) {
      return ringOrder[a.recommended_ring] - ringOrder[b.recommended_ring];
    }
    if (b.memberCount !== a.memberCount) return b.memberCount - a.memberCount;
    return a.displayName.localeCompare(b.displayName);
  });
}

const extractNamespace = (item: RadarItem): string => {
  const url = (item.source_url || "").toLowerCase();
  if (url.includes("github.com/")) {
    const parts = url.split("github.com/").pop()?.split("/") || [];
    if (parts.length >= 2 && parts[0]) return parts[0];
  }
  const name = (item.name || "").toLowerCase();
  if (name.includes("/")) return name.split("/")[0].trim();
  return name;
};

/**
 * Select up to `maxPerGroup` diverse top exemplars from a single member list,
 * prioritizing canonical status, viability, logarithmic velocity, and distinct org namespaces.
 */
function pickDiverseTopMembers(members: RadarItem[], maxPerGroup: number): RadarItem[] {
  if (members.length <= maxPerGroup) return [...members];

  const remaining = [...members];
  const selected: RadarItem[] = [];
  const seenNamespaces = new Set<string>();

  const scoreItem = (it: RadarItem): number => {
    const canonBoost = it.is_canonical !== false ? 0.15 : 0.0;
    const viab = it.viability_score || 0;
    const velNorm = Math.min(1.0, Math.log10(Math.max(1.0, (it.velocity_score || 0) + 1.0)) / 4.5);
    let score = canonBoost + viab * 0.55 + velNorm * 0.30;
    if (seenNamespaces.has(extractNamespace(it))) {
      score -= 0.30;
    }
    return score;
  };

  for (let i = 0; i < maxPerGroup && remaining.length > 0; i++) {
    let bestIdx = 0;
    let bestScore = -Infinity;
    for (let j = 0; j < remaining.length; j++) {
      const s = scoreItem(remaining[j]);
      if (s > bestScore) {
        bestScore = s;
        bestIdx = j;
      }
    }
    const [picked] = remaining.splice(bestIdx, 1);
    selected.push(picked);
    seenNamespaces.add(extractNamespace(picked));
  }

  return selected;
}

/**
 * Expand active (Theme, Ring) macro blips into up to `maxPerGroup` diverse exemplars each.
 * Guarantees strict filter-invariant monotonicity: |Themes| <= |Top Exemplars| <= |All Signals|.
 */
export function selectTopExemplars(themeBlips: ThemeBlip[], maxPerGroup = 3): RadarItem[] {
  const result: RadarItem[] = [];
  for (const blip of themeBlips) {
    result.push(...pickDiverseTopMembers(blip.allMembers, maxPerGroup));
  }
  return result;
}

/**
 * Produce a concise chart label for long dynamic theme titles while preserving full names in tooltips/modals.
 */
export function shortenThemeLabel(name: string, maxLen = 30): string {
  if (name.length <= maxLen) return name;
  return `${name.slice(0, maxLen - 1).trimEnd()}…`;
}
