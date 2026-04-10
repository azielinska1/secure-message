import os
from datetime import timedelta


class Config:
    def __init__(self) -> None:
        self.SQLALCHEMY_DATABASE_URI = os.getenv("DATABASE_URL", "sqlite:///dev.db")
        self.SQLALCHEMY_TRACK_MODIFICATIONS = False
        self.SECRET_KEY = os.getenv("FLASK_SECRET_KEY", "dev-secret")
        self.SESSION_COOKIE_HTTPONLY = True
        self.SESSION_COOKIE_SECURE = True
        self.SESSION_COOKIE_SAMESITE = "Strict"
        self.PERMANENT_SESSION_LIFETIME = timedelta(hours=12)
        self.CSRF_COOKIE_NAME = "csrf_token"
        self.CORS_ALLOWED_ORIGINS = os.getenv("CORS_ALLOWED_ORIGINS", "https://localhost").split(","
        )
        self.SERVER_MASTER_KEY = os.getenv("SERVER_MASTER_KEY", "dev-master-key")
        self.MAX_CONTENT_LENGTH = 25 * 1024 * 1024
        self.JSONIFY_PRETTYPRINT_REGULAR = False
        self.RATE_LIMIT_DEFAULT = "200 per day"
        self.RATE_LIMIT_LOGIN = "5 per minute"
        self.RATE_LIMIT_RESET = "5 per hour"
        self.PASSWORD_MIN_LENGTH = 12
        self.PASSWORD_MAX_LENGTH = 128
        self.TOTP_ISSUER = os.getenv("TOTP_ISSUER", "SecureMessenger")
        self.RESET_TOKEN_TTL_MINUTES = 20
        self.MAIL_MODE = os.getenv("MAIL_MODE", "console")
        self.MAIL_FROM = os.getenv("MAIL_FROM", "noreply@example.com")
        self.MAIL_SMTP_HOST = os.getenv("MAIL_SMTP_HOST", "")
        self.MAIL_SMTP_PORT = int(os.getenv("MAIL_SMTP_PORT", "587"))
        self.MAIL_SMTP_USER = os.getenv("MAIL_SMTP_USER", "")
        self.MAIL_SMTP_PASS = os.getenv("MAIL_SMTP_PASS", "")
