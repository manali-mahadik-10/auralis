from urllib.parse import urlparse

ALLOWED_HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"}
MAX_DURATION_SEC = 3 * 3600  # reject anything over 3 hours


def validate_url(url: str) -> str:
    url = url.strip()
    if len(url) > 300:
        raise ValueError("URL too long")
    parsed = urlparse(url)
    if parsed.scheme != "https" or parsed.hostname not in ALLOWED_HOSTS:
        raise ValueError("Only https YouTube URLs are allowed")
    return url