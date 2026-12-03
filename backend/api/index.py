"""Vercel serverless entrypoint — exposes the Flask app as a WSGI function."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app import create_app

app = create_app()
