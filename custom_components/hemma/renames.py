"""Follow entity ID changes made in Home Assistant into Hemma's v3 config and plant AI store."""

from __future__ import annotations

import asyncio
import json
import logging
import os
import time
from collections import Counter
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.event import async_call_later

from .const import DOMAIN
from .plant_ai import DATA_KEY as PLANT_KEY
from .store import DATA_KEY as CONFIG_STORE_KEY, HemmaConfigStore

_LOGGER = logging.getLogger(__name__)

DELAY = 2.0
BACKUPS = "hemma_backups"
SKIP_KEYS = frozenset({"service", "perform_action", "action", "type", "id", "version", "revision", "updated_at", "updated_by"})


def compose(mapping: dict[str, str], old: str, new: str) -> dict[str, str]:
    out = {k: (new if v == old else v) for k, v in mapping.items()}
    if old not in mapping.values():
        out.setdefault(old, new)
    return {k: v for k, v in out.items() if k != v}


def replace(obj: Any, mapping: dict[str, str], hits: Counter, skip: frozenset = frozenset()) -> Any:
    if isinstance(obj, str):
        if obj in mapping:
            hits[obj] += 1
            return mapping[obj]
        return obj
    if isinstance(obj, list):
        out = [replace(x, mapping, hits) for x in obj]
        if all(a is b for a, b in zip(out, obj)):
            return obj
        fresh = [isinstance(x, str) and x in mapping for x in obj]
        kept = {y for y, f in zip(out, fresh) if not f and isinstance(y, str)}
        seen: set[str] = set()
        res = []
        for y, f in zip(out, fresh):
            if f:
                if y in kept or y in seen:
                    continue
                seen.add(y)
            res.append(y)
        return res
    if isinstance(obj, dict):
        vals = {k: v if k in SKIP_KEYS or k in skip else replace(v, mapping, hits) for k, v in obj.items()}
        target = {k: mapping.get(k, k) if isinstance(k, str) else k for k in vals}
        while True:
            count = Counter(target.values())
            clash = [k for k in target if target[k] != k and count[target[k]] > 1]
            if not clash:
                break
            for k in clash:
                target[k] = k
        moved = [k for k in target if target[k] != k]
        for k in moved:
            hits[k] += 1
        if not moved and all(vals[k] is obj[k] for k in obj):
            return obj
        return {target[k]: v for k, v in vals.items()}
    return obj


def _backup(config_dir: str, name: str, data: Any, reason: str = "rename") -> None:
    folder = os.path.join(config_dir, BACKUPS)
    os.makedirs(folder, exist_ok=True)
    safe = name.replace("/", "_").replace(".", "_")
    path = os.path.join(folder, f"{safe}-{reason}-{int(time.time())}.json")
    tmp = f"{path}.tmp.{os.getpid()}"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


async def follow_renames(hass: HomeAssistant, mapping: dict[str, str]) -> None:
    """Propagate renamed entity IDs into Hemma's v3 config store and plant AI store."""
    places: dict[str, list[str]] = {old: [] for old in mapping}
    lock = hass.data.setdefault(f"{DOMAIN}_renames_lock", asyncio.Lock())

    async def keep(name: str, data: Any) -> None:
        await hass.async_add_executor_job(_backup, hass.config.config_dir, name, data, "rename")

    def tally(name: str, hits: Counter) -> None:
        for old, n in hits.items():
            places.setdefault(old, []).append(f"{name} {n}")

    async with lock:
        cfg_store: HemmaConfigStore | None = hass.data.get(CONFIG_STORE_KEY)
        if cfg_store is not None:
            try:
                snap = cfg_store.snapshot()
                hits: Counter = Counter()
                nxt = replace(snap, mapping, hits, skip=frozenset({"user_preferences"}))
                if nxt is not snap:
                    await keep("hemma.config", snap)
                    await cfg_store.async_save(
                        nxt,
                        note="Follow entity ID renames",
                        user_id="system",
                        force=True,
                    )
                    tally("Hemma config", hits)
            except Exception:  # noqa: BLE001
                _LOGGER.exception("Hemma: could not update v3 config for renamed entity IDs")

        plants = hass.data.get(PLANT_KEY)
        if plants is not None:
            try:
                hits = Counter()
                nxt = replace(plants.plants, mapping, hits)
                if nxt is not plants.plants:
                    await keep("hemma.plant_ai", plants.snapshot())
                    plants.plants = nxt
                    plants._store.async_delay_save(plants.snapshot, 1)
                    for send in list(plants._subs):
                        send()
                    tally("plant assessments", hits)
            except Exception:  # noqa: BLE001
                _LOGGER.exception("Hemma: could not move the plant assessments to the new entity IDs")

    for old, new in mapping.items():
        if places.get(old):
            _LOGGER.info(
                "Hemma: entity ID %s is now %s; updated %s (previous copies in %s)",
                old,
                new,
                ", ".join(places[old]),
                BACKUPS,
            )
        else:
            _LOGGER.debug("Hemma: entity ID %s is now %s; nothing of Hemma's used it", old, new)


async def async_setup_renames(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Follow entity ID changes from Home Assistant's entity registry, batched."""
    pending: dict[str, str] = {}
    timer: list = [None]

    async def flush() -> None:
        mapping = dict(pending)
        pending.clear()
        if mapping:
            await follow_renames(hass, mapping)

    @callback
    def fire(_now: Any) -> None:
        timer[0] = None
        hass.async_create_task(flush())

    @callback
    def changed(event: Event) -> None:
        data = event.data
        old, new = data.get("old_entity_id"), data.get("entity_id")
        if data.get("action") != "update" or not old or not new or old == new:
            return
        moved = compose(pending, old, new)
        pending.clear()
        pending.update(moved)
        if timer[0]:
            timer[0]()
        timer[0] = async_call_later(hass, DELAY, fire)

    @callback
    def stop() -> None:
        if timer[0]:
            timer[0]()
            timer[0] = None
        if pending:
            hass.async_create_task(flush())

    entry.async_on_unload(hass.bus.async_listen(er.EVENT_ENTITY_REGISTRY_UPDATED, changed))
    entry.async_on_unload(stop)
