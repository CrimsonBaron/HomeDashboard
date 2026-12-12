"""Constants for the Hemma integration."""

import json
from pathlib import Path

DOMAIN = "hemma"

# manifest.json is the single source of truth: HACS reads it.
VERSION = json.loads(
    (Path(__file__).parent / "manifest.json").read_text(encoding="utf-8")
)["version"]

URL_BASE = "/hemma_panel"

SCRIPTS_URL_BASE = "/hemma_scripts"
SCRIPTS_DIR = f"custom_components/{DOMAIN}/scripts"

# Native scripts only (order matters: i18n -> core -> icons -> cards).
SHARED_SCRIPTS = (
    "hemma-i18n.js",
    "hemma-core.js",
    "hemma-icons.js",
    "hemma-cards.js",
)

ASSETS_URL_BASE = "/hemma_assets"
ASSETS_DIR = f"custom_components/{DOMAIN}/assets"
USER_ASSETS_DIR = "www/hemma"
# The user's room photos live outside www, so /local never serves them.
PHOTOS_DIR = "hemma"
LEGACY_ROOMS_DIR = "www/hemma/rooms"
FONT_CSS = "fonts/hanken-grotesk.css"

NATIVE_URL = "hemma"
LEGACY_NATIVE_URL = "hemma-native"
PANEL_TITLE = "Hemma"
SIDEBAR_TITLE = "Home"
PANEL_ICON = "mdi:home"

# Removed in v3; kept solely so startup cleans up any stale Studio sidebar panel.
LEGACY_STUDIO_URL = "hemma-studio"
