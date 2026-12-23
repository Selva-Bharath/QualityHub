"""Reporting hierarchy from PeopleHub (peoplehub_db.employees, read only).

employees.employee_id          = the person's employee code (= cms users.username, e.g. "1718")
employees.reporting_manager_id = their manager's employee code (e.g. "1683")

A manager sees complaints that involve anyone below them, at any depth:
Nandakumar R -> Muthukumar S -> Madhu Malini N S -> Annapurna B ...
"""
import time

from sqlalchemy import text

from . import cms_repository as cms
from . import db

_TTL = 300  # seconds; hierarchy changes rarely
_cache = {"at": 0.0, "children": {}}


def _children():
    if time.time() - _cache["at"] > _TTL:
        children = {}
        eng = db.people()
        if eng is not None:
            with eng.connect() as c:
                rows = c.execute(text(
                    "SELECT TRIM(employee_id) AS code, TRIM(reporting_manager_id) AS mgr FROM employees "
                    "WHERE COALESCE(is_active, true) AND employee_id IS NOT NULL "
                    "AND COALESCE(reporting_manager_id, '') <> ''"))
                for code, mgr in rows:
                    if code != mgr:
                        children.setdefault(mgr, set()).add(code)
        _cache.update(at=time.time(), children=children)
    return _cache["children"]


def reportee_codes(emp_code):
    """Employee codes of everyone under emp_code (direct and indirect)."""
    if not emp_code:
        return set()
    tree, seen, stack = _children(), set(), [str(emp_code).strip()]
    while stack:
        for kid in tree.get(stack.pop(), ()):
            if kid not in seen:
                seen.add(kid)
                stack.append(kid)
    return seen


def reportee_names(user):
    """Display names (as Quality Hub stores them) of everyone under this user."""
    codes = reportee_codes(user.get("empCode"))
    if not codes:
        return set()
    return {e["name"] for e in cms.employees() if str(e.get("username") or "") in codes}


def direct_reportees(user):
    codes = {c for c in _children().get(str(user.get("empCode") or "").strip(), ())}
    return {e["name"] for e in cms.employees() if str(e.get("username") or "") in codes}


def auto_team(rule):
    """Names for an AUTO_EMPLOYEES rule: the lead(s) found by designation in cms_db, plus their
    direct reportees (PeopleHub) whose designation matches the members pattern."""
    if not rule:
        return []
    import fnmatch
    leads = cms.people_by_designation([rule["lead"]])
    member_pat = rule["members"].replace("%", "*").lower()
    tree = _children()
    codes = set()
    for lead in leads:
        codes |= tree.get(str(lead.get("username") or "").strip(), set())
    members = [e for e in cms.employees()
               if str(e.get("username") or "") in codes and fnmatch.fnmatch((e.get("role") or "").lower(), member_pat)]
    names = [x["name"] for x in leads] + [x["name"] for x in members]
    return list(dict.fromkeys(names))
