"""Shared authentication and Admin role authorization dependencies."""

from typing import Optional
from fastapi import Header, HTTPException

from core.users import (
    SESSIONS_FILE,
    USERS_FILE,
    _read_json,
    is_validated_admin,
)


def extract_bearer_token(authorization: Optional[str]) -> Optional[str]:
    """Extracts raw token from an Authorization header."""
    if not authorization:
        return None
    parts = authorization.strip().split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1].strip()
    return authorization.strip()


def require_admin(authorization: Optional[str] = Header(default=None)) -> str:
    """FastAPI dependency enforcing an active, database-validated admin session."""
    token = extract_bearer_token(authorization)
    if not token:
        raise HTTPException(
            status_code=401,
            detail="Admin authentication required. Unauthenticated visitors operate in Guest mode.",
        )

    sessions = _read_json(SESSIONS_FILE, {})
    entry = sessions.get(token) if isinstance(sessions, dict) else None
    if not isinstance(entry, dict) or not entry.get("username"):
        raise HTTPException(status_code=401, detail="Invalid or expired session token.")

    username = entry["username"]
    users = _read_json(USERS_FILE, {})
    record = users.get(username) if isinstance(users, dict) else None
    if not is_validated_admin(record):
        raise HTTPException(
            status_code=403,
            detail="Access denied: account is not validated as admin in the database.",
        )

    return username
