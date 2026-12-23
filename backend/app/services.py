from datetime import date, datetime, timedelta

from sqlalchemy import func, select

from .config import CLOSED_STATUSES, SLA_AT_RISK_PCT, SLA_DAYS, Config
from .models import complaints as T


def now_str():
    return datetime.now().strftime("%d %b %Y, %H:%M")


def history_entry(user, text):
    return {"by": user["name"], "at": now_str(), "text": text}


def parse_date(v, field):
    from .errors import ApiError
    if not v:
        return None
    if isinstance(v, date):
        return v
    try:
        return date.fromisoformat(str(v)[:10])
    except ValueError:
        raise ApiError(f"Invalid date for {field}")


def next_cc_no(conn):
    """S4C-QH-2026-0001, restarting each year."""
    prefix = f"{Config.CC_PREFIX}-{date.today().year}-"
    last = conn.execute(select(func.max(T.c.cc_no)).where(T.c.cc_no.like(prefix + "%"))).scalar()
    n = int(last.rsplit("-", 1)[1]) + 1 if last else 1
    return f"{prefix}{n:04d}"


def capa_state(a, today=None):
    today = today or date.today()
    if a.get("done"):
        return "Done"
    if a.get("due") and date.fromisoformat(a["due"]) < today:
        return "Overdue"
    return "Pending"


def sla_info(row, today=None):
    today = today or date.today()
    target_days = SLA_DAYS.get(row["severity"], 10)
    received = row["received_date"]
    end = row["closure_date"] or today
    elapsed = (end - received).days
    pct = round(elapsed / target_days * 100)
    if row["status"] == "Rejected":
        state = "N/A"
    elif row["closure_date"]:
        state = "Met" if elapsed <= target_days else "Missed"
    else:
        state = "Overdue" if elapsed > target_days else "At Risk" if pct >= SLA_AT_RISK_PCT else "On Track"
    return {"targetDays": target_days, "elapsed": elapsed, "pct": pct,
            "targetDate": (received + timedelta(days=target_days)).isoformat(), "state": state,
            "overdueDays": max(0, elapsed - target_days) if not row["closure_date"] else 0}


def serialize(row):
    """DB row -> JSON for the UI."""
    r = dict(row)
    for k in ("received_date", "closure_date"):
        r[k] = r[k].isoformat() if r[k] else None
    for k in ("created_at", "updated_at"):
        r[k] = r[k].isoformat(sep=" ", timespec="minutes") if r[k] else None
    r["is_repeat"] = bool(r["is_repeat"])
    r["attachments"] = r.get("attachments") or []
    from .permissions import analysts_of, team_list
    r["teams"] = [dict(t) for t in team_list(r)]
    r["analysts"] = analysts_of(r)
    r["actions"] = [{**a, "state": capa_state(a)} for a in (r["actions"] or [])]
    r["sla"] = sla_info(row)
    r["is_open"] = r["status"] not in CLOSED_STATUSES
    r.pop("is_deleted", None)
    return r
