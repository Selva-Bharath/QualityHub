-- Quality Hub — PostgreSQL schema (single table).
-- Docker runs this automatically on first start; the app also creates/updates the table itself.

CREATE TABLE IF NOT EXISTS qh_complaints (
  id                   SERIAL PRIMARY KEY,
  cc_no                VARCHAR(30)  NOT NULL UNIQUE,          -- S4C-QH-2026-0001

  -- Intake (PM / Team Manager)
  received_date        DATE         NOT NULL,
  received_via         VARCHAR(30)  NOT NULL DEFAULT 'Email',
  publisher_id         INTEGER      NOT NULL,                 -- cms_db id
  publisher_name       VARCHAR(150) NOT NULL,                 -- snapshot
  job_id               INTEGER      NOT NULL,                 -- cms_db id
  job_number           VARCHAR(100) NOT NULL,                 -- snapshot
  job_pm               VARCHAR(100),                          -- snapshot
  production_stage     VARCHAR(50)  NOT NULL,                 -- from cms_db stages
  chapter              VARCHAR(150),
  severity             VARCHAR(20)  NOT NULL,                 -- Low / Moderate / High
  description          TEXT         NOT NULL,
  team_id              VARCHAR(150),                          -- cms_db users.team, picked by PM
  team_name            VARCHAR(150),                          -- snapshot
  employees            JSON         NOT NULL DEFAULT '[]',    -- ["Suresh R"], added by the team manager
  analyst              VARCHAR(100),
  raised_by            VARCHAR(100) NOT NULL,

  -- Analysis (QA Analyst)
  status               VARCHAR(30)  NOT NULL DEFAULT 'Open',
  root_cause_category  VARCHAR(100),
  root_cause           TEXT,
  impact               TEXT,
  is_repeat            BOOLEAN      NOT NULL DEFAULT FALSE,
  actions              JSON         NOT NULL DEFAULT '[]',    -- [{type,text,owner,due,done,verified}]
  comments             JSON         NOT NULL DEFAULT '[]',    -- [{by,at,text}]
  history              JSON         NOT NULL DEFAULT '[]',    -- [{by,at,text}] audit trail

  closure_date         DATE,
  created_at           TIMESTAMP    NOT NULL DEFAULT now(),
  updated_at           TIMESTAMP    NOT NULL DEFAULT now(),
  is_deleted           BOOLEAN      NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS ix_qh_status    ON qh_complaints (status);
CREATE INDEX IF NOT EXISTS ix_qh_publisher ON qh_complaints (publisher_id);
CREATE INDEX IF NOT EXISTS ix_qh_job       ON qh_complaints (job_id);
CREATE INDEX IF NOT EXISTS ix_qh_analyst   ON qh_complaints (analyst);
CREATE INDEX IF NOT EXISTS ix_qh_received  ON qh_complaints (received_date);

-- Read-only user for cms_db (run on the CMS database server):
-- CREATE USER cms_readonly WITH PASSWORD '...';
-- GRANT CONNECT ON DATABASE cms_db TO cms_readonly;
-- GRANT USAGE ON SCHEMA public TO cms_readonly;
-- GRANT SELECT ON ALL TABLES IN SCHEMA public TO cms_readonly;
