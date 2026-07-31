import hmac
import uuid
from dataclasses import dataclass

from fastapi import Cookie, Depends, HTTPException, Request, status
from itsdangerous import BadSignature, URLSafeTimedSerializer

from .config import Settings, get_settings

COOKIE_NAME = "parrot_session"
MAX_AGE_SECONDS = 60 * 60 * 24 * 14


@dataclass(frozen=True)
class Principal:
    viewer_id: str
    role: str


def _serializer(settings: Settings) -> URLSafeTimedSerializer:
    return URLSafeTimedSerializer(
        settings.session_secret.get_secret_value(),
        salt="parrot-auth",
    )


def verify_login(code: str, role: str, settings: Settings) -> bool:
    expected = (
        settings.admin_password.get_secret_value()
        if role == "admin"
        else settings.viewer_code.get_secret_value()
    )
    return hmac.compare_digest(code, expected)


def make_cookie(role: str, settings: Settings) -> str:
    return _serializer(settings).dumps({"viewer_id": str(uuid.uuid4()), "role": role})


def parse_cookie(raw: str, settings: Settings) -> Principal:
    try:
        data = _serializer(settings).loads(raw, max_age=MAX_AGE_SECONDS)
        return Principal(viewer_id=data["viewer_id"], role=data["role"])
    except (BadSignature, KeyError, TypeError) as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid session") from exc


def current_principal(
    raw: str | None = Cookie(default=None, alias=COOKIE_NAME),
    settings: Settings = Depends(get_settings),
) -> Principal:
    if not raw:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Login required")
    return parse_cookie(raw, settings)


def require_admin(principal: Principal = Depends(current_principal)) -> Principal:
    if principal.role != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin required")
    return principal


def websocket_principal(request: Request, settings: Settings) -> Principal:
    raw = request.cookies.get(COOKIE_NAME)
    if not raw:
        raise HTTPException(status_code=401, detail="Login required")
    return parse_cookie(raw, settings)
