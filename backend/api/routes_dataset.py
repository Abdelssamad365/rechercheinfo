"""Dataset ingestion and document inspection endpoints (`/api/dataset`)."""

from typing import Optional
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from pydantic import BaseModel
from api.deps import require_admin
from core.indexer import paginate
from core.parser import parse_document_file
from state import state


router = APIRouter(prefix="/api/dataset", tags=["Dataset"])


class SubsetReq(BaseModel):
    limit: Optional[int] = None


@router.get("/sample")
def load_sample_dataset(
    limit: Optional[int] = Query(default=None, ge=1, description="Optional max number of documents to load"),
    _admin: str = Depends(require_admin),
):
    """Reloads the built-in 20-document Reuters-21578 SGML collection (optionally limited)."""
    try:
        docs = state.load_sample_dataset(limit=limit)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    return {
        "status": "success",
        "dataset_name": state.current_dataset_name,
        "count": len(docs),
        "total_available": len(state.full_documents),
        "documents": [d.to_dict() for d in docs[:10]],
        "message": f"Successfully loaded {len(docs)} Reuters documents.",
    }


@router.get("/part2")
def load_part2_dataset(
    limit: Optional[int] = Query(default=None, ge=1, description="Optional max number of documents to load"),
    _admin: str = Depends(require_admin),
):
    """Loads the 1,050-document Part 2 Reuters-21578 benchmark collection (optionally limited)."""
    try:
        docs = state.load_part2_dataset(limit=limit)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    return {
        "status": "success",
        "dataset_name": state.current_dataset_name,
        "count": len(docs),
        "total_available": len(state.full_documents),
        "documents": [d.to_dict() for d in docs[:10]],
        "message": f"Successfully loaded {len(docs)} of {len(state.full_documents)} Part 2 Reuters documents.",
    }


@router.post("/upload")
async def upload_dataset(
    file: UploadFile = File(...),
    limit: Optional[int] = Query(default=None, ge=1, description="Optional max number of documents to ingest"),
    _admin: str = Depends(require_admin),
):
    """Ingests an uploaded `.sgm`, `.xml`, or plain-text dataset file (optionally limited)."""
    filename = file.filename or "uploaded_dataset.txt"
    try:
        raw_bytes = await file.read()
        content = raw_bytes.decode("utf-8", errors="ignore")
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to read file: {exc}") from exc

    all_docs = parse_document_file(content, filename)
    if not all_docs:
        raise HTTPException(status_code=400, detail="No documents could be extracted from this file.")

    if limit is not None and limit < len(all_docs):
        docs = all_docs[:limit]
        display_name = f"{filename} ({len(docs)} of {len(all_docs)} Docs)"
    else:
        docs = all_docs
        display_name = filename

    state.set_documents(docs, display_name, full_docs=all_docs, base_name=filename)
    return {
        "status": "success",
        "dataset_name": display_name,
        "count": len(docs),
        "total_available": len(all_docs),
        "documents": [d.to_dict() for d in docs[:10]],
        "message": f"Successfully ingested {len(docs)} of {len(all_docs)} documents from {filename}.",
    }


@router.post("/subset")
def subset_active_dataset(
    req: SubsetReq,
    _admin: str = Depends(require_admin),
):
    """Slices the currently loaded collection to `limit` documents (or restores all)."""
    if req.limit is not None and req.limit < 1:
        raise HTTPException(status_code=400, detail="Document limit must be at least 1.")
    try:
        docs = state.apply_document_limit(req.limit)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return {
        "status": "success",
        "dataset_name": state.current_dataset_name,
        "count": len(docs),
        "total_available": len(state.full_documents),
        "documents": [d.to_dict() for d in docs[:10]],
        "message": f"Active corpus updated to {len(docs)} of {len(state.full_documents)} documents.",
    }


@router.get("/documents")
def get_documents(page: int = 1, page_size: int = 10, _admin: str = Depends(require_admin)):
    """Returns a paginated slice of currently loaded documents."""
    page_items = paginate(state.documents, page, page_size)
    return {
        "dataset_name": state.current_dataset_name,
        "total": len(state.documents),
        "total_available": len(state.full_documents) or len(state.documents),
        "page": page,
        "page_size": page_size,
        "items": [doc.to_dict() for doc in page_items],
    }


@router.get("/documents/{doc_id}")
def get_document_detail(doc_id: str):
    """Returns the full text and metadata of a single document by ID."""
    doc = state.get_document_by_id(doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail=f"Document '{doc_id}' not found.")

    return {
        "doc_id": doc.doc_id,
        "title": doc.title,
        "body": doc.body,
        "topics": doc.topics,
        "full_text": doc.full_text,
    }
