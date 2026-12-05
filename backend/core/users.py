"""User Authentication, Search History, and Profile Persistence (Phase 2).

Implements:
  - Salted PBKDF2-HMAC-SHA256 password hashing (zero plaintext passwords)
  - Token-based session management (persisted to JSON)
  - Per-user search history, relevance feedback, saved searches, downloads,
    and computed user profile (`term_weights`, `relevant_docs`, `class_interest`)
"""

import csv
import hashlib
import hmac
import io
import json
import os
import secrets
import time
import uuid
from typing import Any, Dict, List, Optional, Set, Tuple

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BACKEND_DIR, "data")
USERS_FILE = os.path.join(DATA_DIR, "users.json")
SESSIONS_FILE = os.path.join(DATA_DIR, "sessions.json")
PROFILES_DIR = os.path.join(DATA_DIR, "profiles")


def _sanitize_username(username: str) -> str:
    clean = "".join(ch for ch in (username or "").strip() if ch.isalnum() or ch in ("_", "-"))
    return clean.lower()


def _hash_password(password: str, salt_hex: Optional[str] = None) -> str:
    salt = bytes.fromhex(salt_hex) if salt_hex else os.urandom(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 120_000)
    return f"{salt.hex()}${digest.hex()}"


def _verify_password(password: str, stored_hash: str) -> bool:
    try:
        salt_hex, digest_hex = stored_hash.split("$", 1)
    except ValueError:
        return False
    candidate = _hash_password(password, salt_hex=salt_hex)
    return hmac.compare_digest(candidate, f"{salt_hex}${digest_hex}")


def _read_json(path: str, default: Any) -> Any:
    if not os.path.isfile(path):
        return default
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def _write_json(path: str, payload: Any) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)


def register_user(username: str, password: str) -> Dict[str, Any]:
    """Creates a new user account with salted PBKDF2 password hash and session token."""
    clean_user = _sanitize_username(username)
    if len(clean_user) < 3:
        raise ValueError("Username must contain at least 3 alphanumeric characters.")
    if not password or len(password) < 4:
        raise ValueError("Password must be at least 4 characters long.")

    users = _read_json(USERS_FILE, {})
    if clean_user in users:
        raise ValueError(f"Username '{clean_user}' already exists.")

    users[clean_user] = {
        "username": clean_user,
        "password_hash": _hash_password(password),
        "created_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
    }
    _write_json(USERS_FILE, users)
    load_user_profile_doc(clean_user)

    token = _create_session(clean_user)
    return {"username": clean_user, "token": token}


def login_user(username: str, password: str) -> Dict[str, Any]:
    """Authenticates an existing user and returns a fresh session token."""
    clean_user = _sanitize_username(username)
    users = _read_json(USERS_FILE, {})
    record = users.get(clean_user)
    if not record or not _verify_password(password or "", record.get("password_hash", "")):
        raise ValueError("Invalid username or password.")

    token = _create_session(clean_user)
    return {"username": clean_user, "token": token}


def _create_session(username: str) -> str:
    sessions = _read_json(SESSIONS_FILE, {})
    token = secrets.token_urlsafe(24)
    sessions[token] = {
        "username": username,
        "created_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
    }
    _write_json(SESSIONS_FILE, sessions)
    return token


def logout_token(token: Optional[str]) -> bool:
    """Revokes a session token."""
    if not token:
        return False
    sessions = _read_json(SESSIONS_FILE, {})
    if token in sessions:
        del sessions[token]
        _write_json(SESSIONS_FILE, sessions)
        return True
    return False


def get_username_from_token(token: Optional[str]) -> Optional[str]:
    """Resolves a Bearer token to its authenticated username, or None."""
    if not token:
        return None
    sessions = _read_json(SESSIONS_FILE, {})
    entry = sessions.get(token)
    if isinstance(entry, dict):
        return entry.get("username")
    return None


def _profile_path(username: str) -> str:
    return os.path.join(PROFILES_DIR, f"{_sanitize_username(username)}.json")


def _recompute_profile(doc: Dict[str, Any], classes_map: Optional[Dict[str, List[str]]] = None) -> Dict[str, Any]:
    """Rebuilds `profile` (`term_weights`, `relevant_docs`, `class_interest`) from `history`."""
    term_weights: Dict[str, float] = {}
    relevant_docs: List[str] = []
    seen_rel: Set[str] = set()
    class_counts: Dict[str, int] = {}

    for entry in doc.get("history", []):
        q_terms = entry.get("query_terms") or []
        results = entry.get("results") or []
        has_rel = any(r.get("relevant") is True for r in results)
        weight_boost = 2.0 if has_rel else 1.0

        for t in q_terms:
            term_weights[t] = round(term_weights.get(t, 0.0) + weight_boost, 2)

        for r in results:
            if r.get("relevant") is True:
                nid = str(r.get("newid"))
                if nid not in seen_rel:
                    seen_rel.add(nid)
                    relevant_docs.append(nid)
                topics = r.get("topics") or (classes_map or {}).get(nid, [])
                for topic in topics:
                    class_counts[topic] = class_counts.get(topic, 0) + 1

    total_cls = sum(class_counts.values())
    class_interest = (
        {
            k: round(v / total_cls, 4)
            for k, v in sorted(class_counts.items(), key=lambda x: (-x[1], x[0]))
        }
        if total_cls > 0
        else {}
    )

    doc["profile"] = {
        "term_weights": dict(sorted(term_weights.items(), key=lambda x: (-x[1], x[0]))),
        "relevant_docs": relevant_docs,
        "class_interest": class_interest,
    }
    return doc


def load_user_profile_doc(username: str) -> Dict[str, Any]:
    """Loads or initializes a user's persistent history & profile JSON."""
    clean_user = _sanitize_username(username)
    path = _profile_path(clean_user)
    default_doc = {
        "user": clean_user,
        "history": [],
        "profile": {
            "term_weights": {},
            "relevant_docs": [],
            "class_interest": {},
        },
    }
    data = _read_json(path, None)
    if not isinstance(data, dict):
        _write_json(path, default_doc)
        return default_doc
    data.setdefault("user", clean_user)
    data.setdefault("history", [])
    data.setdefault("profile", default_doc["profile"])
    return data


def append_search_history(
    username: str,
    search_response: Dict[str, Any],
    classes_map: Optional[Dict[str, List[str]]] = None,
) -> Dict[str, Any]:
    """Appends a search execution to the user's history and refreshes their profile."""
    doc = load_user_profile_doc(username)
    entry_id = str(uuid.uuid4())[:8]

    stored_results = [
        {
            "rank": r["rank"],
            "newid": r["newid"],
            "title": r.get("title", ""),
            "score": r["score"],
            "snippet": r.get("snippet", ""),
            "topics": r.get("topics", []),
            "matched_terms": r.get("matched_terms", []),
            "relevant": bool(r["relevant"]) if r.get("relevant") is not None else False,
        }
        for r in search_response.get("results", [])
    ]

    history_entry = {
        "id": entry_id,
        "date": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "query_raw": search_response.get("query_raw", ""),
        "query_terms": search_response.get("query_terms", []),
        "params": search_response.get("params", {}),
        "total_hits": search_response.get("total_hits", 0),
        "response_time_ms": search_response.get("response_time_ms", 0.0),
        "p_at_k": search_response.get("p_at_k"),
        "results": stored_results,
        "saved": False,
        "downloads": [],
    }
    doc["history"].insert(0, history_entry)
    _recompute_profile(doc, classes_map=classes_map)
    _write_json(_profile_path(username), doc)
    return history_entry


def update_result_relevance(
    username: str,
    history_id: str,
    newid: str,
    relevant: bool,
    classes_map: Optional[Dict[str, List[str]]] = None,
) -> Dict[str, Any]:
    """Marks or unmarks a result document as relevant inside a history entry."""
    doc = load_user_profile_doc(username)
    target_entry = None
    for entry in doc["history"]:
        if entry.get("id") == history_id:
            target_entry = entry
            for r in entry.get("results", []):
                if str(r.get("newid")) == str(newid):
                    r["relevant"] = bool(relevant)
            break

    if target_entry is None:
        raise ValueError(f"History entry '{history_id}' not found.")

    _recompute_profile(doc, classes_map=classes_map)
    _write_json(_profile_path(username), doc)
    return {"entry": target_entry, "profile": doc["profile"]}


def set_search_saved(username: str, history_id: str, saved: bool = True) -> Dict[str, Any]:
    """Marks a search history entry as saved (or removes saved flag)."""
    doc = load_user_profile_doc(username)
    for entry in doc["history"]:
        if entry.get("id") == history_id:
            entry["saved"] = bool(saved)
            _write_json(_profile_path(username), doc)
            return entry
    raise ValueError(f"History entry '{history_id}' not found.")


def delete_saved_search(username: str, history_id: str) -> bool:
    """Removes a saved search from `Mes recherches` (unsets `saved` flag)."""
    doc = load_user_profile_doc(username)
    for entry in doc["history"]:
        if entry.get("id") == history_id:
            entry["saved"] = False
            _write_json(_profile_path(username), doc)
            return True
    return False


def record_download_event(
    username: str,
    history_id: Optional[str],
    fmt: str,
    filename: str,
    query_raw: str = "",
) -> None:
    """Logs a CSV/JSON export download event inside the user's history."""
    doc = load_user_profile_doc(username)
    dl_record = {
        "date": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "format": fmt,
        "file": filename,
        "query": query_raw,
    }
    matched = False
    if history_id:
        for entry in doc["history"]:
            if entry.get("id") == history_id:
                entry.setdefault("downloads", []).append(dl_record)
                matched = True
                break
    if not matched and doc["history"]:
        doc["history"][0].setdefault("downloads", []).append(dl_record)
    _write_json(_profile_path(username), doc)


def serialize_results_csv(results: List[Dict[str, Any]], query_raw: str = "") -> str:
    """Formats search results into a CSV string."""
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["query", "rank", "newid", "title", "score", "relevant", "topics"])
    for r in results:
        writer.writerow([
            query_raw,
            r.get("rank", ""),
            r.get("newid", ""),
            r.get("title", ""),
            r.get("score", ""),
            r.get("relevant", False),
            ";".join(r.get("topics", [])),
        ])
    return buf.getvalue()
