"""READ-ONLY lookups from cms_db (the Ninja Inkflow database, PostgreSQL).

Real tables used:
  clients       -> publishers
  projects      -> jobs            (projects.client_id = clients.id)
  stage_master  -> production stages
  users         -> employees, teams (users.team), managers (access_level = 'Manager'), login users

Keep the column ALIASES (AS id, AS name, ...): the rest of the app and the React UI use them.
When CMS_DB_URL is empty the app uses demo_data.py instead.
"""
from sqlalchemy import text

from . import settings_store

from . import db, demo_data
from .permissions import role_of

# Display name: "First Last", falling back to the username (e.g. admin_hema)
_NAME = "COALESCE(NULLIF(TRIM(CONCAT_WS(' ', NULLIF(u.first_name, ''), NULLIF(u.last_name, ''))), ''), u.username)"

# Quality Hub role from cms designation / role / access_level
_QH_ROLE = """
  CASE
    WHEN LOWER(COALESCE(u.access_level, '')) = 'admin' OR LOWER(COALESCE(u.role, '')) = 'admin' THEN 'ADMIN'
    WHEN u.designation ILIKE '%%project manager%%' OR u.role ILIKE 'project manager'
      OR u.designation ILIKE '%%account manager%%' OR u.designation ILIKE '%%project management%%' THEN 'PM'
    WHEN u.designation ILIKE '%%quality%%' OR u.role ILIKE '%%QC%%' THEN 'QA'
    WHEN u.access_level = 'Manager' THEN 'TM'
    WHEN u.access_level = 'TeamLead' OR u.designation ILIKE 'team lead%%' THEN 'TL'
    ELSE 'EMP'
  END
"""

_EMP = f"""
  SELECT u.id, u.username, {_NAME} AS name, REGEXP_REPLACE(u.designation, '\\s*\\?\\?+\\s*', ' - ', 'g') AS role, u.team, u.email,
         u.access_level, {_QH_ROLE} AS "qhRole"
  FROM users u
"""

_JOB = f"""
  SELECT p.id, p.client_id AS pub, p.project_code AS no, p.project_title AS title,
         p.author_name AS author, COALESCE(p.isbn_no, p.eisbn_no) AS isbn,
         COALESCE(pm.name, p.project_manager) AS pm,
         COALESCE(p.actual_pages, p.estimated_pages, p.manuscript_pages) AS pages,
         p.status AS stage, p.due_date AS due
  FROM projects p
  LEFT JOIN (SELECT u.username, {_NAME} AS name FROM users u) pm ON pm.username = p.project_manager
"""

SQL = {
    "publishers": """
        SELECT c.id, c.vendor_number AS code, COALESCE(NULLIF(c.company, ''), c.name_company) AS name,
               TRIM(CONCAT_WS(' ', c.first_name, c.surname)) AS contact, c.email,
               (SELECT COUNT(*) FROM projects p
                 WHERE p.client_id = c.id AND NOT COALESCE(p.is_deleted, FALSE)) AS "jobCount"
        FROM clients c
        WHERE COALESCE(c.active_status, TRUE)
        ORDER BY (SELECT COUNT(*) FROM projects p WHERE p.client_id = c.id AND NOT COALESCE(p.is_deleted, FALSE)) = 0, 3
    """,
    "publisher": """
        SELECT c.id, c.vendor_number AS code, COALESCE(NULLIF(c.company, ''), c.name_company) AS name,
               TRIM(CONCAT_WS(' ', c.first_name, c.surname)) AS contact, c.email
        FROM clients c WHERE c.id = :id
    """,
    "jobs_by_publisher": _JOB + " WHERE p.client_id = :pid AND NOT COALESCE(p.is_deleted, FALSE) ORDER BY p.project_code",
    "job": _JOB + " WHERE p.id = :id",
    "stages": """
        SELECT s.id, s.stage_name AS name
        FROM stage_master s
        WHERE COALESCE(s.active_status, TRUE)
        ORDER BY s.stage_name
    """,
    "employees": _EMP + " WHERE COALESCE(u.active_status, TRUE) ORDER BY 3",
    "employee": _EMP + " WHERE u.id = :id",
    "team_members": _EMP + " WHERE COALESCE(u.active_status, TRUE) AND u.team = :team ORDER BY 3",
    "teams": f"""
        SELECT u.team AS id, u.team AS name,
               COALESCE(ARRAY_AGG(u.id ORDER BY u.id) FILTER (WHERE u.access_level = 'Manager'), '{{}}') AS manager_ids,
               COALESCE(STRING_AGG({_NAME}, ', ' ORDER BY u.id) FILTER (WHERE u.access_level = 'Manager'), '') AS manager,
               COUNT(*) AS members
        FROM users u
        WHERE COALESCE(u.active_status, TRUE) AND COALESCE(u.team, '') NOT IN ('', 'General', 'Customer Team')
        GROUP BY u.team
        ORDER BY u.team
    """,
}


def _rows(key, **params):
    with db.cms().connect() as conn:
        return [dict(r._mapping) for r in conn.execute(text(SQL[key]), params)]


def _one(key, **params):
    rows = _rows(key, **params)
    return rows[0] if rows else None


# ---------------- demo fallback helpers ----------------
def _demo_emp(e):
    return {**e, "qhRole": role_of(e["role"])}


# ---------------- public API ----------------
def publishers():
    return demo_data.PUBLISHERS if db.cms_is_demo() else _rows("publishers")


def publisher(pid):
    if db.cms_is_demo():
        return next((p for p in demo_data.PUBLISHERS if p["id"] == pid), None)
    return _one("publisher", id=pid)


def jobs_for_publisher(pid):
    if db.cms_is_demo():
        return [j for j in demo_data.JOBS if j["pub"] == pid]
    return _rows("jobs_by_publisher", pid=pid)


def job(jid):
    if db.cms_is_demo():
        return next((j for j in demo_data.JOBS if j["id"] == jid), None)
    return _one("job", id=jid)


def employees():
    return [_demo_emp(e) for e in demo_data.EMPLOYEES] if db.cms_is_demo() else _rows("employees")


def employee(eid):
    if db.cms_is_demo():
        e = next((e for e in demo_data.EMPLOYEES if e["id"] == eid), None)
        return _demo_emp(e) if e else None
    return _one("employee", id=eid)


def stages():
    """[{id, name, team}] - team from the settings file (Administration > Stage Teams)."""
    rows = [dict(r) for r in (demo_data.STAGES if db.cms_is_demo() else _rows("stages"))]
    links = settings_store.load()["stageTeams"]
    for r in rows:
        r["team"] = links.get(str(r["id"]))
    return rows


def stage_names():
    return [s["name"] for s in stages()]


def stage_names_for_team(team_names):
    """Stages of these teams + stages with no team (or a hidden team) - those show for every team."""
    if isinstance(team_names, str):
        team_names = [team_names]
    hidden = {t["name"] for t in teams() if t["hidden"]}
    return [s["name"] for s in stages()
            if not s.get("team") or s["team"] in team_names or s["team"] in hidden]


def set_stage_team(stage_id, team):
    if not any(st["id"] == stage_id for st in stages()):
        return 0
    settings_store.set_stage_team(stage_id, team)
    return 1


def team_settings():
    """{team: {"head_ids": [..], "hidden": bool}} from the settings file."""
    return settings_store.load()["teams"]


def save_team_settings(team_name, head_ids, hidden):
    settings_store.set_team(team_name, head_ids, hidden)


def teams():
    """All teams (users.team), hidden ones included:
    [{id, name, manager_ids, manager, head_ids, heads, hidden}]
    managers = access_level 'Manager'; heads = settings file (they also count as managers)."""
    rows = [dict(t) for t in (demo_data.TEAMS if db.cms_is_demo() else _rows("teams"))]
    conf = team_settings()
    names = {e["id"]: e["name"] for e in employees()} if conf else {}
    for t in rows:
        c = conf.get(t["name"], {})
        t["head_ids"] = c.get("head_ids", [])
        t["heads"] = ", ".join(names.get(i, "") for i in t["head_ids"] if names.get(i))
        t["hidden"] = c.get("hidden", False)
        t["manager_ids"] = list(dict.fromkeys(list(t.get("manager_ids") or []) + t["head_ids"]))
    return rows


def visible_teams():
    """Teams offered as Responsible Team (not hidden in Administration > Teams)."""
    return [t for t in teams() if not t["hidden"]]


def analyst_options(team_row):
    """Who can be this team's analyst: its heads; when none are set, its Team Leads and Managers."""
    emps = employees()
    if team_row.get("head_ids"):
        by_id = {e["id"]: e for e in emps}
        return [by_id[i] for i in team_row["head_ids"] if i in by_id]
    return [e for e in emps if e.get("team") == team_row["name"] and e.get("qhRole") in ("TL", "TM")]


def team(team_id):
    if not team_id:
        return None
    return next((t for t in teams() if t["id"] == team_id), None)


def people_by_designation(patterns):
    """Active cms users whose designation matches any ILIKE pattern, e.g. ['%automation%']."""
    if not patterns:
        return []
    if db.cms_is_demo():
        import fnmatch
        pats = [p.replace("%", "*").lower() for p in patterns]
        return [_demo_emp(e) for e in demo_data.EMPLOYEES
                if any(fnmatch.fnmatch((e.get("role") or "").lower(), p) for p in pats)]
    with db.cms().connect() as c:
        sql = _EMP + " WHERE COALESCE(u.active_status, TRUE) AND u.designation ILIKE ANY(:pats) ORDER BY 3"
        return [dict(r) for r in c.execute(text(sql), {"pats": list(patterns)}).mappings()]


def team_members(team_id):
    if db.cms_is_demo():
        return [_demo_emp(e) for e in demo_data.EMPLOYEES if e.get("team") == team_id]
    return _rows("team_members", team=team_id)
