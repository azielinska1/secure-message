from flask import Blueprint, jsonify, request, session
from pydantic import ValidationError
from uuid import UUID
from ..schemas import PublishKeysRequest
from ..models import User
from ..db import db
from ..security.session import login_required
from ..security.csrf import validate_csrf


keys_bp = Blueprint("keys", __name__)


@keys_bp.before_request
def enforce_csrf():
    if request.method in {"POST", "PUT", "PATCH", "DELETE"}:
        if not validate_csrf():
            return jsonify({"error": "csrf_failed"}), 403


@keys_bp.post("/publish")
@login_required
def publish_keys():
    try:
        data = PublishKeysRequest.model_validate_json(request.data)
    except ValidationError:
        return jsonify({"error": "invalid_request"}), 400

    user = User.query.get(session["user_id"])
    
    # Nie pozwól na nadpisanie istniejących kluczy bez wymuszenia
    force = request.args.get("force", "false").lower() == "true"
    if user.public_key_x25519 and not force:
        return jsonify({
            "error": "keys_already_published",
            "message": "Klucze są już opublikowane. Nadpisanie spowoduje utratę dostępu do starych wiadomości."
        }), 409
    
    user.public_key_x25519 = data.public_key_x25519
    user.public_key_ed25519 = data.public_key_ed25519
    db.session.commit()

    return jsonify({"status": "ok"})


@keys_bp.get("/<identifier>")
@login_required
def get_keys(identifier: str):
    # First try by username
    user = User.query.filter_by(username=identifier.lower()).first()
    
    # If not found, try by UUID (only if it's a valid UUID format)
    if not user:
        try:
            uuid_obj = UUID(identifier)
            user = User.query.get(uuid_obj)
        except (ValueError, AttributeError):
            pass
    
    if not user:
        return jsonify({"error": "not_found"}), 404

    return jsonify(
        {
            "user_id": str(user.id),
            "username": user.username,
            "public_key_x25519": user.public_key_x25519,
            "public_key_ed25519": user.public_key_ed25519,
        }
    )


@keys_bp.get("/search/<query>")
@login_required
def search_users(query: str):
    """Search for users by username prefix (min 2 characters)"""
    if len(query) < 2:
        return jsonify({"users": []})
    
    current_user_id = session.get("user_id")
    users = User.query.filter(
        User.username.ilike(f"{query.lower()}%"),
        User.id != current_user_id  # Exclude current user
    ).limit(10).all()
    
    return jsonify({
        "users": [
            {"username": u.username, "has_keys": bool(u.public_key_x25519)}
            for u in users
        ]
    })
