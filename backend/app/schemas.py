from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional
import re


class BaseRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")


class RegisterRequest(BaseRequest):
    username: str = Field(min_length=3, max_length=32, pattern=r"^[a-zA-Z0-9_]+$")
    password: str = Field(min_length=12, max_length=128)


class LoginRequest(BaseRequest):
    username: str = Field(min_length=3, max_length=32)
    password: str = Field(min_length=1, max_length=128)


class TwoFaCodeRequest(BaseRequest):
    code: str = Field(min_length=6, max_length=8)


class PasswordForgotRequest(BaseRequest):
    username: str = Field(min_length=3, max_length=32)


class PasswordResetRequest(BaseRequest):
    token: str = Field(min_length=32, max_length=128)
    new_password: str = Field(min_length=12, max_length=128)


class PublishKeysRequest(BaseRequest):
    public_key_x25519: str = Field(min_length=32, max_length=512)
    public_key_ed25519: str = Field(min_length=32, max_length=512)


class MessageRecipientEnvelope(BaseModel):
    model_config = ConfigDict(extra="forbid")
    recipient_id: str
    envelope: str


class AttachmentPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    filename_enc: str
    ciphertext: str
    nonce: str
    hash: str
    size_bytes: int


class SendMessageRequest(BaseRequest):
    ciphertext: str
    nonce: str
    signature: str
    recipients: List[MessageRecipientEnvelope]
    attachments: Optional[List[AttachmentPayload]] = None


class ReadMessageRequest(BaseRequest):
    pass
