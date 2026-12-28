"""The reporting floors in scripts/data/floors.json (src/lib/floors.ts reads the same table)."""
from __future__ import annotations

import json
import os

_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "floors.json")
with open(_PATH, encoding="utf-8") as f:
    _FLOORS = json.load(f)["floors"]
SHARE_MIN: int = _FLOORS["share"]["min"]
MEDIAN_MIN: int = _FLOORS["median"]["min"]
