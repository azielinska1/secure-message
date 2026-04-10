import base64
from flask import Blueprint, jsonify, session
from ..models import Attachment, MessageRecipient
from ..security.session import login_required


attachments_bp = Blueprint("attachments", __name__)


@attachments_bp.get("/<attachment_id>/download")
@login_required
def download_attachment(attachment_id: str):
    user_id = session["user_id"]
    attachment = Attachment.query.get(attachment_id)
    if not attachment:
        return jsonify({"error": "not_found"}), 404

    recipient = MessageRecipient.query.filter_by(
        message_id=attachment.message_id, recipient_id=user_id, deleted_at=None
    ).first()
    if not recipient:
        return jsonify({"error": "not_found"}), 404

    return jsonify(
        {
            "id": str(attachment.id),
            "ciphertext": base64.b64encode(attachment.ciphertext).decode("utf-8"),
            "nonce": base64.b64encode(attachment.nonce).decode("utf-8"),
            "hash": attachment.hash,
            "size_bytes": attachment.size_bytes,
        }
    )
