"""Entry points.
  Dev : python wsgi.py                      -> http://127.0.0.1:5000
  Prod: waitress-serve --host 127.0.0.1 --port 5000 wsgi:app   (behind nginx)
"""
from app import create_app

app = create_app()

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=True)
