"""From-scratch Search & Matching Engine for ReutersIR Studio (Phase 2).

Uses inverted posting lists exclusively (no dense matrix scans), applies the exact
same DynamicNLPPipeline preprocessing as the loaded index, and implements:
  - Boolean (AND / OR on BoW)
  - Dot Product
  - Cosine Similarity
  - Dice Coefficient
  - Jaccard Coefficient
  - Euclidean Distance
"""

import json
import math
import os
import time
from typing import Any, Dict, List, Optional, Set, Tuple

from .indexer import MultiModelIndex, doc_id_sort_key
from .pipeline import DynamicNLPPipeline

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SEARCH_CONFIG_PATH = os.path.join(BACKEND_DIR, "data", "search_config.json")

VALID_MODELS: Tuple[str, ...] = ("bow", "f", "tf", "tfidf")
VALID_MATCHINGS: Tuple[str, ...] = (
    "boolean_and",
    "boolean_or",
    "dot",
    "cosine",
    "dice",
    "jaccard",
    "euclidean",
)
VALID_OVERFLOW: Tuple[str, ...] = ("truncate", "reject")

DEFAULT_SEARCH_CONFIG: Dict[str, Any] = {
    "index_name": "reuters_part2_index",
    "model": "tfidf",
    "matching": "cosine",
    "max_query_terms": 15,
    "overflow_behavior": "truncate",
    "top_k": 10,
}


class QueryTooLongError(ValueError):
    """Raised when preprocessed query exceeds `max_query_terms` in `reject` mode."""


def load_search_config(filepath: str = SEARCH_CONFIG_PATH) -> Dict[str, Any]:
    """Loads persisted administrator search configuration or returns defaults."""
    cfg = dict(DEFAULT_SEARCH_CONFIG)
    if os.path.isfile(filepath):
        try:
            with open(filepath, "r", encoding="utf-8") as f:
                raw = json.load(f)
            if isinstance(raw, dict):
                cfg.update(raw)
        except Exception:
            pass
    return validate_search_config(cfg)


def validate_search_config(raw: Dict[str, Any]) -> Dict[str, Any]:
    """Sanitizes and validates administrator search settings."""
    model = str(raw.get("model", "tfidf")).lower()
    if model not in VALID_MODELS:
        model = "tfidf"

    matching = str(raw.get("matching", "cosine")).lower()
    if matching not in VALID_MATCHINGS:
        matching = "cosine"

    overflow = str(raw.get("overflow_behavior", "truncate")).lower()
    if overflow not in VALID_OVERFLOW:
        overflow = "truncate"

    try:
        max_terms = max(1, min(100, int(raw.get("max_query_terms", 15))))
    except (TypeError, ValueError):
        max_terms = 15

    try:
        top_k = max(1, min(100, int(raw.get("top_k", 10))))
    except (TypeError, ValueError):
        top_k = 10

    index_name = str(raw.get("index_name") or "reuters_part2_index").strip()

    return {
        "index_name": index_name,
        "model": model,
        "matching": matching,
        "max_query_terms": max_terms,
        "overflow_behavior": overflow,
        "top_k": top_k,
    }


def save_search_config(config: Dict[str, Any], filepath: str = SEARCH_CONFIG_PATH) -> Dict[str, Any]:
    """Validates and saves administrator search configuration to JSON."""
    clean = validate_search_config(config)
    os.makedirs(os.path.dirname(filepath), exist_ok=True)
    with open(filepath, "w", encoding="utf-8") as f:
        json.dump(clean, f, indent=2)
    return clean


def preprocess_and_validate_query(
    query_raw: str,
    pipeline: DynamicNLPPipeline,
    max_query_terms: int = 15,
    overflow_behavior: str = "truncate",
) -> Tuple[List[str], bool]:
    """Applies the exact index NLP pipeline and enforces `max_query_terms`."""
    tokens = pipeline.process(query_raw or "")
    truncated = False
    if len(tokens) > max_query_terms:
        if overflow_behavior == "reject":
            raise QueryTooLongError(
                f"Query has {len(tokens)} terms after preprocessing, exceeding maximum of {max_query_terms}."
            )
        tokens = tokens[:max_query_terms]
        truncated = True
    return tokens, truncated


def build_query_vector(
    query_tokens: List[str],
    index: MultiModelIndex,
    model_key: str,
) -> Tuple[Dict[str, float], List[str]]:
    """Builds the query weight vector using the exact document weighting scheme.

    Returns `(query_weights_by_term, oov_terms)`.
    """
    vocab_set: Set[str] = set(index.vocabulary)
    if not vocab_set:
        vocab_set = set(index.models[model_key].inverted_index.keys())

    in_vocab_counts: Dict[str, int] = {}
    oov_terms: List[str] = []
    seen_oov: Set[str] = set()

    for tok in query_tokens:
        if tok in vocab_set:
            in_vocab_counts[tok] = in_vocab_counts.get(tok, 0) + 1
        else:
            if tok not in seen_oov:
                seen_oov.add(tok)
                oov_terms.append(tok)

    if not in_vocab_counts:
        return {}, oov_terms

    max_q_tf = max(in_vocab_counts.values())
    idf_scores = index.idf_scores or index._compute_idf_scores()
    round_digits = getattr(index, "round_digits", 4)

    query_weights: Dict[str, float] = {}
    for term, count in in_vocab_counts.items():
        weights = MultiModelIndex.compute_weights(
            raw_count=count,
            max_tf=max_q_tf,
            idf_score=idf_scores.get(term, 0.0),
            round_digits=round_digits,
        )
        w = weights[model_key]
        if w > 0.0:
            query_weights[term] = w

    return query_weights, oov_terms


def score_from_inverted_lists(
    query_weights: Dict[str, float],
    index: MultiModelIndex,
    model_key: str,
    matching: str,
) -> List[Tuple[str, float, List[str]]]:
    """Computes scores solely via inverted posting lists.

    Returns sorted list of `(doc_id, score, matched_terms)`.
    """
    if not query_weights:
        return []

    effective_model = "bow" if matching in ("boolean_and", "boolean_or") else model_key
    model_data = index.models[effective_model]
    inv = model_data.inverted_index
    doc_norms_sq = model_data.doc_norms_sq
    if not doc_norms_sq:
        index.recompute_norms_from_inverted()
        doc_norms_sq = model_data.doc_norms_sq

    dot_products: Dict[str, float] = {}
    matched_terms: Dict[str, List[str]] = {}

    for term, q_weight in query_weights.items():
        for doc_id, d_weight in inv.get(term, ()):
            dot_products[doc_id] = dot_products.get(doc_id, 0.0) + (d_weight * q_weight)
            matched_terms.setdefault(doc_id, []).append(term)

    if not dot_products:
        return []

    if matching == "boolean_and":
        required_count = len(query_weights)
        results = [
            (doc_id, 1.0, matched_terms[doc_id])
            for doc_id, terms in matched_terms.items()
            if len(terms) == required_count
        ]
        results.sort(key=lambda item: doc_id_sort_key(item[0]))
        return results

    if matching == "boolean_or":
        results = [
            (doc_id, 1.0, terms)
            for doc_id, terms in matched_terms.items()
        ]
        results.sort(key=lambda item: doc_id_sort_key(item[0]))
        return results

    q_norm_sq = sum(w * w for w in query_weights.values())
    q_norm = math.sqrt(q_norm_sq)

    scored: List[Tuple[str, float, List[str]]] = []
    for doc_id, dot_val in dot_products.items():
        d_norm_sq = doc_norms_sq.get(doc_id, 0.0)
        score = 0.0

        if matching == "dot":
            score = dot_val
        elif matching == "cosine":
            denom = math.sqrt(d_norm_sq) * q_norm
            score = (dot_val / denom) if denom > 0.0 else 0.0
        elif matching == "dice":
            denom = d_norm_sq + q_norm_sq
            score = ((2.0 * dot_val) / denom) if denom > 0.0 else 0.0
        elif matching == "jaccard":
            denom = d_norm_sq + q_norm_sq - dot_val
            score = (dot_val / denom) if denom > 0.0 else 0.0
        elif matching == "euclidean":
            dist_sq = max(0.0, d_norm_sq + q_norm_sq - (2.0 * dot_val))
            score = math.sqrt(dist_sq)
            scored.append((doc_id, score, matched_terms[doc_id]))
            continue

        if score > 0.0:
            scored.append((doc_id, score, matched_terms[doc_id]))

    if matching == "euclidean":
        scored.sort(key=lambda item: (round(item[1], 12), doc_id_sort_key(item[0])))
    else:
        scored.sort(key=lambda item: (-round(item[1], 12), doc_id_sort_key(item[0])))

    return scored


def _extract_snippet(body: str, raw_query_words: List[str], max_len: int = 240) -> str:
    """Extracts a compact excerpt centered around the first matching query term."""
    clean_body = " ".join((body or "").split())
    if len(clean_body) <= max_len:
        return clean_body

    lower_body = clean_body.lower()
    hit_pos = -1
    for word in raw_query_words:
        if len(word) < 2:
            continue
        pos = lower_body.find(word.lower())
        if pos != -1 and (hit_pos == -1 or pos < hit_pos):
            hit_pos = pos

    if hit_pos == -1 or hit_pos < 60:
        return clean_body[:max_len].rstrip() + "..."

    start = max(0, hit_pos - 60)
    end = min(len(clean_body), start + max_len)
    prefix = "..." if start > 0 else ""
    suffix = "..." if end < len(clean_body) else ""
    return prefix + clean_body[start:end].strip() + suffix


def execute_search(
    query_raw: str,
    index: MultiModelIndex,
    pipeline: DynamicNLPPipeline,
    docs_by_id: Dict[str, Any],
    model: str = "tfidf",
    matching: str = "cosine",
    top_k: int = 10,
    max_query_terms: int = 15,
    overflow_behavior: str = "truncate",
    classes_map: Optional[Dict[str, List[str]]] = None,
    relevant_set: Optional[Set[str]] = None,
    return_all: bool = False,
) -> Dict[str, Any]:
    """Runs end-to-end search from raw query text using inverted lists."""
    t0 = time.perf_counter()

    effective_model = "bow" if matching in ("boolean_and", "boolean_or") else model
    query_tokens, truncated = preprocess_and_validate_query(
        query_raw,
        pipeline,
        max_query_terms=max_query_terms,
        overflow_behavior=overflow_behavior,
    )
    query_weights, oov_terms = build_query_vector(query_tokens, index, effective_model)
    ranked = score_from_inverted_lists(query_weights, index, effective_model, matching)

    total_hits = len(ranked)
    sliced = ranked if return_all else ranked[:top_k]

    raw_words = [w.strip(".,!?;:\"'()[]{}") for w in (query_raw or "").split() if w.strip()]
    results: List[Dict[str, Any]] = []
    relevant_in_topk = 0

    for rank_idx, (doc_id, score, matched) in enumerate(sliced, start=1):
        doc = docs_by_id.get(str(doc_id))
        title = doc.title if doc else f"Document #{doc_id}"
        body = doc.body if doc else ""
        topics = (
            list(doc.topics)
            if doc and doc.topics
            else list((classes_map or {}).get(str(doc_id), []))
        )
        is_rel = str(doc_id) in relevant_set if relevant_set is not None else None
        if is_rel:
            relevant_in_topk += 1

        results.append({
            "rank": rank_idx,
            "newid": str(doc_id),
            "title": title,
            "score": round(score, 4),
            "score_exact": score,
            "snippet": _extract_snippet(body, raw_words + matched),
            "topics": topics,
            "matched_terms": matched,
            "relevant": is_rel,
        })

    elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
    p_at_k = (
        round(relevant_in_topk / len(sliced), 4)
        if (relevant_set is not None and len(sliced) > 0)
        else (0.0 if relevant_set is not None else None)
    )

    return {
        "query_raw": query_raw,
        "query_terms": [t for t in query_tokens if t in query_weights],
        "all_preprocessed_terms": query_tokens,
        "oov_terms": oov_terms,
        "truncated": truncated,
        "params": {
            "model": effective_model,
            "matching": matching,
            "K": top_k,
        },
        "total_hits": total_hits,
        "response_time_ms": elapsed_ms,
        "p_at_k": p_at_k,
        "results": results,
    }
