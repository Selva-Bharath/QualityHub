"""Who can do what. Same rules the UI shows; enforced here on the server."""

# cms_db designation -> Quality Hub role
ROLE_MAP = {
    "Project Manager": "PM",
    "Team Manager": "TM",
    "Quality Analyst": "QA",
    "Team Lead": "TL",
    "Administrator": "ADMIN",
}

ROLE_LABEL = {"PM": "Project Manager", "TM": "Team Manager", "QA": "QA Analyst",
              "TL": "Team Lead", "EMP": "Employee", "ADMIN": "Admin"}

ROLE_SCOPE = {
    "ADMIN": "all complaints",
    "TM": "complaints on your teams + your reporting line",
    "QA": "complaints assigned to you as analyst + your reporting line",
    "PM": "complaints on your jobs / raised by you + your reporting line",
    "TL": "complaints where you are tagged / own an action + your reporting line",
    "EMP": "complaints where you are tagged or own an action",
}


# Role names as Ninja Inkflow / cms_db may send them (case-insensitive)
ROLE_ALIASES = {
    "admin": "ADMIN", "administrator": "ADMIN", "super admin": "ADMIN",
    "pm": "PM", "project manager": "PM",
    "tm": "TM", "team manager": "TM", "manager": "TM",
    "qa": "QA", "qa analyst": "QA", "quality analyst": "QA", "qc": "QA",
    "tl": "TL", "team lead": "TL", "team leader": "TL",
}


def team_list(c):
    """A complaint's responsible teams: [{id, name, analyst}] (older rows only have team_id / analyst)."""
    teams = c.get("teams") or []
    if teams:
        return teams
    return [{"id": c["team_id"], "name": c.get("team_name"), "analyst": c.get("analyst")}] if c.get("team_id") else []


def analysts_of(c):
    """One analyst per team; plus the legacy single analyst column."""
    names = [t.get("analyst") for t in team_list(c)] + [c.get("analyst")]
    return list(dict.fromkeys(n for n in names if n))


def role_of(designation):
    d = (designation or "").strip()
    return ROLE_MAP.get(d) or ROLE_ALIASES.get(d.lower(), "EMP")


def can_intake(u):          # raise a complaint: PM and Admin only
    return u["role"] in ("PM", "ADMIN")


def can_qa(u, c=None):      # Root Cause, CAPA plan, verify, status moves
    """QA / Admin, or whoever is assigned as this complaint's analyst
    (the PM may pick a Team Lead or manager of the responsible team)."""
    return u["role"] in ("QA", "ADMIN") or bool(c and u["name"] in analysts_of(c))


def can_edit_intake(u, c):
    """Intake details (stage, severity, description, team, analyst...) are locked to the PM
    (who raised the complaint, or the job's PM) and Admin. Nobody else, not even a manager."""
    return u["role"] == "ADMIN" or u["name"] in (c.get("raised_by"), c.get("job_pm"))


def can_see_client_contact(u):
    """The publisher's contact person / email is for PMs and Admin only, not production teams."""
    return u["role"] in ("PM", "ADMIN")


def can_assign_analyst(u):
    return u["role"] in ("PM", "ADMIN")


def can_manage_team(u, team, demo=False):
    """Add/remove employees for a team on a complaint: that team's manager / head (or Admin).
    In demo mode cms ids are made up, so any Team Manager may do it."""
    if u["role"] == "ADMIN":
        return True
    if not team:
        return False
    if u["id"] in (team.get("manager_ids") or []):  # managers + heads (heads may not be 'Manager' level)
        return True
    return demo and u["role"] == "TM"


def can_move(u, to_status, c=None):
    if to_status == "Reopened":
        return can_intake(u) or can_qa(u, c)
    return can_qa(u, c)


def can_mark_done(u, action, c=None):
    return can_qa(u, c) or action.get("owner") == u["name"]


def people_on(c, team_members=()):
    """Everyone a complaint involves: who raised it, the job's PM, the analyst, the tagged employees,
    the action owners and the members of the responsible team."""
    names = {c.get("raised_by"), c.get("job_pm"), *analysts_of(c)}
    names.update(c.get("employees") or [])
    names.update(a.get("owner") for a in (c.get("actions") or []))
    names.update(team_members)
    names.discard(None)
    return names


def can_view(u, c, reportees=frozenset(), team_members=(), team_manager_ids=()):
    """Role rule OR reporting line: a manager (from PeopleHub) sees every complaint that
    involves someone below them, e.g. Ann Mary sees what her PMs raise, Muthukumar sees
    complaints on Madhu's team."""
    r, n = u["role"], u["name"]
    if r == "ADMIN":
        return True
    if u.get("id") in (team_manager_ids or ()):
        return True  # manager / head of one of the responsible teams
    if n in analysts_of(c):  # an assigned analyst (one per team)
        return True
    if r == "PM" and n in (c.get("raised_by"), c.get("job_pm")):
        return True
    if n in (c.get("employees") or []) or any(a.get("owner") == n for a in (c.get("actions") or [])):
        return True
    return bool(reportees and reportees & people_on(c, team_members))


def capabilities(u):
    return {
        "canIntake": can_intake(u),
        "canQA": can_qa(u),
        "canAssignAnalyst": can_assign_analyst(u),
        "scope": ROLE_SCOPE[u["role"]],
    }
