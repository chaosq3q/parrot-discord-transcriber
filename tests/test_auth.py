from parrot_caption.auth import make_cookie, parse_cookie, verify_login
from parrot_caption.config import Settings


def test_signed_cookie_and_roles():
    settings = Settings(
        viewer_code="viewer-secret",
        admin_password="admin-secret",
        session_secret="a-long-test-secret",
    )
    assert verify_login("viewer-secret", "viewer", settings)
    assert not verify_login("viewer-secret", "admin", settings)
    principal = parse_cookie(make_cookie("admin", settings), settings)
    assert principal.role == "admin"
    assert principal.viewer_id
