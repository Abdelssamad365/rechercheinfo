"""Admin-only authentication, saved searches, downloads, and profile endpoints (`/api/users`)."""

import json
from typing import Optional
from fastapi import APIRouter, Depends, Header, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel

from api.deps import extract_bearer_token, require_admin
from core.users import (
    load_user_profile_doc,
    login_user,
    logout_token,
    record_download_event,
    serialize_results_csv,
    set_search_saved,
    delete_saved_search,
    update_result_relevance,
)
from state import state


router = APIRouter(prefix="/api/users", tags=["Users"])


class AuthReq(BaseModel):
    username: str
    password: str


class RelevanceReq(BaseModel):
    newid: str
    relevant: bool


@router.post("/register")
def register(_req: AuthReq):
    """Public account creation is disabled; only DB-validated admins may authenticate."""
    raise HTTPException(
        status_code=403,
        detail=(
            "Account creation is disabled. Only database-validated admin accounts can sign in; "
            "all other visitors enter as Guest."
        ),
    )


@router.post("/login")
def login(req: AuthReq):
    """Authenticates a DB-validated admin user and returns a Bearer session token."""
    try:
        auth = login_user(req.username, req.password)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    return {"status": "success", **auth}


@router.post("/logout")
def logout(authorization: Optional[str] = Header(default=None)):
    """Revokes the current session token."""
    token = extract_bearer_token(authorization)
    if token:
        logout_token(token)
    return {"status": "success"}


@router.get("/me")
def get_my_profile(username: str = Depends(require_admin)):
    """Returns the authenticated admin user's persistent history and computed profile."""
    doc = load_user_profile_doc(username)
    return {**doc, "role": "admin", "validated": True}


@router.post("/history/{history_id}/relevance")
def mark_relevance(
    history_id: str,
    req: RelevanceReq,
    username: str = Depends(require_admin),
):
    """Toggles a document's relevance judgment and recomputes the admin's profile."""
    try:
        updated = update_result_relevance(
            username,
            history_id,
            req.newid,
            req.relevant,
            classes_map=state.classes_map,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return {"status": "success", **updated}


@router.post("/history/{history_id}/save")
def save_search(
    history_id: str,
    username: str = Depends(require_admin),
):
    """Saves a search execution to `Mes recherches`."""
    try:
        entry = set_search_saved(username, history_id, saved=True)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return {"status": "success", "entry": entry}


@router.delete("/saved/{history_id}")
def remove_saved_search(
    history_id: str,
    username: str = Depends(require_admin),
):
    """Deletes a saved search from `Mes recherches`."""
    if not delete_saved_search(username, history_id):
        raise HTTPException(status_code=404, detail="Saved search not found.")
    return {"status": "success", "deleted": history_id}


@router.get("/history/{history_id}/download")
def download_search_results(
    history_id: str,
    fmt: str = Query("csv", description="Export format: csv or json"),
    username: str = Depends(require_admin),
):
    """Exports search results in CSV or JSON and records the download in history."""
    doc = load_user_profile_doc(username)
    entry = next((e for e in doc["history"] if e.get("id") == history_id), None)
    if not entry:
        raise HTTPException(status_code=404, detail="Search history entry not found.")

    clean_fmt = "json" if fmt.lower() == "json" else "csv"
    filename = f"search_{history_id}.{clean_fmt}"
    record_download_event(
        username,
        history_id,
        clean_fmt,
        filename,
        query_raw=entry.get("query_raw", ""),
    )

    if clean_fmt == "json":
        payload = json.dumps(entry, indent=2)
        return Response(
            content=payload,
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    csv_text = serialize_results_csv(entry.get("results", []), query_raw=entry.get("query_raw", ""))
    return Response(
        content=csv_text,
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
