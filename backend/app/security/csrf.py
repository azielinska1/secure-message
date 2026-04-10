import secrets
from flask import request, current_app


def generate_csrf_token() -> str:
    return secrets.token_urlsafe(32)


def validate_csrf() -> bool:
    cookie_name = current_app.config["CSRF_COOKIE_NAME"]
    cookie_token = request.cookies.get(cookie_name)
    header_token = request.headers.get("X-CSRF-Token")
    return bool(cookie_token and header_token and cookie_token == header_token)
