from functools import wraps
from flask import session, jsonify


def login_required(handler):
    @wraps(handler)
    def wrapper(*args, **kwargs):
        if not session.get("user_id"):
            return jsonify({"error": "unauthorized"}), 401
        return handler(*args, **kwargs)

    return wrapper
