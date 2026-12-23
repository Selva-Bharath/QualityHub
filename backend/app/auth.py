"""Login session for Quality Hub.

Users arrive from Ninja Inkflow:  /?uid=33&user=2150&email=...&name=...&role=Admin[&ts=...&sig=...]
-> /api/auth/sso verifies the request and returns OUR signed token.
-> every API call then sends:  Authorization: Bearer <token>

The token carries the user's profile (uid, name, role...), so the user works even
before cms_db is connected. When cms_db IS connected and has the uid, cms_db wins.
"""
from flask import current_app, request
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer

from . import cms_repository as cms
from . import db
from .errors import ApiError
from .permissions import ROLE_LABEL, role_of


def _serializer():
    return URLSafeTimedSerializer(current_app.config["SECRET_KEY"], salt="qh-auth")


def _format_user(p: dict) -> dict:
    role = p.get("qhRole") or role_of(p.get("role"))
    return {"id": p["id"], "name": p["name"], "designation": p.get("role") or "",
            "team": p.get("team"), "email": p.get("email"), "empCode": p.get("empCode"),
            "role": role, "roleLabel": ROLE_LABEL[role]}


def create_token(profile: dict) -> str:
    """profile: {id, name, role, team?, email?, empCode?}"""
    keep = ("id", "name", "role", "qhRole", "team", "email", "empCode")
    return _serializer().dumps({k: profile.get(k) for k in keep})


def _profile_from_token(token: str):
    try:
        return _serializer().loads(token, max_age=current_app.config["TOKEN_HOURS"] * 3600)
    except SignatureExpired:
        raise ApiError("Session expired, please sign in again from Ninja Inkflow", 401)
    except BadSignature:
        raise ApiError("Invalid session", 401)


def current_user():
    header = request.headers.get("Authorization", "")
    if not header.startswith("Bearer "):
        raise ApiError("Not logged in", 401)
    p = _profile_from_token(header[7:].strip())
    e = None
    if not db.cms_is_demo():  # demo ids are made up: never match them to real Inkflow uids
        try:
            e = cms.employee(int(p["id"]))  # fresh data when the real cms_db has this user
        except (TypeError, ValueError):
            e = None
    if e:
        return _format_user({**p, **e})
    return _format_user(p)
