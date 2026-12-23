import csv
import io
import os
import uuid
from datetime import date, datetime

from flask import Blueprint, Response, current_app, jsonify, request, send_file
from werkzeug.utils import secure_filename
from sqlalchemy import func, insert, or_, select, update

from .. import cms_repository as cms
from .. import db
from .. import org
from ..auth import current_user
from ..config import AUTO_EMPLOYEES, CLOSED_STATUSES, MASTERS, NEXT_STATUS
from ..errors import ApiError
from ..models import complaints as T
from ..permissions import (analysts_of, can_assign_analyst, can_edit_intake, can_see_client_contact, can_intake,
                           can_manage_team, can_mark_done, can_move, can_qa, can_view, team_list)
from ..services import history_entry, next_cc_no, parse_date, serialize

bp = Blueprint("complaints", __name__)


# ---------------- helpers ----------------
def _body():
    return request.get_json(silent=True) or {}


def _load(cid, user):
    with db.qh().connect() as c:
        row = c.execute(select(T).where(T.c.id == cid, T.c.is_deleted.is_(False))).mappings().first()
    if not row or not _viewable(user, dict(row)):
        raise ApiError("Complaint not found", 404)
    return dict(row)


def _viewable(user, row, ctx=None):
    """Role rule, or the reporting line from PeopleHub (see org.py)."""
    if ctx is None:
        ctx = _view_ctx(user)
    reportees, members = ctx
    all_members, all_managers = set(), set()
    for tm in team_list(row):
        team = tm["id"]
        if team not in members:
            t = cms.team(team) or {}
            members[team] = ({m["name"] for m in cms.team_members(team)} if reportees else set(),
                             set(t.get("manager_ids") or []))
        all_members |= members[team][0]
        all_managers |= members[team][1]
    return can_view(user, row, reportees, all_members, all_managers)


def _view_ctx(user):
    if user["role"] == "ADMIN":
        return (frozenset(), {})
    try:
        return (frozenset(org.reportee_names(user)), {})
    except Exception:  # PeopleHub down -> fall back to the role rules only
        return (frozenset(), {})


def _save(cid, values):
    values["updated_at"] = datetime.now()
    with db.qh().begin() as c:
        c.execute(update(T).where(T.c.id == cid).values(**values))


def _visible_rows(user, args):
    q = select(T).where(T.c.is_deleted.is_(False))
    # visibility (role + reporting line) is checked per row by _viewable below
    if args.get("publisher"):
        q = q.where(T.c.publisher_id == int(args["publisher"]))
    for arg, col in (("stage", T.c.production_stage), ("severity", T.c.severity), ("status", T.c.status)):
        if args.get(arg):
            q = q.where(col == args[arg])
    if args.get("from"):
        q = q.where(T.c.received_date >= parse_date(args["from"], "from"))
    if args.get("to"):
        q = q.where(T.c.received_date <= parse_date(args["to"], "to"))
    if args.get("q"):
        like = f"%{args['q']}%"
        q = q.where(or_(T.c.cc_no.ilike(like), T.c.job_number.ilike(like), T.c.description.ilike(like)))
    q = q.order_by(T.c.received_date.desc(), T.c.id.desc())
    with db.qh().connect() as c:
        rows = [dict(r) for r in c.execute(q).mappings()]
    ctx = _view_ctx(user)
    return [r for r in rows if _viewable(user, r, ctx)]


def _require(cond, msg, status=403):
    if not cond:
        raise ApiError(msg, status)


def _check_choice(value, key, label):
    _require(value in MASTERS[key], f"Invalid {label}", 400)


def _check_stage(value, team_names=None):
    _require(value in cms.stage_names(), "Invalid production stage (not in cms_db)", 400)
    if team_names:
        _require(value in cms.stage_names_for_team(team_names),
                 f"Stage '{value}' is not linked to {' / '.join(team_names)}", 400)


def _parse_teams(d, current=None):
    """Body -> [{id, name, analyst}]: one row per responsible team, each with its own analyst.
    Accepts teams=[{id, analyst}] (or the old single team_id / analyst)."""
    raw = d.get("teams")
    if raw is None and d.get("team_id"):
        raw = [{"id": d["team_id"], "analyst": d.get("analyst")}]
    _require(isinstance(raw, list) and raw, "Pick at least one Responsible Team", 400)
    old = {t["id"]: t for t in (current or [])}
    out = []
    for item in raw:
        tid = str((item or {}).get("id") or "").strip()
        if not tid or any(t["id"] == tid for t in out):
            continue
        t = cms.team(tid)
        _require(t, f"Team '{tid}' not found in cms_db", 400)
        _require(not t["hidden"] or tid in old, f"{t['name']} is not offered as a Responsible Team", 400)
        analyst = (item.get("analyst") or "").strip() or None
        if analyst and analyst != (old.get(tid) or {}).get("analyst"):
            allowed = {e["name"] for e in cms.analyst_options(t)}
            _require(analyst in allowed, f"{analyst} cannot be the analyst for {t['name']}", 400)
        out.append({"id": t["id"], "name": t["name"], "analyst": analyst})
    _require(out, "Pick at least one Responsible Team", 400)
    return out


def _primary(teams):
    """Keep the old single-team columns = the first team (reports, older code)."""
    first = teams[0]
    first_analyst = next((t["analyst"] for t in teams if t["analyst"]), None)
    return {"team_id": first["id"], "team_name": first["name"], "analyst": first_analyst}


def _managed_teams(u, c):
    """Ids of this complaint's teams whose employees this user may pick (team manager / head, or Admin)."""
    demo = db.cms_is_demo()
    return [t["id"] for t in team_list(c) if can_manage_team(u, cms.team(t["id"]), demo)]


def _team_managers(c):
    names = []
    for t in team_list(c):
        row = cms.team(t["id"]) or {}
        names += [m.strip() for m in (row.get("manager") or "").split(",") if m.strip()]
        names += [h.strip() for h in (row.get("heads") or "").split(",") if h.strip()]
    return list(dict.fromkeys(names))


def _out(cid, u, status=200):
    """Complaint JSON + what THIS user may do with it."""
    c = serialize(_load(cid, u))
    for t in c["teams"]:
        row = cms.team(t["id"]) or {}
        t["manager"], t["heads"] = row.get("manager"), row.get("heads")
    c["team_manager"] = ", ".join(_team_managers(c)) or None
    c["editableTeams"] = _managed_teams(u, c) if c["is_open"] else []
    c["canEditEmployees"] = bool(c["editableTeams"])
    c["canEditDetails"] = c["is_open"] and can_edit_intake(u, c)
    if not can_see_client_contact(u):
        c.pop("client_contact", None)
    return jsonify(c), status


# ---------------- list / read ----------------
@bp.get("")
def list_complaints():
    u = current_user()
    teams = {t["id"]: t for t in cms.teams()}
    hide_contact = not can_see_client_contact(u)
    out = []
    for r in _visible_rows(u, request.args):
        c = serialize(r)
        rows = [teams.get(t["id"]) or {} for t in c["teams"]]
        c["team_manager"] = ", ".join(dict.fromkeys(m for t in rows for m in (t.get("manager") or "").split(", ") if m)) or None
        c["team_manager_ids"] = list(dict.fromkeys(i for t in rows for i in (t.get("manager_ids") or [])))
        if hide_contact:
            c.pop("client_contact", None)
        out.append(c)
    return jsonify(out)


@bp.get("/check-code")
def check_code():
    """Live check for "Previous QH code": was this CC No. ever raised? Returns only basic info."""
    current_user()
    code = (request.args.get("code") or "").strip().upper()
    if not code:
        return jsonify({"exists": False})
    with db.qh().connect() as cn:
        r = cn.execute(select(T.c.cc_no, T.c.publisher_name, T.c.job_number, T.c.status, T.c.received_date)
                       .where(func.upper(T.c.cc_no) == code, T.c.is_deleted.is_(False))).mappings().first()
    if not r:
        return jsonify({"exists": False, "code": code})
    return jsonify({"exists": True, "cc_no": r["cc_no"], "publisher_name": r["publisher_name"],
                    "job_number": r["job_number"], "status": r["status"],
                    "received_date": r["received_date"].isoformat() if r["received_date"] else None})


@bp.get("/<int:cid>")
def get_complaint(cid):
    u = current_user()
    return _out(cid, u)


@bp.get("/export")
def export_csv():
    u = current_user()
    rows = [serialize(r) for r in _visible_rows(u, request.args)]
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["CC No.", "Received Date", "Publisher", "Job Number", "Production Stage", "Complaint Description",
                "Severity", "Root Cause Category", "Root Cause Analysis", "Impact", "Corrective Action",
                "Preventive Action", "Employee Name", "Status", "Closure Date", "Analysed by", "SLA"])
    for r in rows:
        acts = lambda t: "; ".join(a["text"] for a in r["actions"] if a["type"] == t)
        w.writerow([r["cc_no"], r["received_date"], r["publisher_name"], r["job_number"], r["production_stage"],
                    r["description"], r["severity"], r["root_cause_category"], r["root_cause"], r["impact"],
                    acts("Corrective"), acts("Preventive"), ", ".join(r["employees"]), r["status"],
                    r["closure_date"], ", ".join(r["analysts"]), r["sla"]["state"]])
    return Response("\ufeff" + buf.getvalue(), mimetype="text/csv",
                    headers={"Content-Disposition": "attachment; filename=quality_hub_register.csv"})


# ---------------- intake (PM / Admin) ----------------
@bp.post("")
def create_complaint():
    u = current_user()
    _require(can_intake(u), "Only a PM or Admin can raise a complaint")
    d = _body()
    missing = [k for k in ("received_date", "publisher_id", "job_id", "severity", "description")
               if not str(d.get(k) or "").strip()]
    _require(not missing, "Please fill: " + ", ".join(missing), 400)
    _check_choice(d["severity"], "severities", "severity")
    teams = _parse_teams(d)
    stage = (d.get("production_stage") or "").strip()
    if stage:
        _check_stage(stage, [t["name"] for t in teams])
    via = d.get("received_via") or "Email"
    _check_choice(via, "receivedVia", "received via")

    pub = cms.publisher(int(d["publisher_id"]))
    job = cms.job(int(d["job_id"]))
    _require(pub and job and int(job["pub"]) == pub["id"], "Job does not belong to the selected publisher", 400)

    history = [history_entry(u, f"Complaint raised by {u['name']}")]
    for t in teams:
        history.append(history_entry(u, f"{t['name']}: analyst {t['analyst'] or '— (not assigned)'}"))

    with db.qh().begin() as c:
        repeat = c.execute(select(func.count()).select_from(T).where(
            T.c.job_id == job["id"], *([T.c.production_stage == stage] if stage else []),
            T.c.is_deleted.is_(False))).scalar() > 0
        res = c.execute(insert(T).values(
            cc_no=next_cc_no(c),
            received_date=parse_date(d["received_date"], "received_date"),
            received_via=via,
            publisher_id=pub["id"], publisher_name=pub["name"],
            job_id=job["id"], job_number=job["no"], job_pm=job.get("pm"),
            production_stage=stage,
            chapter=(d.get("chapter") or "").strip() or None,
            client_contact=(d.get("client_contact") or "").strip()[:200] or None,
            attachments=[],
            severity=d["severity"],
            description=d["description"].strip(),
            teams=teams, **_primary(teams),
            employees=[],  # added later by each team's head / manager
            raised_by=u["name"],
            status="Open", is_repeat=repeat,
            actions=[], comments=[], history=history,
        ))
        new_id = res.inserted_primary_key[0]
    return _out(new_id, u, 201)


@bp.put("/<int:cid>/details")
def update_details(cid):
    u = current_user()
    c = _load(cid, u)
    d0 = _body()
    only_employees = set(d0) <= {"employees"}
    _require(can_edit_intake(u, c) or (only_employees and _managed_teams(u, c)),
             f"Only the PM ({c['raised_by']}) can edit these details")
    _require(c["status"] not in CLOSED_STATUSES, "Complaint is closed")
    d = d0
    vals, hist = {}, list(c["history"])

    def setv(col, new, label):
        if new != c[col]:
            hist.append(history_entry(u, f"{label}: {c[col] or '—'} → {new or '—'}"))
            vals[col] = new

    if "received_date" in d:
        setv("received_date", parse_date(d["received_date"], "received_date"), "Received")
    if "received_via" in d:
        _check_choice(d["received_via"], "receivedVia", "received via")
        setv("received_via", d["received_via"], "Via")
    cur_teams = team_list(c)
    new_teams = _parse_teams(d, cur_teams) if ("teams" in d or "team_id" in d) else cur_teams
    if (d.get("production_stage") or "").strip() and d["production_stage"] != c.production_stage:
        _check_stage(d["production_stage"], [t["name"] for t in new_teams] or None)
        setv("production_stage", d["production_stage"], "Stage")
    if "severity" in d:
        _check_choice(d["severity"], "severities", "severity")
        setv("severity", d["severity"], "Severity")
    if "client_contact" in d:
        setv("client_contact", (d["client_contact"] or "").strip()[:200] or None, "Client contact")
    if "chapter" in d:
        setv("chapter", (d["chapter"] or "").strip() or None, "Chapter")
    if "description" in d:
        _require(d["description"].strip(), "Description is required", 400)
        setv("description", d["description"].strip(), "Description")
    if new_teams != cur_teams:
        _require(can_edit_intake(u, c), "Only the PM can change the teams / analysts")
        before = {t["id"]: t for t in cur_teams}
        after = {t["id"]: t for t in new_teams}
        for tid, t in after.items():
            if tid not in before:
                hist.append(history_entry(u, f"Team added: {t['name']} (analyst {t['analyst'] or '—'})"))
            elif before[tid].get("analyst") != t["analyst"]:
                hist.append(history_entry(u, f"{t['name']}: analyst {before[tid].get('analyst') or '—'} → {t['analyst'] or '—'}"))
        removed = [t for tid, t in before.items() if tid not in after]
        for t in removed:
            hist.append(history_entry(u, f"Team removed: {t['name']}"))
        # employees of a removed team leave with it (unless they are in a remaining team)
        if removed and c["employees"]:
            keep = {m["name"] for t in new_teams for m in cms.team_members(t["id"])}
            gone = {m["name"] for t in removed for m in cms.team_members(t["id"])} - keep
            emps = [e for e in c["employees"] if e not in gone]
            if emps != c["employees"]:
                vals["employees"], c["employees"] = emps, emps
        vals.update(teams=new_teams, **_primary(new_teams))
    if "employees" in d:
        emps = list(dict.fromkeys(d["employees"] or []))
        if emps != c["employees"]:
            mine = _managed_teams(u, c)
            _require(mine, "Only a manager / head of the complaint's teams can add employees")
            # members of the teams this user manages, plus anyone already on the complaint
            members = {m["name"] for tid in mine for m in cms.team_members(tid)} | set(c["employees"])
            _require(all(e in members for e in emps), "Employee is not in your team", 400)
            hist.append(history_entry(u, "Employees: " + (", ".join(emps) or "—")))
            vals["employees"] = emps

    if vals:
        vals["history"] = hist
        _save(cid, vals)
    return _out(cid, u)


# ---------------- analysis (QA Analyst) ----------------
@bp.put("/<int:cid>/rca")
def update_rca(cid):
    u = current_user()
    c = _load(cid, u)
    _require(can_qa(u, c), "Root cause is filled by QA Analyst")
    _require(c["status"] not in CLOSED_STATUSES, "Complaint is closed")
    d = _body()
    raw = d.get("root_cause_category") or []
    cats = [x.strip() for x in (raw.split(",") if isinstance(raw, str) else raw) if str(x).strip()]
    cats = list(dict.fromkeys(cats))
    for x in cats:
        if x.startswith("Other:"):
            _require(len(x) > 7 and len(x) <= 130, "Type the 'Other' root cause (max 120 characters)", 400)
        else:
            _check_choice(x, "rootCauses", "root cause category")
    repeat_of = None
    if d.get("is_repeat"):
        repeat_of = (d.get("repeat_of") or "").strip().upper()
        _require(repeat_of, "Enter the previous QH code for the repeat issue", 400)
        _require(repeat_of != c["cc_no"].upper(), "The previous QH code cannot be this complaint", 400)
        with db.qh().connect() as cn:
            ok = cn.execute(select(T.c.id).where(func.upper(T.c.cc_no) == repeat_of, T.c.is_deleted.is_(False))).first()
        _require(ok, f"{repeat_of} was not raised — no such QH complaint", 400)
    vals = {
        "root_cause_category": ", ".join(cats) or None,
        "root_cause": (d.get("root_cause") or "").strip() or None,
        "is_repeat": bool(d.get("is_repeat")),
        "repeat_of": repeat_of,
        "history": c["history"] + [history_entry(u, "Root cause analysis updated")],
    }
    if not analysts_of(c):
        vals["analyst"] = u["name"]
    # root cause complete -> next step is CAPA: move the complaint on automatically
    if c["status"] in ("Open", "Investigating", "Reopened") and vals["root_cause_category"] and vals["root_cause"]:
        vals["status"] = "CAPA Pending"
        vals["history"].append(history_entry(u, f"Status changed: {c['status']} → CAPA Pending (root cause saved)"))
    # e.g. "Automation issue" -> the automation team is added to Employees involved
    # only when the category is changed to it, so people the manager removes later stay removed
    old = [x.strip() for x in (c["root_cause_category"] or "").split(",") if x.strip()]
    new, why = [], []
    for x in cats:
        if x in old or x not in AUTO_EMPLOYEES:
            continue
        add = [n for n in org.auto_team(AUTO_EMPLOYEES[x]) if n not in c["employees"] and n not in new]
        if add:
            new += add
            why.append(x)
    if new:
        vals["employees"] = c["employees"] + new
        vals["history"].append(history_entry(u, f"Added automatically ({', '.join(why)}): " + ", ".join(new)))
    _save(cid, vals)
    return _out(cid, u)


@bp.post("/<int:cid>/status")
def change_status(cid):
    u = current_user()
    c = _load(cid, u)
    to = _body().get("to")
    _require(to in NEXT_STATUS.get(c["status"], []), f"Cannot move from {c['status']} to {to}", 400)
    _require(can_move(u, to, c), "Only QA Analyst can change this status")
    if to == "CAPA Pending":
        _require(c["root_cause_category"] and c["root_cause"],
                 "Fill Root Cause Category and Analysis before moving to CAPA", 400)
    if to == "Resolved":
        _require(any(a["type"] == "Corrective" for a in c["actions"]),
                 "Add at least one Corrective action before resolving", 400)
        _require(all(a.get("done") for a in c["actions"]), "All CAPA actions must be done before resolving", 400)
    vals = {"status": to,
            "history": c["history"] + [history_entry(u, f"Status changed: {c['status']} → {to}")]}
    if to == "Resolved":
        vals["closure_date"] = date.today()
    if to == "Reopened":
        vals["closure_date"] = None
    _save(cid, vals)
    return _out(cid, u)


@bp.post("/<int:cid>/actions")
def add_action(cid):
    u = current_user()
    c = _load(cid, u)
    _require(can_qa(u, c), "CAPA plan is filled by QA Analyst")
    _require(c["status"] not in CLOSED_STATUSES, "Complaint is closed")
    d = _body()
    _check_choice(d.get("type"), "actionTypes", "action type")
    text = (d.get("text") or "").strip()
    _require(text and d.get("owner"), "Action text and owner are required", 400)
    _require(d["owner"] in set(c["employees"]) | set(analysts_of(c)) | set(_team_managers(c)),
             "Owner must be one of the employees involved, an analyst or a team manager", 400)
    due = parse_date(d.get("due"), "due")
    action = {"type": d["type"], "text": text, "owner": d["owner"],
              "due": due.isoformat() if due else None, "done": None, "verified": False}
    _save(cid, {"actions": c["actions"] + [action],
                "history": c["history"] + [history_entry(u, f"{d['type']} action added: {text}")]})
    return _out(cid, u, 201)


def _action(c, idx):
    _require(0 <= idx < len(c["actions"]), "Action not found", 404)
    return [dict(a) for a in c["actions"]]


@bp.post("/<int:cid>/actions/<int:idx>/done")
def action_done(cid, idx):
    u = current_user()
    c = _load(cid, u)
    acts = _action(c, idx)
    _require(can_mark_done(u, acts[idx], c), "Only the action owner or QA Analyst can mark this done")
    acts[idx]["done"] = date.today().isoformat()
    _save(cid, {"actions": acts, "history": c["history"] + [history_entry(u, f"Action done: {acts[idx]['text']}")]})
    return _out(cid, u)


@bp.post("/<int:cid>/actions/<int:idx>/verify")
def action_verify(cid, idx):
    u = current_user()
    c = _load(cid, u)
    _require(can_qa(u, c), "Only the QA Analyst can verify")
    acts = _action(c, idx)
    _require(acts[idx].get("done"), "Action is not done yet", 400)
    acts[idx]["verified"] = True
    vals = {"actions": acts, "history": c["history"] + [history_entry(u, f"Action verified: {acts[idx]['text']}")]}
    # every action done + verified (with at least one Corrective) -> the complaint closes itself
    if (c["status"] == "CAPA Pending" and any(a["type"] == "Corrective" for a in acts)
            and all(a.get("done") and a.get("verified") for a in acts)):
        vals.update(status="Resolved", closure_date=date.today())
        vals["history"].append(history_entry(u, "Status changed: CAPA Pending → Resolved (all actions verified)"))
    _save(cid, vals)
    return _out(cid, u)


@bp.post("/<int:cid>/comments")
def add_comment(cid):
    u = current_user()
    c = _load(cid, u)
    text = (_body().get("text") or "").strip()
    _require(text, "Comment is empty", 400)
    _save(cid, {"comments": c["comments"] + [history_entry(u, text)]})
    return _out(cid, u, 201)


# ---------- Attachments (files on disk, list in the attachments column) ----------
ALLOWED_EXT = {"pdf", "doc", "docx", "xls", "xlsx", "csv", "ppt", "pptx", "txt", "rtf", "msg", "eml",
               "png", "jpg", "jpeg", "gif", "zip", "xml", "html", "epub", "indd", "idml"}


def _upload_dir(cid):
    path = os.path.join(current_app.config["UPLOAD_DIR"], str(cid))
    os.makedirs(path, exist_ok=True)
    return path


@bp.post("/<int:cid>/attachments")
def add_attachments(cid):
    u = current_user()
    c = _load(cid, u)
    files = [f for f in request.files.getlist("files") if f and f.filename]
    _require(files, "Choose at least one file", 400)
    added = []
    for f in files:
        name = secure_filename(f.filename) or "file"
        ext = name.rsplit(".", 1)[-1].lower() if "." in name else ""
        _require(ext in ALLOWED_EXT, f"File type .{ext or '?'} is not allowed", 400)
        aid = uuid.uuid4().hex
        path = os.path.join(_upload_dir(cid), f"{aid}_{name}")
        f.save(path)
        added.append({"id": aid, "name": name, "size": os.path.getsize(path),
                      "type": f.mimetype or "application/octet-stream",
                      "by": u["name"], "at": datetime.now().strftime("%d %b %Y, %H:%M")})
    _save(cid, {"attachments": (c.get("attachments") or []) + added,
                "history": c["history"] + [history_entry(u, "Attached: " + ", ".join(a["name"] for a in added))]})
    return _out(cid, u, 201)


@bp.get("/<int:cid>/attachments/<aid>")
def get_attachment(cid, aid):
    u = current_user()
    c = _load(cid, u)
    a = next((a for a in (c.get("attachments") or []) if a["id"] == aid), None)
    _require(a, "File not found", 404)
    path = os.path.join(_upload_dir(cid), f"{a['id']}_{a['name']}")
    _require(os.path.isfile(path), "File is missing on the server", 404)
    return send_file(path, mimetype=a.get("type"), as_attachment=True, download_name=a["name"])


@bp.delete("/<int:cid>/attachments/<aid>")
def delete_attachment(cid, aid):
    u = current_user()
    c = _load(cid, u)
    a = next((a for a in (c.get("attachments") or []) if a["id"] == aid), None)
    _require(a, "File not found", 404)
    _require(a["by"] == u["name"] or u["role"] == "ADMIN", "Only the person who uploaded it can remove it", 403)
    try:
        os.remove(os.path.join(_upload_dir(cid), f"{a['id']}_{a['name']}"))
    except FileNotFoundError:
        pass
    _save(cid, {"attachments": [x for x in c["attachments"] if x["id"] != aid],
                "history": c["history"] + [history_entry(u, f"Removed attachment: {a['name']}")]})
    return _out(cid, u)
