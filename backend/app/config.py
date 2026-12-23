import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


class Config:
    QH_DB_URL = os.getenv("QH_DB_URL") or f"sqlite:///{BASE_DIR / 'qualityhub_dev.db'}"
    CMS_DB_URL = os.getenv("CMS_DB_URL") or None  # None -> demo data
    # PeopleHub employees.reporting_manager_id -> who reports to whom (read only)
    PEOPLEHUB_DB_URL = os.getenv("PEOPLEHUB_DB_URL") or None
    CC_PREFIX = os.getenv("CC_PREFIX", "S4C-QH")
    CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")]
    MAX_CONTENT_LENGTH = 20 * 1024 * 1024  # one upload request
    # Team heads + stage->team links (one JSON file; the DB has only qh_complaints)
    SETTINGS_FILE = os.getenv("SETTINGS_FILE") or os.path.join(os.path.dirname(os.path.dirname(__file__)), "data", "qh_settings.json")
    UPLOAD_DIR = os.getenv("UPLOAD_DIR") or os.path.join(os.path.dirname(os.path.dirname(__file__)), "uploads")
    SECRET_KEY = os.getenv("SECRET_KEY", "dev-only-change-me")      # signs our session tokens
    TOKEN_HOURS = int(os.getenv("TOKEN_HOURS", "10"))
    # Ninja Inkflow -> Quality Hub single sign-on
    SSO_SHARED_SECRET = os.getenv("SSO_SHARED_SECRET", "")           # same value in Inkflow
    SSO_MAX_AGE = int(os.getenv("SSO_MAX_AGE", "300"))               # seconds a signed link is valid
    SSO_ALLOW_UNSIGNED = os.getenv("SSO_ALLOW_UNSIGNED", "0") == "1" # DEMO ONLY: trust plain ?uid=&name=


# ---- Masters (move to DB tables later if admins must edit them) ----
MASTERS = {
    # Production stages, teams and employees come from cms_db (cms_repository.py).
    "severities": ["Low", "Moderate", "High"],
    "rootCauses": ["Instruction missed", "Oversight / Human error", "Tool / Technical issue", "Automation issue",
                   "Communication gap", "Style inconsistency", "Training gap", "Client-side change"],
    "statuses": ["Open", "Investigating", "CAPA Pending", "Resolved", "Reopened", "Rejected"],
    "receivedVia": ["Email", "Client Portal", "Phone Call", "Meeting"],
    "actionTypes": ["Corrective", "Preventive"],
}

# Root cause category -> people added to "Employees involved" automatically. Nobody is named here:
#   lead    = cms users whose designation matches (e.g. Murali B, "Manager - Automation")
#   members = the lead's direct reportees in PeopleHub whose designation matches
#             (e.g. Selva Bharath P / Hemamalini K, "... Software Developer")
AUTO_EMPLOYEES = {
    "Automation issue": {
        "lead": os.getenv("AUTOMATION_LEAD_DESIGNATION", "manager%automation%"),
        "members": os.getenv("AUTOMATION_MEMBER_DESIGNATION", "%software%"),
    },
}

# Closure SLA in days, by severity. "At Risk" when 75% used.
_SLA = int(os.getenv("SLA_DAYS", "3"))
SLA_DAYS = {"High": _SLA, "Moderate": _SLA, "Low": _SLA}  # same for every severity
SLA_AT_RISK_PCT = 75

# Workflow: allowed next statuses
NEXT_STATUS = {
    "Open": ["Investigating", "Rejected"],
    "Investigating": ["CAPA Pending", "Rejected"],
    "CAPA Pending": ["Resolved"],
    "Resolved": ["Reopened"],
    "Reopened": ["Investigating"],
    "Rejected": ["Reopened"],
}
CLOSED_STATUSES = ("Resolved", "Rejected")
