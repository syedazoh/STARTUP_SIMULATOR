"""API-facing auth request/response schemas"""
from datetime import datetime

from pydantic import BaseModel, EmailStr, Field, field_validator


class UserCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8)

    @field_validator("password")
    @classmethod
    def bcrypt_byte_limit(cls, value):
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must be at most 72 UTF-8 bytes")
        return value


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class UserOut(BaseModel):
    id: str
    email: str
    role: str = "owner"
    email_verified: bool = False
    auth_provider: str = "local"
    created_at: datetime


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"


class VerifyEmailIn(BaseModel):
    token: str = Field(min_length=20, max_length=256)


class VerifyEmailCodeIn(BaseModel):
    email: EmailStr
    code: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")


class VerifyEmailOut(BaseModel):
    status: str
    email: str = ""
    algorithm: str = "SHA-256"


class ResendVerificationIn(BaseModel):
    email: EmailStr


class ForgotPasswordIn(BaseModel):
    email: EmailStr


class ResetPasswordIn(BaseModel):
    email: EmailStr
    code: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")
    new_password: str = Field(min_length=8)

    @field_validator("new_password")
    @classmethod
    def bcrypt_byte_limit(cls, value):
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must be at most 72 UTF-8 bytes")
        return value


class GoogleExchangeIn(BaseModel):
    code: str = Field(min_length=4, max_length=2048)
    code_verifier: str = Field(min_length=43, max_length=128)
    redirect_uri: str | None = Field(default=None, max_length=512)


class AuthProvidersOut(BaseModel):
    google_enabled: bool
    google_client_id: str | None = None
    google_redirect_uri: str | None = None
    email_verification_enabled: bool = True
    verification_algorithm: str = "SHA-256"
