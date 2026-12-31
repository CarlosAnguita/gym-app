#!/usr/bin/env python3
"""Tests sintéticos de tools/import_export.py. No usa datos reales de entrenamiento."""
from __future__ import annotations

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))

import import_export as ie  # noqa: E402


def synth():
    return {
        "schema_version": 1,
        "sessions": [
            {
                "id": "s_synth_2026-12-10_pierna_b",
                "date": "2026-12-10T12:00:00+01:00",
                "session_type": "pierna_b",
                "exercises": [
                    {
                        "exercise_id": "sentadilla_pausa",
                        "sets": [
                            {"weight_kg": 65, "reps": 7, "rir": 2, "e1rm_kg": 84.5},
                            {"weight_kg": 70, "reps": 7, "rir": 2, "e1rm_kg": 91.0},
                        ],
                    }
                ],
            },
            {
                "id": "s_mxrup0yr2tao2",
                "date": "2026-12-17T12:00:00+01:00",
                "session_type": "pierna_b",
                "exercises": [
                    {
                        "exercise_id": "sentadilla_pausa",
                        "sets": [
                            {"weight_kg": 90, "reps": 6, "rir": 2, "e1rm_kg": 114.0},
                            {"weight_kg": 90, "reps": 6, "rir": 2, "e1rm_kg": 114.0},
                            {"weight_kg": 90, "reps": 7, "rir": 2, "e1rm_kg": 117.0},
                            {"weight_kg": 85, "reps": 7, "rir": 2, "e1rm_kg": 110.5},
                        ],
                    }
                ],
            },
        ],
    }


class ImportExportTests(unittest.TestCase):
    def test_flags(self):
        self.assertTrue(ie.exercise_ignored({"exclude_from_progression": True}))
        self.assertTrue(ie.set_ignored({"exclude_from_progression": True}))
        self.assertFalse(ie.exercise_ignored({"exercise_id": "sentadilla_pausa"}))
        self.assertFalse(ie.set_ignored({"weight_kg": 70, "reps": 7}))

    def test_apply_corrections_idempotent(self):
        data = synth()
        ie.apply_corrections(data)
        marked = data["sessions"][1]["exercises"][0]
        self.assertTrue(marked["exclude_from_progression"])
        self.assertEqual(marked["variant"], "sin_pausa")
        self.assertEqual([s["weight_kg"] for s in marked["sets"]], [90, 90, 90, 85])
        self.assertEqual([s["reps"] for s in marked["sets"]], [6, 6, 7, 7])
        self.assertTrue(all(s["e1rm_kg"] is None for s in marked["sets"]))
        once = repr(data)
        ie.apply_corrections(data)
        self.assertEqual(repr(data), once)

    def test_missing_session_noop(self):
        data = {"sessions": []}
        ie.apply_corrections(data)
        self.assertEqual(data, {"sessions": []})


if __name__ == "__main__":
    unittest.main()
