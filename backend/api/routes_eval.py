"""Model Evaluation & Comparison Dashboard endpoints (`/api/eval`)."""

import csv
import io
import json
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response

from api.deps import require_admin
from core.evaluator import load_eval_summary, run_full_evaluation
from state import state


router = APIRouter(
    prefix="/api/eval",
    tags=["Evaluation"],
    dependencies=[Depends(require_admin)],
)


@router.get("/summary")
def get_eval_summary():
    """Returns cached evaluation results (`eval_summary.json`) if generated."""
    summary = load_eval_summary()
    if not summary:
        return {"has_summary": False}
    return {"has_summary": True, **summary}


@router.post("/run")
def trigger_evaluation():
    """Runs the full 4-model x matching x (Q-nom, Q-desc) evaluation protocol."""
    try:
        index, pipeline, _docs = state.ensure_search_ready()
        summary = run_full_evaluation(index, pipeline)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Evaluation failed: {exc}") from exc
    return {"has_summary": True, **summary}


@router.get("/export/csv")
def export_eval_csv():
    """Exports the macro evaluation comparison table as CSV."""
    summary = load_eval_summary()
    if not summary:
        raise HTTPException(status_code=404, detail="No evaluation results available.")

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["query_form", "model", "matching", "MAP", "P@5", "P@10", "P@20", "R-Precision", "MRR", "nDCG@10"])
    for cfg in summary.get("ranked_configs", []):
        m = cfg["macro"]
        writer.writerow([
            cfg["query_form"],
            cfg["model"],
            cfg["matching"],
            m["map"],
            m["p_at_5"],
            m["p_at_10"],
            m["p_at_20"],
            m["r_precision"],
            m["mrr"],
            m["ndcg_at_10"],
        ])
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="evaluation_summary.csv"'},
    )


@router.get("/export/json")
def export_eval_json():
    """Exports the complete evaluation summary as JSON."""
    summary = load_eval_summary()
    if not summary:
        raise HTTPException(status_code=404, detail="No evaluation results available.")
    return Response(
        content=json.dumps(summary, indent=2),
        media_type="application/json",
        headers={"Content-Disposition": 'attachment; filename="evaluation_summary.json"'},
    )
