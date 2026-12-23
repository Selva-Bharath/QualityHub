"""/api/auth/sso   — entry from Ninja Inkflow (QMS card -> Enter Hub)
/api/auth/login — direct username sign-in (demo only)

Inkflow redirect:
  http://<qh>/?uid=33&user=2150&email=a@b.com&name=Selva+Bharath+P&role=Admin
Signed (recommended, set SSO_SHARED_SECRET on both sides):
  ...&ts=<unix seconds>&sig=<hex HMAC-SHA256(secret, "uid|user|email|name|role|ts")>
"""
import hashlib
import hmac
import time

from flask import Blueprint, current_app, jsonify, request

from .. import cms_repository as cms
from .. import db
from ..auth import _format_user, create_token
from ..errors import ApiError
from ..permissions import capabilities

bp = Blueprint("auth", __name__)
FIELDS = ("uid", "user", "email", "name", "role")


def _check_signature(a):
    secret = current_app.config["SSO_SHARED_SECRET"]
    if not secret:
        if current_app.config["SSO_ALLOW_UNSIGNED"]:
            return  # DEMO / trusted network only
        raise ApiError("SSO is not configured (SSO_SHARED_SECRET missing)", 401)
    ts, sig = a.get("ts", ""), a.get("sig", "")
    if not ts.isdigit() or not sig:
        raise ApiError("Unsigned SSO link. Please open Quality Hub from Ninja Inkflow.", 401)
    if abs(time.time() - int(ts)) > current_app.config["SSO_MAX_AGE"]:
        raise ApiError("SSO link expired. Please open Quality Hub again from Ninja Inkflow.", 401)
    msg = "|".join(a.get(k, "") for k in FIELDS) + "|" + ts
    expected = hmac.new(secret.encode(), msg.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, sig.lower()):
        raise ApiError("Invalid SSO signature", 401)


def _respond(profile):
    user = _format_user(profile)
    return jsonify(token=create_token(profile), user={**user, **capabilities(user)})


@bp.get("/sso")
def sso():
    a = {k: (request.args.get(k) or "").strip() for k in (*FIELDS, "ts", "sig")}
    if not a["uid"].isdigit() or not a["name"]:
        raise ApiError("Missing user details from Ninja Inkflow (uid, name)", 400)
    _check_signature(a)

    # Real cms_db is the source of truth. Demo ids are made up, so never match them to Inkflow uids.
    e = None if db.cms_is_demo() else cms.employee(int(a["uid"]))
    profile = {"id": int(a["uid"]), "name": a["name"], "role": a["role"],
               "email": a["email"] or None, "empCode": a["user"] or None, "team": None}
    if e:
        profile.update({"name": e["name"], "role": e["role"], "qhRole": e.get("qhRole"),
                        "team": e.get("team"), "email": e.get("email") or profile["email"],
                        "empCode": e.get("username") or profile["empCode"]})
    return _respond(profile)


@bp.post("/login")
def login():
    """Direct sign-in by employee name. Demo only: there is no password check
    until cms_db's user table is connected."""
    if not current_app.config["SSO_ALLOW_UNSIGNED"]:
        raise ApiError("Please sign in through Ninja Inkflow", 403)
    q = ((request.get_json(silent=True) or {}).get("username") or "").strip().lower()
    e = next((x for x in cms.employees() if x["name"].strip().lower() == q), None)
    if not e:
        raise ApiError("Invalid username", 401)
    return _respond({"id": e["id"], "name": e["name"], "role": e["role"], "qhRole": e.get("qhRole"), "team": e.get("team")})
