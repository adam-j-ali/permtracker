"""Google Search Console's API, used as the service account `gsc-reader`, a verified owner of sc-domain:permtracker.app
(Dec 21 2026, by DNS). Every call reads with the read-only scope except a sitemap submission (gsc_sitemap.py). A
service account signs its own token request (RS256, `cryptography`), so nothing else is installed. The key file is read
from GSC_KEY_FILE (the server: /etc/permtracker/gsc-service-account.json; the Mac:
~/.config/permtracker/gsc-service-account.json) and never printed.
"""
from __future__ import annotations

import base64
import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request

SITE = "sc-domain:permtracker.app"
ORIGIN = "https://permtracker.app"
SCOPE = "https://www.googleapis.com/auth/webmasters.readonly"
#: Submitting a sitemap needs the read-write scope; only gsc_sitemap.py asks for it.
WRITE_SCOPE = "https://www.googleapis.com/auth/webmasters"
TOKEN_URL = "https://oauth2.googleapis.com/token"
SITE_API = "https://www.googleapis.com/webmasters/v3/sites/" + urllib.parse.quote(SITE, safe="")
API = SITE_API + "/searchAnalytics/query"
#: The sitemap index robots.txt names (src/app/robots.ts). A domain property takes a sitemap by its full address.
SITEMAP_INDEX = ORIGIN + "/sitemap.xml"
#: The index's list of every page that isn't one employer's, firm's or occupation's: every form, office, month and guide.
PAGES_SITEMAP = ORIGIN + "/sitemaps/pages.xml"
KEY_PATHS = ("/etc/permtracker/gsc-service-account.json", os.path.expanduser("~/.config/permtracker/gsc-service-account.json"))
#: The API's largest page of rows. It gives at most 50,000 rows a day per search type, the busiest by clicks first
#: (developers.google.com/webmaster-tools/v1/how-tos/all-your-data, read Dec 21 2026), so two pages hold any one day.
ROW_LIMIT = 25000


def key_file() -> str:
    """GSC_KEY_FILE, else the copy systemd hands a unit that loads the credential `gsc`, else the usual places."""
    handed = os.path.join(os.environ.get("CREDENTIALS_DIRECTORY", ""), "gsc")
    path = (os.environ.get("GSC_KEY_FILE") or (handed if os.environ.get("CREDENTIALS_DIRECTORY") and os.path.exists(handed) else None)
            or next((p for p in KEY_PATHS if os.path.exists(p)), None))
    if not path:
        raise FileNotFoundError("no Search Console key: set GSC_KEY_FILE or install /etc/permtracker/gsc-service-account.json")
    return path


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def access_token(path: str | None = None, now: int | None = None, scope: str = SCOPE) -> str:
    """A one-hour token for the service account, from a JWT it signs itself. Read-only unless `scope` asks for more."""
    from cryptography.hazmat.primitives import hashes, serialization  # noqa: PLC0415
    from cryptography.hazmat.primitives.asymmetric import padding  # noqa: PLC0415

    with open(path or key_file(), encoding="utf-8") as f:
        key = json.load(f)
    iat = int(now if now is not None else time.time())
    claims = {"iss": key["client_email"], "scope": scope, "aud": TOKEN_URL, "iat": iat, "exp": iat + 3600}
    signing_input = _b64(json.dumps({"alg": "RS256", "typ": "JWT"}).encode()) + "." + _b64(json.dumps(claims).encode())
    private = serialization.load_pem_private_key(key["private_key"].encode(), password=None)
    signature = private.sign(signing_input.encode(), padding.PKCS1v15(), hashes.SHA256())
    body = urllib.parse.urlencode({"grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
                                   "assertion": signing_input + "." + _b64(signature)}).encode()
    with urllib.request.urlopen(urllib.request.Request(TOKEN_URL, data=body), timeout=30) as r:
        return json.loads(r.read())["access_token"]


#: A token lives an hour. One this old is replaced before the next call, so a run longer than an hour never sends a
#: dead one.
TOKEN_REFRESH_S = 50 * 60


class Tokens:
    """The service account's token, fetched again once it's TOKEN_REFRESH_S old."""

    def __init__(self, fetch=None, clock=time.monotonic) -> None:
        self._fetch = fetch or access_token
        self._clock = clock
        self._token = ""
        self._at = 0.0

    def get(self) -> str:
        if not self._token or self._clock() - self._at >= TOKEN_REFRESH_S:
            self._token, self._at = self._fetch(), self._clock()
        return self._token


#: Only what Google's own AI features showed and sent (AI Overviews, AI Mode); left out, everything, those included.
#: Google gives it by day, page and country, never by query.
AI_ANSWERS = "GENERATIVE_AI"


def query(token: str, start: str, end: str, dimensions: list[str], start_row: int = 0, scope: str | None = None) -> list[dict]:
    """One page of search analytics rows for the days start..end (YYYY-MM-DD, inclusive), of all Search or one `scope` of it."""
    body = {"startDate": start, "endDate": end, "dimensions": dimensions, "rowLimit": ROW_LIMIT, "startRow": start_row,
            "dataState": "final", **({"scope": scope} if scope else {})}
    req = urllib.request.Request(API, data=json.dumps(body).encode(), method="POST",
                                 headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read()).get("rows", [])


def all_rows(token: str, start: str, end: str, dimensions: list[str], scope: str | None = None, max_pages: int = 8) -> list[dict]:
    """Every row, a page at a time (the API pages by startRow)."""
    out: list[dict] = []
    for page in range(max_pages):
        rows = query(token, start, end, dimensions, start_row=page * ROW_LIMIT, scope=scope)
        out.extend(rows)
        if len(rows) < ROW_LIMIT:
            break
    return out


INSPECT_API = "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect"


def inspect(token: str, url: str) -> dict:
    """Google's URL Inspection answer for one page of the property (its inspectionResult). The API allows 2,000 a day
    and 600 a minute per property."""
    body = {"inspectionUrl": url, "siteUrl": SITE, "languageCode": "en-US"}
    req = urllib.request.Request(INSPECT_API, data=json.dumps(body).encode(), method="POST",
                                 headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read()).get("inspectionResult") or {}


def sitemap_api(feed: str) -> str:
    """Search Console's address for one sitemap of the property, the property and the sitemap each percent-encoded."""
    return SITE_API + "/sitemaps/" + urllib.parse.quote(feed, safe="")


def submit_sitemap(token: str, feed: str = SITEMAP_INDEX) -> None:
    """Ask Google to read a sitemap again (sitemaps.submit: a PUT with no body, answered with an empty body). The token
    must carry WRITE_SCOPE. A refusal raises urllib.error.HTTPError."""
    req = urllib.request.Request(sitemap_api(feed), method="PUT", headers={"Authorization": "Bearer " + token})
    with urllib.request.urlopen(req, timeout=60) as r:
        r.read()


def index_children(token: str, index: str = SITEMAP_INDEX) -> list[dict]:
    """What Search Console holds for each list the sitemap index names (sitemaps.list with sitemapIndex): the same fields
    as sitemap_status, one per list."""
    req = urllib.request.Request(SITE_API + "/sitemaps?" + urllib.parse.urlencode({"sitemapIndex": index}),
                                 headers={"Authorization": "Bearer " + token})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read()).get("sitemap") or []


def sitemap_status(token: str, feed: str = SITEMAP_INDEX) -> dict:
    """What Search Console holds for one sitemap (sitemaps.get): lastSubmitted, lastDownloaded, isPending,
    isSitemapsIndex, errors, warnings and contents."""
    req = urllib.request.Request(sitemap_api(feed), headers={"Authorization": "Bearer " + token})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read())
