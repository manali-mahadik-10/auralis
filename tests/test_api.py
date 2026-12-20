import os

os.environ["AURALIS_API_KEY"] = "test-key"

from fastapi.testclient import TestClient

from api.main import app

client = TestClient(app)
KEY = {"X-API-Key": "test-key"}
NO_SUCH_JOB = "00000000-0000-0000-0000-000000000000"


def test_requires_api_key():
    r = client.post("/jobs", json={"url": "https://www.youtube.com/watch?v=abc"})
    assert r.status_code == 401


def test_rejects_bad_url():
    r = client.post("/jobs", json={"url": "https://evil.com/x"}, headers=KEY)
    assert r.status_code == 422


def test_unknown_job_is_404():
    assert client.get("/jobs/not-a-uuid", headers=KEY).status_code == 404


def test_segments_unknown_job_is_404():
    assert client.get(f"/jobs/{NO_SUCH_JOB}/segments", headers=KEY).status_code == 404


def test_edit_rejects_empty_text():
    r = client.put(f"/jobs/{NO_SUCH_JOB}/segments/0", json={"text": "   "}, headers=KEY)
    assert r.status_code == 422


def test_edit_unknown_job_is_404():
    r = client.put(f"/jobs/{NO_SUCH_JOB}/segments/0", json={"text": "Hello"}, headers=KEY)
    assert r.status_code == 404


def test_edit_requires_api_key():
    r = client.put(f"/jobs/{NO_SUCH_JOB}/segments/0", json={"text": "Hello"})
    assert r.status_code == 401


def test_security_headers_present():
    r = client.get("/jobs/not-a-uuid", headers=KEY)
    assert r.headers["x-content-type-options"] == "nosniff"