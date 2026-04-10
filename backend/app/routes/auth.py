from flask import Blueprint, jsonify, request, session, current_app, make_response
from pydantic import ValidationError
from ..schemas import (
    RegisterRequest,
    LoginRequest,
    TwoFaCodeRequest,
    PasswordForgotRequest,
    PasswordResetRequest,
)
from ..models import User
from ..db import db
from ..services.auth_service import (
    create_user,
    authenticate_user,
    generate_totp_secret,
    totp_provisioning_uri,
    hotp_provisioning_uri,
    verify_totp,
    verify_hotp,
    encrypt_2fa_secret,
    decrypt_2fa_secret,
    create_password_reset,
    consume_password_reset,
)
from ..services.rate_limit_service import ExponentialBackoff
from ..services.audit_service import log_event
from ..security.csrf import generate_csrf_token, validate_csrf
from ..security.session import login_required
from ..security.password import hash_password
from ..extensions import limiter


auth_bp = Blueprint("auth", __name__)


@auth_bp.post("/register")
def register():
    try:
        data = RegisterRequest.model_validate_json(request.data)
    except ValidationError:
        return jsonify({"error": "invalid_request"}), 400

    if User.query.filter_by(username=data.username.lower()).first():
        return jsonify({"error": "username_taken"}), 400

    user = create_user(data.username, data.password)
    log_event("register", user_id=user.id)
    return jsonify({"status": "ok"})


@auth_bp.post("/login")
@limiter.limit(lambda: current_app.config["RATE_LIMIT_LOGIN"])
def login():
    try:
        data = LoginRequest.model_validate_json(request.data)
    except ValidationError:
        return jsonify({"error": "invalid_request"}), 400

    backoff = ExponentialBackoff()
    user = authenticate_user(data.username, data.password)
    if not user:
        backoff.sleep(1)
        return jsonify({"error": "invalid_credentials"}), 401

    # Jeśli 2FA jest włączone - wymagaj weryfikacji kodu
    if user.twofa_enabled:
        session["pending_2fa_user_id"] = str(user.id)
        return jsonify({"status": "2fa_required", "method": user.twofa_method}), 200

    # Jeśli 2FA NIE jest włączone - wymagaj konfiguracji 2FA
    # Tymczasowo zaloguj żeby umożliwić konfigurację
    session["user_id"] = str(user.id)
    session["requires_2fa_setup"] = True
    session.permanent = True
    csrf_token = generate_csrf_token()
    response = make_response(jsonify({"status": "2fa_setup_required", "user_id": str(user.id)}))
    response.set_cookie(
        current_app.config["CSRF_COOKIE_NAME"],
        csrf_token,
        httponly=False,
        secure=True,
        samesite="Strict",
    )
    return response


@auth_bp.post("/verify-2fa")
@limiter.limit(lambda: current_app.config["RATE_LIMIT_LOGIN"])
def verify_2fa_code():
    pending_user_id = session.get("pending_2fa_user_id")
    if not pending_user_id:
        return jsonify({"error": "no_pending_2fa"}), 400

    try:
        data = TwoFaCodeRequest.model_validate_json(request.data)
    except ValidationError:
        return jsonify({"error": "invalid_request"}), 400

    user = User.query.get(pending_user_id)
    if not user:
        return jsonify({"error": "invalid_credentials"}), 401

    secret = decrypt_2fa_secret(user.twofa_secret_enc)
    backoff = ExponentialBackoff()

    if user.twofa_method == "hotp":
        valid, new_counter = verify_hotp(secret, data.code, user.twofa_counter or 0)
        if not valid:
            backoff.sleep(1)
            return jsonify({"error": "invalid_code"}), 401
        user.twofa_counter = new_counter
        db.session.commit()
    else:
        if not verify_totp(secret, data.code):
            backoff.sleep(1)
            return jsonify({"error": "invalid_code"}), 401

    # 2FA zweryfikowane - zaloguj użytkownika
    session.pop("pending_2fa_user_id", None)
    session["user_id"] = str(user.id)
    session.permanent = True
    csrf_token = generate_csrf_token()
    response = make_response(jsonify({"status": "ok", "user_id": str(user.id)}))
    response.set_cookie(
        current_app.config["CSRF_COOKIE_NAME"],
        csrf_token,
        httponly=False,
        secure=True,
        samesite="Strict",
    )
    log_event("login", user_id=user.id)
    return response


@auth_bp.get("/2fa/status")
@login_required
def get_2fa_status():
    user = User.query.get(session["user_id"])
    if not user:
        return jsonify({"error": "unauthorized"}), 401
    return jsonify({
        "enabled": user.twofa_enabled,
        "method": user.twofa_method if user.twofa_enabled else None
    })


@auth_bp.post("/logout")
@login_required
def logout():
    if not validate_csrf():
        return jsonify({"error": "csrf_failed"}), 403
    session.clear()
    return jsonify({"status": "ok"})


@auth_bp.post("/2fa/setup")
@login_required
def setup_2fa():
    user = User.query.get(session["user_id"])
    if not user:
        return jsonify({"error": "unauthorized"}), 401

    payload = request.get_json(silent=True) or {}
    method = payload.get("method", "totp").lower()
    if method not in ("totp", "hotp"):
        method = "totp"

    secret = generate_totp_secret()
    session["pending_2fa_secret"] = secret
    session["pending_2fa_method"] = method
    session.modified = True
    
    current_app.logger.info(f"2FA setup: secret={secret}, method={method}, session_id={session.get('user_id')}")

    if method == "hotp":
        provisioning_uri = hotp_provisioning_uri(secret, user.username, 0)
    else:
        provisioning_uri = totp_provisioning_uri(secret, user.username)

    return jsonify(
        {
            "secret": secret,
            "method": method,
            "provisioning_uri": provisioning_uri,
        }
    )


@auth_bp.post("/2fa/enable")
@login_required
def enable_2fa():
    if not validate_csrf():
        return jsonify({"error": "csrf_failed"}), 403

    try:
        data = TwoFaCodeRequest.model_validate_json(request.data)
    except ValidationError:
        return jsonify({"error": "invalid_request"}), 400

    secret = session.get("pending_2fa_secret")
    method = session.get("pending_2fa_method", "totp")
    current_app.logger.info(f"2FA enable: session keys={list(session.keys())}, secret_exists={secret is not None}")
    if not secret:
        current_app.logger.error("No pending_2fa_secret in session")
        return jsonify({"error": "no_pending_2fa"}), 400

    current_app.logger.info(f"Verifying 2FA code: {data.code} with method: {method}")

    # Verify code based on method
    if method == "hotp":
        valid, new_counter = verify_hotp(secret, data.code, 0)
        if not valid:
            current_app.logger.error("HOTP verification failed")
            return jsonify({"error": "invalid_code"}), 400
    else:
        import pyotp
        totp = pyotp.TOTP(secret)
        current_app.logger.info(f"Expected TOTP code: {totp.now()}, received: {data.code}")
        if not verify_totp(secret, data.code):
            current_app.logger.error("TOTP verification failed")
            return jsonify({"error": "invalid_code"}), 400
        new_counter = 0

    user = User.query.get(session["user_id"])
    user.twofa_enabled = True
    user.twofa_method = method
    user.twofa_secret_enc = encrypt_2fa_secret(secret)
    user.twofa_counter = new_counter
    db.session.commit()
    session.pop("pending_2fa_secret", None)
    session.pop("pending_2fa_method", None)

    return jsonify({"status": "ok"})


@auth_bp.post("/password/forgot")
@limiter.limit(lambda: current_app.config["RATE_LIMIT_RESET"])
def password_forgot():
    try:
        data = PasswordForgotRequest.model_validate_json(request.data)
    except ValidationError:
        return jsonify({"status": "ok"})

    user = User.query.filter_by(username=data.username.lower()).first()
    if user:
        token = create_password_reset(user)
        reset_link = f"https://localhost/reset?token={token}"
        # W komunikatorze nie ma emaila - token musi być pokazany użytkownikowi w inny sposób
        log_event("password_forgot", user_id=user.id)

    return jsonify({"status": "ok"})


@auth_bp.post("/password/reset")
@limiter.limit(lambda: current_app.config["RATE_LIMIT_RESET"])
def password_reset():
    try:
        data = PasswordResetRequest.model_validate_json(request.data)
    except ValidationError:
        return jsonify({"error": "invalid_request"}), 400

    reset = consume_password_reset(data.token)
    if not reset:
        return jsonify({"error": "invalid_token"}), 400

    user = User.query.get(reset.user_id)
    if not user:
        return jsonify({"error": "invalid_token"}), 400

    user.password_hash = hash_password(data.new_password)
    db.session.commit()
    session.clear()
    log_event("password_reset", user_id=user.id)

    return jsonify({"status": "ok"})
