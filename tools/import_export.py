#!/usr/bin/env python3
"""Importación, fusión y correcciones del JSON de Entreno.

Criterios de exclusión (alineados con index.html, script logic):

- extra: ejercicio añadido a mano; no cuenta para la progresión.
- implement == "dumbbells" o exclude_from_1rm: «Hecho con mancuernas»;
  no cuenta para progresión, 1RM estimado ni marcas de la barra.
- exclude_from_progression: en el ejercicio o en una serie. El registro
  se conserva y suma volumen, pero no entra en la progresión/sugerencia,
  el 1RM estimado ni las marcas. variant es informativo (p. ej. "sin_pausa").
- warmup en una serie: no cuenta para 1RM ni progresión.

apply_corrections lee el mismo formato que data/corrections.json:
lista de {session_id, exercise_id, exercise_set: {…}}. Es idempotente,
no toca weight_kg ni reps, y no hace nada si la sesión no existe.
Tras aplicar, las series afectadas quedan con e1rm_kg: null.
"""
from __future__ import annotations

import json
from copy import deepcopy
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
CORRECTIONS_PATH = ROOT / "data" / "corrections.json"
SKIP_KEYS = {"weight_kg", "reps", "seconds", "rir", "sets", "e1rm_kg"}


def exercise_ignored(exercise: dict[str, Any] | None) -> bool:
    if not exercise:
        return False
    return bool(
        exercise.get("extra")
        or exercise.get("implement") == "dumbbells"
        or exercise.get("exclude_from_1rm")
        or exercise.get("exclude_from_progression")
    )


def set_ignored(workout_set: dict[str, Any] | None) -> bool:
    if not workout_set:
        return False
    return bool(
        workout_set.get("warmup")
        or workout_set.get("exclude_from_1rm")
        or workout_set.get("exclude_from_progression")
    )


def load_corrections(path: Path | None = None) -> list[dict[str, Any]]:
    target = path or CORRECTIONS_PATH
    if not target.exists():
        return []
    data = json.loads(target.read_text(encoding="utf-8"))
    if not isinstance(data, list):
        raise ValueError("corrections.json debe ser una lista")
    return data


def _apply_patch(target: dict[str, Any], patch: dict[str, Any] | None) -> bool:
    if not target or not patch:
        return False
    changed = False
    for key, value in patch.items():
        if key in SKIP_KEYS:
            continue
        if target.get(key) != value:
            target[key] = value
            changed = True
    return changed


def _null_ignored_e1rm(data: dict[str, Any]) -> None:
    for session in data.get("sessions") or []:
        for exercise in session.get("exercises") or []:
            ignored_ex = exercise_ignored(exercise)
            for workout_set in exercise.get("sets") or []:
                if ignored_ex or set_ignored(workout_set):
                    workout_set["e1rm_kg"] = None


def apply_corrections(
    data: dict[str, Any],
    corrections: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Aplica correcciones in-place y devuelve data. Idempotente."""
    items = corrections if corrections is not None else load_corrections()
    sessions = data.get("sessions")
    if not isinstance(sessions, list) or not items:
        return data
    for correction in items:
        session_id = correction.get("session_id")
        if not session_id:
            continue
        exercise_id = correction.get("exercise_id")
        for session in sessions:
            if not session or session.get("id") != session_id:
                continue
            for exercise in session.get("exercises") or []:
                if exercise_id and exercise.get("exercise_id") != exercise_id:
                    continue
                _apply_patch(exercise, correction.get("exercise_set"))
                sets = exercise.get("sets") or []
                set_index = correction.get("set_index")
                if correction.get("set") is not None and isinstance(set_index, int) and 0 <= set_index < len(sets):
                    _apply_patch(sets[set_index], correction.get("set"))
                patch_sets = correction.get("sets")
                if isinstance(patch_sets, list):
                    for i, patch in enumerate(patch_sets):
                        if i < len(sets):
                            _apply_patch(sets[i], patch)
    _null_ignored_e1rm(data)
    return data


def merge_sessions(local: dict[str, Any], incoming: dict[str, Any]) -> dict[str, Any]:
    """Fusiona por id de sesión; gana updated_at más reciente. Luego aplica correcciones."""
    merged = deepcopy(local) if local else {"schema_version": 1, "sessions": []}
    by_id = {s["id"]: s for s in merged.get("sessions") or [] if s.get("id")}
    for session in incoming.get("sessions") or []:
        sid = session.get("id")
        if not sid:
            continue
        prev = by_id.get(sid)
        if prev is None:
            by_id[sid] = deepcopy(session)
            continue
        prev_ts = prev.get("updated_at") or prev.get("date") or ""
        new_ts = session.get("updated_at") or session.get("date") or ""
        if new_ts > prev_ts:
            by_id[sid] = deepcopy(session)
    merged["sessions"] = list(by_id.values())
    return apply_corrections(merged)
