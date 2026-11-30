"""Vercel Serverless Function entrypoint for Mehfil FastAPI backend."""

import os
import sys

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "backend"))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app.db.database import init_db  # noqa: E402
from app.main import app  # noqa: E402

# Ensure tables exist even when ASGI lifespan is skipped in serverless cold starts
init_db()
