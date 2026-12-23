"""Masters, current user and cms_db lookups (Publisher -> Job cascade)."""
from flask import Blueprint, jsonify, request
from sqlalchemy import func, select

from .. import cms_repository as cms
from .. import db
from .. import org
from ..auth import current_user
from ..config import AUTO_EMPLOYEES, MASTERS, NEXT_STATUS, SLA_AT_RISK_PCT, SLA_DAYS
from ..errors import ApiError
from ..models import complaints as T
from ..permissions import ROLE_LABEL, capabilities, role_of

bp = Blueprint("lookups", __name__)


@bp.get("/health")
def health():
    return jsonify(status="ok", cms="demo" if db.cms_is_demo() else "connected")


@bp.get("/users")
def users():
    """Login picker for the demo (no auth needed). Remove once SSO is in place."""
    return jsonify([{**e, "qhRole": ROLE_LABEL[e.get("qhRole") or role_of(e["role"])]} for e in cms.employees()])


@bp.get("/me")
def me():
    u = current_user()
    return jsonify({**u, **capabilities(u)})


def _stage_teams():
    """stage name -> team; stages of hidden teams count as 'no team' (offered to every team)."""
    hidden = {t["name"] for t in cms.teams() if t["hidden"]}
    return {x["name"]: (x.get("team") if x.get("team") not in hidden else None) for x in cms.stages()}


@bp.get("/masters")
def masters():
    current_user()
    return jsonify({**MASTERS, "stages": cms.stage_names(),
                    "stageTeams": _stage_teams(), "sla": SLA_DAYS, "slaAtRiskPct": SLA_AT_RISK_PCT,
                    "nextStatus": NEXT_STATUS, "cmsMode": "demo" if db.cms_is_demo() else "live",
                    # root cause category -> names added automatically (from cms users by designation)
                    "autoEmployees": {k: org.auto_team(v) for k, v in AUTO_EMPLOYEES.items()}})


@bp.get("/publishers")
def publishers():
    current_user()
    return jsonify(cms.publishers())


@bp.get("/publishers/<int:pid>/jobs")
def publisher_jobs(pid):
    current_user()
    return jsonify(cms.jobs_for_publisher(pid))


@bp.get("/jobs/<int:jid>")
def job_detail(jid):
    current_user()
    j = cms.job(jid)
    if not j:
        raise ApiError("Job not found in cms_db", 404)
    with db.qh().connect() as c:
        prev = c.execute(select(func.count()).select_from(T)
                         .where(T.c.job_id == jid, T.c.is_deleted.is_(False))).scalar()
    return jsonify({**j, "previousComplaints": prev})


@bp.get("/teams")
def teams():
    """Responsible Team choices (hidden teams left out), each with who may be its analyst.
    ?all=1 also returns hidden teams (to show the name of a team already on a complaint)."""
    current_user()
    from flask import request as rq
    rows = cms.teams() if rq.args.get("all") else cms.visible_teams()
    out = []
    for t in rows:
        opts = cms.analyst_options(t)
        out.append({**t, "analystOptions": [{"id": e["id"], "name": e["name"], "role": e.get("role")} for e in opts]})
    return jsonify(out)


@bp.get("/teams/<path:tid>/members")
def team_members(tid):
    current_user()
    return jsonify(cms.team_members(tid))


@bp.get("/employees")
def employees():
    current_user()
    return jsonify(cms.employees())


# ---------- Admin: which team works on each stage (stage_master.team) ----------
def _admin():
    u = current_user()
    if u["role"] != "ADMIN":
        raise ApiError("Admin only", 403)
    return u


@bp.get("/admin/stages")
def admin_stages():
    _admin()
    return jsonify(cms.stages())


@bp.put("/admin/stages/<int:sid>")
def admin_set_stage_team(sid):
    _admin()
    _ = request.get_json(silent=True) or {}
    team = (_.get("team") or "").strip() or None
    if team and team not in {t["name"] for t in cms.teams()}:
        raise ApiError("Unknown team", 400)
    if db.cms_is_demo():
        raise ApiError("Not available on demo data", 400)
    if not cms.set_stage_team(sid, team):
        raise ApiError("Stage not found", 404)
    return jsonify({"id": sid, "team": team})


# ---------- Admin: team heads (analysts) + hidden teams (qh_team_settings) ----------
@bp.get("/admin/teams")
def admin_teams():
    _admin()
    return jsonify(cms.teams())


@bp.put("/admin/teams/<path:name>")
def admin_save_team(name):
    _admin()
    if db.cms_is_demo():
        raise ApiError("Not available on demo data", 400)
    t = cms.team(name)
    if not t:
        raise ApiError("Team not found", 404)
    d = request.get_json(silent=True) or {}
    head_ids = [int(i) for i in (d.get("head_ids") if "head_ids" in d else t["head_ids"]) or []]
    ids = {e["id"] for e in cms.employees()}
    if any(i not in ids for i in head_ids):
        raise ApiError("Unknown user in heads", 400)
    hidden = bool(d.get("hidden")) if "hidden" in d else t["hidden"]
    cms.save_team_settings(t["name"], head_ids, hidden)
    return jsonify(cms.team(name))
