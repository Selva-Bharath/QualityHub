"""Quality Hub settings kept in ONE JSON file (not in the database: the DB holds only qh_complaints).

{
  "teams":      {"Editorial Team": {"head_ids": [42], "hidden": false}, ...},   # head = that team's analyst
  "stageTeams": {"5": "Editorial Team", ...}                                    # stage_master.id -> users.team
}
Edited from Administration > Teams / Stage Teams. File: SETTINGS_FILE (default <backend>/data/qh_settings.json).
"""
import json
import os
import threading

_lock = threading.Lock()
_cache = {"mtime": None, "data": None}


def _path():
    from flask import current_app
    return current_app.config["SETTINGS_FILE"]


_DEFAULT = os.path.join(os.path.dirname(__file__), "default_settings.json")


def _seed():
    """First start on a new server: build the settings file from default_settings.json
    (heads by employee code, stages by name -> resolved to this server's cms_db ids)."""
    from sqlalchemy import text
    from . import db
    try:
        with open(_DEFAULT, encoding="utf-8") as f:
            d = json.load(f)
        eng = db.cms()
        with eng.connect() as c:
            users = {str(u).strip(): i for i, u in c.execute(text("SELECT id, username FROM users"))}
            stages = {str(n).strip().lower(): i for i, n in c.execute(text("SELECT id, stage_name FROM stage_master"))}
    except Exception:
        return False
    data = {
        "teams": {n: {"head_ids": [users[h] for h in v.get("heads", []) if h in users], "hidden": bool(v.get("hidden"))}
                  for n, v in d.get("teams", {}).items()},
        "stageTeams": {str(stages[n.strip().lower()]): t for n, t in d.get("stageTeams", {}).items()
                       if n.strip().lower() in stages},
    }
    _write(data)
    return True


def load():
    path = _path()
    if not os.path.exists(path):
        with _lock:
            if not os.path.exists(path) and not _seed():
                return {"teams": {}, "stageTeams": {}}
    try:
        mtime = os.path.getmtime(path)
    except OSError:
        return {"teams": {}, "stageTeams": {}}
    if _cache["mtime"] != mtime:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        data.setdefault("teams", {})
        data.setdefault("stageTeams", {})
        _cache.update(mtime=mtime, data=data)
    return _cache["data"]


def _write(data):
    path = _path()
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
    os.replace(tmp, path)  # atomic: readers never see a half-written file


def set_team(name, head_ids, hidden):
    with _lock:
        data = json.loads(json.dumps(load()))
        data["teams"][name] = {"head_ids": [int(i) for i in head_ids], "hidden": bool(hidden)}
        _write(data)


def set_stage_team(stage_id, team):
    with _lock:
        data = json.loads(json.dumps(load()))
        if team:
            data["stageTeams"][str(stage_id)] = team
        else:
            data["stageTeams"].pop(str(stage_id), None)
        _write(data)
