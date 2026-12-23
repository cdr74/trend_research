"""Stage 3 pgvector Topic Convergence and Parasitic Wrapper Detection Engine."""

import logging
import math
from collections.abc import Sequence
from uuid import UUID

from radar.core.config import settings
from radar.core.models import (
    ConvergenceResult,
    EvidenceTier,
    LifecycleStage,
    SignalDossier,
    SynthesizedTopic,
    TrendTopic,
)
from radar.providers.base import LLMProvider

logger = logging.getLogger(__name__)

DEFAULT_TOPIC_SYNTHESIS_SYSTEM_PROMPT = """You are a Principal AI Quality Engineering Architect and Technology Convergence Analyst.
Your task is to analyze a cluster of closely related technical dossiers and synthesize:
1. Canonical Name: A unified, professional name for this emerging trend/technique (e.g. 'Predictive Test Selection with Graph Neural Networks').
2. Summary: A 2-3 sentence technical summary capturing the core shared innovation, methodology, and practical engineering significance.
3. Primary Category: The consensus Quality Engineering domain pillar representing this cluster.

Be objective, precise, and avoid hype."""


def compute_cosine_similarity(vec_a: list[float], vec_b: list[float]) -> float:
    """Compute mathematical cosine similarity between two dense vectors."""
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return 0.0

    dot = math.fsum(a * b for a, b in zip(vec_a, vec_b, strict=True))
    norm_a = math.sqrt(math.fsum(a * a for a in vec_a))
    norm_b = math.sqrt(math.fsum(b * b for b in vec_b))

    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0

    sim = dot / (norm_a * norm_b)
    return max(0.0, min(1.0, sim))


class TopicConvergenceEngine:
    """Stage 3 Topic Convergence and Parasitic Wrapper Detection Engine (Option 3B)."""

    def __init__(
        self,
        provider: LLMProvider,
        convergence_threshold: float = settings.topic_convergence_threshold,
        wrapper_threshold: float = settings.wrapper_similarity_threshold,
        wrapper_penalty: float = settings.wrapper_penalty,
        corroboration_bonus: float = settings.corroboration_consensus_bonus,
        max_themes: int = settings.max_dynamic_themes,
        merge_min_similarity: float = settings.topic_merge_min_similarity,
        system_prompt: str = DEFAULT_TOPIC_SYNTHESIS_SYSTEM_PROMPT,
    ) -> None:
        self.provider = provider
        self.convergence_threshold = convergence_threshold
        self.wrapper_threshold = wrapper_threshold
        self.wrapper_penalty = wrapper_penalty
        self.corroboration_bonus = corroboration_bonus
        self.max_themes = max_themes
        self.merge_min_similarity = merge_min_similarity
        self.system_prompt = system_prompt

        self._topics: dict[UUID, TrendTopic] = {}
        self._dossiers: dict[UUID, SignalDossier] = {}

    def get_topic(self, topic_id: UUID) -> TrendTopic | None:
        """Retrieve a trend topic by ID from local working memory."""
        return self._topics.get(topic_id)

    def get_all_topics(self) -> list[TrendTopic]:
        """Retrieve all active trend topics."""
        return list(self._topics.values())

    def hydrate(
        self,
        topics: Sequence[TrendTopic],
        dossiers: Sequence[SignalDossier],
    ) -> None:
        """Preload persisted topics and embedded dossiers to prevent cross-run fragmentation (ADR-0030)."""
        for t in topics:
            self._topics[t.id] = t
        for d in dossiers:
            if d.topic_id and d.topic_id in self._topics and not d.topic_name:
                d.topic_name = self._topics[d.topic_id].name
            self._dossiers[d.id] = d

    @staticmethod
    def _detect_channel(url: str) -> str:
        """Categorize source channel based on URL patterns."""
        lowered = url.lower()
        if "arxiv.org" in lowered:
            return "arxiv"
        elif "github.com" in lowered:
            return "github"
        else:
            return "practitioner"

    @staticmethod
    def _compute_centroid(dossiers: Sequence[SignalDossier]) -> list[float]:
        """Compute the normalized centroid vector for a cluster of dossiers."""
        valid_embeds = [d.embedding for d in dossiers if d.embedding]
        if not valid_embeds:
            return []
        dim = len(valid_embeds[0])
        centroid = [0.0] * dim
        for emb in valid_embeds:
            for i in range(dim):
                centroid[i] += emb[i]
        n = float(len(valid_embeds))
        norm_sq = 0.0
        for i in range(dim):
            centroid[i] /= n
            norm_sq += centroid[i] * centroid[i]
        norm = math.sqrt(norm_sq)
        if norm > 0.0:
            centroid = [x / norm for x in centroid]
        return centroid

    async def _synthesize_topic(self, dossiers: Sequence[SignalDossier]) -> SynthesizedTopic:
        """Synthesize a unified topic name and summary across cluster dossiers using the LLM provider."""
        # Cap prompt sample to 15 highest-signal dossiers to keep LLM prompts focused and within context limits
        sample = sorted(
            dossiers,
            key=lambda d: (
                d.engagement_metrics.get("stars", 0.0),
                d.engagement_metrics.get("velocity", 0.0),
            ),
            reverse=True,
        )[:15]
        lines = [
            f"Convergent Technical Innovations ({len(dossiers)} total signals; showing top {len(sample)}):"
        ]
        for d in sample:
            lines.append(
                f"- Name: {d.name} | Category: {d.category.value} | Tier: {d.evidence_tier.value}"
            )
            lines.append(f"  Key Innovation: {d.key_innovation}")
            if d.technical_claims:
                lines.append(f"  Claims: {'; '.join(d.technical_claims[:3])}")

        prompt = "\n".join(lines)
        return await self.provider.generate_structured(
            prompt,
            SynthesizedTopic,
            self.system_prompt,
        )

    async def converge_dossier(
        self, dossier: SignalDossier, *, defer_synthesis: bool = False
    ) -> ConvergenceResult:
        """Cluster an incoming signal dossier into a TrendTopic and audit for parasitic wrappers."""
        if not dossier.embedding:
            # Cannot calculate similarity without embedding; seed independent topic
            synthesized = await self._synthesize_topic([dossier])
            topic = TrendTopic(
                name=synthesized.name,
                category=synthesized.primary_category,
                summary=synthesized.summary,
                corroboration_count=1,
                sources=[dossier.source_url],
                average_viability=0.5,
                average_validity=0.5,
                lifecycle_stage=LifecycleStage.EMERGING,
            )
            dossier.topic_id = topic.id
            dossier.topic_name = topic.name
            self._topics[topic.id] = topic
            self._dossiers[dossier.id] = dossier
            return ConvergenceResult(
                dossier_id=dossier.id,
                topic_id=topic.id,
                is_new_topic=True,
                similarity_score=0.0,
                is_wrapper=False,
                wrapper_penalty_applied=0.0,
                multi_source_consensus=False,
                corroboration_count=1,
            )

        # Search for closest match across running topic centroids and individual dossiers
        best_sim = 0.0
        best_match: SignalDossier | None = None
        target_topic_id: UUID | None = None

        # 1. Compare against topic centroids
        for t_id in self._topics:
            cluster = [d for d in self._dossiers.values() if d.topic_id == t_id and d.embedding]
            if cluster:
                centroid = self._compute_centroid(cluster)
                sim = compute_cosine_similarity(dossier.embedding, centroid)
                if sim > best_sim:
                    best_sim = sim
                    best_match = cluster[0]
                    target_topic_id = t_id

        # 2. Compare against individual dossiers
        for existing_id, existing in self._dossiers.items():
            if existing_id == dossier.id or not existing.embedding:
                continue
            sim = compute_cosine_similarity(dossier.embedding, existing.embedding)
            if sim > best_sim:
                best_sim = sim
                best_match = existing
                target_topic_id = existing.topic_id

        # Case A: Below convergence threshold -> Seed new topic
        if best_match is None or best_sim < self.convergence_threshold or target_topic_id is None:
            if defer_synthesis:
                topic = TrendTopic(
                    name=dossier.name,
                    category=dossier.category,
                    summary=dossier.key_innovation,
                    corroboration_count=1,
                    sources=[dossier.source_url],
                    average_viability=0.5,
                    average_validity=0.5,
                    lifecycle_stage=LifecycleStage.EMERGING,
                )
            else:
                synthesized = await self._synthesize_topic([dossier])
                topic = TrendTopic(
                    name=synthesized.name,
                    category=synthesized.primary_category,
                    summary=synthesized.summary,
                    corroboration_count=1,
                    sources=[dossier.source_url],
                    average_viability=0.5,
                    average_validity=0.5,
                    lifecycle_stage=LifecycleStage.EMERGING,
                )
            dossier.topic_id = topic.id
            dossier.topic_name = topic.name
            self._topics[topic.id] = topic
            self._dossiers[dossier.id] = dossier

            return ConvergenceResult(
                dossier_id=dossier.id,
                topic_id=topic.id,
                is_new_topic=True,
                similarity_score=best_sim,
                is_wrapper=False,
                wrapper_penalty_applied=0.0,
                multi_source_consensus=False,
                corroboration_count=1,
            )

        # Case B: Converges into target_topic cluster
        if target_topic_id not in self._topics:
            if defer_synthesis:
                topic = TrendTopic(
                    name=best_match.name,
                    category=best_match.category,
                    summary=best_match.key_innovation,
                    corroboration_count=2,
                    sources=[best_match.source_url, dossier.source_url],
                    average_viability=0.5,
                    average_validity=0.5,
                    lifecycle_stage=LifecycleStage.EMERGING,
                )
            else:
                synthesized = await self._synthesize_topic([best_match, dossier])
                topic = TrendTopic(
                    name=synthesized.name,
                    category=synthesized.primary_category,
                    summary=synthesized.summary,
                    corroboration_count=2,
                    sources=[best_match.source_url, dossier.source_url],
                    average_viability=0.5,
                    average_validity=0.5,
                    lifecycle_stage=LifecycleStage.EMERGING,
                )
            self._topics[topic.id] = topic
            best_match.topic_id = topic.id
            best_match.topic_name = topic.name
            target_topic_id = topic.id
        else:
            topic = self._topics[target_topic_id]

        # Audit Parasitic Wrapper Condition
        is_wrapper = False
        penalty = 0.0
        if best_sim >= self.wrapper_threshold:
            if dossier.is_superficial_wrapper or (
                not dossier.has_reproducible_benchmark
                and not dossier.has_open_source_repo
                and dossier.evidence_tier != EvidenceTier.ENGINEERING_POST_MORTEM
            ):
                is_wrapper = True
                dossier.is_superficial_wrapper = True
                penalty = self.wrapper_penalty

        # Attach to topic
        dossier.topic_id = topic.id
        dossier.topic_name = topic.name
        self._dossiers[dossier.id] = dossier

        # Find all dossiers in this topic
        cluster_dossiers = [d for d in self._dossiers.values() if d.topic_id == topic.id]

        # Assess multi-source consensus
        channels = {self._detect_channel(d.source_url) for d in cluster_dossiers}
        multi_source_consensus = len(channels) >= 3

        # Re-synthesize unified topic (unless deferred to end of batch)
        if not defer_synthesis:
            synthesized = await self._synthesize_topic(cluster_dossiers)
            topic.name = synthesized.name
            topic.summary = synthesized.summary
            topic.category = synthesized.primary_category

        topic.corroboration_count = len(cluster_dossiers)
        topic.sources = list({d.source_url for d in cluster_dossiers})
        for cd in cluster_dossiers:
            cd.topic_name = topic.name

        # Calculate adjusted validity score
        adj_validity = topic.average_validity - penalty
        if multi_source_consensus:
            adj_validity += self.corroboration_bonus
        topic.average_validity = max(0.0, min(1.0, adj_validity))

        return ConvergenceResult(
            dossier_id=dossier.id,
            topic_id=topic.id,
            is_new_topic=False,
            similarity_score=best_sim,
            is_wrapper=is_wrapper,
            wrapper_penalty_applied=penalty,
            multi_source_consensus=multi_source_consensus,
            corroboration_count=topic.corroboration_count,
        )

    async def condense_topics(self, *, defer_synthesis: bool = False) -> None:
        """Condense topics if count exceeds max_themes by merging the most similar topic pairs."""
        while len(self._topics) > self.max_themes:
            topic_ids = list(self._topics.keys())
            best_pair: tuple[UUID, UUID] | None = None
            best_pair_sim = -1.0

            for i in range(len(topic_ids)):
                for j in range(i + 1, len(topic_ids)):
                    t1_id, t2_id = topic_ids[i], topic_ids[j]
                    d1 = [d for d in self._dossiers.values() if d.topic_id == t1_id]
                    d2 = [d for d in self._dossiers.values() if d.topic_id == t2_id]
                    c1 = self._compute_centroid(d1)
                    c2 = self._compute_centroid(d2)
                    sim = compute_cosine_similarity(c1, c2)
                    if sim > best_pair_sim:
                        best_pair_sim = sim
                        best_pair = (t1_id, t2_id)

            if best_pair is None or best_pair_sim < self.merge_min_similarity:
                break

            keep_id, merge_id = best_pair
            keep_topic = self._topics[keep_id]
            self._topics.pop(merge_id)

            for d in self._dossiers.values():
                if d.topic_id == merge_id:
                    d.topic_id = keep_id

            cluster_dossiers = [d for d in self._dossiers.values() if d.topic_id == keep_id]
            if not defer_synthesis:
                synthesized = await self._synthesize_topic(cluster_dossiers)
                keep_topic.name = synthesized.name
                keep_topic.summary = synthesized.summary
                keep_topic.category = synthesized.primary_category
            keep_topic.corroboration_count = len(cluster_dossiers)
            keep_topic.sources = list({d.source_url for d in cluster_dossiers})
            for cd in cluster_dossiers:
                cd.topic_name = keep_topic.name

    def _merge_duplicate_named_topics(self) -> None:
        """Merge distinct topic IDs that synthesized to the exact same canonical theme name."""
        by_norm_name: dict[str, UUID] = {}
        generic_names = {"emerging ai test architecture", "independent innovation"}

        for t_id in list(self._topics.keys()):
            topic = self._topics.get(t_id)
            if topic is None:
                continue
            norm = topic.name.strip().lower()
            if not norm or norm in generic_names:
                continue
            if norm not in by_norm_name:
                by_norm_name[norm] = t_id
                continue

            keep_id = by_norm_name[norm]
            keep_topic = self._topics[keep_id]
            self._topics.pop(t_id, None)
            for d in self._dossiers.values():
                if d.topic_id == t_id:
                    d.topic_id = keep_id
                    d.topic_name = keep_topic.name
            cluster_dossiers = [d for d in self._dossiers.values() if d.topic_id == keep_id]
            keep_topic.corroboration_count = len(cluster_dossiers)
            keep_topic.sources = list({d.source_url for d in cluster_dossiers})

    async def converge_batch(self, dossiers: Sequence[SignalDossier]) -> list[ConvergenceResult]:
        """Sequentially process a batch of dossiers into converged topics with deferred synthesis."""
        results: list[ConvergenceResult] = []
        touched_topic_ids: set[UUID] = set()
        for d in dossiers:
            res = await self.converge_dossier(d, defer_synthesis=True)
            results.append(res)
            touched_topic_ids.add(res.topic_id)

        if len(self._topics) > self.max_themes:
            await self.condense_topics(defer_synthesis=True)

        # Synthesize each active touched topic once after final cluster membership settles
        active_touched = [
            tid
            for tid in self._topics
            if tid in touched_topic_ids or any(d.topic_id == tid for d in dossiers)
        ]
        for tid in active_touched:
            topic = self._topics[tid]
            cluster_dossiers = [d for d in self._dossiers.values() if d.topic_id == tid]
            if not cluster_dossiers:
                continue
            synthesized = await self._synthesize_topic(cluster_dossiers)
            topic.name = synthesized.name
            topic.summary = synthesized.summary
            topic.category = synthesized.primary_category
            topic.corroboration_count = len(cluster_dossiers)
            topic.sources = list({d.source_url for d in cluster_dossiers})
            for cd in cluster_dossiers:
                cd.topic_name = topic.name

        # Unify any clusters that independently synthesized the exact same canonical theme name
        self._merge_duplicate_named_topics()
        return results
