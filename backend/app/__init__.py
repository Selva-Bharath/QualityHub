from datetime import date, datetime

from flask import Flask
from flask.json.provider import DefaultJSONProvider
from flask_cors import CORS

from . import db
from .config import Config
from .errors import register_error_handlers


class JSONProvider(DefaultJSONProvider):
    @staticmethod
    def default(o):
        if isinstance(o, (date, datetime)):
            return o.isoformat()
        return DefaultJSONProvider.default(o)


def create_app(config=Config):
    app = Flask(__name__)
    app.config.from_object(config)
    app.json = JSONProvider(app)

    db.init_db(app)
    CORS(app, resources={r"/api/*": {"origins": app.config["CORS_ORIGINS"]}})  # dev only; nginx is same-origin
    register_error_handlers(app)

    from .routes.auth import bp as auth_bp
    from .routes.complaints import bp as complaints_bp
    from .routes.lookups import bp as lookups_bp
    app.register_blueprint(auth_bp, url_prefix="/api/auth")
    app.register_blueprint(lookups_bp, url_prefix="/api")
    app.register_blueprint(complaints_bp, url_prefix="/api/complaints")
    return app
