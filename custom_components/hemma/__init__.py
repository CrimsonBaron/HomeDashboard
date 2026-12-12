"""The Hemma integration (v3 native dashboard)."""

from __future__ import annotations

import logging

from homeassistant.components.frontend import async_remove_panel
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant

from .assets import HemmaAssetsView, move_legacy_photos, register_photo_ws, warm_soft
from .const import (
    ASSETS_DIR,
    DOMAIN,
    LEGACY_STUDIO_URL,
    PHOTOS_DIR,
    SCRIPTS_DIR,
    SCRIPTS_URL_BASE,
    URL_BASE,
)
from .helpers import async_setup_helpers
from .home import async_setup_home
from .i18n import rebuild_if_stale as rebuild_translations_if_stale
from .images import HemmaIconsView, HemmaImagesView
from .migration import async_run_migration
from .native import async_setup_native, async_unload_native
from .notify import async_setup_notify
from .plant_ai import async_setup_plant_ai
from .renames import async_setup_renames
from .scripts_view import panel_view, scripts_view
from .store import DATA_KEY as CONFIG_STORE_KEY, HemmaConfigStore
from .theme import async_setup_theme

_LOGGER = logging.getLogger(__name__)


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Set up Hemma v3 unified store, migration, assets, WS APIs, and single native panel."""
    panel_dir = hass.config.path(f"custom_components/{DOMAIN}/panel")
    scripts_dir = hass.config.path(SCRIPTS_DIR)

    # Rebuild dashboard translation table if translations changed.
    await hass.async_add_executor_job(rebuild_translations_if_stale)

    if not hass.data.setdefault(DOMAIN + "_files_view", False):
        hass.http.register_view(panel_view(URL_BASE, panel_dir))
        hass.http.register_view(scripts_view(SCRIPTS_URL_BASE, scripts_dir))
        hass.data[DOMAIN + "_files_view"] = True

    # Initialize the single authoritative v3 config store and run idempotent migration.
    config_store: HemmaConfigStore | None = hass.data.get(CONFIG_STORE_KEY)
    if config_store is None:
        config_store = HemmaConfigStore(hass)
        await config_store.async_load()
        hass.data[CONFIG_STORE_KEY] = config_store
    await async_run_migration(hass, config_store)

    await async_setup_theme(hass)
    await async_setup_helpers(hass, entry)
    await async_setup_notify(hass)
    await async_setup_home(hass, config_store)
    await async_setup_plant_ai(hass)
    await async_setup_renames(hass, entry)

    if not hass.data.get(f"{DOMAIN}_views"):
        hass.http.register_view(HemmaAssetsView(hass.config.path(ASSETS_DIR)))

        try:
            moved = await hass.async_add_executor_job(move_legacy_photos, hass.config.config_dir)
            if moved:
                _LOGGER.info(
                    "Hemma: moved %d room photo(s) from www/hemma/rooms to hemma/rooms, out of public reach",
                    moved,
                )
        except OSError:
            _LOGGER.exception("Hemma: could not move room photos out of www/hemma/rooms")
        register_photo_ws(hass)

        async def _warm() -> None:
            await hass.async_add_executor_job(
                warm_soft,
                hass.config.path("hemma_cache"),
                hass.config.path(ASSETS_DIR),
                hass.config.path(PHOTOS_DIR),
            )

        hass.async_create_background_task(_warm(), "hemma_warm_soft")
        hass.http.register_view(HemmaImagesView())
        hass.http.register_view(HemmaIconsView())
        hass.data[f"{DOMAIN}_views"] = True

    # Remove any stale legacy Hemma Studio sidebar entry.
    async_remove_panel(hass, LEGACY_STUDIO_URL, warn_if_unknown=False)

    # Register the single native /hemma sidebar panel and hemma/config/* WS API.
    await async_setup_native(hass, panel_dir)

    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Unload; keep /hemma registered across reloads so open clients stay connected."""
    async_remove_panel(hass, LEGACY_STUDIO_URL, warn_if_unknown=False)
    return True


async def async_remove_entry(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Remove Home from the sidebar when Hemma is deleted."""
    async_unload_native(hass)
