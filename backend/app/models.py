"""Quality Hub storage: ONE table, one row per complaint (like the Excel register).

Publisher / job / PM names are copied in at intake (snapshot), so reports never
need a cross-database join to cms_db. CAPA actions, comments and the audit
history live in JSON columns of the same row.
"""
from sqlalchemy import (JSON, Boolean, Column, Date, DateTime, Index, Integer, MetaData,
                        String, Table, Text, func)

metadata = MetaData()

complaints = Table(
    "qh_complaints", metadata,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("cc_no", String(30), nullable=False, unique=True),

    # --- Intake (PM / Admin) ---
    Column("received_date", Date, nullable=False),
    Column("received_via", String(30), nullable=False, default="Email"),
    Column("publisher_id", Integer, nullable=False),          # cms_db id
    Column("publisher_name", String(150), nullable=False),    # snapshot
    Column("job_id", Integer, nullable=False),                # cms_db id
    Column("job_number", String(100), nullable=False),        # snapshot
    Column("job_pm", String(100)),                            # snapshot, used for PM visibility
    Column("production_stage", String(50), nullable=False),
    Column("chapter", String(150)),
    Column("client_contact", String(200)),                    # who at the publisher sent it
    Column("severity", String(20), nullable=False),
    Column("description", Text, nullable=False),
    Column("team_id", String(150)),                           # cms_db users.team (picked by PM)
    Column("team_name", String(150)),                         # snapshot (first team)
    # several responsible teams, one analyst each: [{id, name, analyst}]  (team_id / analyst = the first)
    Column("teams", JSON, default=list),
    Column("employees", JSON, nullable=False, default=list),  # ["Suresh R", ...] added by the team's manager
    Column("analyst", String(100)),
    Column("raised_by", String(100), nullable=False),

    # --- Analysis (QA Analyst) ---
    Column("status", String(30), nullable=False, default="Open"),
    Column("root_cause_category", String(500)),  # "A, B" when several
    Column("root_cause", Text),
    Column("impact", Text),
    Column("is_repeat", Boolean, nullable=False, default=False),
    Column("repeat_of", String(30)),  # previous CC No. when this is a repeat issue

    # [{type, text, owner, due, done, verified}]
    Column("actions", JSON, nullable=False, default=list),
    # [{by, at, text}]
    Column("comments", JSON, nullable=False, default=list),
    # [{by, at, text}]  audit trail
    Column("history", JSON, nullable=False, default=list),
    # [{id, name, size, type, by, at}]  files saved under UPLOAD_DIR/<complaint id>/
    Column("attachments", JSON, default=list),

    Column("closure_date", Date),
    Column("created_at", DateTime, nullable=False, server_default=func.now()),
    Column("updated_at", DateTime, nullable=False, server_default=func.now(), onupdate=func.now()),
    Column("is_deleted", Boolean, nullable=False, default=False),

    Index("ix_qh_status", "status"),
    Index("ix_qh_publisher", "publisher_id"),
    Index("ix_qh_job", "job_id"),
    Index("ix_qh_analyst", "analyst"),
    Index("ix_qh_received", "received_date"),
)
