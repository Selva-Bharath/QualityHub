"""Insert a few sample complaints (only if the table is empty).
Usage: python seed.py
"""
from datetime import date, timedelta

from sqlalchemy import func, insert, select

from app import cms_repository as cms
from app import create_app, db
from app.models import complaints as T

today = date.today()
d = lambda n: today - timedelta(days=n)
H = lambda by, txt: {"by": by, "at": "seed", "text": txt}

SAMPLES = [
    # (days ago, job_id, stage, severity, description, status, analyst, raised_by, extra)
    (120, 101, "Copyediting", "Moderate", "Per the most recent instructions, symbols were not updated in all chapters.",
     "Resolved", "Aravind K", "Aravind K",
     dict(root_cause_category="Instruction missed", root_cause="Latest instruction overlooked.", impact="Client rework",
          employees=["Suresh R"], closure_date=d(111),
          actions=[{"type": "Corrective", "text": "Symbols updated across all chapters", "owner": "Suresh R",
                    "due": d(114).isoformat(), "done": d(115).isoformat(), "verified": True}])),
    (90, 401, "Alt-text", "High", "JBL raised concerns that the alt-text is missing DEIB context.",
     "CAPA Pending", "Ramya", "Karuna",
     dict(root_cause_category="Training gap", root_cause="DEIB guideline update missed.", impact="Accessibility non-compliance",
          employees=["Priya L"],
          actions=[{"type": "Corrective", "text": "Update all alt-text entries", "owner": "Priya L",
                    "due": d(5).isoformat(), "done": None, "verified": False},
                   {"type": "Preventive", "text": "Mandatory DEIB alt-text training", "owner": "Maha",
                    "due": (today + timedelta(days=15)).isoformat(), "done": None, "verified": False}])),
    (20, 502, "Copyediting", "Moderate", "Style, formatting, and consistency issues in Ch 7–9.",
     "Investigating", "Ramya", "Gaja", dict(employees=["Divya M"])),
    (12, 402, "Tagging-SF", "Moderate", "Images are placed two times in the SF file.", "Open", None, "Karuna", {}),
    (6, 901, "Tagging-SF", "High", "InDesign file not available in PageMajik; due today.", "Open", "Madhu", "Karuna", {}),
    (2, 501, "Alt-text", "Moderate", "Image is missing alt text.", "Open", None, "Nandini", {}),
]

app = create_app()
with app.app_context(), db.qh().begin() as c:
    if c.execute(select(func.count()).select_from(T)).scalar():
        print("qh_complaints is not empty — nothing seeded.")
    else:
        for i, (ago, jid, stage, sev, desc, status, analyst, by, extra) in enumerate(SAMPLES, 1):
            job, pub = cms.job(jid), None
            pub = cms.publisher(job["pub"])
            rec = d(ago)
            team = cms.team({"Copyediting": 1, "Indexing": 2, "Alt-text": 3, "Tagging-SF": 4}.get(stage, 1))
            c.execute(insert(T).values(
                cc_no=f"S4C-QH-{rec.year}-{i:04d}", received_date=rec, received_via="Email",
                publisher_id=pub["id"], publisher_name=pub["name"], job_id=job["id"], job_number=job["no"],
                job_pm=job["pm"], production_stage=stage, team_id=team["id"], team_name=team["name"], severity=sev, description=desc, analyst=analyst,
                raised_by=by, status=status, is_repeat=False, comments=[],
                history=[H(by, "Complaint raised (seed)")],
                **{"employees": [], "actions": [], **extra}))
        print(f"Seeded {len(SAMPLES)} complaints.")
