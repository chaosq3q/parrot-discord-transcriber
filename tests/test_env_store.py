from parrot_caption.services.env_store import update_env


def test_env_update_preserves_other_values_and_never_echoes_old_secret(tmp_path):
    path = tmp_path / ".env"
    path.write_text(
        "PARROT_VIEWER_CODE=keep-me\n"
        "PARROT_DISCORD_TOKEN=old-secret\n"
        "PARROT_ENABLE_DISCORD=false\n",
        encoding="utf-8",
    )
    update_env(
        {
            "PARROT_DISCORD_TOKEN": "new-secret",
            "PARROT_ENABLE_DISCORD": "true",
        },
        path,
    )
    content = path.read_text(encoding="utf-8")
    assert "PARROT_VIEWER_CODE=keep-me" in content
    assert "PARROT_DISCORD_TOKEN=new-secret" in content
    assert "PARROT_ENABLE_DISCORD=true" in content
    assert "old-secret" not in content
