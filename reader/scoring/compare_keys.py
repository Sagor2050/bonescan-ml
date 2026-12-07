"""Compare two people's answer keys for the reader's test set (#37).

Two teammates write a key for each report on their own, each in their own
folder, using the report's file name. This lists the reports where the two keys
don't agree, so the two can settle them before any scoring. Keys use the format
in scoring.score.

    .venv/bin/python -m scoring.compare_keys /path/to/keys-first /path/to/keys-second

It prints only file names and counts. It never prints what a key says, so open
both keys to settle a difference. The keys stay in the private test-set folder,
never in this repo.
"""

import argparse
import sys
from collections import Counter
from pathlib import Path

from scoring.score import KeyProblem, load_key


def fractures(path: Path) -> Counter:
    """The bone and side of each fracture in a key, ignoring their order."""
    return Counter((f["bone"], f["side"]) for f in load_key(path)["fractures"])


def compare_folders(first: Path, second: Path) -> tuple[int, int]:
    """Print each report to settle. Return (keys compared, reports to settle)."""
    names = sorted({p.stem for p in first.glob("*.json")} | {p.stem for p in second.glob("*.json")})
    to_settle = 0
    for name in names:
        listed = {}
        for label, folder in (("first", first), ("second", second)):
            path = folder / f"{name}.json"
            if not path.exists():
                print(f"{name}: no key in the {label} folder")
                break
            try:
                listed[label] = fractures(path)
            except KeyProblem as problem:
                print(f"{name}: problem with the {label} key, {problem}")
                break
        if len(listed) < 2:
            to_settle += 1
            continue
        a, b = listed["first"], listed["second"]
        if a != b:
            to_settle += 1
            print(
                f"{name}: keys differ. First lists {sum(a.values())}, second lists "
                f"{sum(b.values())}, and {sum((a & b).values())} match"
            )
    return len(names), to_settle


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("first", type=Path, help="One person's folder of keys")
    parser.add_argument("second", type=Path, help="The other person's folder of keys")
    args = parser.parse_args()
    for folder in (args.first, args.second):
        if not folder.is_dir():
            print(f"{folder.name} isn't a folder.", file=sys.stderr)
            return 1
    compared, to_settle = compare_folders(args.first, args.second)
    if compared == 0:
        print("No keys found in either folder.")
        return 1
    print()
    print(f"Reports: {compared}. Keys agree: {compared - to_settle}. To settle: {to_settle}")
    return 0 if to_settle == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
