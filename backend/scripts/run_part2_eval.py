"""Builds `reuters_part2_index` from the 1,050-doc corpus, runs full evaluation,
and cross-verifies our from-scratch metrics against `pytrec_eval`.
"""

import os
import sys
import time

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from core.evaluator import load_qrels, run_full_evaluation
from core.indexer import MultiModelIndex
from core.memory_monitor import compute_index_metrics
from core.parser import parse_document_file
from core.pipeline import DynamicNLPPipeline
from core.search_engine import DEFAULT_SEARCH_CONFIG, save_search_config
from core.storage import export_classes_json, save_index_to_disk


def main() -> None:
    sgm_path = os.path.join(BACKEND_DIR, "data", "samples", "reuters_part2_1000.sgm")
    with open(sgm_path, "r", encoding="utf-8") as f:
        docs = parse_document_file(f.read(), "reuters_part2_1000.sgm")

    pipeline = DynamicNLPPipeline(
        ["tag_cleaning", "normalisation", "stopwords_removal", "stemming"]
    )

    t0 = time.perf_counter()
    corpus = {d.doc_id: pipeline.process(d.full_text) for d in docs}
    index = MultiModelIndex(idf_mode="log2", round_digits=None)
    index.build(corpus)
    elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)

    metrics = compute_index_metrics(index)
    saved = save_index_to_disk(index, pipeline.step_order, name="reuters_part2_index", save_pickle=True)
    export_classes_json(docs)
    save_search_config(DEFAULT_SEARCH_CONFIG)

    print(
        f"Indexed {index.num_documents} docs |V|={index.vocabulary_size} in {elapsed_ms} ms "
        f"(Matrices: {metrics['total_matrices_formatted']} vs Inv: {metrics['total_inverted_formatted']}, "
        f"Savings: {metrics['global_savings_percent']}%)"
    )
    print(f"Saved checkpoint: {saved['json_file']} ({saved['json_size_bytes']} B) + {saved['pickle_file']}")

    t1 = time.perf_counter()
    summary = run_full_evaluation(index, pipeline)
    eval_ms = round((time.perf_counter() - t1) * 1000, 2)
    print(f"Completed full evaluation ({len(summary['ranked_configs'])} ranked + {len(summary['boolean_configs'])} boolean configs) in {eval_ms} ms")

    print("\n=== MACRO SUMMARY (Q-desc vs Q-nom) ===")
    for cfg in summary["ranked_configs"]:
        m = cfg["macro"]
        print(
            f"{cfg['query_form']:6s} | {cfg['model']:5s} | {cfg['matching']:9s} | "
            f"MAP={m['map']:.4f}  P@10={m['p_at_10']:.4f}  R-prec={m['r_precision']:.4f}  "
            f"MRR={m['mrr']:.4f}  nDCG@10={m['ndcg_at_10']:.4f}"
        )

    print("\n=== BOOLEAN SUMMARY ===")
    for cfg in summary["boolean_configs"]:
        m = cfg["macro"]
        print(
            f"{cfg['query_form']:6s} | {cfg['matching']:11s} | "
            f"P={m['precision']:.4f}  R={m['recall']:.4f}  F1={m['f1']:.4f}"
        )

    # Cross-verify q_desc_tfidf_cosine with pytrec_eval
    try:
        import pytrec_eval
        qrels_raw = load_qrels()
        qrels_trec = {qid: {doc_id: 1 for doc_id in doc_ids} for qid, doc_ids in qrels_raw.items()}
        run_path = os.path.join(BACKEND_DIR, "data", "eval", "runs", "q_desc_tfidf_cosine.trec")
        run_trec = {}
        with open(run_path, "r", encoding="utf-8") as f:
            for line in f:
                qid, _q0, doc_id, _rank, score, _tag = line.strip().split()
                run_trec.setdefault(qid, {})[doc_id] = float(score)

        evaluator = pytrec_eval.RelevanceEvaluator(
            qrels_trec, {"map", "P_10", "Rprec", "recip_rank", "ndcg_cut_10"}
        )
        res = evaluator.evaluate(run_trec)
        n = len(res)
        py_map = sum(v["map"] for v in res.values()) / n
        py_p10 = sum(v["P_10"] for v in res.values()) / n
        py_rprec = sum(v["Rprec"] for v in res.values()) / n
        py_mrr = sum(v["recip_rank"] for v in res.values()) / n
        py_ndcg10 = sum(v["ndcg_cut_10"] for v in res.values()) / n

        ours = next(c for c in summary["ranked_configs"] if c["id"] == "q_desc_tfidf_cosine")["macro"]
        print("\n=== PYTREC_EVAL CROSS-VERIFICATION (q_desc_tfidf_cosine) ===")
        print(f"Ours       : MAP={ours['map']:.4f}  P@10={ours['p_at_10']:.4f}  R-prec={ours['r_precision']:.4f}  MRR={ours['mrr']:.4f}  nDCG@10={ours['ndcg_at_10']:.4f}")
        print(f"pytrec_eval: MAP={py_map:.4f}  P@10={py_p10:.4f}  R-prec={py_rprec:.4f}  MRR={py_mrr:.4f}  nDCG@10={py_ndcg10:.4f}")
    except ImportError:
        print("\npytrec_eval not installed; skipped external verification.")


if __name__ == "__main__":
    main()
