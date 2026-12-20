import pytest

from engine.security import validate_url


def test_accepts_youtube_url():
    assert validate_url("https://www.youtube.com/watch?v=abc123")

@pytest.mark.parametrize("bad", [
    "http://youtube.com/watch?v=abc",       # not https
    "https://evil.com/watch?v=abc",         # wrong host
    "https://youtube.com.evil.com/x",       # lookalike host
    "file:///etc/passwd",
    "https://youtube.com@evil.com/x",       # credentials trick, real host is evil.com                   # local file
    "-o /tmp/x",                            # option injection attempt
])
def test_rejects_bad_urls(bad):
    with pytest.raises(ValueError):
        validate_url(bad)