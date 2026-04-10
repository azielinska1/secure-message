from flask import request
from ..models import AuditLog
from ..db import db


def log_event(event_type: str, user_id=None, meta=None) -> None:
    entry = AuditLog(
        event_type=event_type,
        user_id=user_id,
        ip=request.remote_addr if request else None,
        meta_json=meta,
    )
    db.session.add(entry)
    db.session.commit()
