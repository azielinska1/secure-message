import base64
import hashlib
import secrets
from datetime import datetime, timedelta
from typing import Optional
import pyotp
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from flask import current_app
from ..models import User, PasswordReset
from ..db import db
from ..security.password import hash_password, verify_password


_DEF_SALT = b"securemaillite-2fa"


def _derive_key(master_key: str) -> bytes:
    hkdf = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=_DEF_SALT,
        info=b"2fa-secret",
    )
    return hkdf.derive(master_key.encode("utf-8"))


def encrypt_2fa_secret(secret: str) -> bytes:
    key = _derive_key(current_app.config["SERVER_MASTER_KEY"])
    aesgcm = AESGCM(key)
    nonce = secrets.token_bytes(12)
    ciphertext = aesgcm.encrypt(nonce, secret.encode("utf-8"), None)
    return nonce + ciphertext


def decrypt_2fa_secret(blob: bytes) -> str:
    key = _derive_key(current_app.config["SERVER_MASTER_KEY"])
    aesgcm = AESGCM(key)
    nonce = blob[:12]
    ciphertext = blob[12:]
    return aesgcm.decrypt(nonce, ciphertext, None).decode("utf-8")


def create_user(username: str, password: str) -> User:
    user = User(username=username.lower(), password_hash=hash_password(password))
    db.session.add(user)
    db.session.commit()
    return user


def authenticate_user(username: str, password: str) -> Optional[User]:
    user = User.query.filter_by(username=username.lower()).first()
    if not user:
        return None
    if verify_password(password, user.password_hash):
        return user
    return None


def generate_totp_secret() -> str:
    return pyotp.random_base32()


def totp_provisioning_uri(secret: str, username: str) -> str:
    issuer = current_app.config["TOTP_ISSUER"]
    return pyotp.totp.TOTP(secret).provisioning_uri(name=username, issuer_name=issuer)


def hotp_provisioning_uri(secret: str, username: str, counter: int = 0) -> str:
    issuer = current_app.config["TOTP_ISSUER"]
    return pyotp.hotp.HOTP(secret).provisioning_uri(name=username, issuer_name=issuer, initial_count=counter)


def verify_totp(secret: str, code: str) -> bool:
    return pyotp.TOTP(secret).verify(code, valid_window=2)


def verify_hotp(secret: str, code: str, counter: int) -> tuple[bool, int]:
    """Verify HOTP code and return (valid, new_counter)"""
    hotp = pyotp.HOTP(secret)
    # Check current counter and a few ahead (in case of desync)
    for i in range(10):
        if hotp.verify(code, counter + i):
            return True, counter + i + 1
    return False, counter


def create_password_reset(user: User) -> str:
    token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    ttl = timedelta(minutes=current_app.config["RESET_TOKEN_TTL_MINUTES"])
    reset = PasswordReset(
        user_id=user.id,
        token_hash=token_hash,
        expires_at=datetime.utcnow() + ttl,
    )
    db.session.add(reset)
    db.session.commit()
    return token


def consume_password_reset(token: str) -> Optional[PasswordReset]:
    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    reset = PasswordReset.query.filter_by(token_hash=token_hash, used_at=None).first()
    if not reset:
        return None
    if reset.expires_at < datetime.utcnow():
        return None
    reset.used_at = datetime.utcnow()
    db.session.commit()
    return reset
