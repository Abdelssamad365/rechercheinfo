"""User authentication, saved searches, downloads, and profile endpoints (`/api/users`)."""

import json
from typing import Optional
from fastapi import APIRouter, Header, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel

from core.users import (
    delete_saved_search,
    get_username_from_token,
    load_user_profile_doc,
    login_user,
    logout_token,
    record_download_event,
    register_user,
    serialize_results_csv,
    set_search_saved,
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


def _require_user(authorization: Optional[str]) -> str:
    if not authorization:
        raise HTTPException(status_code=401, detail="Authentication required.")
    parts = authorization.strip().split(" ", 1)
    token = parts[1].strip() if (len(parts) == 2 and parts[0].lower() == "bearer") else authorization.strip()
    username = get_username_from_token(token)
    if not username:
        raise HTTPException(status_code=401, detail="Invalid or expired session token.")
    return username


@router.post("/register")
def register(req: AuthReq):
    """Creates a new user with salted PBKDF2 password hashing."""
    try:
        auth = register_user(req.username, req.password)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"status": "success", **auth}


@router.post("/login")
def login(req: AuthReq):
    """Authenticates a user and returns a Bearer session token."""
    try:
        auth = login_user(req.username, req.password)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    return {"status": "success", **auth}


@router.post("/logout")
def logout(authorization: Optional[str] = Header(default=None)):
    """Revokes the current session token."""
    if authorization:
        parts = authorization.strip().split(" ", 1)
        token = parts[1].strip() if (len(parts) == 2 and parts[0].lower() == "bearer") else authorization.strip()
        logout_token(token)
    return {"status": "success"}


@router.get("/me")
def get_my_profile(authorization: Optional[str] = Header(default=None)):
    """Returns the authenticated user's persistent history and computed profile."""
    username = _require_user(authorization)
    return load_user_profile_doc(username)


@router.post("/history/{history_id}/relevance")
def mark_relevance(
    history_id: str,
    req: RelevanceReq,
    authorization: Optional[str] = Header(default=None),
):
    """Toggles a document's relevance judgment and recomputes the user's profile."""
    username = _require_user(authorization)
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
    authorization: Optional[str] = Header(default=None),
):
    """Saves a search execution to `Mes recherches`."""
    username = _require_user(authorization)
    try:
        entry = set_search_saved(username, history_id, saved=True)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return {"status": "success", "entry": entry}


@router.delete("/saved/{history_id}")
def remove_saved_search(
    history_id: str,
    authorization: Optional[str] = Header(default=None),
):
    """Deletes a saved search from `Mes recherches`."""
    username = _require_user(authorization)
    if not delete_saved_search(username, history_id):
        raise HTTPException(status_code=404, detail="Saved search not found.")
    return {"status": "success", "deleted": history_id}


@router.get("/history/{history_id}/download")
def download_search_results(
    history_id: str,
    fmt: str = Query("csv", description="Export format: csv or json"),
    authorization: Optional[str] = Header(default=None),
):
    """Exports search results in CSV or JSON and records the download in user history."""
    username = _require_user(authorization)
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
