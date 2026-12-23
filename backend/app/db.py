from sqlalchemy import create_engine, inspect, text

from .models import metadata

_engines = {"qh": None, "cms": None, "people": None}


def init_db(app):
    qh_url = app.config["QH_DB_URL"]
    _engines["qh"] = create_engine(qh_url, pool_pre_ping=True, pool_recycle=3600)
    metadata.create_all(_engines["qh"])  # creates qh_complaints if missing
    _add_missing_columns(_engines["qh"])

    cms_url = app.config["CMS_DB_URL"]
    _engines["cms"] = create_engine(cms_url, pool_pre_ping=True, pool_recycle=3600) if cms_url else None
    app.logger.info("cms_db: %s", "connected" if cms_url else "DEMO DATA")

    ph_url = app.config.get("PEOPLEHUB_DB_URL")
    _engines["people"] = create_engine(ph_url, pool_pre_ping=True, pool_recycle=3600) if ph_url else None
    app.logger.info("peoplehub_db: %s", "connected" if ph_url else "not set (no reporting hierarchy)")


def _add_missing_columns(engine):
    """New nullable columns are added to an existing qh_complaints table automatically."""
    from .models import complaints
    have = {c["name"] for c in inspect(engine).get_columns("qh_complaints")}
    with engine.begin() as conn:
        for col in complaints.columns:
            if col.name not in have and col.nullable:
                conn.execute(text(f"ALTER TABLE qh_complaints ADD COLUMN {col.name} "
                                  f"{col.type.compile(engine.dialect)} NULL"))


def qh():
    return _engines["qh"]


def cms():
    return _engines["cms"]


def cms_is_demo():
    return _engines["cms"] is None


def people():
    return _engines["people"]
