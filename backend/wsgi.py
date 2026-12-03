"""WSGI entrypoint for production servers (gunicorn on Render).

Local development keeps using `python app.py`; production imports the
Flask application object from here.
"""
from app import create_app

app = create_app()
