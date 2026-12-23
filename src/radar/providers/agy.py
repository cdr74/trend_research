"""Antigravity CLI (agy) LLM provider bridge."""

import asyncio
import hashlib
import json
import math
import re
import shutil
import tempfile
from typing import TypeVar

from pydantic import BaseModel

from radar.core.config import settings
from radar.core.exceptions import ProviderError
from radar.providers.base import LLMProvider
from radar.providers.utils import parse_and_validate

T = TypeVar("T", bound=BaseModel)

_EMBED_STOPWORDS: frozenset[str] = frozenset(
    {
        "a",
        "an",
        "and",
        "are",
        "as",
        "at",
        "be",
        "based",
        "by",
        "claims",
        "code",
        "domain",
        "for",
        "from",
        "in",
        "into",
        "is",
        "it",
        "its",
        "of",
        "on",
        "or",
        "software",
        "system",
        "systems",
        "technique",
        "that",
        "the",
        "their",
        "this",
        "to",
        "tool",
        "tools",
        "using",
        "with",
    }
)
_TOKEN_RE = re.compile(r"[a-z0-9][a-z0-9+#-]{1,}")


def _stem_token(token: str) -> str:
    """Lightweight deterministic suffix normalization to align morphological variants."""
    for suffix in ("ation", "ition", "ment", "ness", "ing", "ers", "ed", "es", "s"):
        if len(token) > len(suffix) + 3 and token.endswith(suffix):
            return token[: -len(suffix)]
    return token


_CONCEPT_ANCHORS: list[tuple[str, re.Pattern[str]]] = [
    (
        "concept:mutation_testing",
        re.compile(
            r"\b(?:mutation|mutants?|pitest|stryker|mutmut|fault\s+injection)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "concept:fuzzing",
        re.compile(
            r"\b(?:fuzz(?:ing|ers?)?|jqf|fuzzcheck|afl(?:\+\+)?|libfuzzer|jazzer|sapienz)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "concept:property_based_testing",
        re.compile(
            r"\b(?:property[- ]based|hypothesis|fast[- ]check|schemathesis|quickcheck|scalacheck|invariants?|contract\s+testing|model[- ]based)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "concept:browser_ui_agents",
        re.compile(
            r"\b(?:browsers?|playwright|puppeteer|selenium|headless|dom\s+(?:tree|selector|locator|invariant)|ui\s+agents?|web\s+agents?|skyvern|lightpanda)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "concept:triage_self_healing",
        re.compile(
            r"\b(?:triage|root[- ]cause|flaky|self[- ]healing|failure\s+(?:analysis|diagnosis)|reportportal|pensive|quarantine)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "concept:llm_evals_redteam",
        re.compile(
            r"\b(?:llm\s+evals?|llm[- ]as[- ]a[- ]judge|red[- ]?team(?:ing)?|jailbreak|prompt\s+injection|hallucinations?|behavioral\s+drift|promptfoo|deepeval|safety\s+evaluation)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "concept:api_impact_blast_radius",
        re.compile(
            r"\b(?:blast[- ]radius|change\s+impact|api\s+compatibility|dependency\s+graph|keploy|traffic\s+replay|api\s+mocking)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "concept:predictive_cicd",
        re.compile(
            r"\b(?:predictive\s+test\s+selection|test\s+selection|test\s+prioritization|ci/cd|github\s+actions|merge\s+queue|test\s+minimization)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "concept:test_synthesis",
        re.compile(
            r"\b(?:test\s+generation|test\s+synthesis|unit\s+tests?|pynguin|evosuite|assertion\s+generation)\b",
            re.IGNORECASE,
        ),
    ),
]


def compute_feature_hashed_embedding(text: str, dim: int = 1536) -> list[float]:
    """Compute a deterministic L2-normalized hybrid concept + signed feature-hashing vector (ADR-0030)."""
    text_lower = text.lower()
    raw_tokens = [t for t in _TOKEN_RE.findall(text_lower) if t not in _EMBED_STOPWORDS]
    tokens = [_stem_token(t) for t in raw_tokens]
    if not tokens:
        tokens = ["empty"]

    lex_vec = [0.0] * dim

    def _accumulate(target: list[float], feature: str, weight: float) -> None:
        digest = hashlib.blake2b(feature.encode("utf-8"), digest_size=8).digest()
        h_val = int.from_bytes(digest, "big")
        idx = h_val % dim
        sign = 1.0 if ((h_val >> 63) & 1) == 0 else -1.0
        target[idx] += sign * weight

    for tok in tokens:
        _accumulate(lex_vec, f"u:{tok}", 1.0)
    for i in range(len(tokens) - 1):
        _accumulate(lex_vec, f"b:{tokens[i]}_{tokens[i + 1]}", 1.5)

    lex_norm = math.sqrt(math.fsum(x * x for x in lex_vec))
    if lex_norm > 0.0:
        lex_vec = [x / lex_norm for x in lex_vec]

    # Project matched QE concept anchors into deterministic multi-bucket subspaces
    concept_vec = [0.0] * dim
    matched_concepts = 0
    for anchor_id, pattern in _CONCEPT_ANCHORS:
        if pattern.search(text):
            matched_concepts += 1
            for k in range(16):
                _accumulate(concept_vec, f"{anchor_id}:{k}", 1.0)

    if matched_concepts > 0:
        c_norm = math.sqrt(math.fsum(x * x for x in concept_vec))
        if c_norm > 0.0:
            concept_vec = [x / c_norm for x in concept_vec]
        # Blend 62% concept subspace + 38% lexical vector -> same-theme ~0.73-0.84 (< 0.88 wrapper gate), cross-theme <0.15
        vec = [0.62 * c + 0.38 * lx for c, lx in zip(concept_vec, lex_vec, strict=True)]
    else:
        vec = lex_vec

    norm = math.sqrt(math.fsum(x * x for x in vec))
    if norm > 0.0:
        vec = [x / norm for x in vec]
    return vec


class AgyCliProvider(LLMProvider):
    """Local Antigravity CLI (agy) provider bridge for zero-cost local execution on WSL."""

    def __init__(
        self,
        binary_path: str | None = None,
        model_name: str | None = None,
        timeout: float = 180.0,
    ) -> None:
        self.binary_path = binary_path or settings.agy_binary_path
        self.model_name = model_name or settings.agy_model_name
        self.timeout = timeout

        # Verify that binary exists on path
        resolved = shutil.which(self.binary_path)
        if not resolved:
            raise ProviderError(
                f"Antigravity CLI binary '{self.binary_path}' not found on system PATH. "
                "Ensure agy is installed or switch RADAR_LLM_PROVIDER to 'mock' or 'openai_compat'."
            )

    async def _run_command(self, cmd: list[str]) -> str:
        """Execute agy subprocess asynchronously."""
        try:
            proc = await asyncio.create_subprocess_exec(
                *cmd,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
                cwd=tempfile.gettempdir(),
            )
            stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=self.timeout)
        except TimeoutError as err:
            raise ProviderError(f"Antigravity CLI command timed out after {self.timeout}s") from err
        except FileNotFoundError as err:
            raise ProviderError(
                f"Antigravity binary '{self.binary_path}' could not be executed: {err}"
            ) from err

        if proc.returncode != 0:
            err_msg = stderr.decode(errors="replace").strip()
            raise ProviderError(f"Antigravity CLI exited with code {proc.returncode}: {err_msg}")

        return stdout.decode(errors="replace").strip()

    async def generate_text(self, prompt: str, system_prompt: str | None = None) -> str:
        """Generate unstructured text using agy print mode."""
        full_prompt = (
            f"System Instructions:\n{system_prompt}\n\nTask:\n{prompt}" if system_prompt else prompt
        )
        cmd = [
            self.binary_path,
            "-p",
            full_prompt,
            "--disable-slash-commands",
            "--output-format",
            "text",
        ]
        if self.model_name:
            cmd.extend(["--model", self.model_name])

        return await self._run_command(cmd)

    async def generate_structured(
        self,
        prompt: str,
        response_model: type[T],
        system_prompt: str | None = None,
    ) -> T:
        """Generate structured data using agy with native JSON schema enforcement."""
        schema_json = json.dumps(response_model.model_json_schema())
        full_prompt = (
            f"System Instructions:\n{system_prompt}\n\nTask:\n{prompt}" if system_prompt else prompt
        )

        cmd = [
            self.binary_path,
            "-p",
            full_prompt,
            "--disable-slash-commands",
            "--output-format",
            "json",
            "--json-schema",
            schema_json,
        ]
        if self.model_name:
            cmd.extend(["--model", self.model_name])

        raw_output = await self._run_command(cmd)

        cleaned_output = raw_output
        brace_idx = raw_output.find("{")
        rbrace_idx = raw_output.rfind("}")
        if brace_idx != -1 and rbrace_idx != -1 and rbrace_idx > brace_idx:
            cleaned_output = raw_output[brace_idx : rbrace_idx + 1]

        try:
            envelope = json.loads(cleaned_output)
            # 1. Prefer native structured_output emitted by agy --json-schema
            if (
                isinstance(envelope, dict)
                and "structured_output" in envelope
                and envelope["structured_output"] is not None
            ):
                return response_model.model_validate(envelope["structured_output"])

            # 2. Fall back to inner response string
            if isinstance(envelope, dict) and "response" in envelope:
                return parse_and_validate(envelope["response"], response_model)

            # 3. Direct envelope validation
            return response_model.model_validate(envelope)
        except Exception:
            # Fall back to regex json parser
            return parse_and_validate(raw_output, response_model)

    async def embed_text(self, text: str) -> list[float]:
        """Generate a deterministic 1536-dimensional L2-normalized feature-hashed semantic embedding (ADR-0030)."""
        return compute_feature_hashed_embedding(text, dim=1536)
