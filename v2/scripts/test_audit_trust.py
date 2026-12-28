#!/usr/bin/env python3
"""audit_trust.py's own control passes. The audit runs on the built site alone, so a control left behind by a changed rule
refused a finished build (Dec 28 2026); here it stops the push."""
from audit_trust import control

control()
print("ok: audit_trust's control passes")
