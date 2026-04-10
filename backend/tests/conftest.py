import os
import pytest
from app import create_app
from app.db import db


@pytest.fixture()
def app():
    os.environ["DATABASE_URL"] = "sqlite://"
    app = create_app()
    app.config.update(
        {
            "TESTING": True,
            "SESSION_COOKIE_SECURE": False,
            "RATELIMIT_STORAGE_URI": "memory://",
        }
    )

    with app.app_context():
        db.create_all()
        yield app
        db.drop_all()


@pytest.fixture()
def client(app):
    return app.test_client()
