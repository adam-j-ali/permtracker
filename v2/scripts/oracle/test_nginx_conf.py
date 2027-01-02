#!/usr/bin/env python3
"""Invariants of the front door, scripts/oracle/nginx/permtracker.conf.

Written Sep 29 2026 after a read of the rules found three drifts that no check
could see: the lookup and API locations sent a refusal nginx's stock page with
no Retry-After, crawler limits applied to ordinary pages only, and background
pre-loads counted against a reader's lookup limit (24 refused in an hour for
nothing: a pre-load never asks DOL). nginx also drops an inherited limit_conn
or limit_req the moment a location sets one of its own, so every cap has to be
written out in every proxied location, and this file checks each one is.

Run: python3 scripts/oracle/test_nginx_conf.py   (exit 1 on any failure)
"""
from __future__ import annotations

import contextlib
import io
import json
import re
import sys
import tempfile
from importlib.machinery import SourceFileLoader
from importlib.util import module_from_spec, spec_from_loader
from pathlib import Path

HERE = Path(__file__).resolve().parent
CONF_PATH = HERE / "nginx" / "permtracker.conf"
DATA_ROUTES = HERE.parent / "data" / "data_routes.json"
ERRORS_DIR = HERE / "nginx" / "errors"

failures: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    print(f"  {'ok  ' if ok else 'FAIL'} {name}" + (f"  ({detail})" if detail and not ok else ""))
    if not ok:
        failures.append(name)


def strip_comments(text: str) -> str:
    return "\n".join(line for line in text.splitlines() if not line.lstrip().startswith("#"))


def locations(server: str) -> dict[str, str]:
    """location selector -> body. A location may hold one level of nested block (the data routes' `if`); braces
    inside a single-quoted string (a JSON body) are text."""
    return {m.group(1).strip(): m.group(2)
            for m in re.finditer(r"location\s+([^{]+)\{((?:'[^']*'|[^{}']|\{[^{}]*\})*)\}", server)}


def zones_in(body: str, directive: str) -> list[str]:
    if directive == "limit_req":
        return re.findall(r"limit_req\s+zone=(\w+)", body)
    return re.findall(r"limit_conn\s+(\w+)\s+\d+", body)


def map_label(body: str):
    """The value a regex map gives, as nginx picks it: the first matching regex
    in file order, else the default. Keys are case-insensitive (~*)."""
    entries = re.findall(r'"([^"]*)"\s+"([^"]*)";', body)
    default = next((v for k, v in entries if k == "default"), "")
    rules = [(re.compile(k[2:], re.I), v) for k, v in entries if k.startswith("~*")]
    default_bare = re.search(r"default\s+\"([^\"]*)\";", body)
    if default_bare:
        default = default_bare.group(1)

    def pick(cache_control: str, uri: str, rsc: str) -> str:
        key = f"{cache_control}|{uri}|{rsc}"
        for rx, value in rules:
            if rx.search(key):
                return value
        return default

    return pick


def map_body(head: str, out_var: str) -> tuple[str, str]:
    """(source expression, body) of the map that sets `out_var`."""
    m = re.search(r"map\s+(\"[^\"]*\"|\S+)\s+\$" + out_var + r"\s*\{([^}]*)\}", head)
    return (m.group(1).strip('"'), m.group(2)) if m else ("", "")


def eval_map(head: str, out_var: str, env: dict[str, str]) -> str:
    """The value nginx gives `out_var`: its source with variables filled in,
    the first matching regex in file order (~* ignores case), an exact key,
    or the default. A value holding variables or captures (`$bot`, `pg:$path`) has them filled in, as nginx does."""
    source, body = map_body(head, out_var)
    value_of = lambda v: env.get(v, eval_map(head, v, env) if map_body(head, v)[1] else "")
    text = re.sub(r"\$(\w+)", lambda m: value_of(m.group(1)), source)
    entries = re.findall(r'(\S+|"[^"]*")\s+(\S+?);', body)
    default = ""
    for key, val in entries:
        key, val = key.strip('"'), val.strip('"')
        if key == "default":
            default = val
            continue
        if key.startswith("~"):
            flags = re.I if key.startswith("~*") else 0
            pattern = key[2:] if key.startswith("~*") else key[1:]
            m = re.search(pattern.replace("(?<", "(?P<"), text, flags)
            if m:
                groups = {k: v for k, v in m.groupdict().items() if v is not None}
                return re.sub(r"\$(\w+)", lambda g: groups[g.group(1)] if g.group(1) in groups else value_of(g.group(1)), val)
        elif key == text:
            return val
    return default


def crawler_keys(head: str, verified: str, ua: str) -> tuple[str, str]:
    env = {"http_x_pt_verified_bot": verified, "http_user_agent": ua}
    return eval_map(head, "pt_bot_key", env), eval_map(head, "pt_assist_key", env)


# (who, Cloudflare's verdict, user agent, crawler pool key, assistants' pool key)
ASSIST_CASES = [
    ("ChatGPT fetching for a person", "true",
     "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot", "", "assist"),
    ("Claude fetching for a person", "true", "Claude-User/1.0; +Claude-User@anthropic.com", "", "assist"),
    ("a look-alike ChatGPT-User", "false",
     "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot", "", ""),
    ("Googlebot", "true", "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", "", ""),
    ("ClaudeBot", "true", "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)",
     "ClaudeBot", ""),
    ("OpenAI's search crawler", "true",
     "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot", "", ""),
    ("a look-alike OAI-SearchBot", "false",
     "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot", "", ""),
    ("OpenAI's training crawler", "true",
     "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.3; +https://openai.com/gptbot", "GPTBot", ""),
    # Our own weekly audit: verified, it has the search engines' pace (Dec 21 2026), so no crawler pool.
    ("Ahrefs' site audit", "true",
     "Mozilla/5.0 (Linux; Android 13) Mobile Safari/537.36 (compatible; AhrefsSiteAudit/6.1; +http://ahrefs.com/robot/site-audit)",
     "", ""),
    # Unverified, it's limited per address like any visitor, never given a crawler lane.
    ("a look-alike AhrefsSiteAudit", "false",
     "Mozilla/5.0 (Linux; Android 13) Mobile Safari/537.36 (compatible; AhrefsSiteAudit/6.1; +http://ahrefs.com/robot/site-audit)",
     "", ""),
    ("a verified crawler with no bot word", "true", "SomeVerifiedThing/1.0", "verified", ""),
    ("Meta's personal agent", "true", "Muse-PersonalAgent/0.3", "", "assist"),
    ("a person's browsing agent", "true", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36",
     "", ""),
    ("a crawler inside a browser's label", "true",
     "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 "
     "(compatible; meta-webindexer/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler))", "crawler", ""),
]

# (who, Cloudflare's verdict, the audit key, user agent, whether the per-address limits apply)
# $pt_audit on every request but our own checks': the default in the server's key file (permtracker-audit-key.conf, which isn't
# in the repository). An empty one here let a rule pass that could never match on the server (Dec 30 2026).
NOT_AUDIT = "0"

PERSON_CASES = [
    ("a visitor", "false", NOT_AUDIT, "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36", True),
    ("a person's browsing agent", "true", NOT_AUDIT, "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36", True),
    ("a verified crawler", "true", NOT_AUDIT, "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", False),
    ("the site's own audit", "false", "1", "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36", False),
]


def replaced_picture() -> None:
    """bin/permtracker-pictures at a switch: a picture replaced or removed under its name loses every kept size, the
    others keep theirs, and new and replaced ones are listed to be made ahead."""
    loader = SourceFileLoader("pictures_script", str(HERE / "bin" / "permtracker-pictures"))
    script = module_from_spec(spec_from_loader(loader.name, loader))
    loader.exec_module(script)
    with tempfile.TemporaryDirectory() as tmp:
        old, new, cache = (Path(tmp) / n for n in ("old", "new", "cache"))
        for release, files in ((old, {"same.webp": b"a", "new-art.webp": b"old", "gone.png": b"g"}),
                               (new, {"same.webp": b"a", "new-art.webp": b"new", "added.webp": b"n", "added-16x9.webp": b"c"})):
            (release / "public" / "images").mkdir(parents=True)
            for name, data in files.items():
                (release / "public" / "images" / name).write_bytes(data)
        cache.mkdir()
        for name in ("same.webp", "new-art.webp", "gone.png"):
            for width in (640, 1200):
                (cache / f"{name}-{width}").write_bytes(
                    f"\x03\x00binary\nKEY: url=%2Fimages%2F{name}&w={width}&q=75|avif\nHTTP/1.1 200 OK\n".encode())
        script.CACHE, script.TODO = cache, Path(tmp) / "todo"
        with contextlib.redirect_stdout(io.StringIO()):
            script.switched(old, new)
        left = sorted(f.name for f in cache.iterdir())
        check("replaced picture: its kept sizes and a removed one's go, the rest stay",
              left == ["same.webp-1200", "same.webp-640"], str(left))
        todo = sorted(script.TODO.read_text().split())
        check("replaced picture: it and the new one are made ahead, social cuts aren't",
              todo == ["images/added.webp", "images/new-art.webp"], str(todo))
        with contextlib.redirect_stdout(io.StringIO()):
            script.switched(old, Path(tmp) / "no-such-release")
        check("replaced picture: a wrong release path drops nothing", len(list(cache.iterdir())) == 2)


def run(conf_text: str) -> None:
    conf = strip_comments(conf_text)
    server_start = conf.index("server {")
    head, server = conf[:server_start], conf[server_start:]
    locs = locations(server)
    # The case lookup's location (an exact match again since the site went English only, Oct 31 2026).
    LOOKUP = "= /perm-case-status"
    # Every location that carries the lookup limits: the PERM lookup, its embed, and since Nov 29 2026 the USCIS
    # receipt lookup and each receipt block's list of checked numbers.
    USCIS_LOOKUP = "= /uscis-case-status"
    BLOCK_NUMBERS = "~ ^/uscis-receipt-blocks/[^/]+/numbers/?$"
    LOOKUPS = (LOOKUP, "= /embed/case-status", USCIS_LOOKUP, BLOCK_NUMBERS)
    # A shared recruitment record's pages (Nov 20 2026).
    SHARE = "^~ /share/recruitment/"

    # Every zone a location uses is declared, and every declared zone is used.
    declared_req = set(re.findall(r"limit_req_zone\s+\S+\s+zone=(\w+):", head))
    declared_conn = set(re.findall(r"limit_conn_zone\s+\S+\s+zone=(\w+):", head))
    used_req = {z for b in locs.values() for z in zones_in(b, "limit_req")}
    used_conn = {z for b in locs.values() for z in zones_in(b, "limit_conn")}
    check("every limit_req zone used is declared", used_req <= declared_req, str(used_req - declared_req))
    check("every limit_req zone declared is used", declared_req <= used_req, str(declared_req - used_req))
    check("every limit_conn zone used is declared", used_conn <= declared_conn, str(used_conn - declared_conn))
    check("every limit_conn zone declared is used", declared_conn <= used_conn, str(declared_conn - used_conn))

    # The analytics relay goes to PostHog, never to the app; internal locations
    # are only reached by nginx itself (the refresh mirror).
    relay = locs.get("^~ /ingest/", "")
    # The one nested location (PostHog's settings file, checked under "kept answers") is taken off, so the relay's
    # own directives are what the checks below read.
    ph_nest = re.search(r"location ~ \^/ingest/array/\[A-Za-z0-9_\]\+/config\$ \{([^}]*)\}", relay)
    ph = ph_nest.group(1) if ph_nest else ""
    relay_own = relay.replace(ph_nest.group(0), "") if ph_nest else relay
    # The emailed links, and a saved case's private calendar address (/cal/<token>.ics, convex/calendarFeeds.ts).
    mail_sel = r"~ ^/(prefs(/.*)?|unsubscribe|(queue|case|bulletin|employer|uscis|block|month|posted|policy)-alert/.*|firm-claim/.*|digest/.*|cal/[A-Za-z0-9]+\.ics)$"
    mail = locs.get(mail_sel, "")
    forms = locs.get("^~ /c/", "")
    proxied = {sel: b for sel, b in locs.items() if "proxy_pass" in b and not sel.startswith("@")
               and sel not in ("^~ /ingest/", mail_sel, "^~ /c/") and "internal;" not in b}
    # /mcp is checked on its own below: it keeps its own in-flight cap and no
    # crawler pools (an assistant's notification stream must not hold a render
    # slot for hours, and tool calls are not crawling).
    mcp = proxied.pop("= /mcp", "")
    # The token calls beside it are one short call each from the assistants' own addresses: the same caps, checked there too.
    mcp_tokens = proxied.pop("~ ^/mcp/(token|revoke)$", "")
    public = {sel: b for sel, b in proxied.items() if sel not in ("/_next/", "= /_next/image")}

    # The relay: PostHog's host, looked up at request time, the visitor's own
    # address forwarded, no cookies or credentials, a per-address limit, and
    # never the app's in-flight cap (it does not use the app).
    check("analytics relay exists", bool(relay))
    relay = relay_own
    check("relay goes to PostHog by variable (looked up per request)",
          "proxy_pass https://$pt_posthog_host;" in relay and "resolver " in relay)
    check("relay forwards the visitor's address", "proxy_set_header X-Forwarded-For $remote_addr;" in relay)
    check("relay sends PostHog's Host", "proxy_set_header Host $pt_posthog_host;" in relay)
    check("relay strips cookies and credentials",
          'proxy_set_header Cookie "";' in relay and 'proxy_set_header Authorization "";' in relay)
    check("relay has a per-address limit", "pt_api" in zones_in(relay, "limit_req"))
    check("relay does not hold app slots", "pt_app" not in zones_in(relay, "limit_conn"))
    # The email links go to the backend, never the app, with only the headers
    # it needs (Cloudflare's own would be refused by the backend's Cloudflare),
    # never stored, never framed.
    # The forms (Oct 31 2026): posted to /c/<route> here, relayed to the backend
    # with the visitor's address in X-PT-Client-IP (the backend replaces
    # X-Forwarded-For with whoever connected), the /c prefix dropped, nothing of
    # the visitor's beyond what a form needs, never stored, never the app.
    check("form relay exists", bool(forms))
    check("forms go to the backend, looked up per request",
          "proxy_pass https://$pt_convex_site$pt_c_path$is_args$args;" in forms and "resolver " in forms)
    # $uri is decoded: in a variable proxy_pass a %0d%0a in the path was a line break in the upstream request.
    check("forms build the path from the encoded request, never the decoded $uri",
          "$uri" not in forms
          and 'map $request_uri $pt_c_path { "~^/c(/[A-Za-z0-9/_.~-]*)(\\?|$)" $1; default /__pt_refused; }' in head)
    check("forms pass the visitor's address where the backend reads it",
          "proxy_set_header X-PT-Client-IP $remote_addr;" in forms)
    check("forms send only the headers a form needs",
          "proxy_pass_request_headers off;" in forms and "Cookie" not in forms and "Authorization" not in forms)
    check("forms are never stored", 'add_header Cache-Control "private, no-store" always;' in forms)
    check("forms have a per-address limit and hold no app slots",
          "pt_api" in zones_in(forms, "limit_req") and "pt_app" not in zones_in(forms, "limit_conn"))
    check("forms' bodies are capped", "client_max_body_size 64k;" in forms)
    check("email-link relay exists", bool(mail))
    check("email-link relay caps bodies like the forms", "client_max_body_size 64k;" in mail)
    check("email links go to the backend, looked up per request",
          "proxy_pass https://$pt_convex_site;" in mail and "resolver " in mail
          and "giant-dragon-464.convex.site" in mail)
    check("email links send only the headers the backend needs",
          "proxy_pass_request_headers off;" in mail and "proxy_set_header X-Forwarded-For $remote_addr;" in mail
          and "proxy_set_header Content-Type $content_type;" in mail)
    # The backend replaces X-Forwarded-For with whoever connected (this server), so the visitor's address must
    # also go where it reads it, or every click on an emailed link shares one per-address limit (Nov 18 2026).
    check("email links pass the visitor's address where the backend reads it",
          "proxy_set_header X-PT-Client-IP $remote_addr;" in mail)
    check("email-link pages are never stored", 'add_header Cache-Control "private, no-store" always;' in mail
          and "proxy_hide_header Cache-Control;" in mail)
    check("email-link pages can't be framed", "add_header X-Frame-Options DENY always;" in mail)
    check("email links have a per-address limit and hold no app slots",
          "pt_api" in zones_in(mail, "limit_req") and "pt_app" not in zones_in(mail, "limit_conn"))
    ph_map = re.search(r"map \$uri \$pt_posthog_host\s*\{([^}]*)\}", head)
    check("assets go to the assets host", ph_map is not None and "us-assets.i.posthog.com" in ph_map.group(1))

    # Lookups from everyone together hold at most a share of the app's slots.
    for sel in LOOKUPS:
        m = re.search(r"limit_conn\s+pt_lookup_conn\s+(\d+);", locs.get(sel, ""))
        check(f"{sel}: lookups-together cap below the whole-app cap", m is not None and int(m.group(1)) < 64)
    # The frozen Chrome 151 label that walked case numbers on Oct 6 2026 gets a
    # small allowance of lookups together, on both lookup pages.
    for sel in LOOKUPS:
        check(f"{sel}: the frozen label's lookups are limited together",
              "pt_stale_label" in zones_in(locs.get(sel, ""), "limit_req"))
    stale = re.search(r"\$pt_stale_label\s*\{([^}]*)\}", head)
    check("the frozen-label limit counts lookups only, under that exact label",
          stale is not None and '"~^lookups:Mozilla/5\\.0 \\(Windows NT 10\\.0; Win64; x64\\)' in stale.group(1)
          and "Chrome/151\\.0\\.0\\.0 Safari/537\\.36$\"" in stale.group(1) and 'default "";' in stale.group(1))
    lookup_all = re.search(r"\$pt_lookup_all\s*\{([^}]*)\}", head)
    check("pre-loads are not counted as lookups together",
          lookup_all is not None and '"1:1"   "";' in lookup_all.group(1))

    # What counts as a lookup, as nginx would read each request (Nov 29 2026): the per-address key, the
    # lookups-together label and the frozen label's key, for each kind of request.
    stale_ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/151.0.0.0 Safari/537.36"
    person_ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Version/18.5 Mobile/15E148 Safari/604.1"

    def lookup_vars(uri: str, args: str, prefetch: str = "", ua: str = person_ua) -> tuple[bool, str, str]:
        case = next((v for k, _, v in (a.partition("=") for a in args.split("&")) if k == "case"), "")
        env = {"uri": uri, "is_args": "?" if args else "", "arg_case": case, "args": args,
               "http_next_router_prefetch": prefetch, "http_user_agent": ua,
               "http_x_pt_verified_bot": "", "pt_audit": NOT_AUDIT}
        return (eval_map(head, "pt_lookup_key", env) != "", eval_map(head, "pt_lookup_all", env),
                eval_map(head, "pt_stale_label", env))

    # (request, counted per address, counted together)
    lookup_cases = [
        ("a PERM case lookup", ("/perm-case-status", "case=G-100-26125-868956"), True, True),
        ("the embedded PERM lookup", ("/embed/case-status", "case=G-100-26125-868956"), True, True),
        ("the bare PERM lookup page", ("/perm-case-status", ""), False, False),
        ("a USCIS receipt lookup", ("/uscis-case-status", "receipt=EAC3512345678"), True, True),
        ("a receipt lookup under an encoded name", ("/uscis-case-status", "%72eceipt=EAC3512345678"), True, True),
        ("the bare receipt lookup page", ("/uscis-case-status", ""), False, False),
        ("a block's list of checked numbers", ("/uscis-receipt-blocks/IOE09123/numbers", ""), True, True),
        ("a later page of a block's list", ("/uscis-receipt-blocks/IOE09123/numbers", "page=7&per=100"), True, True),
        ("a block's own page", ("/uscis-receipt-blocks/IOE09123", ""), False, False),
        ("the blocks list", ("/uscis-receipt-blocks", ""), False, False),
        ("an employer page with a receipt-looking query", ("/perm-employers/acme-inc", "receipt=EAC3512345678"), False, False),
    ]
    wrong = []
    for name, (uri, args), per_address, together in lookup_cases:
        got = lookup_vars(uri, args)
        if got[0] != per_address or (got[1] == "lookups") != together:
            wrong.append(f"{name}: per address {got[0]}, together {got[1]!r}")
    check("lookups: every kind counts as a lookup, and nothing else does", not wrong, "; ".join(wrong))
    check("lookups: a pre-load of a receipt lookup or a block's list is not one",
          lookup_vars("/uscis-case-status", "receipt=EAC3512345678", "1")[:2] == (False, "")
          and lookup_vars("/uscis-receipt-blocks/IOE09123/numbers", "", "1")[:2] == (False, ""))
    check("lookups: the frozen label's receipt lookups and list pages share its small allowance",
          lookup_vars("/uscis-case-status", "receipt=EAC3512345678", ua=stale_ua)[2] == "stale"
          and lookup_vars("/uscis-receipt-blocks/IOE09123/numbers", "", ua=stale_ua)[2] == "stale"
          and lookup_vars("/uscis-receipt-blocks/IOE09123", "", ua=stale_ua)[2] == "")
    check("lookups: the USCIS lookup and the block lists have locations of their own",
          USCIS_LOOKUP in locs and BLOCK_NUMBERS in locs, str([s for s in locs if "uscis" in s]))

    # THE SITE'S OWN DATA ROUTES ARE FOR ITS PAGES (Nov 29 2026). A script that says it's one, or a browser label that
    # leaves out the request headers every current browser sends, is refused with a JSON 403 that points at the free
    # API; verified crawlers, the audit key and the server itself never are. They also share a per-address rate.
    data_sel = next((sel for sel in locs if sel.startswith("~ ^/api/(") and "perm-entities" in sel), "")
    data = locs.get(data_sel, "")
    check("data routes: their own location", bool(data), str([sel for sel in locs if "/api" in sel]))
    data_rx = re.compile(data_sel[2:]) if data_sel else re.compile(r"(?!)")
    # The one list of data routes (scripts/data/data_routes.json) is what the client's Turnstile clearance and the
    # Cloudflare rule are built from. nginx names the same routes in the same order, or one of them has drifted.
    routes = json.loads(DATA_ROUTES.read_text())["routes"]
    listed = "~ ^/api/(" + "|".join(r["nginx"] for r in routes) + ")/?$"
    check("data routes: nginx names exactly the routes in scripts/data/data_routes.json, in its order",
          data_sel == listed, f"nginx: {data_sel[:90]}... list: {listed[:90]}...")
    data_paths = tuple(p for r in routes for p in r.get("paths", [])) + tuple(
        p + "employer" for r in routes for p in r.get("prefixes", []))
    unnamed = [p for r in routes for p in r.get("paths", []) if not re.fullmatch("/api/(" + r["nginx"] + ")", p)]
    check("data routes: each listed route's paths are ones its own nginx pattern names", not unnamed, str(unnamed))
    other_paths = ("/api/revalidate-sweep", "/api/cron/dispatch/case-status", "/api/cron/scorecard", "/api/health",
                   "/api/client-error", "/api/chat", "/api/chat/execute-tool", "/api/auth", "/api/extension/case",
                   "/api/google/callback", "/api/my-receipts", "/api/sweep-stamp", "/api/flag-notice",
                   "/api/developer/usage", "/api/review-prefill", "/api/perm-casesx", "/api/soc/a/b")
    check("data routes: every one the site's pages read for data is in it",
          all(data_rx.fullmatch(x) for x in data_paths), str([x for x in data_paths if not data_rx.fullmatch(x)]))
    check("data routes: nothing else is (refreshes, timers, health, sign-in, the chat, the extension, beacons)",
          not any(data_rx.fullmatch(x) for x in other_paths), str([x for x in other_paths if data_rx.fullmatch(x)]))
    api = locs.get("/api/", "")
    check("data routes: every limit /api/ has, and the data rate on top",
          set(zones_in(data, "limit_req")) == set(zones_in(api, "limit_req")) | {"pt_data"}
          and set(zones_in(data, "limit_conn")) == set(zones_in(api, "limit_conn")),
          f"{zones_in(data, 'limit_req')} {zones_in(data, 'limit_conn')}")
    check("data routes: refusals answer JSON",
          "error_page 429 @pt_slow_down_api;" in data and "error_page 503 @pt_busy_api;" in data
          and "error_page 403 @pt_not_for_scripts;" in data)
    check("data routes: a script is refused before the app",
          re.search(r"if \(\$pt_api_refuse\) \{\s*return 403;\s*\}", data) is not None)
    check("data routes: their rate is per address, so crawlers and the audit key skip it",
          re.search(r"limit_req_zone\s+\$pt_key\s+zone=pt_data:\S+\s+rate=\d+r/m;", head) is not None)
    nfs = locs.get("@pt_not_for_scripts", "")
    m = re.search(r"location @pt_not_for_scripts \{[^']*return 403 '([^']+)';", server)
    try:
        doc = json.loads(m.group(1)) if m else {}
    except ValueError:
        doc = {}
    check("data routes: a refused script reads JSON that points at the free API, never stored",
          "default_type application/json;" in nfs and 'Cache-Control "no-store" always' in nfs
          and doc.get("error") == "forbidden" and "permtracker.app/developers" in str(doc.get("message", "")))

    chrome = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36"
    mac_chrome = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36"
    firefox = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0"
    old_safari = ("Mozilla/5.0 (iPhone; CPU iPhone OS 15_8 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) "
                  "Version/15.6 Mobile/15E148 Safari/604.1")
    mac_safari = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.1 Safari/605.1.15"
    ios_chrome = ("Mozilla/5.0 (iPhone; CPU iPhone OS 16_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) "
                  "CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1")
    fb_app = ("Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) "
              "Mobile/15E148 [FBAN/FBIOS;FBAV/400.0]")
    headless = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/158.0.0.0 Safari/537.36"
    googlebot = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"

    def refuse(ua: str, site: str = "", mode: str = "", verified: str = "", audit: str = NOT_AUDIT, addr: str = "203.0.113.9") -> str:
        env = {"http_user_agent": ua, "http_sec_fetch_site": site, "http_sec_fetch_mode": mode,
               "http_x_pt_verified_bot": verified, "pt_audit": audit, "remote_addr": addr}
        return eval_map(head, "pt_api_refuse", env)

    # (who, what the gate gives, what it should: "" lets it through)
    gate_cases = [
        ("Chrome on the site's own page", refuse(chrome, "same-origin", "cors"), ""),
        ("Firefox on the site's own page", refuse(firefox, "same-origin", "cors"), ""),
        ("a reader opening a download link from the page", refuse(mac_chrome, "same-origin", "navigate"), ""),
        ("a reader opening a pasted link", refuse(chrome, "none", "navigate"), ""),
        ("a reader following a link from another site", refuse(chrome, "cross-site", "navigate"), ""),
        ("Safari before 16.4, which sends no fetch headers", refuse(old_safari), ""),
        ("Safari on a Mac before 16.4", refuse(mac_safari), ""),
        ("Chrome on an older iPhone (WebKit, no fetch headers)", refuse(ios_chrome), ""),
        ("Facebook's in-app browser on an older iPhone", refuse(fb_app), ""),
        ("a verified crawler", refuse(googlebot, verified="true"), ""),
        ("the site's own audit script", refuse("python-httpx/0.28.1", audit="1"), ""),
        ("the server's own check", refuse("curl/8.5.0", addr="127.0.0.1"), ""),
        ("the server's own check over IPv6", refuse("curl/8.5.0", addr="::1"), ""),
        ("curl", refuse("curl/8.7.1"), "script"),
        ("Python", refuse("Python-urllib/3.14"), "script"),
        ("the script that copied the live list", refuse("PERM-Watch personal dashboard; public summaries"), "script"),
        ("a bare Mozilla/5.0", refuse("Mozilla/5.0"), "script"),
        ("no user agent at all", refuse(""), "script"),
        ("a headless browser running the page (the morning checks are)", refuse(headless, "same-origin", "cors"), ""),
        ("a headless browser label without the fetch headers", refuse(headless), "nometa"),
        ("a CUBOT phone is a person", refuse("Mozilla/5.0 (Linux; Android 11; CUBOT X30) AppleWebKit/537.36 (KHTML, like Gecko) "
                                             "Chrome/158.0.0.0 Mobile Safari/537.36", "same-origin", "cors"), ""),
        ("node's own fetch", refuse("node"), "script"),
        ("an unverified Googlebot look-alike", refuse(googlebot, "same-origin", "cors"), "script"),
        ("a Chrome label without the headers Chrome always sends", refuse(chrome), "nometa"),
        ("a Firefox label without them", refuse(firefox), "nometa"),
        ("another site's page reading our data in a visitor's browser", refuse(chrome, "cross-site", "cors"), "cross"),
        ("an address ending in .127 isn't the server", refuse("curl/8.7.1", addr="203.0.113.127"), "script"),
    ]
    wrong = [f"{who}: {got!r}" for who, got, want in gate_cases if got != want]
    check("data routes: who is let through and who is refused", not wrong, "; ".join(wrong))

    # A range inside a receipt block: crawlers get 410, everyone the page is for still gets it.
    def range_refuse(ua: str, uri: str = "/uscis-receipt-blocks/IOE0936270", audit: str = NOT_AUDIT) -> str:
        return eval_map(head, "pt_range_refuse", {"http_user_agent": ua, "uri": uri, "pt_audit": audit})

    gptbot = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.3; +https://openai.com/gptbot"
    oai_search = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot"
    chatgpt = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot"
    cubot = "Mozilla/5.0 (Linux; Android 11; CUBOT X30) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36"
    range_cases = [
        *[(f"a crawler on {p}", range_refuse(gptbot, f"/uscis-receipt-blocks/{p}"), "1")
          for p in ("IOE093627", "IOE093627012", "LIN2690012", "MSC261501", "SRC2690123", "ioe0936270", "IOE0936270/")],
        *[(f"a crawler on {p}", range_refuse(gptbot, p), "")
          for p in ("/uscis-receipt-blocks", "/uscis-receipt-blocks/IOE0936", "/uscis-receipt-blocks/IOE09362",
                    "/uscis-receipt-blocks/LIN26150", "/uscis-receipt-blocks/LIN269001", "/uscis-receipt-blocks/IOE09362/numbers",
                    "/perm-employers/ioe0936270", "/perm-queue")],
        *[(who, range_refuse(ua), "1") for who, ua in (
            ("OpenAI's search crawler", oai_search), ("Amazon's", "Mozilla/5.0 (compatible; Amazonbot/0.1; +https://developer.amazon.com/support/amazonbot)"),
            ("Exa's", "Mozilla/5.0 (compatible; ExaSearchBot/1.0)"), ("Meta's", "meta-externalagent/1.1"), ("a spider", "Bytespider"))],
        *[(who, range_refuse(ua), "") for who, ua in (
            ("a person", chrome), ("a CUBOT phone", cubot), ("ChatGPT for a person", chatgpt), ("Googlebot", googlebot),
            ("Bingbot", "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)"), ("Telegram's preview", "TelegramBot (like TwitterBot)"),
            ("Slack's preview", "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)"), ("WhatsApp's preview", "WhatsApp/2.24"),
            ("Apple's preview", "Mozilla/5.0 (Macintosh) facebookexternalhit/1.1 Facebot Twitterbot/1.0"))],
        ("our own checks", range_refuse(gptbot, audit="1"), ""),
    ]
    wrong = [f"{who}: {got!r}" for who, got, want in range_cases if got != want]
    check("receipt ranges: crawlers are turned away, people and previews aren't", not wrong, "; ".join(wrong))
    check("receipt ranges: the refusal is given before the app and never stored",
          re.search(r"\n    if \(\$pt_range_refuse\) \{ return 410; \}\n", server) is not None
          and "error_page 410 @pt_range_for_people;" in server
          and 'Cache-Control "no-store" always' in locs.get("@pt_range_for_people", ""))

    # Refresh calls reach both copies.
    rev = locs.get("~ ^/api/revalidate-", "")
    check("refresh calls go to the first copy and are mirrored to the second",
          "mirror /__pt_revalidate_w2;" in rev and "proxy_pass http://permtracker_w1;" in rev)
    check("the mirror target is internal and goes to the second copy",
          "internal;" in locs.get("= /__pt_revalidate_w2", "")
          and "proxy_pass http://permtracker_w2$request_uri;" in locs.get("= /__pt_revalidate_w2", ""))
    cdn = re.search(r'map "\$upstream_http_cache_control\|\$uri\|\$arg__rsc" \$pt_cdn_kept\s*\{([^}]*)\}', head)
    check("the edge label is chosen from the app's label, the path and the navigation-data token", cdn is not None)
    edge = map_label(cdn.group(1) if cdn else "")
    page = "public, s-maxage=2592000, stale-while-revalidate=31536000"
    check("shareable pages may be served stale while refreshing and when the server errors",
          "stale-while-revalidate=" in edge(page, "/perm-queue", "") and "stale-if-error=" in edge(page, "/perm-queue", ""))
    for path in ("/perm-employers/adobe-inc", "/perm-attorneys/fragomen", "/perm-wages/15-1252-software-developers"):
        check(f"edge holds {path} a day", "stale-while-revalidate=86400" in edge(page, path, ""), edge(page, path, ""))
        check(f"edge holds {path}'s navigation data an hour", "stale-while-revalidate=3600" in edge(page, path, "1a2b3"),
              edge(page, path, "1a2b3"))
    check("other pages keep the hour", "stale-while-revalidate=3600" in edge(page, "/perm-queue", ""))
    check("an index page keeps the hour", "stale-while-revalidate=3600" in edge(page, "/perm-employers", ""))
    for label in ("private, no-cache, no-store", "private, s-maxage=60", "no-store, s-maxage=60"):
        check(f"a private answer is never stored ({label})", edge(label, "/perm-employers/adobe-inc", "") == "")
    check("entity pages are served stale when the server errors too",
          "stale-if-error=" in edge(page, "/perm-employers/adobe-inc", ""))
    check("an address containing 'private' is still stored",
          "stale-while-revalidate=86400" in edge(page, "/perm-employers/private-equity-partners-llc", ""))
    check("an answer with no label is never stored", edge("", "/perm-employers/adobe-inc", "") == "")
    held = map_label(map_body(head, "pt_cdn_cc")[1])
    kept = edge(page, "/perm-employers/adobe-inc", "")
    check("a page the app calls stale is held ten seconds, any other as before",
          held("STALE", "", kept).startswith("max-age=10,") and {held(x, "", kept) for x in ("HIT", "MISS", "")} == {"$pt_cdn_kept"},
          f"{held('STALE', '', kept)} {held('HIT', '', kept)}")
    check("stale navigation data isn't stored, and a private answer never is",
          held("STALE", "1", kept) == "" and held("HIT", "1", kept) == "$pt_cdn_kept" and held("STALE", "", "") == "$pt_cdn_kept")
    # Navigation data Cloudflare stores carries the tag "rsc", and only that: each deploy drops the tag after it
    # switches, so the build before's payloads can't reach the live page (Sentry 5N, Nov 5 2026).
    # eval_map can't read pt_cdn_cc's quoted values, so the edge label comes from map_label above.
    tag = lambda cc, path, rsc, hdr="": eval_map(head, "pt_cache_tag",
                                                 {"pt_cdn_cc": edge(cc, path, rsc), "arg__rsc": rsc, "http_rsc": hdr,
                                                  "uri": path})
    tags = lambda cc, path, rsc, hdr="": [x for x in tag(cc, path, rsc, hdr).split(",") if x]
    check("stored navigation data is tagged for the deploy's purge", "rsc" in tags(page, "/perm-queue", "1a2b3"),
          tag(page, "/perm-queue", "1a2b3"))
    check("an employer page's stored navigation data is tagged too", "rsc" in tags(page, "/perm-employers/adobe-inc", "x9"))
    check("a page carries its own tag and never rsc, so a deploy keeps Cloudflare's copies of pages",
          tags(page, "/perm-employers/adobe-inc", "") == ["pg:/perm-employers/adobe-inc"] and tags(page, "/", "") == ["pg:/"],
          f"{tag(page, '/perm-employers/adobe-inc', '')} {tag(page, '/', '')}")
    check("a page and its navigation data share the page's tag, so a sweep's purge drops both",
          "pg:/today" in tags(page, "/today", "") and "pg:/today" in tags(page, "/today", "1a2b3"),
          f"{tag(page, '/today', '')} {tag(page, '/today', '1a2b3')}")
    check("an address outside the tag's characters gets no page tag, its navigation data still rsc",
          tags(page, "/perm-employers/caf\u00e9", "") == [] and tags(page, "/perm-employers/caf\u00e9", "x9") == ["rsc"])
    check("a private answer is never tagged", tag("private, no-store", "/perm-queue", "1a2b3") == ""
          and tag("private, no-store", "/today", "") == "")
    check("navigation data asked for by Next's RSC header alone is tagged", "rsc" in tags(page, "/perm-queue", "", "1"))
    check("the tag is sent from the server block every page location inherits",
          "add_header Cache-Tag $pt_cache_tag;" in server.split("location", 1)[0])
    browser = re.search(r"map \$upstream_http_cache_control \$pt_browser_cc\s*\{([^}]*)\}", head)
    check("browsers revalidate shareable pages and their navigation data",
          browser is not None and re.search(r'"~\*s-maxage"\s+"public, max-age=0, must-revalidate";', browser.group(1)) is not None
          and "stale-while-revalidate" not in browser.group(1))
    check("browsers get the rewritten Cache-Control, the app's own is hidden",
          "proxy_hide_header Cache-Control;" in server.split("location", 1)[0]
          and "add_header Cache-Control $pt_browser_cc always;" in server.split("location", 1)[0])
    # A location that hides headers of its own drops the server's hide, and one
    # that adds headers of its own drops the server's add: it must then set its
    # own Cache-Control, or browsers get two or none.
    for sel, b in locs.items():
        if "proxy_pass" in b and ("proxy_hide_header" in b or "add_header" in b):
            check(f"{sel}: sets its own Cache-Control", "add_header Cache-Control" in b,
                  "proxies and sets headers of its own, so it inherits neither the hide nor the add")
    ups = re.findall(r"upstream (permtracker_\w+)\s*\{([^}]*)\}", head)
    check("every app upstream closes idle connections before Node does (under 5 s)",
          len(ups) >= 3 and all(re.search(r"keepalive_timeout\s+[1-4]s;", b) for _, b in ups), str([n for n, _ in ups]))
    check("the copies' upstream files are included",
          all(f"include /etc/nginx/permtracker-active-{n}.conf;" in head for n in ("upstream", "w1", "w2")))
    check("the proxied locations were found", len(proxied) >= 5, str(sorted(proxied)))

    # The whole-app cap on every proxied location (inheritance is dropped).
    for sel, b in proxied.items():
        check(f"{sel}: whole-app in-flight cap", "pt_app" in zones_in(b, "limit_conn"))

    # People and crawlers are limited everywhere a page or API answers.
    crawler_req = {"pt_search", "pt_bot", "pt_bots", "pt_meta", "pt_perplexity", "pt_slowcrawl"}
    crawler_conn = {"pt_search_conn", "pt_oai_conn", "pt_bots_conn"}
    for sel, b in public.items():
        req = set(zones_in(b, "limit_req"))
        conn = set(zones_in(b, "limit_conn"))
        check(f"{sel}: crawler rate limits", crawler_req <= req, str(crawler_req - req))
        check(f"{sel}: crawler in-flight caps", crawler_conn <= conn, str(crawler_conn - conn))
        check(f"{sel}: people's assistants' rate and in-flight cap", "pt_assist" in req and "pt_assist_conn" in conn)
        check(f"{sel}: per-address in-flight cap", "pt_perip" in conn)
        check(f"{sel}: some per-person rate limit", bool(req & {"pt_page", "pt_api", "pt_lookup"}))

    # Case lookups carry the lookup limit, pages carry the page and pre-load
    # limits, and the API its own.
    for sel in LOOKUPS:
        b = locs.get(sel, "")
        check(f"{sel}: lookup limit", "pt_lookup" in zones_in(b, "limit_req"))
    # A block's list pages have a smaller allowance beside it, counted the same way, and no other page does (Jan 1 2027).
    check("the block lists: their own allowance, on them alone",
          [sel for sel, b in locs.items() if "pt_list" in zones_in(b, "limit_req")] == [BLOCK_NUMBERS])
    list_rate = re.search(r"limit_req_zone\s+\$pt_lookup_key\s+zone=pt_list:\S+\s+rate=(\d+)r/m;", head)
    list_wait = re.search(r"limit_req zone=pt_list burst=(\d+) delay=(\d+);", locs.get(BLOCK_NUMBERS, ""))
    check("the block lists: a reader turning pages gets 30 at once, and a page past that waits 15 s at most",
          list_rate is not None and list_wait is not None and int(list_wait[2]) >= 30
          and (int(list_wait[1]) - int(list_wait[2])) * 60 / int(list_rate[1]) <= 15)
    for sel in ("/", *LOOKUPS):
        req = zones_in(locs.get(sel, ""), "limit_req")
        check(f"{sel}: page and pre-load limits", {"pt_page", "pt_prefetch"} <= set(req))
        m = re.search(r"limit_conn\s+pt_prefetch_conn\s+(\d+);", locs.get(sel, ""))
        check(f"{sel}: pre-loads together hold only part of the app's slots", m is not None and int(m.group(1)) < 64)
    check("/api/: its own limit", "pt_api" in zones_in(locs.get("/api/", ""), "limit_req"))

    # The public API: the app's cap, its own share of it, JSON refusals.
    v1 = locs.get("~ ^/v1(/|$)", "")
    check("/v1: exists", bool(v1))
    m = re.search(r"limit_conn\s+pt_apiall\s+(\d+);", v1)
    check("/v1: API calls together hold a share of the app's slots", m is not None and int(m.group(1)) < 64)
    # A caller turned away here reads the same body the API itself sends: a problem
    # document with `error` as an object (src/lib/api/route.ts, apiError). The short
    # form /api/ keeps has `error` as a word, so `error.code` reads as nothing.
    check("/v1: refusals answer in the API's own error shape",
          "error_page 429 @pt_slow_down_v1;" in v1 and "error_page 503 @pt_busy_v1;" in v1 and "_api;" not in v1)
    for loc, code, secs, name in (("@pt_slow_down_v1", 429, 30, "rate_limited"), ("@pt_busy_v1", 503, 15, "unavailable")):
        b = locs.get(loc, "")
        check(f"{loc}: a problem document, {code} with Retry-After {secs}", "default_type application/problem+json;" in b
              and f"Retry-After {secs} always" in b and 'Cache-Control "no-store" always' in b)
        m = re.search(r"location " + re.escape(loc) + r" \{[^']*return " + str(code) + r" '([^']+)';", server)
        try:
            doc = json.loads(m.group(1)) if m else {}
        except ValueError:
            doc = {}
        err = doc.get("error")
        check(f"{loc}: `error` is an object with the code, the words and the wait",
              isinstance(err, dict) and err.get("code") == name == doc.get("code") and doc.get("status") == code
              and err.get("retryAfter") == secs == doc.get("retryAfter") and bool(err.get("message"))
              and err.get("message") == doc.get("detail") and str(doc.get("type", "")).endswith("#error-" + name.replace("_", "-")))
    # The MCP server: its own cap, never the app's, a per-person rate, streams
    # passed through unbuffered.
    check("/mcp: exists", bool(mcp))
    check("/mcp: its own in-flight cap, not the app's",
          "pt_mcpall" in zones_in(mcp, "limit_conn") and "pt_app" not in zones_in(mcp, "limit_conn"))
    check("/mcp: per-address cap and rate", "pt_perip" in zones_in(mcp, "limit_conn") and "pt_api" in zones_in(mcp, "limit_req"))
    check("/mcp: refusals answer JSON", "error_page 429 @pt_slow_down_api;" in mcp and "error_page 503 @pt_busy_api;" in mcp)
    check("/mcp: streams unbuffered", "proxy_buffering off;" in mcp)
    check("/mcp/token and /mcp/revoke: /mcp's caps and JSON refusals",
          zones_in(mcp_tokens, "limit_conn") == zones_in(mcp, "limit_conn") and zones_in(mcp_tokens, "limit_req") == zones_in(mcp, "limit_req")
          and "error_page 429 @pt_slow_down_api;" in mcp_tokens and "error_page 503 @pt_busy_api;" in mcp_tokens)

    # People are SLOWED before they are refused; crawlers are refused at once.
    # Search engines too (Oct 21 2026): Googlebot's bursts ran past the 12 in
    # flight and got 503s while its average stayed under the rate.
    for zone, conn in (("pt_search", "pt_search_conn"), ("pt_search", "pt_oai_conn"), ("pt_assist", "pt_assist_conn")):
        delays = [int(d) for d in re.findall(rf"limit_req\s+zone={zone}\s+burst=\d+\s+delay=(\d+);", server)]
        caps = [int(c) for c in re.findall(rf"limit_conn\s+{conn}\s+(\d+);", server)]
        check(f"{zone}: the part of a burst let through at once fits its in-flight cap",
              bool(delays) and bool(caps) and max(delays) + 1 <= min(caps), f"delay {delays} cap {caps}")
    for zone in ("pt_page", "pt_lookup", "pt_list", "pt_api", "pt_search", "pt_assist"):
        lines = re.findall(rf"limit_req\s+zone={zone}\s+([^;]*);", server)
        check(f"{zone}: two-stage (delay=), never nodelay",
              bool(lines) and all("delay=" in x and "nodelay" not in x for x in lines), str(lines))
    meta = re.search(r"map \$pt_bot_key \$pt_meta_key\s*\{([^}]*)\}", head)
    check("Meta's crawler has its own lower allowance",
          meta is not None and '"meta-externalagent" meta;' in meta.group(1)
          and re.search(r"zone=pt_meta:\S+\s+rate=30r/m;", head) is not None)
    perp = re.search(r"map \$http_user_agent \$pt_perplexity_key\s*\{([^}]*)\}", head)
    check("Perplexity's crawler has the same lower allowance, verified or not",
          perp is not None and '"~*PerplexityBot" perplexity;' in perp.group(1) and "Perplexity-User" not in perp.group(1)
          and re.search(r"zone=pt_perplexity:\S+\s+rate=30r/m;", head) is not None)
    slow = re.search(r"map \$http_user_agent \$pt_slowcrawl_key\s*\{([^}]*)\}", head)
    check("ClaudeBot and Applebot have the same lower allowance, each its own, verified or not",
          slow is not None and '"~*ClaudeBot" claude;' in slow.group(1) and '"~*Applebot" apple;' in slow.group(1)
          and "Claude-User" not in slow.group(1) and re.search(r"zone=pt_slowcrawl:\S+\s+rate=30r/m;", head) is not None)
    check("Exa's crawlers, pages and images, share one 30-a-minute allowance of their own",
          slow is not None and '"~*ExaSearchBot" exa;' in slow.group(1))
    fam = re.search(r"map \$http_user_agent \$pt_search_family\s*\{([^}]*)\}", head)
    allmap = re.search(r"map \$pt_search_key \$pt_search_all\s*\{([^}]*)\}", head)
    check("Ahrefs' verified site audit runs at the search pace, outside Google's and Bing's slots",
          fam is not None and '"~*AhrefsSiteAudit" ahrefs;' in fam.group(1)
          and allmap is not None and 'ahrefs "";' in allmap.group(1))
    fl = re.search(r"map \$request_uri \$pt_filtered_all\s*\{([^}]*)\}", head)
    page = re.search(r"\n    location / \{([^}]*)\}", conf)
    check("filtered decision searches share 8 in-flight slots in the page location, the bare page not counted",
          fl is not None and '"~^/uscis-decisions\\?" decisions;' in fl.group(1) and 'default "";' in fl.group(1)
          and page is not None and "limit_conn pt_filtered_conn 8;" in page.group(1))
    pf = re.search(r"map \$http_next_router_prefetch \$pt_prefetch_all\s*\{([^}]*)\}", head)
    check("pre-loads from everyone share one in-flight cap", pf is not None and '"1" prefetch;' in pf.group(1)
          and "default \"\";" in pf.group(1))
    for zone in ("pt_bot", "pt_bots", "pt_meta", "pt_perplexity", "pt_slowcrawl", "pt_prefetch"):
        lines = re.findall(rf"limit_req\s+zone={zone}\s+([^;]*);", server)
        check(f"{zone}: refused at once (nodelay)", bool(lines) and all("nodelay" in x for x in lines), str(lines))

    # A pre-load never counts against the page or lookup limits, and does count
    # against its own; search engines are outside the shared crawler pool.
    check("pre-load exempt from page limit",
          re.search(r'map \$http_next_router_prefetch \$pt_page_key\s*\{\s*"1"\s+"";', head) is not None)
    check("pre-load has its own allowance",
          re.search(r'map \$http_next_router_prefetch \$pt_prefetch_key\s*\{\s*"1"\s+\$pt_key;\s*default\s+"";', head) is not None)
    lookup_map = re.search(r"\$pt_lookup_key\s*\{([^}]*)\}", head)
    check("pre-load exempt from lookup limit", lookup_map is not None and '"1:1"   "";' in lookup_map.group(1))
    bot_map = re.search(r"\$pt_bot_key\s*\{([^}]*)\}", head)
    for name, verified, ua, want_bot, want_assist in ASSIST_CASES:
        bot, assist = crawler_keys(head, verified, ua)
        check(f"pools for {name}", (bot, assist) == (want_bot, want_assist), f"bot={bot!r} assist={assist!r}")
    for name, verified, audit, ua, limited in PERSON_CASES:
        key = eval_map(head, "pt_key", {"http_x_pt_verified_bot": verified, "pt_audit": audit, "http_user_agent": ua, "binary_remote_addr": "ADDR", "remote_addr": "ADDR"})
        check(f"per-address limits for {name}", (key in ("ADDR", "$binary_remote_addr")) == limited, key)
    oai_ua = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot"
    for verified, want_lane, want_slots in (("true", "openai", "openai"), ("false", "", "")):
        env = {"http_x_pt_verified_bot": verified, "http_user_agent": oai_ua}
        lane = eval_map(head, "pt_search_key", env)
        slots = eval_map(head, "pt_oai_all", {"pt_search_key": lane})
        shared = eval_map(head, "pt_search_all", {"pt_search_key": lane})
        check(f"OAI-SearchBot (verified {verified}) in its own lane, never in Google's slots",
              (lane, slots, shared) == (want_lane, want_slots, ""), f"lane={lane!r} slots={slots!r} shared={shared!r}")
    g_env = {"http_x_pt_verified_bot": "true", "http_user_agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"}
    g_lane = eval_map(head, "pt_search_key", g_env)
    check("Googlebot keeps the search engines' shared slots",
          (g_lane, eval_map(head, "pt_search_all", {"pt_search_key": g_lane}), eval_map(head, "pt_oai_all", {"pt_search_key": g_lane})) == ("google", "search", ""))
    check("search engines kept out of the shared crawler pool",
          bot_map is not None and bot_map.group(1).lstrip().startswith('"~^true:[a-z]+:"  "";'))

    # Files served from disk carry no limits.
    icons = r"~ ^/(favicon\.ico|icon-192\.png|icon-512\.png|icon\.svg|badge-72\.png|apple-touch-icon\.png)$"
    check("the root icons are served from disk", "root /srv/permtracker/app/live/public;" in locs.get(icons, "")
          and "max-age=86400" in locs.get(icons, ""))
    touch = r"~ ^/apple-touch-icon(-[0-9]+x[0-9]+)?(-precomposed)?\.png$"
    check("an iPhone's touch-icon variants get the site's one icon, from disk",
          "try_files /apple-touch-icon.png @app;" in locs.get(touch, "") and "root /srv/permtracker/app/live/public;" in locs.get(touch, ""))
    for sel in ("/_next/static/", "~ ^/(images|og|lottie|about|agency|videos)/", icons, touch):
        b = locs.get(sel, "")
        check(f"{sel}: no limits on files from disk", not zones_in(b, "limit_req") and not zones_in(b, "limit_conn"))

    # WHAT nginx KEEPS (Dec 30 2026): four named addresses and no other, none saying anything about a visitor.
    stamps = ("= /api/sweep-stamp", "= /api/flag-notice")
    kept = ("= /_next/image", "^~ /ingest/", *stamps)
    check("kept answers: only these addresses have a cache",
          sorted(s for s, b in locs.items() if re.search(r"proxy_cache\s+pt_", b)) == sorted(kept),
          str([s for s, b in locs.items() if re.search(r"proxy_cache\s+pt_", b)]))
    check("kept answers: no cache is set for the whole server",
          re.search(r"^    proxy_cache\b", server, re.M) is None)
    check("kept answers: in the relay only PostHog's settings file",
          "proxy_cache pt_small;" in ph and "proxy_cache " not in relay)
    check("the settings file: not with a query, and never with a cookie, a sign-in or an origin of its own",
          "proxy_cache_bypass $is_args;" in ph and "proxy_no_cache $is_args $pt_not_ok;" in ph
          and all(f'proxy_set_header {h} "";' in ph for h in ("Cookie", "Authorization", "Origin", "Referer", "Accept-Encoding")))
    for sel in ("= /_next/image", *stamps):
        b = locs.get(sel, "")
        check(f"{sel}: the app never sees a cookie or a sign-in, so no kept answer can hold one person's",
              'proxy_set_header Cookie "";' in b and 'proxy_set_header Authorization "";' in b)
        check(f"{sel}: the app gets the headers the server block gives", all(
            f"proxy_set_header {h};" in b for h in ("Host $host", "X-Real-IP $remote_addr", "X-Forwarded-For $remote_addr",
                                                    "X-Forwarded-Proto https", "X-Forwarded-Host $host")))
        check(f"{sel}: only a 200 is kept", "$pt_not_ok;" in b and "proxy_buffering on;" in b)
        check(f"{sel}: one maker at a time, the old copy served meanwhile",
              "proxy_cache_lock on;" in b and "updating" in b and "proxy_cache_background_update on;" in b)
        check(f"{sel}: no headers of its own, so the server's stay", "add_header" not in b and "proxy_hide_header" not in b)
    for sel in stamps:
        b = locs.get(sel, "")
        check(f"{sel}: every limit /api/ has", all(sorted(zones_in(b, d)) == sorted(zones_in(locs.get("/api/", ""), d))
                                                   for d in ("limit_req", "limit_conn")))
        check(f"{sel}: kept as long as the app says, by the path alone",
              'proxy_cache_key "$uri";' in b and "Cache-Control" not in b and "proxy_cache_valid" not in b)
    img = locs.get("= /_next/image", "")
    check("pictures: whole-app cap", "limit_conn pt_app 64;" in img)
    check("pictures: kept by the address and the kind the browser takes, never its raw Accept line",
          'proxy_cache_key "$args|$pt_img_kind";' in img and "proxy_set_header Accept $pt_img_accept;" in img
          and "proxy_ignore_headers Cache-Control Expires Vary;" in img)
    check("pictures: kept 200s only, in a bounded store",
          "proxy_cache_valid 200 7d;" in img and "proxy_no_cache $pt_img_unkeyed $pt_img_unmade $pt_not_ok;" in img
          and re.search(r"proxy_cache_path \S+ levels=1:2 keys_zone=pt_pictures:\S+ max_size=1g inactive=60d", head) is not None)
    kinds = {"Safari": "image/webp,image/avif,image/jxl,*/*;q=0.5", "an older phone": "image/webp,*/*", "a tool": "*/*", "none": ""}
    got = {who: eval_map(head, "pt_img_kind", {"http_accept": a}) for who, a in kinds.items()}
    check("pictures: a browser that takes only JPEG or PNG is never given another's kind",
          got == {"Safari": "avif", "an older phone": "webp", "a tool": "orig", "none": "orig"}
          and eval_map(head, "pt_img_accept", {"pt_img_kind": "orig"}) == "image/jpeg,image/png", str(got))
    unkeyed = lambda a: eval_map(head, "pt_img_unkeyed", {"args": a})
    ours = "url=%2Fimages%2Fcontent%2Fa.webp&w=640&q=75"
    check("pictures: the loader's own address is kept, under no other spelling",
          unkeyed(ours) == "" and all(unkeyed(a) for a in (
              "URL=%2Fimages%2Fa.webp&" + ours, ours + "&url=%2Fimages%2Fb.webp", "w=640&url=%2Fimages%2Fa.webp&q=75",
              "url=%2Fapi%2Fx&w=640&q=75", "url=https%3A%2F%2Fexample.com%2Fa.png&w=640&q=75", "")))
    unmade = lambda kind, typ: eval_map(head, "pt_img_unmade", {"pt_img_kind": kind, "upstream_http_content_type": typ})
    check("pictures: an original handed back unshrunk is never kept",
          unmade("avif", "image/avif") == "" and unmade("orig", "image/png") == ""
          and unmade("avif", "image/webp") == "1" and unmade("webp", "image/png") == "1" and unmade("orig", "image/webp") == "1")
    check("pictures: every resized picture carries the tag a release can drop at Cloudflare",
          eval_map(head, "pt_cache_tag", {"pt_cdn_cc": "", "http_rsc": "", "arg__rsc": "", "uri": "/_next/image"}) == "img")
    replaced_picture()

    # A refusal keeps its status (no "=" in error_page) and reaches a page that
    # reloads itself, with Retry-After and no-store. The reload is a script the
    # reader can switch off (WCAG 2.2.1, axe's meta-refresh rule): a meta
    # refresh can't be stopped, and the morning accessibility check met it on
    # every page the full app turned away.
    check("429 keeps its status", re.search(r"error_page 429 @pt_slow_down;", server) is not None)
    check("503 keeps its status", re.search(r"error_page 503 @pt_busy;", server) is not None)
    api = locs.get("/api/", "")
    check("/api/: refusals answer JSON", "error_page 429 @pt_slow_down_api;" in api and "error_page 503 @pt_busy_api;" in api)
    for loc, code, secs in (("@pt_slow_down_api", 429, 30), ("@pt_busy_api", 503, 15)):
        b = locs.get(loc, "")
        check(f"{loc}: JSON {code} with Retry-After {secs}", "default_type application/json;" in b
              and f"return {code} '{{" in b and f"Retry-After {secs} always" in b and 'Cache-Control "no-store" always' in b)
    check("proxy time limit covers the 300 s scorecard job", re.search(r"proxy_read_timeout\s+300s;", server) is not None)
    for loc, code, secs, reload_ms in (("@pt_slow_down", 429, 30, 10000), ("@pt_busy", 503, 15, 15000)):
        b = locs.get(loc, "")
        check(f"{loc}: serves {code}.html", f"try_files /{code}.html ={code};" in b)
        check(f"{loc}: Retry-After {secs}", f"Retry-After {secs} always" in b)
        check(f"{loc}: never cached", 'Cache-Control "no-store" always' in b)
        page = ERRORS_DIR / f"{code}.html"
        text = page.read_text() if page.exists() else ""
        check(f"{code}.html exists", bool(text))
        check(f"{code}.html has no timed meta refresh (WCAG 2.2.1)",
              re.search(r"http-equiv\s*=\s*[\"']?refresh", text, re.I) is None)
        check(f"{code}.html reloads itself by script after {reload_ms} ms",
              f"setTimeout(function () {{ location.reload(); }}, {reload_ms});" in text)
        stay = re.search(r'<button type="button" class="stay" id="pt-stay" hidden>([^<]+)</button>', text)
        check(f"{code}.html offers a button that stops the reload",
              stay is not None and "clearTimeout(timer);" in text
              and 'getElementById("pt-stay")' in text and "stay.hidden = false;" in text)
        check(f"{code}.html has no em dash", "—" not in text)
        # The counting image: only a browser that draws the page fetches it.
        check(f"{code}.html carries the counting image", f'src="/__pt/busy-seen?k={code}"' in text)

    # People shown a refusal: nginx answers the image itself (never the app,
    # which is full when this matters), logs it to the health check's own file,
    # and keeps one address from filling that file.
    seen = locs.get("= /__pt/busy-seen", "")
    check("busy-seen: logged to its own file", "access_log /var/log/permtracker-busy/seen.log pt_busy_seen;" in seen)
    # empty_gif, never `return`: a return answers before limit_req runs.
    check("busy-seen: answered by nginx, after its limit", "empty_gif;" in seen and "return" not in seen
          and "proxy_pass" not in seen)
    check("busy-seen: one address can't fill the log", zones_in(seen, "limit_req") == ["pt_busy_seen"])

    # The watchdog's check on nginx itself (bin/permtracker-watchdog). Answered
    # by nginx with no limit, so a full app can never fail it.
    alive = locs.get("= /__pt/nginx-alive", "")
    check("nginx-alive: answered by nginx itself", "return 204;" in alive and "proxy_pass" not in alive)
    check("nginx-alive: no limit can refuse it", "limit_req" not in alive and "limit_conn" not in alive)
    fmt = re.search(r"log_format pt_busy_seen '([^']*)'", head)
    check("busy-seen: log records time, status, address, kind and browser",
          fmt is not None and all(v in fmt.group(1) for v in ("$time_iso8601", "$status", "$remote_addr", "$arg_k", "$http_user_agent")))

    # WordPress and PHP probes stop at nginx (Oct 9 2026). The pattern must be
    # the first regex location (nginx takes the first that matches), answer
    # itself, and miss every real page, an employer named "WP Engine" included.
    probe_sel = next((s for s in locs if s.startswith("~*") and "wp-admin" in s), None)
    probe_body = locs.get(probe_sel, "") if probe_sel else ""
    first_regex = next((s for s in locs if s.startswith("~")), None)
    check("php probes: answered 404 by nginx itself",
          bool(probe_sel) and "return 404;" in probe_body and "proxy_pass" not in probe_body)
    check("php probes: first of the regex locations", probe_sel is not None and first_regex == probe_sel, str(first_regex))
    pattern = re.compile(probe_sel.split(None, 1)[1].strip(), re.I) if probe_sel else None
    hits = ["/index.php", "/index.php/wp-json/batch/v1", "/wp-admin/edit.php", "/wp-json/wp/v2/users",
            "/xmlrpc.php", "/WP-LOGIN.PHP", "/wordpress/", "/wp-content/plugins/x/readme.txt"]
    misses = ["/", "/perm-employers/wp-engine-inc", "/perm-wages/php-developer", "/perm-employers/wordpress-vip", "/perm-employers/wordpress", "/perm-employers/wp-content",
              "/tools/wage-levels", "/_next/static/chunks/main.js", "/api/perm-cases", "/perm-case-status"]
    check("php probes: every probe path matches", pattern is not None and all(pattern.search(p) for p in hits),
          str([p for p in hits if not (pattern and pattern.search(p))]))
    check("php probes: no real page matches", pattern is not None and not any(pattern.search(p) for p in misses),
          str([p for p in misses if pattern and pattern.search(p)]))

    # robots.txt is served from the live release's built file and never waits
    # behind a limit (Oct 24 2026): a refused robots.txt pauses Google's crawl of
    # the whole site.
    robots = locs.get("= /robots.txt", "")
    check("robots.txt: served from the built file in the live release",
          "root /srv/permtracker/app/live/.next/server/app;" in robots and "try_files /robots.txt.body @app;" in robots)
    check("robots.txt: no limit can refuse it",
          robots != "" and not zones_in(robots, "limit_req") and not zones_in(robots, "limit_conn"))
    for path, body in (("/manifest.webmanifest", "manifest.webmanifest.body"), ("/icon.png", "icon.png.body")):
        loc = locs.get(f"= {path}", "")
        check(f"{path}: from the built file, and no limit can refuse it",
              f"try_files /{body} @app;" in loc and not zones_in(loc, "limit_req") and not zones_in(loc, "limit_conn"))

    # The automatic defense's log (bin/permtracker-defend reads it every
    # minute). Declared at server level, beside the main log: an access_log
    # there replaces the one nginx.conf sets, so naming only the new one would
    # stop the main log.
    server_level = server[: server.index("location")]
    check("defend: request log kept at server level",
          "access_log /var/log/permtracker-busy/defend.log pt_defend" in server_level)
    check("defend: main access log still written", "access_log /var/log/nginx/access.log pt_main;" in server_level)
    main_fmt = re.search(r"log_format pt_main ((?:'[^']*'\s*)+);", head)
    main_text = "".join(re.findall(r"'([^']*)'", main_fmt.group(1))) if main_fmt else ""
    check("main log keeps the combined fields first, the request line through the share-key map", main_text.startswith(
        '$remote_addr - $remote_user [$time_local] "$pt_log_request" $status $body_bytes_sent "$http_referer" "$http_user_agent" '))
    check("main log records nginx's time, the app's time and Next's cache answer",
          all(f in main_text for f in ("rt=$request_time", "urt=$upstream_response_time", "nc=$upstream_http_x_nextjs_cache")))
    fmt = re.search(r"log_format pt_defend '([^']*)'", head)
    check("defend: log records time, status, network, crawler flag, path and browser",
          fmt is not None and fmt.group(1).startswith('$msec $status $http_x_pt_asn $http_x_pt_verified_bot "$pt_log_uri" "$http_user_agent"'))
    # $uri of a turned-away request is the busy page's /503.html; the defense
    # needs the page the visitor asked for (Oct 12 2026).
    check("defend: the path is the one asked for, not the busy page's", fmt is not None and '"$uri"' not in fmt.group(1))
    check("defense log records whether a request is a pre-load, then whether it carried the audit key",
          fmt is not None and fmt.group(1).endswith('"$http_user_agent" $http_next_router_prefetch $pt_audit'))

    # A recruitment record shared by link opens to anyone holding the key in its
    # path (/share/recruitment/<key>), and the Privacy Policy says only a one-way
    # hash of it is kept (Nov 20 2026). Both request logs write the request
    # through a map that blanks the key and keeps the rest: the method, the path
    # before the key, any query string and the protocol.
    check("share keys: the main log never writes the raw request line",
          '"$request"' not in main_text and "$request " not in main_text)
    check("share keys: the defense log never writes the raw path",
          fmt is not None and "$request_uri" not in fmt.group(1))
    check("share keys: the defense log's map reads the path asked for, not the busy page's",
          map_body(head, "pt_log_uri")[0] == "$request_uri")

    def logged(out_var: str, source: str, value: str) -> str:
        got = eval_map(head, out_var, {source: value})
        return value if got == f"${source}" else got

    request_cases = [
        ("GET /share/recruitment/q7Zt0Lw_-3fXbV9kR2mN8pS1uY4eH6c HTTP/1.1", "GET /share/recruitment/redacted HTTP/1.1"),
        ("GET /share/recruitment/q7Zt0Lw_-3f?_rsc=1x9 HTTP/2.0", "GET /share/recruitment/redacted?_rsc=1x9 HTTP/2.0"),
        ("HEAD /Share//Recruitment/q7Zt0Lw_-3f HTTP/1.1", "HEAD /Share//Recruitment/redacted HTTP/1.1"),
        ("GET /share%2Frecruitment%2Fq7Zt0Lw_-3f HTTP/1.1", "GET /share%2Frecruitment/redacted HTTP/1.1"),
        ("GET /perm-case-status?case=I-200-1 HTTP/1.1", "GET /perm-case-status?case=I-200-1 HTTP/1.1"),
        ("GET /share HTTP/1.1", "GET /share HTTP/1.1"),
    ]
    bad = [(v, logged("pt_log_request", "request", v)) for v, want in request_cases
           if logged("pt_log_request", "request", v) != want]
    check("share keys: the main log blanks the key and keeps the rest of the request line", not bad, str(bad))
    uri_cases = [
        ("/share/recruitment/q7Zt0Lw_-3fXbV9kR2mN8pS1uY4eH6c", "/share/recruitment/redacted"),
        ("/share/recruitment/q7Zt0Lw_-3f?_rsc=1x9", "/share/recruitment/redacted?_rsc=1x9"),
        ("/SHARE/recruitment/q7Zt0Lw_-3f/", "/SHARE/recruitment/redacted"),
        ("/perm-employers/acme-inc", "/perm-employers/acme-inc"),
    ]
    bad = [(v, logged("pt_log_uri", "request_uri", v)) for v, want in uri_cases
           if logged("pt_log_uri", "request_uri", v) != want]
    check("share keys: the defense log blanks the key and keeps the rest of the path", not bad, str(bad))

    # What a date calculator is asked holds the dates of somebody's case or trips, so neither request log keeps the
    # query string of /v1/dates/.
    sent = "filingOn=2027-03-10&trips=2025-06-01:2025-06-20"
    paths = ["/v1/dates/citizenship_trips", "/V1/Dates/citizenship_trips", "//v1//dates//citizenship_trips",
             "/v1%2Fdates%2Fcitizenship_trips", "%2Fv1%2F%2Fdates/citizenship_trips"]
    bad = [p for p in paths if logged("pt_log_uri", "request_uri", f"{p}?{sent}") != p]
    check("date calculations: the defense log drops the query string", not bad, str(bad))
    bad = [p for p in paths if logged("pt_log_request", "request", f"GET {p}?{sent} HTTP/2.0") != f"GET {p} HTTP/2.0"]
    check("date calculations: the main log drops the query string", not bad, str(bad))
    check("date calculations: another /v1 query string is kept",
          logged("pt_log_uri", "request_uri", "/v1/queue?month=2026-02") == "/v1/queue?month=2026-02")

    check("lookup: an exact-match location", LOOKUP in locs, str([s for s in locs if "perm-case-status" in s]))

    # A recruitment record shared by link opens to anyone holding the key in its path (/share/recruitment/<key>), and
    # nginx's error log writes the request line with every error-level message: a limit's refusal, an upstream that
    # failed (Nov 20 2026). The share pages get a location of their own that logs only crit and up, and is otherwise
    # location / line for line: the same limits in the same order, the same app, and no headers of its own, so it
    # inherits the server's headers exactly as / does.
    share = locs.get(SHARE, "")
    root = locs.get("/", "")
    directives = lambda body: [line.strip() for line in body.splitlines() if line.strip()]
    of = lambda body, *names: [d for d in directives(body) if d.split(None, 1)[0] in names]
    share_rest = [d for d in directives(share) if not d.startswith("error_log ")]
    check("share pages: a location of their own, a prefix that no regex location overrides", bool(share))
    check("share pages: errors logged at crit only, so no error-level line carries a key",
          of(share, "error_log") == ["error_log /var/log/nginx/error.log crit;"], str(of(share, "error_log")))
    check("share pages: the same limits as /, in the same order",
          bool(of(root, "limit_conn", "limit_req"))
          and of(share, "limit_conn", "limit_req") == of(root, "limit_conn", "limit_req"),
          str(of(share, "limit_conn", "limit_req")))
    check("share pages: the same app as /", bool(of(root, "proxy_pass")) and of(share, "proxy_pass") == of(root, "proxy_pass"))
    headers = ("add_header", "proxy_set_header", "proxy_hide_header", "proxy_pass_request_headers", "more_set_headers")
    check("share pages: the same headers as / (none of their own)", of(share, *headers) == of(root, *headers),
          str(of(share, *headers)))
    check("share pages: nothing else differs from /", share_rest == directives(root),
          str(sorted(set(share_rest) ^ set(directives(root)))))


def probe() -> None:
    """The checks must fail on the drifts they exist for."""
    good = CONF_PATH.read_text()
    mutations = {
        "lookup limit counts pre-loads": good.replace('    "1:1"   "";\n', ""),
        "whole-app cap missing from /api/": re.sub(r"(location /api/ \{[^}]*?)\n\s*limit_conn pt_app 64;", r"\1", good, count=1),
        "crawler limits missing from lookups": re.sub(
            r"(location = /perm-case-status \{[^}]*?)\n\s*limit_conn pt_search_conn \d+;\n\s*limit_conn pt_oai_conn \d+;\n\s*limit_conn pt_bots_conn \d+;",
            r"\1", good, count=1),
        "OpenAI's crawler back in the search engines' shared slots": good.replace(
            'map $pt_search_key $pt_search_all { "" ""; openai ""; ahrefs ""; default search; }',
            'map $pt_search_key $pt_search_all { "" ""; ahrefs ""; default search; }', 1),
        "OpenAI's lane missing from a page location": good.replace("        limit_conn pt_oai_conn 10;\n", "", 1),
        "OpenAI's slots too few for its burst": good.replace("limit_conn pt_oai_conn 10;", "limit_conn pt_oai_conn 6;"),
        "people refused instead of slowed": good.replace("zone=pt_page burst=300 delay=150", "zone=pt_page burst=300 nodelay", 1),
        "search engines refused instead of paced": good.replace("zone=pt_search burst=120 delay=8", "zone=pt_search burst=120 nodelay", 1),
        "refusal page drops its status": good.replace("error_page 429 @pt_slow_down;", "error_page 429 = @pt_slow_down;"),
        "defense log records the busy page's path": good.replace('"$pt_log_uri" "$http_user_agent"', '"$uri" "$http_user_agent"', 1),
        "defense log's share-key map reads the busy page's path": good.replace("map $request_uri $pt_log_uri", "map $uri $pt_log_uri", 1),
        "main log records share keys again": good.replace('"$pt_log_request" $status', '"$request" $status', 1),
        "defense log records share keys again": good.replace('"$pt_log_uri" "$http_user_agent"', '"$request_uri" "$http_user_agent"', 1),
        "share-key map misses a capitalised path": good.replace('"~*^(?<pt_lr_head>', '"~^(?<pt_lr_head>', 1),
        "share-key map drops the query string": good.replace('"$pt_lu_head/redacted$pt_lu_tail"', '"$pt_lu_head/redacted"', 1),
        "main log records a date calculation's query string again": good.replace('"$pt_lr_dates$pt_lr_proto"', '$request', 1),
        "defense log records a date calculation's query string again": good.replace('"$pt_lu_dates";', '$request_uri;', 1),
        "share pages log errors at error level again": good.replace(
            "        error_log /var/log/nginx/error.log crit;\n", "        error_log /var/log/nginx/error.log error;\n", 1),
        "share pages lose their own error log": good.replace("        error_log /var/log/nginx/error.log crit;\n", "", 1),
        "share pages back under location /": good.replace("    location ^~ /share/recruitment/ {", "    location ^~ /share-off/recruitment/ {", 1),
        "share pages drop a crawler limit": re.sub(
            r"(location \^~ /share/recruitment/ \{[^}]*?)\n\s*limit_req zone=pt_bots burst=90 nodelay;", r"\1", good, count=1),
        "share pages drop the whole-app cap": re.sub(
            r"(location \^~ /share/recruitment/ \{[^}]*?)\n\s*limit_conn pt_app 64;", r"\1", good, count=1),
        "share pages proxied somewhere else": re.sub(
            r"(location \^~ /share/recruitment/ \{[^}]*?)proxy_pass http://permtracker_app;", r"\1proxy_pass http://permtracker_w1;", good, count=1),
        "share pages set a header of their own": re.sub(
            r"(location \^~ /share/recruitment/ \{[^}]*?)(\n\s*proxy_pass http://permtracker_app;)",
            r'\1\n        add_header X-Robots-Tag "noindex" always;\2', good, count=1),
        "forms relay the decoded path": good.replace("proxy_pass https://$pt_convex_site$pt_c_path$is_args$args;", "proxy_pass https://$pt_convex_site$uri$is_args$args;", 1),
        "forms pass an unmatched path through": good.replace("default /__pt_refused; }", "default $uri; }", 1),
        "forms path allows a line break": good.replace('"~^/c(/[A-Za-z0-9/_.~-]*)(\\?|$)" $1;', '"~^/c(/.*)" $1;', 1),
        "email-link bodies uncapped": good.replace("        # /c/; capped like /c/ so nothing large reaches the backend this way either.\n        client_max_body_size 64k;\n", "        # /c/; capped like /c/ so nothing large reaches the backend this way either.\n", 1),
        "relay sends the server's address": good.replace(
            "proxy_set_header X-Forwarded-For $remote_addr;\n        proxy_set_header X-Real-IP $remote_addr;\n        proxy_set_header X-Forwarded-Host $host;\n        proxy_set_header Cookie",
            "proxy_set_header X-Real-IP $remote_addr;\n        proxy_set_header X-Forwarded-Host $host;\n        proxy_set_header Cookie", 1),
        "lookups-together cap removed": good.replace("        limit_conn pt_lookup_conn 24;\n", "", 1),
        "receipt lookups no longer counted": good.replace('    "~^[01]:\\?:/uscis-case-status$"                      1;\n', "", 1),
        "block lists no longer counted": good.replace('    "~^[01]:[^:]*:/uscis-receipt-blocks/[^/]+/numbers/?$" 1;\n', "", 1),
        "every block page counted as a lookup": good.replace("/uscis-receipt-blocks/[^/]+/numbers/?$\" 1;", "/uscis-receipt-blocks/\" 1;", 1),
        "receipt lookups counted only under the plain name": good.replace(
            'map "$pt_has_case:$is_args:$uri" $pt_is_lookup', 'map "$pt_has_case:$arg_receipt:$uri" $pt_is_lookup', 1),
        "the receipt lookup back under location /": good.replace("    location = /uscis-case-status {", "    location = /uscis-case-status-off {", 1),
        "the block lists back under location /": good.replace(
            "    location ~ ^/uscis-receipt-blocks/[^/]+/numbers/?$ {", "    location ~ ^/uscis-receipt-blocks-off/[^/]+/numbers/?$ {", 1),
        "the receipt lookup drops its lookup limit": re.sub(
            r"(location = /uscis-case-status \{[^}]*?)\n\s*limit_req zone=pt_lookup burst=100 delay=60;", r"\1", good, count=1),
        "the block lists drop their own allowance": good.replace("        limit_req zone=pt_list burst=40 delay=35;\n", "", 1),
        "the block lists refused instead of slowed": good.replace("zone=pt_list burst=40 delay=35", "zone=pt_list burst=40 nodelay", 1),
        "the block lists' readers held a minute": good.replace("zone=pt_list burst=40 delay=35", "zone=pt_list burst=40 delay=20", 1),
        "the block lists' allowance counts pre-loads": good.replace("limit_req_zone $pt_lookup_key   zone=pt_list", "limit_req_zone $pt_key   zone=pt_list", 1),
        "the block lists' allowance on every page": good.replace("        limit_req zone=pt_page burst=300 delay=150;\n", "        limit_req zone=pt_page burst=300 delay=150;\n        limit_req zone=pt_list burst=40 delay=35;\n", 1),
        "the block lists drop the frozen label's limit": re.sub(
            r"(location ~ \^/uscis-receipt-blocks/\[\^/\]\+/numbers/\?\$ \{[^}]*?)\n\s*limit_req zone=pt_stale_label burst=10 nodelay;",
            r"\1", good, count=1),
        "the block lists drop the lookups-together cap": re.sub(
            r"(location ~ \^/uscis-receipt-blocks/\[\^/\]\+/numbers/\?\$ \{[^}]*?)\n\s*limit_conn pt_lookup_conn 24;", r"\1", good, count=1),
        "frozen-label limit dropped from a lookup page": good.replace(
            "        limit_req zone=pt_stale_label burst=10 nodelay;\n", "", 1),
        "frozen-label limit catches every page": good.replace('    "~^lookups:Mozilla', '    "~:Mozilla', 1),
        "data routes lose the script gate": re.sub(r"\n\s*if \(\$pt_api_refuse\) \{ return 403; \}", "", good, count=1),
        "a crawler's 410 could be stored": good.replace(
            '        default_type text/plain;\n        add_header Cache-Control "no-store" always;\n', "        default_type text/plain;\n", 1),
        "a block's own page refused to crawlers": good.replace("(ioe[0-9][0-9]", "(ioe[0-9]", 1),
        "link previews refused": good.replace("|Slack|", "|", 1),
        "data routes lose their rate": good.replace("        limit_req zone=pt_data burst=240 delay=120;\n", "", 1),
        "a data route left out": good.replace("(perm-cases|", "(", 1),
        "a data route nginx names that the shared list doesn't": good.replace("(perm-cases|", "(perm-cases|perm-notes|", 1),
        "a Chrome label without fetch headers let through": good.replace(
            '    default                                     nometa;', '    default                                     "";', 1),
        "a script label with fetch headers let through": good.replace(
            '    "~^[^:]*:[^:]*:script:"', '    "~^[^:]*:[^:]*:scriptx:"', 1),
        "the server's own calls refused": good.replace('"~:(127\\.0\\.0\\.1|::1)$"', '"~:(127\\.0\\.0\\.2)$"', 1),
        "verified crawlers refused": good.replace('    "~^true:"                                   "";', '    "~^tru:"                                    "";', 1),
        "old Safari refused": good.replace('"~^[^:]*:[^:]*:oldsafari::"', '"~^[^:]*:[^:]*:oldsafarix::"', 1),
        "refusal no longer JSON": good.replace("        error_page 403 @pt_not_for_scripts;\n", "", 1),
        "API share of the app's slots removed": good.replace("        limit_conn pt_apiall 24;\n", "", 1),
        "/v1 refusals back to the short form": good.replace(
            "error_page 429 @pt_slow_down_v1;\n        error_page 503 @pt_busy_v1;", "error_page 429 @pt_slow_down_api;\n        error_page 503 @pt_busy_api;", 1),
        "a /v1 refusal sends `error` as a word": good.replace('"error":{"code":"rate_limited","message":"Too many requests from this address. Try again in a few seconds.","retryAfter":30,"docs":"https://permtracker.app/developers"}}', '"error":"rate_limited"}', 1),
        "a /v1 refusal sent as plain JSON": re.sub(r"(location @pt_busy_v1 \{\n\s*)default_type application/problem\+json;", r"\1default_type application/json;", good, count=1),
        "MCP streams hold app slots": good.replace("        limit_conn pt_mcpall 48;\n", "        limit_conn pt_mcpall 48;\n        limit_conn pt_app 64;\n", 1),
        "MCP streams buffered": good.replace("        proxy_buffering off;\n        proxy_read_timeout 3600s;\n", "        proxy_read_timeout 3600s;\n", 1),
        "refresh no longer mirrored": good.replace("        mirror /__pt_revalidate_w2;\n", "", 1),
        "email links forward Cloudflare's headers": good.replace("        proxy_pass_request_headers off;\n", "", 1),
        "email links drop the visitor's address": good.replace(
            "        proxy_set_header X-Forwarded-For $remote_addr;\n        proxy_set_header X-PT-Client-IP $remote_addr;\n",
            "        proxy_set_header X-Forwarded-For $remote_addr;\n", 1),
        "email-link pages stored again": good.replace('        add_header Cache-Control "private, no-store" always;\n', "", 1),
        "edge no longer serves stale on errors": good.replace(", stale-if-error=86400", "", 1),
        "browsers keep reusing stored navigation data": good.replace('"public, max-age=0, must-revalidate";', '"public, s-maxage=604800, stale-while-revalidate=30931200";', 1),
        "browsers still get the app's Cache-Control": good.replace("    proxy_hide_header Cache-Control;\n    add_header Cache-Control $pt_browser_cc always;\n", "", 1),
        "a header-setting location left without a Cache-Control": good.replace(
            '        proxy_hide_header Cache-Control;\n        add_header Cache-Control "private, no-store" always;\n', "        proxy_hide_header Cache-Control;\n", 1),
        "upstream keeps idle connections past Node's": good.replace("    keepalive_timeout 4s;\n", "", 1),
        "a rule that expects an empty audit value": good.replace('"~^1:0::', '"~^1:::'),
        "Meta's allowance dropped from a page": good.replace("        limit_req zone=pt_meta burst=15 nodelay;\n", "", 1),
        "Perplexity's allowance dropped from a page": good.replace("        limit_req zone=pt_perplexity burst=15 nodelay;\n", "", 1),
        "Perplexity limited only when verified": good.replace("map $http_user_agent $pt_perplexity_key", "map $pt_bot_key $pt_perplexity_key", 1),
        "ClaudeBot's allowance dropped from a page": good.replace("        limit_req zone=pt_slowcrawl burst=15 nodelay;\n", "", 1),
        "pre-load cap dropped from a page": good.replace("        limit_conn pt_prefetch_conn 16;\n", "", 1),
        "assistants back in the crawlers' pool": good.replace(
            '"$http_x_pt_verified_bot:$pt_search_family:$pt_assist_ua$pt_plain_browser:$http_user_agent"',
            '"$http_x_pt_verified_bot:$pt_search_family:$pt_plain_browser:$http_user_agent"', 1),
        "a person's browsing agent back in the crawlers' pool": good.replace(
            '"$http_x_pt_verified_bot:$pt_search_family:$pt_assist_ua$pt_plain_browser:$http_user_agent"',
            '"$http_x_pt_verified_bot:$pt_search_family:$pt_assist_ua:$http_user_agent"', 1),
        "a person's browsing agent with no limit of its own": good.replace('    "~^true:.*:1$" $binary_remote_addr;\n', "", 1),
        "a look-alike assistant gets their allowance": good.replace('{ "true:1" assist; default ""; }', '{ "~:1$" assist; default ""; }', 1),
        "assistants' cap dropped from a page": good.replace("        limit_conn pt_assist_conn 12;\n", "", 1),
        "robots.txt back behind the app's limits": good.replace(
            "        try_files /robots.txt.body @app;\n", "        try_files /robots.txt.body @app;\n        limit_conn pt_app 64;\n", 1),
        "robots.txt served by the app again": good.replace("    location = /robots.txt {", "    location = /robots-off.txt {", 1),
        "assistants' burst let through past their cap": good.replace("zone=pt_assist burst=60 delay=8", "zone=pt_assist burst=60 delay=12", 1),
        "assistants refused instead of paced": good.replace("zone=pt_assist burst=60 delay=8", "zone=pt_assist burst=60 nodelay", 1),
        "every crawler counted as an assistant": good.replace('"~*(ChatGPT-User|Claude-User|', '"~*(bot|ChatGPT-User|Claude-User|', 1),
        "pre-load cap counts every request": good.replace('{ "1" prefetch; default ""; }', '{ default prefetch; }', 1),
        "defense log loses the pre-load flag": good.replace(' $http_next_router_prefetch $pt_audit\';', " $pt_audit';", 1),
        "defense log loses the audit flag": good.replace(' $http_next_router_prefetch $pt_audit\';', " $http_next_router_prefetch';", 1),
        "refusal views no longer logged": good.replace("        access_log /var/log/permtracker-busy/seen.log pt_busy_seen;\n", "", 1),
        "refusal-view log loses the status": good.replace("'$time_iso8601 $status $remote_addr", "'$time_iso8601 $remote_addr", 1),
        "counting image answered before its limit": good.replace("        empty_gif;\n    }", "        return 204;\n    }", 1),
        "nginx's own check sent through the app": good.replace(
            "        return 204;\n    }", "        proxy_pass http://permtracker_app;\n    }", 1),
        "nginx's own check behind the app's cap": good.replace(
            "        return 204;\n    }", "        limit_conn pt_app 64;\n        return 204;\n    }", 1),
        "main access log dropped for the defense log": good.replace("    access_log /var/log/nginx/access.log pt_main;\n", "", 1),
        "main log loses the build time": good.replace("rt=$request_time urt=$upstream_response_time ", "", 1),
        "main log back to the plain format": good.replace("access_log /var/log/nginx/access.log pt_main;", "access_log /var/log/nginx/access.log;", 1),
        "navigation data held a day": good.replace("[^|]+\\|$\"", "[^|]+\\|\"", 1),
        "a private answer stored for a day": good.replace('"~*^[^|]*(private|no-store|no-cache)" "";', '"~*^[^|]*(nothing-matches)" "";', 1),
        "'private' in an address read as a private answer": good.replace('"~*^[^|]*(private|no-store|no-cache)"', '"~*(private|no-store|no-cache)"', 1),
        "entity pages back to the hour": good.replace("stale-while-revalidate=86400, stale-if-error=86400", "stale-while-revalidate=3600, stale-if-error=86400", 1),
        "defense log loses the network": good.replace("$status $http_x_pt_asn $http_x_pt_verified_bot", "$status $http_x_pt_verified_bot", 1),
        "php probes sent to the app": good.replace("        return 404;\n    }", "        proxy_pass http://permtracker_app;\n    }", 1),
        "WordPress folders matched anywhere in the path": good.replace("|^/(wp-admin|", "|/(wp-admin|", 1),
        "navigation data left untagged": good.replace("    add_header Cache-Tag $pt_cache_tag;\n", "", 1),
        "pages tagged with their navigation data": good.replace('"pg:$pt_tag_page";', '"rsc,pg:$pt_tag_page";', 1),
        "private answers tagged": good.replace('"~^[^|]+\\|[^|]+\\|(?<pt_tag_path>', '"~\\|[^|]+\\|(?<pt_tag_path>', 1),
        "pages left without their own tag": good.replace('"pg:$pt_tag_page";', '"";', 1),
        "a picture's cookie sent to the app": good.replace(
            'proxy_set_header Cookie "";\n        proxy_set_header Authorization "";\n        proxy_buffering on;\n        proxy_buffers',
            'proxy_buffering on;\n        proxy_buffers', 1),
        "pictures kept under the browser's raw Accept line": good.replace('"$args|$pt_img_kind"', '"$args|$http_accept"', 1),
        "any spelling of a picture's address kept": good.replace('    default 1;\n    "~^url=', '    default "";\n    "~^url=', 1),
        "an unshrunk original kept": good.replace("$pt_img_unkeyed $pt_img_unmade $pt_not_ok", "$pt_img_unkeyed $pt_not_ok", 1),
        "a stamp route's errors kept": good.replace("        proxy_no_cache $pt_not_ok;\n", "", 1),
        "every analytics address kept": good.replace(
            "        proxy_read_timeout 30s;\n", "        proxy_read_timeout 30s;\n        proxy_cache pt_small;\n", 1),
    }
    global failures
    for name, text in mutations.items():
        assert text != good, f"probe {name!r} did not change the file"
        saved, failures = failures, []
        print(f"  (probe: {name})")
        run(text)
        caught = bool(failures)
        failures = saved
        check(f"probe caught: {name}", caught)


if __name__ == "__main__":
    print("front door rules:")
    run(CONF_PATH.read_text())
    print("probes (each must be caught):")
    probe()
    print(f"{len(failures)} failure(s)")
    sys.exit(1 if failures else 0)
