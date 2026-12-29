#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Scraper / offline archiver for https://ifca.unican.es/

What it does
------------
1. Dumps every public SharePoint list (items + metadata) of the IFCA webs via
   the REST API into  legacy/api/.
2. Crawls every public HTML page of the site (Current ES/EN webs, the two news
   subsites and the two old congress subsites, friendly URLs, detail pages)
   plus every asset they reference (CSS, JS, images, fonts, documents, media).
3. Mirror all files under legacy/site/ with URL paths preserved and internal
   links rewritten so the mirror can be browsed locally (file:// or any static
   server).
4. Extracts readable content (Markdown + JSONL index) into legacy/content/.
5. Writes legacy/urls.jsonl and legacy/manifest.json.

The crawl state lives in legacy/.work/ during the run and is kept for resume
(--resume).
"""
import argparse
import concurrent.futures as cf
import copy
import hashlib
import html
import json
import os
import posixpath
import re
import shutil
import sqlite3
import sys
import threading
import time
import unicodedata
from collections import Counter, defaultdict
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import parse_qsl, quote, unquote, urlencode, urljoin, urlsplit, urlunsplit

import requests
from bs4 import BeautifulSoup
from markdownify import markdownify as md_convert

ORIGIN = "https://ifca.unican.es"
INTERNAL_HOSTS = {"ifca.unican.es"}
WEBS = ["/es-es", "/en-us", "/es-es/news", "/en-us/news", "/ECFALC2016", "/magistrales2017"]
UA = "IFCA-legacy-archiver/1.0 (offline mirror for reimplementation; polite crawler)"
WORKERS_PAGES = 4
WORKERS_ASSETS = 6
MAX_PAGES = 6000
MAX_ASSETS = 15000
MAX_HTML_BYTES = 25 * 1024 * 1024
MAX_ASSET_BYTES = 400 * 1024 * 1024
KEEP_QUERY_MIRROR_RE = re.compile(r"\.(axd|ashx)$", re.I)

ASSET_DIR_PREFIXES = tuple(
    f"{base}{p}"
    for base in ["/es-es", "/en-us", "/es-es/news", "/en-us/news", "/ECFALC2016", "/magistrales2017", ""]
    for p in ["/documents", "/publishingimages", "/siteassets", "/imagenesportada", "/lists/", "/lensesplorer"]
)

DENY_SUBSTR = (
    "authenticate.aspx",
    "/_vti_bin/",
    "/_api/",
    "/search/",
    "osssearchresults",
    "pagenotfounderror.aspx",
    "/workflowtasks",
    "newsfeed.aspx",
    "/_layouts/15/reportviewer",
    "/_layouts/15/settings.aspx",
    "/_layouts/15/viewlsts.aspx",
    "/_layouts/15/people.aspx",
    "/_layouts/15/groups.aspx",
    "/_layouts/15/online/",
    "/_catalogs/masterpage/display templates/",
)
DENY_HOST_SUBSTR = ("analytics.unican.es", "matomo", "twitter.com", "syndication.twitter.com")
SKIP_SCHEMES = ("javascript:", "mailto:", "tel:", "data:", "sms:", "about:", "blob:", "file:", "ftp:")


def now_iso():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def log(*a):
    print(f"[{datetime.now().strftime('%H:%M:%S')}]", *a, flush=True)


def slugify(s):
    s = unicodedata.normalize("NFKD", str(s)).encode("ascii", "ignore").decode("ascii")
    s = re.sub(r"[^A-Za-z0-9._-]+", "_", s).strip("_.-")
    return s or "x"


def short_hash(s, n=8):
    return hashlib.md5(s.encode("utf-8", "replace")).hexdigest()[:n]


# ---------------------------------------------------------------------------
# URL normalisation / classification
# ---------------------------------------------------------------------------
def norm_path(path):
    if not path:
        return "/"
    trailing = path.endswith("/")
    segs = []
    for seg in path.split("/"):
        if seg == "" or seg == ".":
            continue
        if seg == "..":
            if segs:
                segs.pop()
            continue
        seg = unicodedata.normalize("NFC", unquote(seg))
        seg = quote(seg, safe="!$&'()*+,;=:@-._~")
        segs.append(seg)
    p = "/" + "/".join(segs)
    if trailing and p != "/":
        p += "/"
    return p


def normalize_url(raw, base=None):
    """Return an absolute, canonical URL string (fragment removed), or None."""
    if raw is None:
        return None
    if isinstance(raw, bytes):
        raw = raw.decode("utf-8", "replace")
    raw = html.unescape(raw.strip())
    if not raw or raw.startswith("#"):
        return None
    low = raw.lower()
    if low.startswith(SKIP_SCHEMES):
        return None
    if base:
        raw = urljoin(base, raw)
    else:
        raw = urljoin(ORIGIN + "/", raw)
    p = urlsplit(raw)
    scheme = p.scheme.lower()
    if scheme not in ("http", "https"):
        return None
    host = (p.hostname or "").lower()
    if host.startswith("www."):
        host = host[4:]
    port = p.port
    netloc = host if (not port or port in (80, 443)) else f"{host}:{port}"
    if host in INTERNAL_HOSTS:
        scheme = "https"
    path = norm_path(p.path)
    pairs = parse_qsl(p.query, keep_blank_values=True)
    query = urlencode(pairs, doseq=True)
    return urlunsplit((scheme, netloc, path, query, ""))


def classify(url):
    """Return 'page', 'asset' or None (do not fetch)."""
    p = urlsplit(url)
    if (p.hostname or "").lower() not in INTERNAL_HOSTS:
        return None
    path = p.path
    low = path.lower()
    last = low.rsplit("/", 1)[-1]
    ext = posixpath.splitext(last)[1]
    if any(x in low for x in DENY_SUBSTR):
        return None
    if low.startswith("/robots.txt") or low.startswith("/sitemap"):
        return None
    if low.startswith("/_layouts/") and ext == ".aspx":
        return None
    if low.startswith("/_catalogs/") and ext in (".aspx", ".master"):
        return None
    if "/forms/" in low and ext == ".aspx":
        return None
    if re.match(r"^/(es-es|en-us|ecfalc2016|magistrales2017)?/?paginas/?$", low):
        return None
    if "/lists/" in low and ext == ".aspx" and last not in ("dispform.aspx", "readform.aspx"):
        return None
    if ext in ("", ".aspx", ".html", ".htm"):
        if ext == "" and any(low.startswith(pref) for pref in ASSET_DIR_PREFIXES):
            return None
        if p.query:
            keys = {k.lower() for k, _ in parse_qsl(p.query, keep_blank_values=True)}
            if not keys <= {"exp", "id"}:
                return None
        return "page"
    return "asset"


# ---------------------------------------------------------------------------
# SharePoint REST API dump
# ---------------------------------------------------------------------------
def api_get(session, url, params=None, tries=4):
    last = None
    for i in range(tries):
        try:
            r = session.get(url, params=params, timeout=(20, 120))
            if r.status_code >= 500:
                raise RuntimeError(f"HTTP {r.status_code}")
            r.raise_for_status()
            return r.json()
        except Exception as e:  # noqa
            last = e
            time.sleep(1.2 * (i + 1))
    raise RuntimeError(f"API failed {url}: {last}")


def get_all_items(session, base_url, params=None):
    items = []
    nxt = base_url
    first = True
    while nxt:
        if first:
            d = api_get(session, nxt, params=params)
            first = False
        else:
            if nxt.startswith("/"):
                nxt = ORIGIN + nxt
            d = api_get(session, nxt)
        items.extend(d.get("value", []))
        nxt = d.get("odata.nextLink")
        # guard against loop
        if nxt and nxt == base_url:
            break
    return items


def dump_api(out_dir, skip_assets=False):
    """Dump all lists/items of the IFCA webs; return (page_seeds, asset_seeds, extra_ids)."""
    api_dir = os.path.join(out_dir, "api")
    os.makedirs(api_dir, exist_ok=True)
    s = requests.Session()
    s.headers.update({"Accept": "application/json;odata=nometadata", "User-Agent": UA})

    page_seeds, asset_seeds = set(), set()
    extra_ids = defaultdict(set)  # name -> set of IDs
    webs_meta = []
    index = []

    def add_page(url, depth=0):
        u = normalize_url(url)
        if u and classify(u) == "page":
            page_seeds.add(u)

    def add_asset(url):
        u = normalize_url(url)
        if u and classify(u) == "asset":
            asset_seeds.add(u)

    for web in WEBS:
        log("API: enumerating", web)
        wmeta = api_get(s, f"{ORIGIN}{web}/_api/web", params={"$select": "Title,ServerRelativeUrl,Language,WebTemplate,Description"})
        web_slug = slugify(web.strip("/").replace("/", "__"))
        webs_meta.append({"web": web, **wmeta})
        lists = api_get(
            s,
            f"{ORIGIN}{web}/_api/web/lists",
            params={
                "$select": "Title,Id,Description,ItemCount,BaseTemplate,Hidden,RootFolder/ServerRelativeUrl",
                "$expand": "RootFolder",
                "$top": 200,
            },
        ).get("value", [])
        wdir = os.path.join(api_dir, web_slug)
        os.makedirs(wdir, exist_ok=True)
        with open(os.path.join(wdir, "lists.json"), "w", encoding="utf-8") as f:
            json.dump(lists, f, ensure_ascii=False, indent=1)
        for L in lists:
            if L.get("Hidden"):
                continue
            title = L.get("Title") or "list"
            slug = slugify(title)
            if L.get("BaseTemplate") in (107,):
                continue  # workflow tasks
            log("API: items", web, title)
            params = {"$top": 500}
            if L.get("BaseTemplate") in (101, 109, 850, 851):
                params["$expand"] = "File"
                params["$select"] = "*,FileLeafRef,FileRef,File/Name,File/Length,File/ServerRelativeUrl"
            url = f"{ORIGIN}{web}/_api/web/lists/getbytitle('{quote(title, safe='')}')/items"
            try:
                items = get_all_items(s, url, params=params)
            except Exception as e:
                log("API ERROR", web, title, e)
                items = []
                index.append({"web": web, "list": title, "error": str(e)})
            with open(os.path.join(wdir, f"{slug}.items.json"), "w", encoding="utf-8") as f:
                json.dump(items, f, ensure_ascii=False)
            index.append({"web": web, "list": title, "slug": slug, "base_template": L.get("BaseTemplate"), "item_count": L.get("ItemCount"), "fetched": len(items)})
            bt = L.get("BaseTemplate")
            for it in items:
                fref = it.get("FileRef")
                if not fref and isinstance(it.get("File"), dict):
                    fref = it["File"].get("ServerRelativeUrl")
                if bt == 850:
                    if fref:
                        add_page(ORIGIN + fref)
                elif bt in (101, 109, 851):
                    if fref and not skip_assets:
                        add_asset(ORIGIN + fref)
                # dynamic detail page ids
                low_title = title.lower()
                if low_title.startswith("members"):
                    extra_ids["member"].add(it.get("Id") or it.get("ID"))
                elif low_title.startswith("seminars"):
                    extra_ids["seminar"].add(it.get("Id") or it.get("ID"))
                elif low_title.startswith("projects"):
                    extra_ids["project"].add(it.get("Id") or it.get("ID"))
                elif low_title.startswith("publications"):
                    extra_ids["publication"].add(it.get("Id") or it.get("ID"))
                # asset-like fields inside custom list items (images, cv, etc.)
                if not skip_assets:
                    for k in ("ImagenMiembroIFCA", "ImagenProyecto", "PublishingImage", "BannerImageUrl"):
                        v = it.get(k)
                        if isinstance(v, str) and v.startswith(("http", "/")):
                            add_asset(v if v.startswith("http") else ORIGIN + v)

    # hidden/filtered lists we still need for seeds (IDs of seminars in es-es, publications in es-es)
    for web, title, key in [("/es-es", "Seminars", "seminar"), ("/es-es", "Publications", "publication"), ("/", "Páginas", "root_page")]:
        try:
            url = f"{ORIGIN}{web.rstrip('/')}/_api/web/lists/getbytitle('{quote(title, safe='')}')/items"
            params = {"$top": 500}
            if key == "root_page":
                params = {"$top": 500, "$expand": "File", "$select": "*,FileLeafRef,FileRef,File/Name,File/Length,File/ServerRelativeUrl"}
            items = get_all_items(s, url, params=params)
            wslug = slugify((web.strip("/") or "root").replace("/", "__"))
            os.makedirs(os.path.join(api_dir, wslug), exist_ok=True)
            with open(os.path.join(api_dir, wslug, f"{slugify(title)}.items.json"), "w", encoding="utf-8") as f:
                json.dump(items, f, ensure_ascii=False)
            index.append({"web": web, "list": title, "slug": slugify(title), "extra": True, "fetched": len(items)})
            for it in items:
                if key == "root_page":
                    fref = it.get("FileRef")
                    if fref:
                        add_page(ORIGIN + fref)
                else:
                    extra_ids[key].add(it.get("Id") or it.get("ID"))
        except Exception as e:
            log("API extra error", web, title, e)

    # dynamic detail pages (server-rendered, links are generated by JS)
    for name in ("member", "seminar", "project"):
        for i in sorted(x for x in extra_ids.get(name, set()) if x is not None):
            for lang in ("es-es", "en-us"):
                add_page(f"{ORIGIN}/{lang}/{name}?exp={i}")
    for i in sorted(x for x in extra_ids.get("publication", set()) if x is not None):
        add_page(f"{ORIGIN}/es-es/publication?exp={i}")

    # homepages, news roots and known listing pages
    for u in [
        ORIGIN + "/es-es",
        ORIGIN + "/en-us",
        ORIGIN + "/",
        ORIGIN + "/es-es/news",
        ORIGIN + "/en-us/news",
        ORIGIN + "/es-es/seminarios-y-congresos/Seminarios-y-Congresos",
        ORIGIN + "/en-us/seminars-and-workshops",
        ORIGIN + "/ECFALC2016",
        ORIGIN + "/magistrales2017",
    ]:
        add_page(u)

    with open(os.path.join(api_dir, "webs.json"), "w", encoding="utf-8") as f:
        json.dump(webs_meta, f, ensure_ascii=False, indent=1)
    with open(os.path.join(api_dir, "index.json"), "w", encoding="utf-8") as f:
        json.dump(index, f, ensure_ascii=False, indent=1)

    log(f"API dump done: {len(page_seeds)} page seeds, {len(asset_seeds)} asset seeds")
    return sorted(page_seeds), sorted(asset_seeds), {k: sorted(v) for k, v in extra_ids.items()}


# ---------------------------------------------------------------------------
# Crawl DB
# ---------------------------------------------------------------------------
SCHEMA = """
CREATE TABLE IF NOT EXISTS urls (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    url TEXT UNIQUE,
    kind TEXT,
    state TEXT DEFAULT 'queued',
    depth INTEGER DEFAULT 0,
    parent TEXT,
    status INTEGER,
    final_url TEXT,
    content_type TEXT,
    size INTEGER,
    sha256 TEXT,
    mirror_path TEXT,
    raw_file TEXT,
    title TEXT,
    error TEXT,
    fetched_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_state_kind ON urls(state, kind);
CREATE INDEX IF NOT EXISTS idx_final ON urls(final_url);
CREATE INDEX IF NOT EXISTS idx_mirror ON urls(mirror_path);
"""


class CrawlDB:
    def __init__(self, path):
        self.conn = sqlite3.connect(path, check_same_thread=False)
        self.conn.execute("PRAGMA journal_mode=WAL")
        self.conn.execute("PRAGMA synchronous=NORMAL")
        self.conn.executescript(SCHEMA)
        self.conn.commit()

    def enqueue(self, url, kind, depth=0, parent=None):
        if not url or not kind:
            return False
        cur = self.conn.execute(
            "INSERT OR IGNORE INTO urls (url, kind, depth, parent) VALUES (?,?,?,?)",
            (url, kind, depth, parent),
        )
        return cur.rowcount > 0

    def count(self, where="1=1", args=()):
        return self.conn.execute(f"SELECT COUNT(*) FROM urls WHERE {where}", args).fetchone()[0]

    def take_queued(self, kind, limit):
        rows = self.conn.execute(
            "SELECT id,url,kind,depth,parent FROM urls WHERE state='queued' AND kind=? ORDER BY id LIMIT ?",
            (kind, limit),
        ).fetchall()
        return [dict(id=r[0], url=r[1], kind=r[2], depth=r[3], parent=r[4]) for r in rows]

    def get_by_url(self, url):
        r = self.conn.execute("SELECT * FROM urls WHERE url=?", (url,)).fetchone()
        return dict(zip([c[0] for c in self.conn.execute("SELECT * FROM urls LIMIT 0").description], r)) if r else None

    def get_done_by_final(self, final_url):
        r = self.conn.execute(
            "SELECT * FROM urls WHERE final_url=? AND state='done' AND raw_file IS NOT NULL ORDER BY (url=final_url) DESC LIMIT 1",
            (final_url,),
        ).fetchone()
        if not r:
            return None
        return dict(zip([c[0] for c in self.conn.execute("SELECT * FROM urls LIMIT 0").description], r))

    def update(self, rowid, **kw):
        if not kw:
            return
        keys = ", ".join(f"{k}=?" for k in kw)
        self.conn.execute(f"UPDATE urls SET {keys} WHERE id=?", list(kw.values()) + [rowid])
        self.conn.commit()

    def all_rows(self, where="1=1", args=()):
        cur = self.conn.execute(f"SELECT * FROM urls WHERE {where}", args)
        cols = [d[0] for d in cur.description]
        return [dict(zip(cols, r)) for r in cur.fetchall()]

    def close(self):
        self.conn.commit()
        self.conn.close()


_HEADERS = {
    "User-Agent": UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
}


def _session():
    s = requests.Session()
    s.headers.update(_HEADERS)
    return s


def fetch_page_bytes(url, tries=3):
    last = None
    for i in range(tries):
        try:
            s = _session()
            r = s.get(url, timeout=(20, 90), allow_redirects=True, stream=True)
            ct = r.headers.get("Content-Type", "")
            data = b""
            if r.status_code == 200 and "text/html" in ct.lower() or "application/xhtml" in ct.lower():
                chunks = []
                total = 0
                for chunk in r.iter_content(64 * 1024):
                    if not chunk:
                        continue
                    chunks.append(chunk)
                    total += len(chunk)
                    if total > MAX_HTML_BYTES:
                        r.close()
                        raise RuntimeError("HTML too large")
                data = b"".join(chunks)
            else:
                # small/non-html: read at most some bytes only if it is HTML-ish,
                # otherwise the asset phase will handle it
                data = r.raw.read(1024 * 1024)
            final = r.url
            status = r.status_code
            headers = {k.lower(): v for k, v in r.headers.items()}
            r.close()
            s.close()
            if status >= 500 and i < tries - 1:
                time.sleep(1.0 * (i + 1))
                continue
            return {"ok": 200 <= status < 300, "status": status, "final_url": final, "content_type": ct, "data": data, "headers": headers}
        except Exception as e:  # noqa
            last = e
            if i < tries - 1:
                time.sleep(1.2 * (i + 1))
    return {"ok": False, "status": None, "error": str(last), "final_url": url, "content_type": "", "data": b""}


def stream_asset(url, tmp_path, tries=3, max_bytes=MAX_ASSET_BYTES):
    last = None
    for i in range(tries):
        try:
            s = _session()
            r = s.get(url, timeout=(20, 120), allow_redirects=True, stream=True)
            status = r.status_code
            ct = r.headers.get("Content-Type", "")
            if status >= 500 and i < tries - 1:
                r.close()
                s.close()
                time.sleep(1.0 * (i + 1))
                continue
            if not (200 <= status < 300):
                r.close()
                s.close()
                return {"ok": False, "status": status, "final_url": r.url, "content_type": ct, "error": f"HTTP {status}"}
            h = hashlib.sha256()
            size = 0
            with open(tmp_path, "wb") as f:
                for chunk in r.iter_content(128 * 1024):
                    if not chunk:
                        continue
                    size += len(chunk)
                    if size > max_bytes:
                        raise RuntimeError("asset too large")
                    f.write(chunk)
                    h.update(chunk)
            final = r.url
            r.close()
            s.close()
            return {"ok": True, "status": status, "final_url": final, "content_type": ct, "size": size, "sha256": h.hexdigest(), "tmp_path": tmp_path}
        except Exception as e:  # noqa
            last = e
            try:
                if os.path.exists(tmp_path):
                    os.remove(tmp_path)
            except OSError:
                pass
            if i < tries - 1:
                time.sleep(1.2 * (i + 1))
    return {"ok": False, "status": None, "error": str(last), "final_url": url, "content_type": ""}


# ---------------------------------------------------------------------------
# Link extraction
# ---------------------------------------------------------------------------
URL_ATTRS = {
    "a": ["href"],
    "area": ["href"],
    "img": ["src", "data-src", "data-original"],
    "script": ["src"],
    "source": ["src"],
    "video": ["src", "poster"],
    "audio": ["src"],
    "embed": ["src"],
    "track": ["src"],
    "object": ["data"],
    "input": ["src"],
    "iframe": ["src"],
}
CSS_URL_RE = re.compile(r"""url\(\s*(?P<q>['"]?)(?P<u>[^)'"]+?)(?P=q)\s*\)""", re.I)
CSS_IMPORT_RE = re.compile(r"""@import\s+(?:url\(\s*)?(?P<q>['"]?)(?P<u>[^)'";]+?)(?P=q)\s*\)?""", re.I)
SRCSET_RE = re.compile(r"""(?:srcset|data-srcset)\s*=\s*(?P<q>["'])(?P<v>.*?)(?P=q)""", re.I | re.S)
META_IMG_NAMES = {"og:image", "twitter:image", "twitter:image:src"}


def extract_urls_from_html(text, base_url):
    """Return set of (url, hint) where hint in ('link','asset')."""
    out = set()

    def add(raw, hint):
        try:
            u = normalize_url(raw, base_url)
        except Exception:
            return
        if not u or u == base_url:
            return
        p = urlsplit(u)
        if (p.hostname or "").lower() not in INTERNAL_HOSTS:
            return
        out.add((u, hint))

    try:
        soup = BeautifulSoup(text, "lxml")
    except Exception:
        return out

    for tag in soup.find_all(True):
        name = tag.name.lower() if tag.name else ""
        attrs = getattr(tag, "attrs", None) or {}
        if name in URL_ATTRS:
            for a in URL_ATTRS[name]:
                v = attrs.get(a)
                if isinstance(v, str):
                    hint = "link" if name in ("a", "area") else "asset"
                    add(v, hint)
        if name == "link":
            rel = " ".join(attrs.get("rel") or []).lower()
            href = attrs.get("href")
            if isinstance(href, str) and any(k in rel for k in ("stylesheet", "icon", "preload", "prefetch", "manifest", "mask-icon", "apple-touch")):
                add(href, "asset")
        if name == "meta":
            key = (attrs.get("property") or attrs.get("name") or "").lower()
            if key in META_IMG_NAMES and isinstance(attrs.get("content"), str):
                add(attrs["content"], "asset")
        st = attrs.get("style")
        if isinstance(st, str) and "url(" in st.lower():
            for m in CSS_URL_RE.finditer(st):
                add(m.group("u"), "asset")
        ss = attrs.get("srcset")
        if isinstance(ss, str):
            for part in ss.split(","):
                tok = part.strip().split(" ")[0]
                if tok:
                    add(tok, "asset")
    for st_tag in soup.find_all(["style"]):
        css = st_tag.string or st_tag.get_text() or ""
        for m in CSS_URL_RE.finditer(css):
            add(m.group("u"), "asset")
        for m in CSS_IMPORT_RE.finditer(css):
            add(m.group("u"), "asset")
    return out


def extract_urls_from_css(text, base_url):
    out = set()
    for rx in (CSS_URL_RE, CSS_IMPORT_RE):
        for m in rx.finditer(text or ""):
            u = m.group("u").strip()
            if not u or u.startswith(("#", "data:")):
                continue
            try:
                nu = normalize_url(u, base_url)
            except Exception:
                continue
            if nu and (urlsplit(nu).hostname or "").lower() in INTERNAL_HOSTS:
                out.add(nu)
    return out


# ---------------------------------------------------------------------------
# Mirror path computation and writing
# ---------------------------------------------------------------------------
def ext_from_content_type(ct):
    ct = (ct or "").split(";")[0].strip().lower()
    return {
        "text/html": ".html",
        "application/xhtml+xml": ".html",
        "text/css": ".css",
        "application/javascript": ".js",
        "text/javascript": ".js",
        "application/x-javascript": ".js",
        "application/json": ".json",
        "text/xml": ".xml",
        "application/xml": ".xml",
        "image/png": ".png",
        "image/jpeg": ".jpg",
        "image/gif": ".gif",
        "image/webp": ".webp",
        "image/svg+xml": ".svg",
        "image/x-icon": ".ico",
        "font/woff": ".woff",
        "font/woff2": ".woff2",
        "application/pdf": ".pdf",
    }.get(ct, ".bin")


def compute_mirror_path(final_url, is_html, content_type):
    p = urlsplit(final_url)
    path = unquote(p.path)
    path = unicodedata.normalize("NFC", path)
    segs = [s for s in path.split("/") if s not in ("", ".", "..")]
    last = segs[-1] if segs else ""
    ext = posixpath.splitext(last)[1].lower()
    if is_html:
        if not last:
            segs.append("index.html")
        elif ext in (".aspx", ".html", ".htm", ".shtml", ".php"):
            segs[-1] = last[: -len(ext)] + ".html"
        elif ext == "":
            segs[-1] = last + ".html"
        else:
            segs[-1] = last + ".html"
        if p.query:
            segs[-1] = segs[-1][: -len(".html")] + "__" + short_hash(p.query, 8) + ".html"
        return "/".join(segs)
    # assets
    if p.query and (KEEP_QUERY_MIRROR_RE.search(last) or ext == ""):
        base = last or "index"
        stem, e = posixpath.splitext(base)
        if ext == "":
            e = ext_from_content_type(content_type)
        segs[-1] = f"{stem}__{short_hash(p.query, 8)}{e}"
        return "/".join(segs)
    if not last:
        segs.append("index" + ext_from_content_type(content_type))
        return "/".join(segs)
    if ext == "":
        segs[-1] = last + ext_from_content_type(content_type)
    return "/".join(segs)


def assign_mirror_path(db, rowid, final_url, is_html, content_type):
    """Assign unique mirror path to a done row, reusing final_url aliases."""
    row = db.conn.execute("SELECT * FROM urls WHERE id=?", (rowid,)).fetchone()
    cols = [d[0] for d in db.conn.execute("SELECT * FROM urls LIMIT 0").description]
    row = dict(zip(cols, row))
    existing = db.get_done_by_final(final_url)
    if existing and existing.get("mirror_path") and existing["id"] != rowid:
        mp = existing["mirror_path"]
        db.update(rowid, mirror_path=mp)
        return mp
    cand = compute_mirror_path(final_url, is_html, content_type)
    # case-insensitive check: macOS/Windows file systems are case-insensitive
    taken = db.conn.execute(
        "SELECT id, final_url FROM urls WHERE lower(mirror_path)=lower(?) AND id!=? AND (final_url IS NULL OR final_url != ?)",
        (cand, rowid, final_url),
    ).fetchone()
    if taken:
        stem, e = posixpath.splitext(cand)
        cand2 = f"{stem}~{short_hash(final_url, 6)}{e}"
        n = 1
        while db.conn.execute(
            "SELECT 1 FROM urls WHERE lower(mirror_path)=lower(?) AND id!=? AND (final_url IS NULL OR final_url != ?)",
            (cand2, rowid, final_url),
        ).fetchone():
            n += 1
            cand2 = f"{stem}~{short_hash(final_url, 6)}_{n}{e}"
        cand = cand2
    db.update(rowid, mirror_path=cand)
    return cand


def quote_rel(rel):
    return quote(rel, safe="/~!$&'()*+,;=:@-._")


def rewrite_attr_value(val, base_url, cur_dir, url_map, escape_html=True):
    v = val.strip()
    if not v or v.startswith("#"):
        return val
    lowv = v.lower()
    if lowv.startswith(SKIP_SCHEMES):
        return val
    raw_abs = urljoin(base_url, html.unescape(v))
    frag = urlsplit(raw_abs).fragment
    try:
        u = normalize_url(v, base_url)
    except Exception:
        return val
    if not u:
        return val
    p = urlsplit(u)
    if (p.hostname or "").lower() not in INTERNAL_HOSTS:
        return val
    target = url_map.get(u)
    if target is None:
        # internal target that was not mirrored: keep an absolute online URL
        out = u + (("#" + frag) if frag and "#" not in u else "")
        return html.escape(out, quote=True) if escape_html else out
    rel = posixpath.relpath(target, start=cur_dir or ".")
    out = quote_rel(rel)
    if frag:
        out += "#" + quote(frag, safe="!$&'()*+,;=:@/?-._~")
    if escape_html:
        out = html.escape(out, quote=True)
    return out


HTML_ATTR_RE = re.compile(r"""(?is)(\b(?:href|src|poster|data-src|data-original)\s*=\s*)(?:"([^"]*)"|'([^']*)')""")
HTML_STYLE_ATTR_RE = re.compile(r"""(?is)(\bstyle\s*=\s*)(?:"([^"]*)"|'([^']*)')""")
HTML_SRCSET_RE = re.compile(r"""(?is)(\b(?:srcset|data-srcset)\s*=\s*)(?:"([^"]*)"|'([^']*)')""")
FRAGMENT_SPLIT_SAFE = re.compile(r"""(?is)a""")


def rewrite_css_urls(css, base_url, cur_dir, url_map):
    def repl(m):
        raw = m.group("u").strip()
        if not raw or raw.startswith(("#", "data:")) or raw.lower().startswith("javascript:"):
            return m.group(0)
        try:
            u = normalize_url(raw, base_url)
        except Exception:
            return m.group(0)
        if not u:
            return m.group(0)
        p = urlsplit(u)
        if (p.hostname or "").lower() not in INTERNAL_HOSTS:
            return m.group(0)
        target = url_map.get(u)
        if target is None:
            return m.group(0)
        rel = posixpath.relpath(target, start=cur_dir or ".")
        out = quote_rel(rel)
        if p.fragment:
            out += "#" + p.fragment
        q = m.group("q")
        return f"url({q}{out}{q})"

    css = CSS_URL_RE.sub(repl, css)

    def repl_imp(m):
        raw = m.group("u").strip()
        try:
            u = normalize_url(raw, base_url)
        except Exception:
            return m.group(0)
        if not u:
            return m.group(0)
        p = urlsplit(u)
        if (p.hostname or "").lower() not in INTERNAL_HOSTS:
            return m.group(0)
        target = url_map.get(u)
        if target is None:
            return m.group(0)
        rel = posixpath.relpath(target, start=cur_dir or ".")
        q = m.group("q")
        return f"@import {q}{quote_rel(rel)}{q}"

    return CSS_IMPORT_RE.sub(repl_imp, css)


def rewrite_html(doc, base_url, mirror_path, url_map):
    cur_dir = posixpath.dirname(mirror_path) or "."

    def repl_attr(m):
        pre = m.group(1)
        dq, sq = m.group(2), m.group(3)
        val = dq if dq is not None else sq
        q = '"' if dq is not None else "'"
        new = rewrite_attr_value(val, base_url, cur_dir, url_map, escape_html=True)
        if new == val:
            return m.group(0)
        return f"{pre}{q}{new}{q}"

    doc = HTML_ATTR_RE.sub(repl_attr, doc)

    def repl_srcset(m):
        pre = m.group(1)
        dq, sq = m.group(2), m.group(3)
        val = dq if dq is not None else sq
        q = '"' if dq is not None else "'"
        parts = []
        changed = False
        for part in val.split(","):
            tokens = part.strip().split()
            if not tokens:
                continue
            new_u = rewrite_attr_value(tokens[0], base_url, cur_dir, url_map, escape_html=True)
            if new_u != tokens[0]:
                changed = True
            tokens[0] = new_u
            parts.append(" ".join(tokens))
        if not changed:
            return m.group(0)
        return f"{pre}{q}{', '.join(parts)}{q}"

    doc = HTML_SRCSET_RE.sub(repl_srcset, doc)

    def repl_style(m):
        pre = m.group(1)
        dq, sq = m.group(2), m.group(3)
        val = dq if dq is not None else sq
        if "url(" not in val.lower():
            return m.group(0)
        new = rewrite_css_urls(val, base_url, cur_dir, url_map)
        if new == val:
            return m.group(0)
        if dq is not None:
            new = new.replace("&", "&amp;").replace('"', "&quot;")
            q = '"'
        else:
            new = new.replace("&", "&amp;").replace("'", "&#x27;")
            q = "'"
        return f"{pre}{q}{new}{q}"

    doc = HTML_STYLE_ATTR_RE.sub(repl_style, doc)
    return doc


# ---------------------------------------------------------------------------
# Crawl phases
# ---------------------------------------------------------------------------
def crawl_pages(db, raw_dir, max_pages, skip_assets):
    os.makedirs(raw_dir, exist_ok=True)
    processed = 0
    while True:
        queued_pages = db.count("state='queued' AND kind='page'")
        if queued_pages == 0:
            break
        if processed >= max_pages:
            log(f"Reached max pages cap {max_pages}; leaving {queued_pages} queued")
            break
        batch = db.take_queued("page", WORKERS_PAGES)
        if not batch:
            break
        # mark in-flight to avoid picking again
        for r in batch:
            db.update(r["id"], state="inflight")
        with cf.ThreadPoolExecutor(max_workers=WORKERS_PAGES) as ex:
            futs = {ex.submit(fetch_page_bytes, r["url"]): r for r in batch}
            results = []
            for fut in cf.as_completed(futs):
                r = futs[fut]
                try:
                    res = fut.result()
                except Exception as e:  # noqa
                    res = {"ok": False, "status": None, "error": str(e), "final_url": r["url"], "content_type": "", "data": b""}
                results.append((r, res))
        for r, res in results:
            processed += 1
            rowid = r["id"]
            if not res.get("ok"):
                db.update(rowid, state="error", status=res.get("status"), final_url=res.get("final_url"), error=res.get("error") or f"HTTP {res.get('status')}", fetched_at=now_iso())
                continue
            ct = res.get("content_type", "")
            data = res.get("data", b"")
            is_html = "html" in ct.lower() or (not ct and data[:200].lstrip().lower().startswith((b"<!doctype", b"<html")))
            final = normalize_url(res.get("final_url") or r["url"]) or r["url"]
            # if the page URL ended up as a non-HTML resource (e.g. a PDF), treat it as asset-phase-like done row
            if not is_html:
                # avoid keeping it with empty data; re-queue as asset and let stream phase fetch it
                db.update(rowid, state="error", status=res.get("status"), final_url=final, error="not html (requeued as asset)", fetched_at=now_iso())
                if classify(final) == "asset":
                    cur = db.conn.execute("INSERT OR IGNORE INTO urls (url, kind, depth, parent) VALUES (?,?,?,?)", (final, "asset", r["depth"], r["parent"]))
                    db.conn.commit()
                continue
            raw_path = os.path.join(raw_dir, f"{rowid}.bin")
            with open(raw_path, "wb") as f:
                f.write(data)
            sha = hashlib.sha256(data).hexdigest()
            text = data.decode("utf-8", "replace")
            title = ""
            try:
                tsoup = BeautifulSoup(text[:20000], "lxml")
                if tsoup.title:
                    title = " ".join(tsoup.title.get_text(" ", strip=True).split())
            except Exception:
                pass
            mp = assign_mirror_path(db, rowid, final, True, ct)
            db.update(
                rowid, state="done", status=res.get("status"), final_url=final, content_type=ct,
                size=len(data), sha256=sha, raw_file=raw_path, mirror_path=mp, title=title, error=None, fetched_at=now_iso(),
            )
            # alias row for the final URL
            if final != r["url"]:
                cur = db.conn.execute("INSERT OR IGNORE INTO urls (url, kind, depth, parent) VALUES (?,?,?,?)", (final, "page", r["depth"], r["url"]))
                db.conn.commit()
                arow = db.get_by_url(final)
                if arow and arow["state"] in ("queued",):
                    db.update(arow["id"], state="done", status=res.get("status"), final_url=final, content_type=ct, size=len(data), sha256=sha, raw_file=raw_path, mirror_path=mp, title=title, fetched_at=now_iso())
            # discover links
            for u, hint in extract_urls_from_html(text, final):
                k = classify(u)
                if k == "page":
                    if hint == "asset":
                        # e.g. iframe to a page or link preload: treat by classification
                        pass
                    if r["depth"] < 12 and processed < max_pages:
                        db.enqueue(u, "page", r["depth"] + 1, r["url"])
                elif k == "asset":
                    if not skip_assets:
                        db.enqueue(u, "asset", r["depth"] + 1, r["url"])
        if processed % 40 < WORKERS_PAGES:
            n_done = db.count("state='done' AND kind='page'")
            n_queued = db.count("state='queued' AND kind='page'")
            n_aq = db.count("state='queued' AND kind='asset'")
            log(f"pages {processed} | done={n_done} queued={n_queued} assets_queued={n_aq}")
    n_done = db.count("state='done' AND kind='page'")
    n_err = db.count("state='error' AND kind='page'")
    log(f"Page crawl finished: processed={processed}, done={n_done}, errors={n_err}")


def crawl_assets(db, raw_dir, tmp_dir, max_assets, skip_assets):
    if skip_assets:
        return
    os.makedirs(raw_dir, exist_ok=True)
    os.makedirs(tmp_dir, exist_ok=True)
    processed = 0
    total_bytes = 0
    while True:
        queued = db.count("state='queued' AND kind='asset'")
        if queued == 0:
            break
        if processed >= max_assets:
            log(f"Reached max assets cap {max_assets}; leaving {queued} queued")
            break
        batch = db.take_queued("asset", WORKERS_ASSETS)
        if not batch:
            break
        for r in batch:
            db.update(r["id"], state="inflight")
        with cf.ThreadPoolExecutor(max_workers=WORKERS_ASSETS) as ex:
            futs = {}
            for r in batch:
                tmp = os.path.join(tmp_dir, f"{r['id']}.part")
                futs[ex.submit(stream_asset, r["url"], tmp)] = r
            results = []
            for fut in cf.as_completed(futs):
                r = futs[fut]
                try:
                    res = fut.result()
                except Exception as e:  # noqa
                    res = {"ok": False, "status": None, "error": str(e), "final_url": r["url"], "content_type": ""}
                results.append((r, res))
        for r, res in results:
            processed += 1
            rowid = r["id"]
            if not res.get("ok"):
                db.update(rowid, state="error", status=res.get("status"), final_url=res.get("final_url"), error=res.get("error") or f"HTTP {res.get('status')}", fetched_at=now_iso())
                continue
            ct = res.get("content_type", "")
            size = res.get("size", 0)
            total_bytes += size
            final = normalize_url(res.get("final_url") or r["url"]) or r["url"]
            raw_path = os.path.join(raw_dir, f"{rowid}.bin")
            try:
                os.replace(res["tmp_path"], raw_path)
            except Exception:
                shutil.copyfile(res["tmp_path"], raw_path)
                os.remove(res["tmp_path"])
            mp = assign_mirror_path(db, rowid, final, False, ct)
            db.update(
                rowid, state="done", status=res.get("status"), final_url=final, content_type=ct,
                size=size, sha256=res.get("sha256"), raw_file=raw_path, mirror_path=mp, error=None, fetched_at=now_iso(),
            )
            if final != r["url"]:
                cur = db.conn.execute("INSERT OR IGNORE INTO urls (url, kind, depth, parent) VALUES (?,?,?,?)", (final, "asset", r["depth"], r["url"]))
                db.conn.commit()
                arow = db.get_by_url(final)
                if arow and arow["state"] == "queued":
                    db.update(arow["id"], state="done", status=res.get("status"), final_url=final, content_type=ct, size=size, sha256=res.get("sha256"), raw_file=raw_path, mirror_path=mp, fetched_at=now_iso())
            # CSS/JS may reference more assets
            if "css" in ct.lower() or r["url"].lower().split("?")[0].endswith(".css"):
                try:
                    css_text = open(raw_path, "r", encoding="utf-8", errors="replace").read()
                    for u in extract_urls_from_css(css_text, final):
                        if classify(u) == "asset":
                            db.enqueue(u, "asset", r["depth"] + 1, r["url"])
                except Exception:
                    pass
        if processed % 50 < WORKERS_ASSETS:
            n_done = db.count("state='done' AND kind='asset'")
            n_queued = db.count("state='queued' AND kind='asset'")
            log(f"assets {processed} | done={n_done} queued={n_queued} bytes={total_bytes/1e6:.1f}MB")
    n_done = db.count("state='done' AND kind='asset'")
    n_err = db.count("state='error' AND kind='asset'")
    log(f"Asset crawl finished: processed={processed}, done={n_done}, errors={n_err}, bytes={total_bytes/1e6:.1f}MB")


# ---------------------------------------------------------------------------
# Mirror writer
# ---------------------------------------------------------------------------
def write_site(db, site_dir):
    if os.path.exists(site_dir):
        shutil.rmtree(site_dir)
    os.makedirs(site_dir, exist_ok=True)
    done = db.all_rows("state='done' AND mirror_path IS NOT NULL", ())
    url_map = {}
    by_mirror = {}
    for r in done:
        url_map[r["url"]] = r["mirror_path"]
        if r.get("final_url"):
            url_map[r["final_url"]] = r["mirror_path"]
        cur = by_mirror.get(r["mirror_path"])
        # prefer the row whose url equals final_url
        if cur is None or (r["url"] == r["final_url"] and cur["url"] != cur["final_url"]):
            by_mirror[r["mirror_path"]] = r
    log(f"Writing mirror: {len(by_mirror)} files to {site_dir}")
    written = 0
    for mp, r in sorted(by_mirror.items()):
        raw = r["raw_file"]
        if not raw or not os.path.exists(raw):
            continue
        dest = os.path.join(site_dir, *mp.split("/"))
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        ct = (r.get("content_type") or "").lower()
        is_html = "html" in ct
        if not is_html:
            # sniff a few bytes
            try:
                with open(raw, "rb") as f:
                    head = f.read(512).lstrip().lower()
                is_html = head.startswith(b"<!doctype html") or head.startswith(b"<html")
            except Exception:
                is_html = False
        if is_html:
            with open(raw, "r", encoding="utf-8", errors="replace") as f:
                doc = f.read()
            doc = rewrite_html(doc, r.get("final_url") or r["url"], mp, url_map)
            with open(dest, "w", encoding="utf-8") as f:
                f.write(doc)
        elif "css" in ct or mp.lower().endswith(".css"):
            with open(raw, "r", encoding="utf-8", errors="replace") as f:
                css = f.read()
            cur_dir = posixpath.dirname(mp) or "."
            css = rewrite_css_urls(css, r.get("final_url") or r["url"], cur_dir, url_map)
            with open(dest, "w", encoding="utf-8") as f:
                f.write(css)
        else:
            shutil.copyfile(raw, dest)
        written += 1
        if written % 300 == 0:
            log(f"  mirror written {written}/{len(by_mirror)}")
    log(f"Mirror written: {written} files")
    return url_map


# ---------------------------------------------------------------------------
# Content extraction
# ---------------------------------------------------------------------------
NOISE_LINES = (
    "Parece que el explorador no tiene JavaScript habilitado",
    "Active JavaScript e inténtelo de nuevo",
    "Skip Navigation Links",
    "Contenido de la página",
)


def clean_text_lines(txt):
    lines = []
    for line in txt.split("\n"):
        s = line.strip()
        if not s:
            continue
        if any(n in s for n in NOISE_LINES):
            # remove the noise sentence but keep anything after it
            for n in NOISE_LINES:
                s = s.replace(n + ".", "").replace(n, "")
            s = s.strip(" .:\u00a0")
            if not s:
                continue
        lines.append(s)
    return "\n".join(lines)


def extract_page_content(html_text, url):
    soup = BeautifulSoup(html_text, "lxml")
    html_lang = (soup.html.get("lang") if soup.html else "") or ""
    title_tag = " ".join(soup.title.get_text(" ", strip=True).split()) if soup.title else ""
    main = soup.select_one("#contenidoSeccion") or soup.select_one("#DeltaPlaceHolderMain") or soup.body or soup
    h1 = ""
    h1_el = main.select_one("h1#tituloPagina") or main.find("h1")
    if h1_el:
        h1 = " ".join(h1_el.get_text(" ", strip=True).split())
    crumbs = []
    cr_el = main.select_one(".migaDePan")
    if cr_el:
        for a in cr_el.find_all(["a", "span"]):
            t = " ".join(a.get_text(" ", strip=True).split())
            if not t or "Skip Navigation" in t or t == ">":
                continue
            if crumbs and crumbs[-1].get("text") == t:
                continue
            # SharePoint renders each crumb twice (link + span); drop consecutive duplicates of the same text chain
            if a.name == "a" and a.get("href"):
                crumbs.append({"text": t, "url": a["href"]})
            else:
                crumbs.append({"text": t})
    # cleaned copy
    clean_soup = BeautifulSoup(str(main), "lxml")
    for sel in ["script", "style", "noscript", "link", "iframe", "svg", "form", "menu", ".migaDePan", "#tituloPagina", ".ms-webpart-chrome-title", ".ms-hide", "#hidZone", "noindex"]:
        for el in clean_soup.select(sel):
            el.decompose()
    for el in clean_soup.find_all(True):
        eid = (el.get("id") or "").lower()
        cls = " ".join(el.get("class") or []).lower()
        if eid.endswith("_label") or eid.endswith("_skiplink") or eid.endswith("_noscript") or "ms-srch" in cls or "ms-search" in cls:
            el.decompose()
            continue
    for br in clean_soup.find_all("br"):
        br.replace_with("\n")
    # drop totally empty wrappers
    for el in clean_soup.find_all(["div", "span", "p", "li", "td", "h1", "h2", "h3", "h4", "ul", "ol", "table"]):
        if el.decomposed if hasattr(el, "decomposed") else False:
            continue
        if not el.get_text(strip=True) and not el.find(["img", "a", "video", "audio"]):
            try:
                el.decompose()
            except Exception:
                pass
    text = clean_soup.get_text("\n", strip=True)
    text = clean_text_lines(text)
    # collapse excessive newlines
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    try:
        markdown = md_convert(str(clean_soup), heading_style="ATX", bullets="-", strip=["script", "style"])
    except Exception:
        markdown = text
    markdown = clean_text_lines(markdown)
    markdown = re.sub(r"\n{3,}", "\n\n", markdown).strip()
    page_title = h1 or re.sub(r"^\s*IFCA\s*\|\s*Instituto de Física de Cantabria\s*", "", title_tag).strip() or title_tag
    # generic detail-page headings ("Member", "Seminar", "Project", ...) -> use first h2/h3 (person / talk / project name)
    if page_title.strip().lower() in ("member", "seminar", "project", "publicación", "publicacion", "publication", "event", "evento"):
        h2_el = main.find(["h2", "h3"])
        if h2_el:
            h2_txt = " ".join(h2_el.get_text(" ", strip=True).split())
            if h2_txt and len(h2_txt) > 2:
                page_title = h2_txt
    return {
        "title": page_title,
        "h1": h1,
        "document_title": title_tag,
        "html_lang": html_lang,
        "breadcrumbs": crumbs,
        "text": text,
        "markdown": markdown,
    }


def extract_navigation(html_text):
    soup = BeautifulSoup(html_text, "lxml")
    nav = soup.find("nav", id="foo")
    if not nav:
        return []

    def parse_ul(ul):
        out = []
        for li in ul.find_all("li", recursive=False):
            a = li.find("a", recursive=False)
            if not a:
                # anchor may be wrapped in a div
                for d in li.find_all("div", recursive=False):
                    a = d.find("a", recursive=False)
                    if a:
                        break
            sub = li.find("ul", recursive=False)
            item = {}
            if a:
                item["text"] = " ".join(a.get_text(" ", strip=True).split())
                item["href"] = a.get("href")
                if a.get("title"):
                    item["title"] = a.get("title")
            if sub:
                item["children"] = parse_ul(sub)
            if item:
                out.append(item)
        return out

    ul = nav.find("ul")
    return parse_ul(ul) if ul else []


def extract_content(db, content_dir, site_dir):
    if os.path.exists(content_dir):
        shutil.rmtree(content_dir)
    pages_dir = os.path.join(content_dir, "pages")
    os.makedirs(pages_dir, exist_ok=True)
    done = db.all_rows("state='done' AND mirror_path IS NOT NULL", ())
    by_mirror = {}
    for r in done:
        if not r["mirror_path"].endswith(".html"):
            continue
        cur = by_mirror.get(r["mirror_path"])
        if cur is None or (r["url"] == r["final_url"] and cur["url"] != cur["final_url"]):
            by_mirror[r["mirror_path"]] = r
    records = []
    for mp, r in sorted(by_mirror.items()):
        raw = r["raw_file"]
        if not raw or not os.path.exists(raw):
            continue
        text_html = open(raw, "r", encoding="utf-8", errors="replace").read()
        try:
            ext = extract_page_content(text_html, r["final_url"] or r["url"])
        except Exception as e:  # noqa
            log("content extract error", r["url"], e)
            continue
        url = r["final_url"] or r["url"]
        p = urlsplit(url)
        seg0 = p.path.strip("/").split("/")[0]
        lang = "es" if seg0 in ("es-es", "ECFALC2016", "magistrales2017", "") else ("en" if seg0 == "en-us" else "es")
        if seg0 == "ECFALC2016":
            lang = "es"
        md_rel = posixpath.splitext(mp)[0] + ".md"
        md_fs = os.path.join(pages_dir, *md_rel.split("/"))
        os.makedirs(os.path.dirname(md_fs), exist_ok=True)
        front = ["---", f"url: {json.dumps(url, ensure_ascii=False)}", f"title: {json.dumps(ext['title'], ensure_ascii=False)}", f"lang: {lang}"]
        if ext["breadcrumbs"]:
            front.append("breadcrumbs: " + json.dumps([c.get("text") for c in ext["breadcrumbs"]], ensure_ascii=False))
        front.append("---\n")
        with open(md_fs, "w", encoding="utf-8") as f:
            f.write("\n".join(front) + "\n" + ext["markdown"] + "\n")
        rec = {
            "url": url,
            "requested_url": r["url"] if r["url"] != url else None,
            "title": ext["title"],
            "h1": ext["h1"],
            "lang": lang,
            "path": p.path,
            "site_path": "site/" + mp,
            "markdown_path": "content/pages/" + md_rel,
            "breadcrumbs": [c.get("text") for c in ext["breadcrumbs"]],
            "word_count": len(ext["text"].split()),
            "text_chars": len(ext["text"]),
            "status": r["status"],
            "fetched_at": r["fetched_at"],
        }
        records.append(rec)
    records.sort(key=lambda x: (x["lang"], x["url"]))
    with open(os.path.join(content_dir, "pages.jsonl"), "w", encoding="utf-8") as f:
        for rec in records:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")
    log(f"Content extracted: {len(records)} pages")

    # navigation trees
    nav_out = {}
    for lang, home in [("es", ORIGIN + "/es-es"), ("en", ORIGIN + "/en-us")]:
        row = db.get_by_url(home)
        if not row:
            row = db.get_done_by_final(home)
        if row and row.get("raw_file") and os.path.exists(row["raw_file"]):
            txt = open(row["raw_file"], "r", encoding="utf-8", errors="replace").read()
            nav_out[lang] = extract_navigation(txt)
    with open(os.path.join(content_dir, "navigation.json"), "w", encoding="utf-8") as f:
        json.dump(nav_out, f, ensure_ascii=False, indent=1)
    return records


# ---------------------------------------------------------------------------
# Manifest / urls.jsonl
# ---------------------------------------------------------------------------
def write_manifest(db, out_dir, started_at, args):
    rows = db.all_rows("1=1", ())
    rows.sort(key=lambda r: r["id"])
    with open(os.path.join(out_dir, "urls.jsonl"), "w", encoding="utf-8") as f:
        for r in rows:
            rec = {
                k: r.get(k)
                for k in ("id", "url", "kind", "state", "depth", "parent", "status", "final_url", "content_type", "size", "sha256", "mirror_path", "title", "error", "fetched_at")
            }
            if r.get("raw_file"):
                # do not expose work-dir absolute path; just indicate availability
                rec["raw_saved"] = True
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")
    done_pages = [r for r in rows if r["state"] == "done" and r["kind"] == "page" and r["mirror_path"]]
    done_assets = [r for r in rows if r["state"] == "done" and r["kind"] == "asset" and r["mirror_path"]]
    errors = [r for r in rows if r["state"] == "error"]
    uniq_assets = {r["mirror_path"]: r for r in done_assets}
    pages_by_lang = Counter()
    for r in done_pages:
        seg0 = (urlsplit(r["final_url"] or r["url"]).path.strip("/").split("/") or [""])[0]
        pages_by_lang["en" if seg0 == "en-us" else "es"] += 1
    ext_counter = Counter()
    for r in uniq_assets.values():
        ext = posixpath.splitext(r["mirror_path"])[1].lower() or "(none)"
        ext_counter[ext] += 1
    total_asset_bytes = sum((r.get("size") or 0) for r in uniq_assets.values())
    manifest = {
        "source": ORIGIN,
        "scraped_at": now_iso(),
        "started_at": started_at,
        "duration_seconds": round((datetime.now(timezone.utc) - datetime.fromisoformat(started_at.replace("Z", "+00:00"))).total_seconds(), 1),
        "options": {"workers_pages": WORKERS_PAGES, "workers_assets": WORKERS_ASSETS, "max_pages": MAX_PAGES, "max_assets": MAX_ASSETS},
        "counts": {
            "urls_total": len(rows),
            "pages_done": len(done_pages),
            "pages_done_by_lang": dict(pages_by_lang),
            "assets_done": len(uniq_assets),
            "errors": len(errors),
            "queued_left": sum(1 for r in rows if r["state"] in ("queued", "inflight")),
        },
        "bytes": {"assets_unique": total_asset_bytes, "assets_unique_mb": round(total_asset_bytes / 1e6, 1)},
        "asset_extensions_top": dict(ext_counter.most_common(25)),
        "structure": {
            "site/": "offline mirror with URL paths preserved and internal links rewritten to relative local paths",
            "content/pages.jsonl": "index of every scraped HTML page (url, title, lang, breadcrumbs, word count, local .md path)",
            "content/pages/": "readable Markdown version of each page (same relative path as site/)",
            "content/navigation.json": "main navigation trees (es/en) extracted from the homepages",
            "api/": "raw SharePoint REST dumps: lists metadata + all items per web",
            "urls.jsonl": "one JSON record per discovered URL (status, content type, size, sha256, local mirror path, ...)",
            "rendered/ & screenshots/": "Playwright-rendered DOM snapshots and screenshots of key templates (if generated)",
        },
        "errors_sample": [{"url": r["url"], "status": r["status"], "error": r["error"]} for r in errors[:30]],
    }
    with open(os.path.join(out_dir, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=1)
    log("Manifest written:", json.dumps(manifest["counts"], ensure_ascii=False))
    return manifest


# ---------------------------------------------------------------------------
def main():
    ap = argparse.ArgumentParser(description="Scrape https://ifca.unican.es/ into ./legacy")
    ap.add_argument("--out", default=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "legacy"))
    ap.add_argument("--resume", action="store_true", help="reuse existing crawl DB/raw files in legacy/.work")
    ap.add_argument("--max-pages", type=int, default=MAX_PAGES)
    ap.add_argument("--max-assets", type=int, default=MAX_ASSETS)
    ap.add_argument("--skip-assets", action="store_true", help="do not download assets (smoke tests)")
    ap.add_argument("--skip-api", action="store_true", help="skip API dump (only valid with --resume/smoke)")
    args = ap.parse_args()

    out_dir = os.path.abspath(args.out)
    work_dir = os.path.join(out_dir, ".work")
    raw_dir = os.path.join(work_dir, "raw")
    tmp_dir = os.path.join(work_dir, "tmp")
    db_path = os.path.join(work_dir, "crawl.sqlite")
    os.makedirs(out_dir, exist_ok=True)
    if not args.resume and os.path.exists(work_dir):
        shutil.rmtree(work_dir)
    os.makedirs(raw_dir, exist_ok=True)
    os.makedirs(tmp_dir, exist_ok=True)
    started_at = now_iso()
    db = CrawlDB(db_path)

    if not args.skip_api:
        page_seeds, asset_seeds, extra_ids = dump_api(out_dir, skip_assets=args.skip_assets)
    else:
        page_seeds, asset_seeds, extra_ids = [], [], {}
    newp = sum(1 for u in page_seeds if db.enqueue(u, "page", 0, "seed"))
    newa = sum(1 for u in asset_seeds if db.enqueue(u, "asset", 0, "seed:api"))
    log(f"Queued seeds: +{newp} pages, +{newa} assets")
    crawl_pages(db, raw_dir, args.max_pages, args.skip_assets)
    crawl_assets(db, raw_dir, tmp_dir, args.max_assets, args.skip_assets)
    if not args.skip_assets:
        log("Writing offline mirror ...")
        write_site(db, os.path.join(out_dir, "site"))
        log("Extracting readable content ...")
        extract_content(db, os.path.join(out_dir, "content"), os.path.join(out_dir, "site"))
    write_manifest(db, out_dir, started_at, args)
    db.close()
    log("DONE")


if __name__ == "__main__":
    main()
