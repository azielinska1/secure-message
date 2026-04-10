from flask import Flask
from flask_cors import CORS
from .config import Config
from .db import db
from .extensions import limiter
from .routes.auth import auth_bp
from .routes.keys import keys_bp
from .routes.messages import messages_bp
from .routes.attachments import attachments_bp
from .security.headers import apply_security_headers


def create_app() -> Flask:
    app = Flask(__name__)
    app.config.from_object(Config())

    db.init_app(app)
    limiter.init_app(app)

    # Create tables if they don't exist
    with app.app_context():
        db.create_all()

    CORS(
        app,
        origins=app.config["CORS_ALLOWED_ORIGINS"],
        supports_credentials=True,
    )

    app.register_blueprint(auth_bp, url_prefix="/api/v1/auth")
    app.register_blueprint(keys_bp, url_prefix="/api/v1/keys")
    app.register_blueprint(messages_bp, url_prefix="/api/v1/messages")
    app.register_blueprint(attachments_bp, url_prefix="/api/v1/attachments")

    app.after_request(apply_security_headers)

    return app
