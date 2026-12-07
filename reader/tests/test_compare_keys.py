"""Comparing two people's answer keys, with made-up keys only."""

import json
from pathlib import Path

from scoring.compare_keys import compare_folders, main

RADIUS_LEFT = {"bone": "radius", "side": "left"}
ULNA_LEFT = {"bone": "ulna", "side": "left"}


def write_key(folder: Path, name: str, fractures: list[dict]) -> None:
    folder.mkdir(exist_ok=True)
    (folder / f"{name}.json").write_text(json.dumps({"fractures": fractures}))


def folders(tmp_path: Path) -> tuple[Path, Path]:
    return tmp_path / "first", tmp_path / "second"


def run(monkeypatch, capsys, first: Path, second: Path) -> tuple[int, str]:
    monkeypatch.setattr("sys.argv", ["compare_keys", str(first), str(second)])
    code = main()
    out, err = capsys.readouterr()
    return code, out + err


def test_matching_keys_pass_in_any_order(tmp_path, monkeypatch, capsys):
    first, second = folders(tmp_path)
    write_key(first, "wrist-01", [RADIUS_LEFT, ULNA_LEFT])
    write_key(second, "wrist-01", [ULNA_LEFT, RADIUS_LEFT])
    write_key(first, "ankle-02", [])
    write_key(second, "ankle-02", [])
    code, out = run(monkeypatch, capsys, first, second)
    assert code == 0
    assert "Reports: 2. Keys agree: 2. To settle: 0" in out


def test_a_different_side_is_listed_to_settle(tmp_path):
    first, second = folders(tmp_path)
    write_key(first, "wrist-01", [RADIUS_LEFT])
    write_key(second, "wrist-01", [{"bone": "radius", "side": "right"}])
    assert compare_folders(first, second) == (1, 1)


def test_a_fracture_only_one_person_listed_is_counted(tmp_path, capsys):
    first, second = folders(tmp_path)
    write_key(first, "wrist-01", [RADIUS_LEFT, ULNA_LEFT])
    write_key(second, "wrist-01", [RADIUS_LEFT])
    assert compare_folders(first, second) == (1, 1)
    assert "First lists 2, second lists 1, and 1 match" in capsys.readouterr().out


def test_the_same_fracture_twice_differs_from_once(tmp_path):
    first, second = folders(tmp_path)
    write_key(first, "hand-03", [RADIUS_LEFT, RADIUS_LEFT])
    write_key(second, "hand-03", [RADIUS_LEFT])
    assert compare_folders(first, second) == (1, 1)


def test_a_key_missing_from_one_folder_is_listed(tmp_path, capsys):
    first, second = folders(tmp_path)
    write_key(first, "wrist-01", [RADIUS_LEFT])
    write_key(first, "knee-04", [])
    write_key(second, "wrist-01", [RADIUS_LEFT])
    assert compare_folders(first, second) == (2, 1)
    assert "knee-04: no key in the second folder" in capsys.readouterr().out


def test_a_key_with_a_mistake_is_listed(tmp_path, capsys):
    first, second = folders(tmp_path)
    write_key(first, "wrist-01", [{"bone": "wrist", "side": "left"}])
    write_key(second, "wrist-01", [RADIUS_LEFT])
    assert compare_folders(first, second) == (1, 1)
    assert "problem with the first key" in capsys.readouterr().out


def test_output_never_says_what_a_key_lists(tmp_path, monkeypatch, capsys):
    first, second = folders(tmp_path)
    write_key(first, "wrist-01", [RADIUS_LEFT])
    write_key(second, "wrist-01", [ULNA_LEFT])
    code, out = run(monkeypatch, capsys, first, second)
    assert code == 1
    assert "radius" not in out and "ulna" not in out and "left" not in out


def test_empty_folders_do_not_pass(tmp_path, monkeypatch, capsys):
    first, second = folders(tmp_path)
    first.mkdir()
    second.mkdir()
    code, out = run(monkeypatch, capsys, first, second)
    assert code == 1
    assert "No keys found" in out
