import base64
from datetime import datetime
from flask import Blueprint, jsonify, request, session
from pydantic import ValidationError
from ..schemas import SendMessageRequest
from ..models import Message, MessageRecipient, Attachment, User
from ..db import db
from ..security.session import login_required
from ..security.csrf import validate_csrf


messages_bp = Blueprint("messages", __name__)


@messages_bp.before_request
def enforce_csrf():
    if request.method in {"POST", "PUT", "PATCH", "DELETE"}:
        if not validate_csrf():
            return jsonify({"error": "csrf_failed"}), 403


@messages_bp.get("/inbox")
@login_required
def inbox():
    user_id = session["user_id"]
    rows = (
        db.session.query(MessageRecipient, Message, User)
        .join(Message, Message.id == MessageRecipient.message_id)
        .join(User, User.id == Message.sender_id)
        .filter(MessageRecipient.recipient_id == user_id, MessageRecipient.deleted_at.is_(None))
        .order_by(Message.created_at.desc())
        .all()
    )

    result = [
        {
            "message_id": str(recipient.message_id),
            "recipient_id": str(recipient.recipient_id),
            "sender_id": str(message.sender_id),
            "sender_username": sender.username,
            "created_at": message.created_at.isoformat() if message.created_at else None,
            "is_read": recipient.is_read,
            "read_at": recipient.read_at.isoformat() if recipient.read_at else None,
        }
        for recipient, message, sender in rows
    ]

    return jsonify({"messages": result})


@messages_bp.get("/sent")
@login_required
def sent():
    """Lista wysłanych wiadomości przez zalogowanego użytkownika."""
    user_id = session["user_id"]
    
    # Pobierz wiadomości wysłane przez użytkownika
    messages = (
        Message.query
        .filter(Message.sender_id == user_id)
        .order_by(Message.created_at.desc())
        .all()
    )
    
    result = []
    for message in messages:
        # Pobierz odbiorców wiadomości
        recipients = (
            db.session.query(MessageRecipient, User)
            .join(User, User.id == MessageRecipient.recipient_id)
            .filter(MessageRecipient.message_id == message.id)
            .all()
        )
        
        recipient_names = [user.username for _, user in recipients]
        
        result.append({
            "message_id": str(message.id),
            "sender_id": str(message.sender_id),
            "recipients": recipient_names,
            "created_at": message.created_at.isoformat() if message.created_at else None,
        })
    
    return jsonify({"messages": result})


@messages_bp.post("/send")
@login_required
def send_message():
    try:
        data = SendMessageRequest.model_validate_json(request.data)
    except ValidationError:
        return jsonify({"error": "invalid_request"}), 400

    sender_id = session["user_id"]
    message = Message(
        sender_id=sender_id,
        ciphertext=base64.b64decode(data.ciphertext),
        nonce=base64.b64decode(data.nonce),
        signature=base64.b64decode(data.signature),
    )
    db.session.add(message)
    db.session.flush()  # Get message.id before using it in recipients

    for recipient in data.recipients:
        mr = MessageRecipient(
            message_id=message.id,
            recipient_id=recipient.recipient_id,
            envelope=base64.b64decode(recipient.envelope),
        )
        db.session.add(mr)

    if data.attachments:
        for attachment in data.attachments:
            att = Attachment(
                message_id=message.id,
                filename_enc=base64.b64decode(attachment.filename_enc),
                ciphertext=base64.b64decode(attachment.ciphertext),
                nonce=base64.b64decode(attachment.nonce),
                hash=attachment.hash,
                size_bytes=attachment.size_bytes,
            )
            db.session.add(att)

    db.session.commit()
    return jsonify({"status": "ok", "message_id": str(message.id)})


@messages_bp.get("/<message_id>")
@login_required
def get_message(message_id: str):
    user_id = session["user_id"]
    
    # Sprawdź czy użytkownik jest odbiorcą
    recipient = MessageRecipient.query.filter_by(
        message_id=message_id, recipient_id=user_id, deleted_at=None
    ).first()
    
    # Sprawdź czy użytkownik jest nadawcą
    message = Message.query.get(message_id)
    if not message:
        return jsonify({"error": "not_found"}), 404
    
    is_sender = str(message.sender_id) == user_id
    
    if not recipient and not is_sender:
        return jsonify({"error": "not_found"}), 404

    sender = User.query.get(message.sender_id)
    attachments = Attachment.query.filter_by(message_id=message_id).all()
    
    # Pobierz listę odbiorców
    recipients_data = (
        db.session.query(MessageRecipient, User)
        .join(User, User.id == MessageRecipient.recipient_id)
        .filter(MessageRecipient.message_id == message_id)
        .all()
    )

    response_data = {
        "message_id": str(message.id),
        "sender_id": str(message.sender_id),
        "sender_username": sender.username if sender else "Nieznany",
        "is_sender": is_sender,
        "recipients": [
            {"recipient_id": str(r.recipient_id), "username": u.username}
            for r, u in recipients_data
        ],
        "ciphertext": base64.b64encode(message.ciphertext).decode("utf-8"),
        "nonce": base64.b64encode(message.nonce).decode("utf-8"),
        "signature": base64.b64encode(message.signature).decode("utf-8"),
        "attachments": [
            {
                "id": str(att.id),
                "filename_enc": base64.b64encode(att.filename_enc).decode("utf-8"),
                "nonce": base64.b64encode(att.nonce).decode("utf-8"),
                "hash": att.hash,
                "size_bytes": att.size_bytes,
            }
            for att in attachments
        ],
    }
    
    # Dodaj envelope tylko jeśli użytkownik jest odbiorcą
    if recipient:
        response_data["recipient_id"] = str(recipient.recipient_id)
        response_data["envelope"] = base64.b64encode(recipient.envelope).decode("utf-8")

    return jsonify(response_data)


@messages_bp.post("/<message_id>/read")
@login_required
def mark_read(message_id: str):
    user_id = session["user_id"]
    recipient = MessageRecipient.query.filter_by(
        message_id=message_id, recipient_id=user_id, deleted_at=None
    ).first()
    if not recipient:
        return jsonify({"error": "not_found"}), 404

    recipient.is_read = True
    recipient.read_at = datetime.utcnow()
    db.session.commit()

    return jsonify({"status": "ok"})


@messages_bp.delete("/<message_id>")
@login_required
def delete_message(message_id: str):
    user_id = session["user_id"]
    recipient = MessageRecipient.query.filter_by(
        message_id=message_id, recipient_id=user_id, deleted_at=None
    ).first()
    if not recipient:
        return jsonify({"error": "not_found"}), 404

    recipient.deleted_at = datetime.utcnow()
    db.session.commit()

    return jsonify({"status": "ok"})
