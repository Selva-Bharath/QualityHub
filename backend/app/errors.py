from flask import jsonify


class ApiError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.message = message
        self.status = status


def register_error_handlers(app):
    @app.errorhandler(ApiError)
    def _api_error(e):
        return jsonify(error=e.message), e.status

    @app.errorhandler(404)
    def _nf(_):
        return jsonify(error="Not found"), 404

    @app.errorhandler(500)
    def _ise(_):
        return jsonify(error="Server error"), 500
