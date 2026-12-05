"""From-scratch Information Retrieval Evaluation Engine (Phase 2).

Implements all classical IR evaluation metrics manually:
  - Precision, Recall, F1 at K (K=10, K=20) & set-based Boolean metrics
  - Precision / Recall at each retrieved relevant document
  - 11-point interpolated Precision-Recall curves
  - Average Precision (AP) & Mean Average Precision (MAP)
  - P@5, P@10, P@20, and P@k (k=1..50)
  - R-Precision & Mean R-Precision
  - Reciprocal Rank (RR) & Mean Reciprocal Rank (MRR)
  - nDCG@10 (binary relevance gain)
  - TREC run file export & qrels parser
"""

import json
import math
import os
from typing import Any, Dict, List, Optional, Set, Tuple

from .indexer import MultiModelIndex
from .pipeline import DynamicNLPPipeline
from .search_engine import build_query_vector, score_from_inverted_lists

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EVAL_DIR = os.path.join(BACKEND_DIR, "data", "eval")
RUNS_DIR = os.path.join(EVAL_DIR, "runs")
SUMMARY_PATH = os.path.join(EVAL_DIR, "eval_summary.json")
QRELS_PATH = os.path.join(EVAL_DIR, "qrels.txt")
QUERIES_PATH = os.path.join(EVAL_DIR, "queries.json")

RECALL_LEVELS: List[float] = [round(i * 0.1, 1) for i in range(11)]


def load_qrels(filepath: str = QRELS_PATH) -> Dict[str, Set[str]]:
    """Parses TREC-formatted `qrels.txt` into `{qid: set(relevant_doc_ids)}`."""
    qrels: Dict[str, Set[str]] = {}
    if not os.path.isfile(filepath):
        return qrels
    with open(filepath, "r", encoding="utf-8") as f:
        for line in f:
            parts = line.strip().split()
            if len(parts) < 4:
                continue
            qid, _iter, doc_id, rel = parts[0], parts[1], parts[2], parts[3]
            try:
                if int(rel) > 0:
                    qrels.setdefault(qid, set()).add(str(doc_id))
            except ValueError:
                continue
    return qrels


def load_queries(filepath: str = QUERIES_PATH) -> Dict[str, Any]:
    """Loads frozen `Q-nom` and `Q-desc` test queries from `queries.json`."""
    if not os.path.isfile(filepath):
        return {"target_classes": [], "queries": []}
    with open(filepath, "r", encoding="utf-8") as f:
        return json.load(f)


def f1_score(precision: float, recall: float) -> float:
    if (precision + recall) <= 0.0:
        return 0.0
    return (2.0 * precision * recall) / (precision + recall)


def evaluate_ranked_query(
    retrieved_ids: List[str],
    relevant_set: Set[str],
    max_pk: int = 50,
) -> Dict[str, Any]:
    """Computes all ranked IR metrics for a single query from scratch."""
    num_rel = len(relevant_set)
    if num_rel == 0:
        return {
            "num_relevant": 0,
            "num_retrieved": len(retrieved_ids),
            "num_relevant_retrieved": 0,
            "p_at_5": 0.0,
            "p_at_10": 0.0,
            "p_at_20": 0.0,
            "r_at_10": 0.0,
            "r_at_20": 0.0,
            "f1_at_10": 0.0,
            "f1_at_20": 0.0,
            "ap": 0.0,
            "r_precision": 0.0,
            "rr": 0.0,
            "ndcg_at_10": 0.0,
            "interpolated_11pt": [0.0] * 11,
            "p_at_k_curve": [0.0] * max_pk,
            "pr_points": [],
        }

    rel_flags = [1 if str(doc_id) in relevant_set else 0 for doc_id in retrieved_ids]

    # Cumulative relevant counts & PR points at each relevant document
    cum_rel = 0
    pr_points: List[Dict[str, float]] = []
    prec_sum_for_ap = 0.0
    first_rel_rank: Optional[int] = None

    for idx, is_rel in enumerate(rel_flags, start=1):
        if is_rel:
            cum_rel += 1
            prec_i = cum_rel / idx
            rec_i = cum_rel / num_rel
            prec_sum_for_ap += prec_i
            if first_rel_rank is None:
                first_rel_rank = idx
            pr_points.append({
                "rank": idx,
                "recall": round(rec_i, 4),
                "precision": round(prec_i, 4),
                "_raw_recall": rec_i,
                "_raw_precision": prec_i,
            })

    ap = prec_sum_for_ap / num_rel
    rr = (1.0 / first_rel_rank) if first_rel_rank is not None else 0.0

    # P@k for k = 1..max_pk
    p_at_k_curve: List[float] = []
    running_rel = 0
    for k in range(1, max_pk + 1):
        if k <= len(rel_flags):
            running_rel += rel_flags[k - 1]
        p_at_k_curve.append(running_rel / k)

    p5 = p_at_k_curve[4] if max_pk >= 5 else 0.0
    p10 = p_at_k_curve[9] if max_pk >= 10 else 0.0
    p20 = p_at_k_curve[19] if max_pk >= 20 else 0.0

    rel_at_10 = sum(rel_flags[:10])
    rel_at_20 = sum(rel_flags[:20])
    r10 = rel_at_10 / num_rel
    r20 = rel_at_20 / num_rel

    # R-precision (top |R| documents)
    rel_in_r = sum(rel_flags[:num_rel])
    r_precision = rel_in_r / num_rel

    # nDCG@10 (binary relevance gain)
    dcg10 = 0.0
    for idx, is_rel in enumerate(rel_flags[:10], start=1):
        if is_rel:
            dcg10 += 1.0 / math.log2(idx + 1)
    ideal_len = min(10, num_rel)
    idcg10 = sum(1.0 / math.log2(idx + 1) for idx in range(1, ideal_len + 1))
    ndcg10 = (dcg10 / idcg10) if idcg10 > 0.0 else 0.0

    # 11-point interpolated precision
    interpolated_11pt: List[float] = []
    for r_level in RECALL_LEVELS:
        matching_precs = [
            pt["_raw_precision"]
            for pt in pr_points
            if pt["_raw_recall"] >= (r_level - 1e-12)
        ]
        interpolated_11pt.append(max(matching_precs) if matching_precs else 0.0)

    clean_pr_points = [
        {"rank": pt["rank"], "recall": pt["recall"], "precision": pt["precision"]}
        for pt in pr_points
    ]

    return {
        "num_relevant": num_rel,
        "num_retrieved": len(retrieved_ids),
        "num_relevant_retrieved": cum_rel,
        "p_at_5": round(p5, 4),
        "p_at_10": round(p10, 4),
        "p_at_20": round(p20, 4),
        "r_at_10": round(r10, 4),
        "r_at_20": round(r20, 4),
        "f1_at_10": round(f1_score(p10, r10), 4),
        "f1_at_20": round(f1_score(p20, r20), 4),
        "ap": round(ap, 4),
        "r_precision": round(r_precision, 4),
        "rr": round(rr, 4),
        "ndcg_at_10": round(ndcg10, 4),
        "interpolated_11pt": [round(v, 4) for v in interpolated_11pt],
        "p_at_k_curve": [round(v, 4) for v in p_at_k_curve],
        "pr_points": clean_pr_points,
        "_raw": {
            "ap": ap,
            "p_at_5": p5,
            "p_at_10": p10,
            "p_at_20": p20,
            "r_at_10": r10,
            "r_at_20": r20,
            "r_precision": r_precision,
            "rr": rr,
            "ndcg_at_10": ndcg10,
            "interpolated_11pt": interpolated_11pt,
            "p_at_k_curve": p_at_k_curve,
        },
    }


def evaluate_boolean_query(retrieved_ids: List[str], relevant_set: Set[str]) -> Dict[str, Any]:
    """Computes unranked set-based Precision, Recall, and F1 for Boolean retrieval."""
    ret_set = set(str(d) for d in retrieved_ids)
    tp = len(ret_set & relevant_set)
    precision = (tp / len(ret_set)) if ret_set else 0.0
    recall = (tp / len(relevant_set)) if relevant_set else 0.0
    return {
        "num_relevant": len(relevant_set),
        "num_retrieved": len(ret_set),
        "num_relevant_retrieved": tp,
        "precision": round(precision, 4),
        "recall": round(recall, 4),
        "f1": round(f1_score(precision, recall), 4),
        "_raw": {"precision": precision, "recall": recall, "f1": f1_score(precision, recall)},
    }


def evaluate_ranked_run(
    run_by_qid: Dict[str, List[str]],
    qrels: Dict[str, Set[str]],
    max_pk: int = 50,
) -> Dict[str, Any]:
    """Macro-averages ranked metrics across all queries in `qrels`."""
    qids = list(qrels.keys())
    per_query: Dict[str, Any] = {}

    for qid in qids:
        res = evaluate_ranked_query(run_by_qid.get(qid, []), qrels[qid], max_pk=max_pk)
        per_query[qid] = res

    n_q = max(len(qids), 1)
    mean_11pt = [
        round(sum(per_query[q]["_raw"]["interpolated_11pt"][i] for q in qids) / n_q, 4)
        for i in range(11)
    ]
    mean_pk = [
        round(sum(per_query[q]["_raw"]["p_at_k_curve"][k] for q in qids) / n_q, 4)
        for k in range(max_pk)
    ]

    macro = {
        "map": round(sum(per_query[q]["_raw"]["ap"] for q in qids) / n_q, 4),
        "p_at_5": round(sum(per_query[q]["_raw"]["p_at_5"] for q in qids) / n_q, 4),
        "p_at_10": round(sum(per_query[q]["_raw"]["p_at_10"] for q in qids) / n_q, 4),
        "p_at_20": round(sum(per_query[q]["_raw"]["p_at_20"] for q in qids) / n_q, 4),
        "r_precision": round(sum(per_query[q]["_raw"]["r_precision"] for q in qids) / n_q, 4),
        "mrr": round(sum(per_query[q]["_raw"]["rr"] for q in qids) / n_q, 4),
        "ndcg_at_10": round(sum(per_query[q]["_raw"]["ndcg_at_10"] for q in qids) / n_q, 4),
        "interpolated_11pt": mean_11pt,
        "p_at_k_curve": mean_pk,
    }

    # Strip internal `_raw` before serialization
    clean_per_query = {
        qid: {k: v for k, v in metrics.items() if k != "_raw"}
        for qid, metrics in per_query.items()
    }

    return {"macro": macro, "per_query": clean_per_query}


def evaluate_boolean_run(
    run_by_qid: Dict[str, List[str]],
    qrels: Dict[str, Set[str]],
) -> Dict[str, Any]:
    """Macro-averages Boolean set metrics across all queries."""
    qids = list(qrels.keys())
    per_query: Dict[str, Any] = {}
    for qid in qids:
        per_query[qid] = evaluate_boolean_query(run_by_qid.get(qid, []), qrels[qid])

    n_q = max(len(qids), 1)
    macro = {
        "precision": round(sum(per_query[q]["_raw"]["precision"] for q in qids) / n_q, 4),
        "recall": round(sum(per_query[q]["_raw"]["recall"] for q in qids) / n_q, 4),
        "f1": round(sum(per_query[q]["_raw"]["f1"] for q in qids) / n_q, 4),
    }
    clean_per_query = {
        qid: {k: v for k, v in metrics.items() if k != "_raw"}
        for qid, metrics in per_query.items()
    }
    return {"macro": macro, "per_query": clean_per_query}


def _write_trec_run_file(
    filepath: str,
    run_tag: str,
    ranked_by_qid: Dict[str, List[Tuple[str, float]]],
    is_distance: bool = False,
) -> None:
    """Writes a standard 6-column TREC run file."""
    os.makedirs(os.path.dirname(filepath), exist_ok=True)
    with open(filepath, "w", encoding="utf-8") as f:
        for qid, docs in ranked_by_qid.items():
            for rank, (doc_id, score) in enumerate(docs, start=1):
                trec_score = (1.0 / (1.0 + score)) if is_distance else score
                f.write(f"{qid} Q0 {doc_id} {rank} {trec_score:.6f} {run_tag}\n")


def run_full_evaluation(
    index: MultiModelIndex,
    pipeline: DynamicNLPPipeline,
    queries_path: str = QUERIES_PATH,
    qrels_path: str = QRELS_PATH,
    save_dir: str = EVAL_DIR,
) -> Dict[str, Any]:
    """Runs the complete Phase 2 evaluation matrix (4 models x matchings x Q-nom/Q-desc)."""
    qrels = load_qrels(qrels_path)
    queries_data = load_queries(queries_path)
    query_items = queries_data.get("queries", [])

    if not qrels or not query_items:
        raise ValueError("Missing qrels.txt or queries.json for evaluation.")

    models = ("bow", "f", "tf", "tfidf")
    ranked_matchings = ("dot", "cosine", "dice", "jaccard", "euclidean")
    boolean_matchings = ("boolean_and", "boolean_or")
    query_forms = ("q_nom", "q_desc")

    runs_dir = os.path.join(save_dir, "runs")
    os.makedirs(runs_dir, exist_ok=True)

    ranked_configs: List[Dict[str, Any]] = []
    boolean_configs: List[Dict[str, Any]] = []

    for form in query_forms:
        # Pre-preprocess queries for this form
        preprocessed: Dict[str, List[str]] = {
            item["qid"]: pipeline.process(item[form])
            for item in query_items
            if item["qid"] in qrels
        }

        for model_key in models:
            # Build query vectors once per (form, model)
            q_vecs: Dict[str, Dict[str, float]] = {}
            for qid, tokens in preprocessed.items():
                vec, _oov = build_query_vector(tokens, index, model_key)
                q_vecs[qid] = vec

            for matching in ranked_matchings:
                run_tag = f"{form}_{model_key}_{matching}"
                ranked_by_qid: Dict[str, List[Tuple[str, float]]] = {}
                ids_by_qid: Dict[str, List[str]] = {}

                for qid, q_vec in q_vecs.items():
                    scored = score_from_inverted_lists(q_vec, index, model_key, matching)
                    ranked_by_qid[qid] = [(doc_id, score) for doc_id, score, _ in scored]
                    ids_by_qid[qid] = [doc_id for doc_id, _, _ in scored]

                trec_path = os.path.join(runs_dir, f"{run_tag}.trec")
                _write_trec_run_file(
                    trec_path,
                    run_tag,
                    ranked_by_qid,
                    is_distance=(matching == "euclidean"),
                )
                ev = evaluate_ranked_run(ids_by_qid, qrels, max_pk=50)
                ranked_configs.append({
                    "id": run_tag,
                    "query_form": form,
                    "model": model_key,
                    "matching": matching,
                    "trec_file": f"runs/{run_tag}.trec",
                    "macro": ev["macro"],
                    "per_query": ev["per_query"],
                })

        # Boolean evaluation on BoW
        for b_match in boolean_matchings:
            run_tag = f"{form}_bow_{b_match}"
            ids_by_qid = {}
            for qid, tokens in preprocessed.items():
                q_vec, _ = build_query_vector(tokens, index, "bow")
                scored = score_from_inverted_lists(q_vec, index, "bow", b_match)
                ids_by_qid[qid] = [doc_id for doc_id, _, _ in scored]
            ev_b = evaluate_boolean_run(ids_by_qid, qrels)
            boolean_configs.append({
                "id": run_tag,
                "query_form": form,
                "model": "bow",
                "matching": b_match,
                "macro": ev_b["macro"],
                "per_query": ev_b["per_query"],
            })

    summary = {
        "num_documents": index.num_documents,
        "vocabulary_size": index.vocabulary_size,
        "idf_mode": getattr(index, "idf_mode", "log10_smooth"),
        "pipeline_steps": pipeline.step_order,
        "recall_levels": RECALL_LEVELS,
        "queries": query_items,
        "qrels_counts": {qid: len(docs) for qid, docs in qrels.items()},
        "ranked_configs": ranked_configs,
        "boolean_configs": boolean_configs,
    }

    os.makedirs(save_dir, exist_ok=True)
    with open(os.path.join(save_dir, "eval_summary.json"), "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)

    return summary


def load_eval_summary(filepath: str = SUMMARY_PATH) -> Optional[Dict[str, Any]]:
    """Loads precomputed evaluation summary from disk if available."""
    if not os.path.isfile(filepath):
        return None
    with open(filepath, "r", encoding="utf-8") as f:
        return json.load(f)
