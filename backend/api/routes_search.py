"""Search Configuration & Query Execution endpoints (`/api/search`)."""

from typing import Optional
from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel

from core.evaluator import load_qrels, load_queries
from core.search_engine import (
    QueryTooLongError,
    VALID_MATCHINGS,
    VALID_MODELS,
    VALID_OVERFLOW,
    execute_search,
    load_search_config,
    save_search_config,
)
from core.storage import list_saved_indexes
from core.users import append_search_history, get_username_from_token
from state import state


router = APIRouter(prefix="/api/search", tags=["Search"])


class SearchConfigReq(BaseModel):
    index_name: str
    model: str
    matching: str
    max_query_terms: int = 15
    overflow_behavior: str = "truncate"
    top_k: int = 10


class SearchQueryReq(BaseModel):
    query: str
    test_qid: Optional[str] = None


def _extract_token(authorization: Optional[str]) -> Optional[str]:
    if not authorization:
        return None
    parts = authorization.strip().split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1].strip()
    return authorization.strip()


@router.get("/config")
def get_search_config():
    """Returns active Admin search configuration, available indexes, and option lists."""
    cfg = load_search_config()
    saved = list_saved_indexes()
    return {
        "config": cfg,
        "available_indexes": saved,
        "options": {
            "models": list(VALID_MODELS),
            "matchings": list(VALID_MATCHINGS),
            "overflow_behaviors": list(VALID_OVERFLOW),
        },
        "classes_count": len(state.classes_map) or len(state.documents),
    }


@router.post("/config")
def update_search_config(req: SearchConfigReq):
    """Saves Admin search settings to `search_config.json` and refreshes search index."""
    saved = save_search_config(req.model_dump())
    try:
        idx, pipe, _docs = state.ensure_search_ready(force_reload_index=True)
        index_status = {
            "loaded": True,
            "num_documents": idx.num_documents,
            "vocabulary_size": idx.vocabulary_size,
            "pipeline_steps": pipe.step_order,
        }
    except FileNotFoundError as exc:
        index_status = {"loaded": False, "error": str(exc)}

    return {
        "status": "success",
        "message": "Search parameters saved.",
        "config": saved,
        "index_status": index_status,
    }


@router.get("/test-queries")
def get_test_queries():
    """Returns the 10 frozen Q-nom and Q-desc benchmark queries."""
    return load_queries()


@router.post("/query")
def run_search_query(
    req: SearchQueryReq,
    authorization: Optional[str] = Header(default=None),
):
    """Runs an inverted-index search using the Admin-configured parameters."""
    cfg = load_search_config()
    try:
        index, pipeline, docs_by_id = state.ensure_search_ready()
    except FileNotFoundError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    relevant_set = None
    if req.test_qid:
        qrels = load_qrels()
        relevant_set = qrels.get(req.test_qid)
        if relevant_set is None and state.classes_map:
            relevant_set = {
                doc_id for doc_id, topics in state.classes_map.items() if req.test_qid in topics
            }

    try:
        result = execute_search(
            query_raw=req.query,
            index=index,
            pipeline=pipeline,
            docs_by_id=docs_by_id,
            model=cfg["model"],
            matching=cfg["matching"],
            top_k=cfg["top_k"],
            max_query_terms=cfg["max_query_terms"],
            overflow_behavior=cfg["overflow_behavior"],
            classes_map=state.classes_map,
            relevant_set=relevant_set,
        )
    except QueryTooLongError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    result["index_name"] = state.search_index_name
    result["pipeline_steps"] = pipeline.step_order
    result["test_qid"] = req.test_qid

    token = _extract_token(authorization)
    username = get_username_from_token(token)
    if username:
        entry = append_search_history(username, result, classes_map=state.classes_map)
        result["history_id"] = entry["id"]
        result["authenticated_user"] = username
    else:
        result["history_id"] = None
        result["authenticated_user"] = None

    return result
