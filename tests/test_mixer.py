import pytest

from engine.mixer import MAX_TEMPO, compute_tempo


def test_no_speedup_when_clip_fits():
    assert compute_tempo(2.0, 3.0) == 1.0


def test_speeds_up_when_clip_too_long():
    assert compute_tempo(2.4, 2.0) == pytest.approx(1.2)


def test_speedup_is_capped():
    assert compute_tempo(10.0, 2.0) == MAX_TEMPO