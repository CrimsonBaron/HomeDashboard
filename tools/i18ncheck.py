#!/usr/bin/env python3
"""Guard the native dashboard translation table.

    python3 tools/i18ncheck.py                # check everything, then show coverage
    python3 tools/i18ncheck.py --missing sv   # what sv.json still needs, ready to translate

en.json is the reference translators work from, so it has to agree with the
English default sitting inline at every call site.
"""

import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "custom_components/hemma/translations/dashboard")
OUT = os.path.join(ROOT, "custom_components/hemma/scripts/hemma-i18n.js")
SCAN = ("custom_components/hemma/scripts", "custom_components/hemma/panel")

CALL = re.compile(
    r"(?:_hemmaT|(?<![\w$])T)\(\s*'([^']+)'\s*,\s*'((?:[^'\\]|\\.)*)'"
)
CALL_DQ = re.compile(
    r'(?:_hemmaT|(?<![\w$])T)\(\s*"([^"]+)"\s*,\s*"((?:[^"\\]|\\.)*)"'
)
SLOT = re.compile(r"\{(\w+)\}")


def call_sites():
    for rel in SCAN:
        base = os.path.join(ROOT, rel)
        if not os.path.isdir(base):
            continue
        for dirpath, _d, files in os.walk(base):
            if "untested" in dirpath:
                continue
            for name in files:
                if not name.endswith(".js") or name == "hemma-i18n.js":
                    continue
                path = os.path.join(dirpath, name)
                try:
                    with open(path, encoding="utf-8", errors="replace") as fh:
                        text = fh.read()
                except OSError:
                    continue
                for rx in (CALL, CALL_DQ):
                    for m in rx.finditer(text):
                        line = text.count("\n", 0, m.start()) + 1
                        yield os.path.relpath(path, ROOT), line, m.group(1), m.group(2)


def main() -> int:
    errors = []
    with open(os.path.join(SRC, "en.json"), encoding="utf-8") as fh:
        en = json.load(fh)

    for path, line, key, default in call_sites():
        if key not in en:
            errors.append("%s:%d  key not in en.json: %r" % (path, line, key))
        elif en[key] != default:
            errors.append(
                "%s:%d  %r default %r != en.json %r"
                % (path, line, key, default, en[key])
            )

    for name in sorted(os.listdir(SRC)):
        if not name.endswith(".json") or name == "en.json":
            continue
        with open(os.path.join(SRC, name), encoding="utf-8") as fh:
            tbl = json.load(fh)
        for key, value in sorted(tbl.items()):
            if key not in en:
                errors.append("%s: %r is not in en.json" % (name, key))
                continue
            if isinstance(value, str) and en[key].count("%") != value.count("%"):
                errors.append(
                    "%s: %r has %d %% sign(s), en has %d"
                    % (name, key, value.count("%"), en[key].count("%"))
                )
            if SLOT.findall(en[key]) and set(SLOT.findall(value)) != set(
                SLOT.findall(en[key])
            ):
                errors.append(
                    "%s: %r placeholders %s != en %s"
                    % (name, key, SLOT.findall(value), SLOT.findall(en[key]))
                )

    read = lambda p: open(p, encoding="utf-8").read() if os.path.isfile(p) else None
    before = read(OUT)
    subprocess.run(
        [sys.executable, os.path.join(ROOT, "tools/build-i18n.py")],
        check=True,
        capture_output=True,
    )
    if before != read(OUT):
        errors.append("the built table was stale; rebuilt. Commit the result.")

    for e in errors:
        print(e)
    print("i18ncheck: %d key(s), %d problem(s)" % (len(en), len(errors)))
    print_coverage(en)
    return 1 if errors else 0


def done_keys(en, tbl):
    return {k for k, v in tbl.items() if k in en and isinstance(v, str) and v.strip()}


def print_coverage(en):
    dash = {k for k in en if not k.startswith("studio.")}
    langs = sorted(n[:-5] for n in os.listdir(SRC) if n.endswith(".json") and n != "en.json")
    if not langs:
        print("\ncoverage: no translations yet")
        return
    print("\ncoverage          dashboard")
    for lang in langs:
        try:
            with open(os.path.join(SRC, lang + ".json"), encoding="utf-8") as fh:
                done = done_keys(en, json.load(fh))
        except (OSError, ValueError):
            print("  %-8s  unreadable" % lang)
            continue
        cell = lambda d, t: "%4d of %-4d %3d%%" % (d, t, round(100 * d / t) if t else 100)
        print("  %-8s  %s" % (lang, cell(len(done & dash), len(dash))))


def print_missing(lang):
    with open(os.path.join(SRC, "en.json"), encoding="utf-8") as fh:
        en = json.load(fh)
    dash = {k: v for k, v in en.items() if not k.startswith("studio.")}
    path = os.path.join(SRC, lang + ".json")
    tbl = {}
    if os.path.exists(path):
        with open(path, encoding="utf-8") as fh:
            tbl = json.load(fh)
    todo = {k: dash[k] for k in sorted(dash) if k not in done_keys(dash, tbl)}
    print(json.dumps(todo, ensure_ascii=False, indent=2))
    print(
        "%d of %d still in English for %s. Translate the text on the right and add "
        "these lines to %s.json." % (len(todo), len(dash), lang, lang),
        file=sys.stderr,
    )
    return 0


if __name__ == "__main__":
    if "--missing" in sys.argv[1:]:
        args = sys.argv[sys.argv.index("--missing") + 1 :]
        if not args:
            print("usage: i18ncheck.py --missing <language>", file=sys.stderr)
            raise SystemExit(2)
        raise SystemExit(print_missing(args[0]))
    raise SystemExit(main())
