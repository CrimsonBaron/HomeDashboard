"""Hemma's home-wide compatibility WebSocket API, backed directly by HemmaConfigStore.

Zero duplicate storage: all reads and writes go straight to `.storage/hemma.config`
via `HemmaConfigStore`.
"""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback

from .const import DOMAIN
from .store import (
    DATA_KEY as CONFIG_STORE_KEY,
    ConfigValidationError,
    HemmaConfigStore,
)

DATA_KEY = f"{DOMAIN}_home"
MAX_BADGES = 40

STATE_SCHEMA = vol.Schema(
    {
        vol.Optional("label", default=""): str,
        vol.Optional("color", default=""): str,
        vol.Optional("icon", default=""): str,
        vol.Optional("show", default=True): bool,
    }
)

BADGE_SCHEMA = vol.Schema(
    {
        vol.Required("id"): vol.All(str, vol.Match(r"^[a-zA-Z0-9_-]{1,64}$")),
        vol.Required("entity"): vol.All(str, vol.Match(r"^[a-z0-9_]+\.[a-z0-9_]+$")),
        vol.Optional("name", default=""): str,
        vol.Optional("time_entity"): vol.Any(
            None, "", vol.All(str, vol.Match(r"^[a-z0-9_]+\.[a-z0-9_]+$"))
        ),
        vol.Optional("rooms", default=["home"]): [
            vol.All(str, vol.Match(r"^(home|room_[a-z0-9_-]+|[a-z0-9_-]+)$"))
        ],
        vol.Optional("states", default={}): {str: STATE_SCHEMA},
    }
)

ENTITY_ID = r"^[a-z0-9_]+\.[a-z0-9_]+$"
ENTITY_OPTIONS_SCHEMA = vol.Schema(
    {
        vol.Optional("tap"): vol.In(["normal", "confirm", "view"]),
        vol.Optional("name"): str,
        vol.Optional("icon"): str,
    }
)


class HomeStoreView:
    """Thin view over `HemmaConfigStore` providing `{status_badges, entities, ai_entity}`."""

    def __init__(self, config_store: HemmaConfigStore) -> None:
        self._store = config_store

    @property
    def data(self) -> dict[str, Any]:
        return self._store.home_snapshot()

    def snapshot(self) -> dict[str, Any]:
        return self._store.home_snapshot()

    @callback
    def subscribe(self, send) -> Any:
        return self._store.subscribe_home(send)


def _user_label(connection: Any) -> str:
    user = getattr(connection, "user", None)
    if user is None:
        return ""
    return str(getattr(user, "name", None) or getattr(user, "id", None) or "")


def _store(hass: HomeAssistant) -> HemmaConfigStore:
    return hass.data[CONFIG_STORE_KEY]


@websocket_api.websocket_command({vol.Required("type"): "hemma/home/subscribe"})
@callback
def ws_subscribe(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    store = _store(hass)
    msg_id = msg["id"]

    @callback
    def _send() -> None:
        connection.send_message(websocket_api.event_message(msg_id, store.home_snapshot()))

    connection.subscriptions[msg_id] = store.subscribe_home(_send)
    connection.send_result(msg_id)
    _send()


@websocket_api.require_admin
@websocket_api.websocket_command(
    {vol.Required("type"): "hemma/home/set_status_badge", vol.Required("badge"): BADGE_SCHEMA}
)
@websocket_api.async_response
async def ws_set_badge(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    try:
        await _store(hass).async_set_status_badge(msg["badge"], user_id=_user_label(connection))
    except ConfigValidationError as err:
        connection.send_error(msg["id"], "validation_error", str(err))
        return
    connection.send_result(msg["id"])


@websocket_api.require_admin
@websocket_api.websocket_command(
    {vol.Required("type"): "hemma/home/remove_status_badge", vol.Required("badge_id"): str}
)
@websocket_api.async_response
async def ws_remove_badge(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    await _store(hass).async_remove_status_badge(msg["badge_id"], user_id=_user_label(connection))
    connection.send_result(msg["id"])


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        vol.Required("type"): "hemma/home/set_entity",
        vol.Required("entity_id"): vol.All(str, vol.Match(ENTITY_ID)),
        vol.Required("options"): ENTITY_OPTIONS_SCHEMA,
    }
)
@websocket_api.async_response
async def ws_set_entity(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    try:
        await _store(hass).async_set_entity(
            msg["entity_id"], msg["options"], user_id=_user_label(connection)
        )
    except ConfigValidationError as err:
        connection.send_error(msg["id"], "validation_error", str(err))
        return
    connection.send_result(msg["id"])


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        vol.Required("type"): "hemma/home/set_ai_entity",
        vol.Required("entity_id"): vol.Any("", vol.All(str, vol.Match(r"^ai_task\.[a-z0-9_]+$"))),
    }
)
@websocket_api.async_response
async def ws_set_ai_entity(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    await _store(hass).async_set_ai_entity(msg["entity_id"], user_id=_user_label(connection))
    connection.send_result(msg["id"])


async def async_setup_home(hass: HomeAssistant, config_store: HemmaConfigStore | None = None) -> None:
    store = config_store or hass.data[CONFIG_STORE_KEY]
    hass.data[DATA_KEY] = HomeStoreView(store)
    if hass.data.get(f"{DOMAIN}_home_ws"):
        return
    for cmd in (ws_subscribe, ws_set_badge, ws_remove_badge, ws_set_entity, ws_set_ai_entity):
        websocket_api.async_register_command(hass, cmd)
    hass.data[f"{DOMAIN}_home_ws"] = True
