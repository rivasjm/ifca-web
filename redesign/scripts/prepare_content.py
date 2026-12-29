#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Transforma el scraping de ../legacy en el contenido estático de la nueva web
(../redesign/content/*.json y ../redesign/public/media/**).

No modifica nada dentro de ../legacy (solo lo lee).

Uso:
    python3 redesign/scripts/prepare_content.py
"""
import html as htmlmod
import json
import math
import os
import posixpath
import re
import shutil
import sys
import unicodedata
from datetime import datetime
from pathlib import Path
try:
    from zoneinfo import ZoneInfo
    MADRID_TZ = ZoneInfo("Europe/Madrid")
except Exception:  # pragma: no cover
    MADRID_TZ = None
from urllib.parse import quote, unquote, urljoin, urlsplit

from bs4 import BeautifulSoup, NavigableString
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[2]
LEGACY = ROOT / "legacy"
OUT = ROOT / "redesign"
CONTENT = OUT / "content"
PUBLIC = OUT / "public"
MEDIA = PUBLIC / "media"
ORIGIN = "https://ifca.unican.es"
TODAY = "2026-12-29"

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tif", ".tiff", ".heic", ".avif", ".jfif"}
KEEP_IMAGE_EXTS = {".gif", ".svg", ".ico"}
DOC_EXTS = {".pdf", ".doc", ".docx", ".ppt", ".pptx", ".xls", ".xlsx", ".zip", ".rar", ".eps", ".ai", ".psd", ".txt", ".odt", ".odp", ".csv", ".tex", ".svgz", ".pub"}
SKIP_EXTS = {".mp4", ".wmv", ".avi", ".mov", ".mkv", ".webm", ".mp3", ".wav", ".ogg", ".exe", ".iso"}
MAX_DOC_BYTES = 45 * 1000 * 1000

MONTHS_ES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]
MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]


def log(*a):
    print(*a, flush=True)


def route_of(path):
    p = unquote(path or "/")
    p = re.sub(r"/+", "/", p).strip("/")
    if not p:
        return "/"
    return "/" + p.lower() + "/"


def slugify(s, maxlen=80):
    s = unicodedata.normalize("NFKD", str(s or "")).encode("ascii", "ignore").decode("ascii")
    s = s.lower()
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    s = s[:maxlen].strip("-")
    return s or "item"


def norm_key(s):
    return re.sub(r"\s+", " ", str(s or "")).strip().lower()


def parse_date(v):
    """Date-only parser (uses the calendar date as published on the old site)."""
    if not v or str(v) in ("None", "null"):
        return None
    s = str(v).strip()
    try:
        return datetime.strptime(s[:10], "%Y-%m-%d")
    except Exception:
        try:
            return datetime.fromisoformat(s.replace("Z", "+00:00")).replace(tzinfo=None)
        except Exception:
            return None


def parse_dt(v):
    """Datetime parser converting UTC timestamps to Europe/Madrid local time."""
    if not v or str(v) in ("None", "null"):
        return None
    s = str(v).strip()
    try:
        dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
        if dt.tzinfo is not None and MADRID_TZ is not None:
            dt = dt.astimezone(MADRID_TZ).replace(tzinfo=None)
        elif dt.tzinfo is not None:
            dt = dt.replace(tzinfo=None)
        return dt
    except Exception:
        return parse_date(s)


def clean_plain(s):
    s = str(s or "")
    for _ in range(2):
        s = htmlmod.unescape(s)
    s = s.replace("\xa0", " ").replace("\u200b", "")
    return re.sub(r"\s+", " ", s).strip()


def fmt_date(d, lang, short=False):
    if not d:
        return ""
    months = MONTHS_ES if lang == "es" else MONTHS_EN
    if short:
        return f"{d.day} {months[d.month - 1][:3]} {d.year}"
    return f"{d.day} {months[d.month - 1]} {d.year}"


def fmt_month_year(d, lang):
    months = MONTHS_ES if lang == "es" else MONTHS_EN
    return f"{months[d.month - 1]} {d.year}"


# ---------------------------------------------------------------------------
# NAVEGACIÓN
# ---------------------------------------------------------------------------
def N(key, label, legacy=None, route=None, children=None, overview=False, **extra):
    d = {"key": key, "label": label, "children": children or []}
    if route:
        d["route"] = route
    elif legacy:
        d["route"] = route_of(legacy)
    if legacy:
        d["legacy"] = legacy
    if overview:
        d["overview"] = True
    d.update(extra)
    return d


NAV = {
    "es": [
        N("about", "El IFCA", "/es-es/acerca-del-ifca/presentacion", route="/es-es/acerca-del-ifca/", overview=True, children=[
            N("about.presentation", "Presentación", "/es-es/acerca-del-ifca/presentacion"),
            N("about.infrastructure", "Infraestructura", "/es-es/acerca-del-ifca/Infraestructura"),
            N("about.staff", "Personal", "/es-es/acerca-del-ifca/personal", kind="staff"),
            N("about.funding", "Financiación Fondos MRR", "/es-es/acerca-del-ifca/financiacion-fondos-mrr"),
            N("about.documents", "Documentos", "/es-es/acerca-del-ifca/documentos"),
            N("mdm", "MdM", "/es-es/mdm/descripcion", route="/es-es/mdm/", overview=True, children=[
                N("mdm.description", "Descripción", "/es-es/mdm/descripcion"),
                N("mdm.program", "Programa Científico", "/es-es/mdm/programa-cientifico"),
                N("mdm.calls", "Convocatorias", route="/es-es/mdm/convocatorias/"),
            ]),
            N("about.advisory", "Comité Asesor Científico", "/es-es/acerca-del-ifca/Comite-asesor"),
            N("about.equality", "Comisión de Igualdad y Diversidad", "/es-es/acerca-del-ifca/Comision-de-Igualdad-y-Diversidad"),
            N("about.contact", "Contacto", "/es-es/acerca-del-ifca/como-llegar/"),
        ]),
        N("research", "Investigación", "/es-es/investigacion/galaxias-y-agns", route="/es-es/investigacion/", overview=True, children=[
            N("research.galaxies", "Galaxias y AGNs", "/es-es/investigacion/galaxias-y-agns", area="galaxies"),
            N("research.cosmology", "Cosmología Observacional e Instrumentación", "/es-es/investigacion/cosmologia-observacional-e-instrumentacion", area="cosmology"),
            N("research.particles", "Física de Partículas e Instrumentación", "/es-es/investigacion/fisica-de-altas-energias-e-instrumentacion", area="particles", children=[
                N("research.experimental", "Física Experimental de Altas Energías e Instrumentación", "/es-es/investigacion/fisica-de-altas-energias-e-instrumentacion/fisica-experimental-de-altas-energias-e-instrumentacion", area="experimental"),
            ]),
            N("research.computing", "Computación Avanzada", "/es-es/investigacion/computacion-avanzada-y-e-ciencia", area="computing"),
            N("research.nonlinear", "Dinámica No Lineal", "/es-es/investigacion/dinamica-y-fluctuaciones-en-sistemas-no-lineales", area="nonlinear", children=[
                N("research.photonics", "Fotónica", "/es-es/investigacion/dinamica-y-fluctuaciones-en-sistemas-no-lineales/fotonica", area="photonics"),
                N("research.statphys", "Física Estadística de No-equilibrio y Caos", "/es-es/investigacion/dinamica-y-fluctuaciones-en-sistemas-no-lineales/fisica-estadistica-de-no-equilibrio-y-caos", area="statphys"),
            ]),
            N("research.climate", "Meteorología y Minería de Datos", "/es-es/investigacion/meteorologia-y-cambio-climatico", area="climate"),
            N("projects", "Proyectos", route="/es-es/proyectos/", kind="projects"),
            N("publications", "Publicaciones", "/es-es/publicaciones", route="/es-es/publicaciones/", kind="publications"),
        ]),
        N("transfer", "Transferencia", "/es-es/transferencia-de-tecnologia/capacidades", route="/es-es/transferencia-de-tecnologia/", overview=True, children=[
            N("transfer.capacities", "Capacidades", "/es-es/transferencia-de-tecnologia/capacidades"),
            N("transfer.services", "Servicios", "/es-es/transferencia-de-tecnologia/servicios"),
            N("transfer.quality", "Certificaciones y Estándares ISO", "/es-es/transferencia-de-tecnologia/calidad"),
        ]),
        N("outreach", "Divulgación", "/es-es/educacion-y-divulgacion/gira-planetario", route="/es-es/educacion-y-divulgacion/", overview=True, children=[
            N("outreach.planetarium", "Gira Planetario", "/es-es/educacion-y-divulgacion/gira-planetario"),
            N("outreach.ateneo", "Ciencia en el Ateneo", "/es-es/educacion-y-divulgacion/charlas-en-el-ateneo"),
            N("outreach.coffee", "Café Científico", "/es-es/educacion-y-divulgacion/cafe-cientifico"),
            N("outreach.expanding", "Expandiendo la Ciencia", "/es-es/educacion-y-divulgacion/expandiendo-la-ciencia"),
            N("outreach.opendays", "Jornadas de puertas abiertas", "/es-es/educacion-y-divulgacion/jornadas-de-puertas-abiertas"),
            N("outreach.scienceweek", "Semana de la Ciencia y Tecnología", "/es-es/educacion-y-divulgacion/semana-de-la-ciencia"),
            N("outreach.researchersnight", "Noche Europea de los Investigadores e Investigadoras", "/es-es/educacion-y-divulgacion/noche-de-los-investigadores"),
            N("outreach.masterclasspp", "Clases Magistrales de Física de Partículas", "/es-es/educacion-y-divulgacion/clases-magistrales-de-fisica-de-particulas"),
            N("outreach.masterclassastro", "Clases Magistrales de Astrofísica", "/es-es/educacion-y-divulgacion/clases-magistrales-de-astrofisica"),
            N("outreach.11f", "11 de Febrero", "/es-es/educacion-y-divulgacion/11febrero"),
            N("outreach.materials", "Materiales didácticos", "/es-es/educacion-y-divulgacion/materiales-didacticos"),
        ]),
        N("seminars", "Seminarios y Congresos", "/es-es/seminarios-y-congresos/Seminarios-y-Congresos", route="/es-es/seminarios-y-congresos/", kind="events", children=[
            N("seminars.agenda", "Agenda", route="/es-es/seminarios-y-congresos/", kind="events"),
            N("seminars.mornings", "Mañanas IFCA", "/es-es/seminarios-y-congresos/Mananas-IFCA"),
            N("seminars.frontier", "Frontier Research", "/es-es/seminarios-y-congresos/Frontier-Research"),
            N("seminars.protophd", "ProtoPhD", "/es-es/seminarios-y-congresos/ProtoPhD"),
        ]),
        N("training", "Formación y empleo", "/es-es/formacion/master-en-ciencia-de-datos", route="/es-es/formacion/", overview=True, children=[
            N("training.masterdata", "Máster en Ciencia de Datos", "/es-es/formacion/master-en-ciencia-de-datos"),
            N("training.masterphysics", "Máster en Física de Partículas y del Cosmos", "/es-es/formacion/master-en-fisica-de-particulas-y-del-cosmos"),
            N("training.microcredentials", "Microcredenciales Universitarias", "/es-es/formacion/Microcredenciales-Universitarias"),
            N("training.senior", "Programa Senior", "/es-es/formacion/programa-senior"),
            N("training.thesis", "Tesis", "/es-es/formacion/tesis"),
            N("training.jobs", "Empleo y Becas", route="/es-es/formacion/empleo-y-becas/", kind="jobs"),
        ]),
        N("communication", "Comunicación", "/es-es/news", route="/es-es/comunicacion/", overview=True, children=[
            N("communication.news", "Noticias", "/es-es/news", route="/es-es/news/", kind="news"),
            N("communication.agenda", "Agenda", route="/es-es/seminarios-y-congresos/", kind="events"),
            N("communication.corporate", "Imagen Corporativa", "/es-es/acerca-del-ifca/imagen-corporativa"),
            N("communication.videos", "Vídeos", route="/es-es/comunicacion/videos/", kind="videos"),
        ]),
    ],
    "en": [
        N("about", "About IFCA", "/en-us/about-ifca/Presentation", route="/en-us/about-ifca/", overview=True, children=[
            N("about.presentation", "Presentation", "/en-us/about-ifca/Presentation"),
            N("about.infrastructure", "Facilities", "/en-us/about-ifca/infrastructure"),
            N("about.staff", "Staff", "/en-us/about-ifca/staff", kind="staff"),
            N("about.documents", "Documents", "/en-us/about-ifca/documents"),
            N("mdm", "MdM", route="/en-us/mdm/", overview=True, children=[
                N("mdm.description", "Description", route="/en-us/mdm/description/"),
                N("mdm.program", "Research Program", route="/en-us/mdm/research-program/"),
                N("mdm.calls", "Calls", "/en-us/mdm/calls"),
            ]),
            N("about.advisory", "Scientific Advisory Committee", "/en-us/about-ifca/Scientific-Advisory-Committee"),
            N("about.equality", "Equality and Diversity Committee", "/en-us/about-ifca/Equality-and-Diversity-Committee"),
            N("about.contact", "Contact", "/en-us/about-ifca/how-to-arrive"),
        ]),
        N("research", "Research", "/en-us/research/galaxies-and-agns", route="/en-us/research/", overview=True, children=[
            N("research.galaxies", "Galaxies and AGNs", "/en-us/research/galaxies-and-agns", area="galaxies"),
            N("research.cosmology", "Observational Cosmology and Instrumentation", "/en-us/research/observational-cosmology-and-instrumentation", area="cosmology"),
            N("research.particles", "Particle Physics and Instrumentation", "/en-us/research/high-energy-physics-and-instrumentation", area="particles", children=[
                N("research.experimental", "Experimental HEP and Instrumentation", "/en-us/research/high-energy-physics-and-instrumentation/experimental-hep-and-instrumentation", area="experimental"),
            ]),
            N("research.computing", "Advanced Computing and e-Science", "/en-us/research/advanced-computing-and-e-science", area="computing"),
            N("research.nonlinear", "Nonlinear Dynamics", "/en-us/research/dynamics-and-fluctuations-in-nonlinear-systems", area="nonlinear", children=[
                N("research.photonics", "Photonics", "/en-us/research/dynamics-and-fluctuations-in-nonlinear-systems/photonics", area="photonics"),
                N("research.statphys", "Non-equilibrium Statistical Physics and Chaos", "/en-us/research/dynamics-and-fluctuations-in-nonlinear-systems/non-equilibrium-statistical-physics-and-chaos", area="statphys"),
            ]),
            N("research.climate", "Meteorology and Data Mining", "/en-us/research/meteorology-and-climate-change", area="climate"),
            N("projects", "Projects", route="/en-us/projects/", kind="projects"),
            N("publications", "Publications", "/en-us/publications", route="/en-us/publications/", kind="publications"),
        ]),
        N("transfer", "Transfer", "/en-us/technology-transfer/capacities", route="/en-us/technology-transfer/", overview=True, children=[
            N("transfer.capacities", "Capacities", "/en-us/technology-transfer/capacities"),
            N("transfer.services", "Services", "/en-us/technology-transfer/services"),
            N("transfer.quality", "Certifications and ISO Standards", "/en-us/technology-transfer/quality"),
        ]),
        N("outreach", "Outreach", "/en-us/education-and-outreach/talks-at-ateneo-santander", route="/en-us/education-and-outreach/", overview=True, children=[
            N("outreach.ateneo", "Talks at Ateneo Santander", "/en-us/education-and-outreach/talks-at-ateneo-santander"),
            N("outreach.coffee", "Scientific Coffee", "/en-us/education-and-outreach/scientific-coffee"),
            N("outreach.expanding", "Expanding Science", "/en-us/education-and-outreach/expanding-science"),
            N("outreach.opendays", "Open Days", "/en-us/education-and-outreach/open-days"),
            N("outreach.scienceweek", "Science and Technology Week", "/en-us/education-and-outreach/science-week"),
            N("outreach.researchersnight", "European Researchers' Night", "/en-us/education-and-outreach/night-of-researchers"),
            N("outreach.masterclasspp", "Masterclasses in Particle Physics", "/en-us/education-and-outreach/masterclasses-particle-physics"),
            N("outreach.11f", "11 February", "/en-us/education-and-outreach/11febraury"),
            N("outreach.exhibitions", "Exhibitions", route="/en-us/pages/exhibitions/"),
        ]),
        N("seminars", "Seminars and Workshops", "/en-us/seminars-and-workshops", route="/en-us/seminars-and-workshops/", kind="events", children=[
            N("seminars.agenda", "Events", route="/en-us/seminars-and-workshops/", kind="events"),
            N("seminars.ifca", "IFCA Seminars", "/en-us/seminars-and-workshops/IFCA-Seminars"),
            N("seminars.frontier", "Frontier Research", "/en-us/seminars-and-workshops/Frontier-Research"),
        ]),
        N("training", "Training and employment", "/en-us/training/master-in-data-science", route="/en-us/training/", overview=True, children=[
            N("training.masterdata", "Master in Data Science", "/en-us/training/master-in-data-science"),
            N("training.masterphysics", "Master in Particle Physics and Physics of the Cosmos", "/en-us/training/Master-in-Particle-Physics-and-Physics-of-the-Cosmos"),
            N("training.senior", "Senior Program", "/en-us/training/senior-program"),
            N("training.thesis", "PhD Theses", "/en-us/training/PhD-tesis"),
            N("training.jobs", "Job Vacancies", "/en-us/training-and-employment/job-openings", route="/en-us/training-and-employment/job-openings/", kind="jobs"),
        ]),
        N("communication", "Communication", "/en-us/news", route="/en-us/communication/", overview=True, children=[
            N("communication.news", "News", "/en-us/news", route="/en-us/news/", kind="news"),
            N("communication.agenda", "Events", route="/en-us/seminars-and-workshops/", kind="events"),
            N("communication.corporate", "Corporate Image", "/en-us/about-ifca/corporate-image"),
            N("communication.videos", "Videos", route="/en-us/communication/videos/", kind="videos"),
        ]),
    ],
}

# old page paths that get a custom route (not the derived one)
ROUTE_OVERRIDES = {
    "/es-es/mdm": "/es-es/mdm/",
    "/es-es/paginas/mdm.aspx": "/es-es/mdm/",
    "/es-es/paginas/mdm-convocatorias.aspx": "/es-es/mdm/convocatorias/",
    "/en-us/paginas/mdm-description.aspx": "/en-us/mdm/description/",
    "/en-us/paginas/mdm-research-program.aspx": "/en-us/mdm/research-program/",
    "/en-us/mdm": "/en-us/mdm/",
    "/es-es/paginas/personal.aspx": "/es-es/acerca-del-ifca/personal/",
    "/en-us/paginas/staff.aspx": "/en-us/about-ifca/staff/",
    "/es-es/publicaciones": "/es-es/publicaciones/",
    "/en-us/publications": "/en-us/publications/",
    "/en-us/paginas/publications.aspx": "/en-us/publications/",
    "/es-es/paginas/publicaciones.aspx": "/es-es/publicaciones/",
    "/es-es/seminarios-y-congresos/seminarios-y-congresos": "/es-es/seminarios-y-congresos/",
    "/es-es/paginas/seminarios-y-congresos.aspx": "/es-es/seminarios-y-congresos/",
    "/en-us/seminars-and-workshops": "/en-us/seminars-and-workshops/",
    "/en-us/paginas/seminars-and-workshops.aspx": "/en-us/seminars-and-workshops/",
    "/en-us/training-and-employment/job-openings": "/en-us/training-and-employment/job-openings/",
    "/en-us/paginas/job-openings.aspx": "/en-us/training-and-employment/job-openings/",
}

CUSTOM_ROUTE_KEYS = {
    # route -> kind handled separately from generic pages
    "/es-es/acerca-del-ifca/personal/": "staff",
    "/en-us/about-ifca/staff/": "staff",
    "/es-es/publicaciones/": "publications",
    "/en-us/publications/": "publications",
    "/es-es/seminarios-y-congresos/": "events",
    "/en-us/seminars-and-workshops/": "events",
    "/en-us/training-and-employment/job-openings/": "jobs",
    "/es-es/formacion/empleo-y-becas/": "jobs",
    "/es-es/proyectos/": "projects",
    "/en-us/projects/": "projects",
    "/es-es/comunicacion/videos/": "videos",
    "/en-us/communication/videos/": "videos",
    "/es-es/news/": "news",
    "/en-us/news/": "news",
    "/es-es/buscar/": "search",
    "/en-us/search/": "search",
}

JUNK_TITLES = {"test", "borrar-eli", "default", "páginas - inicio", "paginas - inicio", "research", "training", "formacion", "cursos de master", "la ciencia a tu alcance", "mdm", "publications", "publicaciones", "member", "project", "publication", "seminar", "seminars and workshops", "seminarios y congresos"}
JUNK_PATH_HINTS = ("/paginas/default.aspx", "/paginas/test.aspx", "/paginas/borrar-eli.aspx", "/paginas/member", "/paginas/project.aspx", "/paginas/publication.aspx", "/paginas/seminar.aspx", "/paginas/mdm.aspx", "/paginas/research.aspx", "/paginas/training.aspx", "/paginas/formacion.aspx", "/paginas/cursos-de-master.aspx", "/paginas/publicaciones.aspx", "/paginas/publications.aspx", "/paginas/la-ciencia-a-tu-alcance.aspx")


# ---------------------------------------------------------------------------
# CARGA DE DATOS LEGACY
# ---------------------------------------------------------------------------
def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


class Legacy:
    def __init__(self):
        self.pages = load_json(LEGACY / "content" / "pages.jsonl") if False else [json.loads(l) for l in open(LEGACY / "content" / "pages.jsonl", encoding="utf-8") if l.strip()]
        self.pages_by_url = {r["url"]: r for r in self.pages}
        self.pages_by_path = {}
        for r in self.pages:
            self.pages_by_path.setdefault(unquote(urlsplit(r["url"]).path).rstrip("/").lower(), r)
        self.urls = [json.loads(l) for l in open(LEGACY / "urls.jsonl", encoding="utf-8") if l.strip()]
        self.mirror_to_url = {r["mirror_path"]: r["url"] for r in self.urls if r.get("mirror_path")}
        self.web_meta = load_json(LEGACY / "api" / "webs.json")
        self.api_cache = {}

    def api(self, web, name):
        key = (web, name)
        if key not in self.api_cache:
            p = LEGACY / "api" / web / f"{name}.items.json"
            self.api_cache[key] = load_json(p) if p.exists() else []
        return self.api_cache[key]

    def page_html(self, rec):
        p = LEGACY / rec["site_path"]
        if not p.exists():
            return None
        return p.read_text(encoding="utf-8", errors="replace")


# ---------------------------------------------------------------------------
# GESTIÓN DE ASSETS
# ---------------------------------------------------------------------------
class Assets:
    def __init__(self):
        self.map = {}
        self.missing = set()
        self.stats = {"images": 0, "docs": 0, "copied_bytes": 0, "missing_refs": 0, "skipped_large_or_video": 0}

    def resolve_local(self, path):
        p = unquote(path or "").replace("\\", "/")
        p = posixpath.normpath("/" + p.lstrip("/"))
        return p

    def register(self, path, max_width=1500, quality=78):
        """path: URL path (still percent-encoded or decoded) starting with '/'.
        Returns new site-root-relative URL ('/media/...') or None if unavailable/should stay external."""
        raw = path
        p = self.resolve_local(path)
        if p in self.map:
            return self.map[p]
        src = LEGACY / "site" / p.lstrip("/")
        if not src.exists():
            self.missing.add(raw)
            self.stats["missing_refs"] += 1
            return ""
        ext = src.suffix.lower()
        if ext in SKIP_EXTS:
            self.stats["skipped_large_or_video"] += 1
            return ""
        if ext in IMAGE_EXTS:
            out_rel = str(Path(p.lstrip("/")).with_suffix(".webp"))
            dest = MEDIA / out_rel
            try:
                self._convert_image(src, dest, max_width=max_width, quality=quality)
            except Exception as e:
                log("  ! image convert failed", p, e)
                self.missing.add(raw)
                return ""
            self.map[p] = "/media/" + quote(out_rel, safe="/@-._~")
            self.stats["images"] += 1
            return self.map[p]
        if ext in DOC_EXTS or ext in KEEP_IMAGE_EXTS:
            if src.stat().st_size > MAX_DOC_BYTES:
                self.stats["skipped_large_or_video"] += 1
                return ""
            dest = MEDIA / p.lstrip("/")
            dest.parent.mkdir(parents=True, exist_ok=True)
            if not dest.exists():
                shutil.copyfile(src, dest)
                self.stats["copied_bytes"] += src.stat().st_size
            self.map[p] = "/media/" + quote(p.lstrip("/"), safe="/@-._~")
            self.stats["docs"] += 1
            return self.map[p]
        return ""

    @staticmethod
    def _convert_image(src, dest, max_width=1500, quality=78):
        dest.parent.mkdir(parents=True, exist_ok=True)
        if dest.exists() and dest.stat().st_mtime >= src.stat().st_mtime:
            return
        with Image.open(src) as im:
            if getattr(im, "is_animated", False) and src.suffix.lower() == ".gif":
                shutil.copyfile(src, str(dest.with_suffix(".gif")))
                return
            im = ImageOps.exif_transpose(im)
            if im.mode in ("P", "PA"):
                im = im.convert("RGBA")
            elif im.mode in ("LA",):
                im = im.convert("RGBA")
            elif im.mode not in ("RGB", "RGBA"):
                im = im.convert("RGB")
            w, h = im.size
            if w > max_width:
                im = im.resize((max_width, max(1, round(h * max_width / w))), Image.LANCZOS)
            # keep alpha only if actually present
            if im.mode == "RGBA":
                alpha = im.getchannel("A")
                if alpha.getextrema()[0] >= 250:
                    im = im.convert("RGB")
            im.save(dest, "WEBP", quality=quality, method=5)


# ---------------------------------------------------------------------------
# LIMPIEZA Y REESCRITURA DE HTML
# ---------------------------------------------------------------------------
class HtmlRewriter:
    def __init__(self, legacy, assets, url_to_route, config):
        self.legacy = legacy
        self.assets = assets
        self.url_to_route = url_to_route  # normalized lower path (no trailing slash) -> new route
        self.config = config

    def rewrite_url(self, raw, base_url, lang, is_asset=False):
        """Returns new URL (site-root-relative or external) or '' to drop the href/src."""
        if raw is None:
            return ""
        v = htmlmod.unescape(str(raw)).strip()
        if not v or v.startswith("#"):
            return v
        low = v.lower()
        if low.startswith(("mailto:", "tel:", "data:", "sms:", "javascript:")):
            return v
        if low.startswith("file:"):
            return ""
        absu = urljoin(base_url, v)
        p = urlsplit(absu)
        host = (p.hostname or "").lower()
        if host not in ("ifca.unican.es", "www.ifca.unican.es"):
            # external URL
            if p.scheme in ("http", "https"):
                return absu
            return v
        path = p.path or "/"
        query = p.query
        lowpath = unquote(path).rstrip("/").lower()
        # dynamic detail pages
        valid_ids = self.config.get("valid_ids") or {}
        if lowpath.endswith("/member") or lowpath.endswith("/miembro"):
            q = dict(x.split("=", 1) for x in query.split("&") if "=" in x)
            if "exp" in q and q["exp"] in valid_ids.get("member", {}).get(lang, set()):
                return self.config["detail_routes"]["member"].format(lang=lang, id=q["exp"])
        if lowpath.endswith("/seminar") or lowpath.endswith("/seminario"):
            q = dict(x.split("=", 1) for x in query.split("&") if "=" in x)
            if "exp" in q and q["exp"] in valid_ids.get("seminar", {}).get(lang, set()):
                return self.config["detail_routes"]["seminar"].format(lang=lang, id=q["exp"])
        if lowpath.endswith("/project") or lowpath.endswith("/proyecto"):
            q = dict(x.split("=", 1) for x in query.split("&") if "=" in x)
            if "exp" in q and q["exp"] in valid_ids.get("project", {}).get(lang, set()):
                return self.config["detail_routes"]["project"].format(lang=lang, id=q["exp"])
        if lowpath.endswith("/publication") or lowpath.endswith("/publicacion"):
            q = dict(x.split("=", 1) for x in query.split("&") if "=" in x)
            if "exp" in q and q["exp"] in valid_ids.get("publication", {}).get(lang, set()):
                return self.config["detail_routes"]["publication"].format(lang=lang, id=q["exp"])
        # Lists/MembersIFCA/DispForm.aspx?ID=
        if "/lists/membersifca/dispform.aspx" in lowpath:
            q = dict(x.split("=", 1) for x in query.split("&") if "=" in x)
            if "ID" in q or "id" in q:
                i = q.get("ID") or q.get("id")
                if i in valid_ids.get("member", {}).get(lang, set()):
                    return self.config["detail_routes"]["member"].format(lang=lang, id=i)
        route = self.url_to_route.get(lowpath)
        if route:
            frag = ("#" + p.fragment) if p.fragment else ""
            return route + frag
        # asset?
        ext = posixpath.splitext(unquote(path))[1].lower()
        if ext in IMAGE_EXTS or ext in KEEP_IMAGE_EXTS or ext in DOC_EXTS or ext in SKIP_EXTS or path.lower().startswith(("/es-es/publishingimages", "/en-us/publishingimages", "/publishingimages", "/es-es/documents", "/en-us/documents", "/documents", "/es-es/siteassets", "/en-us/siteassets", "/siteassets", "/es-es/news/publishingimages", "/en-us/news/publishingimages", "/_layouts/15/images", "/imagene")):
            if ext in SKIP_EXTS:
                return ORIGIN + path + (("?" + query) if query else "")
            media = self.assets.register(path)
            if media:
                return media
            return ORIGIN + path + (("?" + query) if query else "") + (("#" + p.fragment) if p.fragment else "")
        # unknown internal page: keep online URL
        return ORIGIN + path + (("?" + query) if query else "") + (("#" + p.fragment) if p.fragment else "")

    def clean(self, fragment_html, base_url, lang="es"):
        soup = BeautifulSoup(fragment_html or "", "lxml")
        for sel in ["script", "style", "noscript", "link", "meta", "form", "menu", "button", "select", "input", "svg", "video", "audio", "object", "embed"]:
            for t in soup.select(sel):
                t.decompose()
        for t in list(soup.find_all(True)):
            if getattr(t, "decomposed", False) or getattr(t, "attrs", None) is None:
                continue
            tid = (t.get("id") or "").lower()
            cls = " ".join(t.get("class") or []).lower()
            style = str(t.get("style", "")).replace(" ", "").lower()
            dna = str(t.get("data-name", "")).lower()
            if (tid.endswith(("_label", "_noscript", "_skiplink")) or "ms-hide" in cls or "ms-webpart-chrome-title" in cls
                    or "editmodepanelshowinedit" in dna or "display:none" in style or "ms-srch" in cls):
                t.decompose()
        # iframes: only youtube/vimeo
        for ifr in list(soup.find_all("iframe")):
            if getattr(ifr, "decomposed", False):
                continue
            ifr.clear()
            src = ifr.get("src") or ""
            if "youtube" in src or "youtu.be" in src or "vimeo" in src:
                if "youtu.be/" in src:
                    vid = src.rstrip("/").split("/")[-1].split("?")[0]
                    src = "https://www.youtube-nocookie.com/embed/" + vid
                src = src.replace("http://", "https://")
                if "youtube.com/embed" in src and "youtube-nocookie" not in src:
                    src = src.replace("youtube.com", "youtube-nocookie.com")
                ifr.attrs = {"src": src, "title": ifr.get("title") or ("Vídeo" if lang == "es" else "Video"), "loading": "lazy", "allowfullscreen": "", "class": "embed", "referrerpolicy": "strict-origin-when-cross-origin"}
            else:
                ifr.decompose()
        # unwrap spans / fonts
        for t in list(soup.find_all(["span", "font"])):
            if not getattr(t, "decomposed", False):
                t.unwrap()
        # links
        for a in list(soup.find_all("a", href=True)):
            if getattr(a, "decomposed", False):
                continue
            new = self.rewrite_url(a["href"], base_url, lang)
            if not new:
                del a["href"]
            else:
                a["href"] = new
            attrs = {"href": a.get("href")} if a.get("href") else {}
            if a.get("title"):
                attrs["title"] = a["title"]
            a.attrs = attrs
            if a.get("href") and re.search(r"\.(pdf|docx?|xlsx?|pptx?|zip|rar|txt)(\?|$)", a["href"], re.I):
                a["class"] = ["file-link"]
                ext = re.search(r"\.(\w+)(?:\?|$)", a["href"]).group(1).lower()
                a["data-ext"] = ext
            # drop pdf icon images inside links
            for im in list(a.find_all("img")):
                s = (im.get("src") or "").lower()
                if "/images/ic" in s or "icpdf" in s or "icdoc" in s or "icxls" in s or "icppt" in s:
                    im.decompose()
        # images
        for im in list(soup.find_all("img")):
            if getattr(im, "decomposed", False):
                continue
            src = im.get("src") or im.get("data-src") or ""
            new = self.rewrite_url(src, base_url, lang, is_asset=True) if src else ""
            if not new:
                im.decompose()
                continue
            alt = im.get("alt") or ""
            title = im.get("title")
            im.attrs = {"src": new, "alt": alt.strip(), "loading": "lazy", "decoding": "async"}
            if title:
                im["title"] = title
        # other media links: source/picture leftovers, object removed
        for t in list(soup.find_all(["source", "picture"])):
            if not getattr(t, "decomposed", False):
                t.unwrap()
        for t in list(soup.find_all("img")):
            # lazy src without rewrite (picture sources) -> remove
            if not (t.get("src") or "").startswith(("/", "http")):
                t.decompose()
        # demote h1 -> h2
        for h in list(soup.find_all("h1")):
            h.name = "h2"
        # clean attributes for remaining tags
        for t in list(soup.find_all(True)):
            if getattr(t, "decomposed", False) or t.attrs is None:
                continue
            if t.name == "a":
                t.attrs = {k: v for k, v in t.attrs.items() if k in ("href", "title", "class", "data-ext")}
            elif t.name == "img":
                t.attrs = {k: v for k, v in t.attrs.items() if k in ("src", "alt", "title", "loading", "decoding", "width", "height")}
            elif t.name == "iframe":
                pass
            elif t.name in ("td", "th"):
                t.attrs = {k: v for k, v in t.attrs.items() if k in ("colspan", "rowspan")}
            elif t.name == "ol":
                t.attrs = {k: v for k, v in t.attrs.items() if k in ("start",)}
            else:
                t.attrs = {}
        # normalize text nodes
        for s in list(soup.find_all(string=True)):
            if isinstance(s, NavigableString) and s.parent and s.parent.name in ("pre", "code"):
                continue
            new = str(s)
            for _ in range(2):
                new = htmlmod.unescape(new)
            new = new.replace("\xa0", " ").replace("\u200b", "")
            new = re.sub(r"[ \t\r\n]+", " ", new)
            s.replace_with(new)
        # unwrap single-div wrappers around content (bs4 adds html/body)
        body = soup.body or soup
        # remove empty elements
        for t in list(body.find_all(["p", "li", "div", "span", "strong", "em", "b", "i", "h2", "h3", "h4", "h5", "ul", "ol", "table"])):
            if getattr(t, "decomposed", False):
                continue
            if not t.get_text(strip=True) and not t.find(["img", "iframe", "br"]):
                t.decompose()
        # fix orphan text directly under divs? keep
        # wrap tables for horizontal scrolling
        for tb in list(body.find_all("table")):
            if tb.parent and "table-wrap" in (tb.parent.get("class") or []):
                continue
            wrap = soup.new_tag("div", attrs={"class": "table-wrap"})
            tb.wrap(wrap)
        # special: if there is an iframe directly followed by text etc, wrap iframe in div.video
        for ifr in list(body.find_all("iframe")):
            if ifr.parent and ifr.parent.name == "p":
                continue
            wrap = soup.new_tag("div", attrs={"class": "video-embed"})
            ifr.replace_with(wrap)
            wrap.append(ifr)
        # extract inner html
        inner = "".join(str(c) for c in body.contents).strip()
        # remove leading/trailing empty paragraphs
        return inner

    @staticmethod
    def text_from_html(fragment_html):
        if not fragment_html:
            return ""
        soup = BeautifulSoup(fragment_html, "lxml")
        for t in soup.select("script,style"):
            t.decompose()
        # insert space between block elements
        for br in soup.find_all("br"):
            br.replace_with(" ")
        for el in soup.find_all(["p", "div", "li", "h2", "h3", "h4", "h5", "tr", "td", "th", "blockquote"]):
            el.append(" ")
        txt = soup.get_text(" ", strip=True)
        return clean_plain(txt)

    @staticmethod
    def first_image(fragment_html):
        soup = BeautifulSoup(fragment_html or "", "lxml")
        for im in soup.find_all("img"):
            src = im.get("src") or ""
            if src and not re.search(r"icpdf|icdoc|icxls|icppt", src):
                return src
        return ""


# ---------------------------------------------------------------------------
# PREPARACIÓN
# ---------------------------------------------------------------------------
def flatten_nav(nodes, parent=None, section=None, out=None, depth=0):
    if out is None:
        out = []
    for n in nodes:
        nn = dict(n)
        nn["parent_key"] = parent["key"] if parent else None
        nn["section_key"] = section["key"] if section else n["key"]
        nn["depth"] = depth
        out.append(nn)
        if n.get("children"):
            flatten_nav(n["children"], n, nn["section_key"] and (section or n), out, depth + 1)
    return out


def build_route_config(legacy):
    """Build url_to_route lookup, nav nodes flat, custom routes, alt map."""
    nodes = {"es": NAV["es"], "en": NAV["en"]}
    flat = []
    by_key = {"es": {}, "en": {}}
    for lang in ("es", "en"):
        for n in flatten_nav(nodes[lang]):
            flat.append((lang, n))
            by_key[lang][n["key"]] = n
    url_to_route = {}
    for lang, n in flat:
        if n.get("route"):
            route = n["route"] if n["route"].endswith("/") else n["route"] + "/"
            n["route"] = route
            if n.get("legacy"):
                lk = unquote(urlsplit(n["legacy"]).path).rstrip("/").lower()
                url_to_route[lk] = route
    for old, route in ROUTE_OVERRIDES.items():
        url_to_route[old.rstrip("/").lower()] = route
    return nodes, flat, by_key, url_to_route


def compute_page_records(legacy, url_to_route, custom_routes, overview_routes):
    """Map legacy page records to canonical generic pages."""
    def path_low(r):
        return unquote(urlsplit(r["url"]).path).lower()

    def is_library_page(r):
        p = path_low(r)
        return p.endswith(".aspx") and (p.startswith("/es-es/paginas/") or p.startswith("/en-us/paginas/"))

    def is_excluded(r):
        u = r["url"]
        p = path_low(r)
        if "?" in u:
            return True
        if p.startswith("/paginas/"):
            return True
        if p.startswith(("/ecfalc2016", "/magistrales2017")):
            return True
        if p.startswith(("/es-es/news/", "/en-us/news/")):
            return True
        if p in ("/es-es", "/en-us", "/"):
            return True
        if "/member/" in p:
            return True
        return False

    # non-library friendly records are used to match library pages by title
    friendly_all = [r for r in legacy.pages if not is_excluded(r)]
    by_title = {}
    for r in friendly_all:
        if not is_library_page(r):
            by_title.setdefault((r["lang"], norm_key(r["title"])), []).append(r)

    route_for_rec = {}
    # explicit nav/override/friendly lookup first
    for r in legacy.pages:
        p = path_low(r).rstrip("/")
        if p in url_to_route:
            route_for_rec[r["url"]] = url_to_route[p]

    # assign routes to non-library friendly records (not in nav included)
    for r in friendly_all:
        if is_library_page(r) or r["url"] in route_for_rec:
            continue
        p = path_low(r)
        route = route_of(urlsplit(r["url"]).path)
        route_for_rec[r["url"]] = route
        url_to_route.setdefault(p.rstrip("/"), route)

    # library .aspx pages: match a friendly record by title + closest word_count, or give them /paginas/<slug>/
    for r in legacy.pages:
        u = r["url"]
        if u in route_for_rec or not is_library_page(r) or is_excluded(r):
            continue
        p = path_low(r)
        cands = by_title.get((r["lang"], norm_key(r["title"])), [])
        if cands:
            best = min(cands, key=lambda c: abs(c["word_count"] - r["word_count"]))
            route = route_for_rec.get(best["url"]) or route_of(urlsplit(best["url"]).path)
            route_for_rec[u] = route
            url_to_route[p.rstrip("/")] = route
            continue
        if r["word_count"] <= 15 or norm_key(r["title"]) in JUNK_TITLES or any(h in p for h in JUNK_PATH_HINTS):
            continue
        slug = slugify(str(Path(unquote(urlsplit(u).path)).stem))
        prefix = "/es-es/paginas/" if r["lang"] == "es" else "/en-us/pages/"
        route = prefix + slug + "/"
        route_for_rec[u] = route
        url_to_route[p.rstrip("/")] = route

    # canonical generic pages: one per route, prefer friendly (non-library) record
    pages = []
    seen_routes = {}
    skip_routes = set(custom_routes) | set(overview_routes) | {"/es-es/", "/en-us/"}
    recs = [r for r in legacy.pages if r["url"] in route_for_rec]
    recs.sort(key=lambda r: (1 if is_library_page(r) else 0, len(r["url"])))
    for r in recs:
        route = route_for_rec[r["url"]]
        if route in skip_routes or route in seen_routes:
            continue
        seen_routes[route] = r
        pages.append((r, route))
    return pages, route_for_rec


def compute_research_extras(legacy):
    """Extract project IDs listed on each research line page from static fallback HTML."""
    extras = {}
    for r in legacy.pages:
        p = unquote(urlsplit(r["url"]).path).lower()
        if "/investigacion/" not in p and "/research/" not in p:
            continue
        if r["word_count"] < 50:
            continue
        mp = r["site_path"][5:]
        fp = LEGACY / "site" / mp
        if not fp.exists():
            continue
        h = fp.read_text(encoding="utf-8", errors="replace")
        ids = []
        for m in re.findall(r'href="([^"]*project__[^"]+\.html)"', h):
            tgt = posixpath.normpath(posixpath.join(posixpath.dirname(mp), m))
            u = legacy.mirror_to_url.get(tgt)
            if u and "exp=" in u:
                ids.append(int(u.split("exp=")[-1]))
        ids = sorted(set(ids))
        # members from static fallback table (only first 10, used as supplement)
        mids = sorted(set(int(x) for x in re.findall(r'Lists/MembersIFCA/DispForm\.aspx\?ID=(\d+)', h)))
        extras[p.rstrip("/")] = {"projects": ids, "members": mids}
    return extras


def classify_area(line_raw, lang="es"):
    s = norm_key(line_raw)
    if any(k in s for k in ["galaxia", "galaxie", "agn"]):
        return "galaxies"
    if any(k in s for k in ["cosmolog"]):
        return "cosmology"
    if any(k in s for k in ["experimental", "altas energ", "física experimental", "fisica experimental"]):
        return "experimental"
    if any(k in s for k in ["partículas", "particulas", "particle", "hep", "altas energías", "altas energias"]):
        return "particles"
    if any(k in s for k in ["computa", "computing", "e-ciencia", "e-science", "grid", "informática", "information technology"]):
        return "computing"
    if any(k in s for k in ["fotón", "foton", "photonic"]):
        return "photonics"
    if any(k in s for k in ["estadíst", "estadist", "statistical", "caos", "chaos"]):
        return "statphys"
    if any(k in s for k in ["dinámica", "dinamica", "nonlinear", "no lineal", "fluctuac"]):
        return "nonlinear"
    if any(k in s for k in ["meteorolog", "minería", "mineria", "climate", "clima", "data science", "datos"]):
        return "climate"
    return "support"


AREA_LABELS = {
    "galaxies": ("Galaxias y AGNs", "Galaxies and AGNs"),
    "cosmology": ("Cosmología Observacional e Instrumentación", "Observational Cosmology and Instrumentation"),
    "particles": ("Física de Partículas e Instrumentación", "Particle Physics and Instrumentation"),
    "experimental": ("Física Experimental de Altas Energías e Instrumentación", "Experimental HEP and Instrumentation"),
    "computing": ("Computación Avanzada y e-Ciencia", "Advanced Computing and e-Science"),
    "nonlinear": ("Dinámica No Lineal", "Nonlinear Dynamics"),
    "photonics": ("Fotónica", "Photonics"),
    "statphys": ("Física Estadística de No-equilibrio y Caos", "Non-equilibrium Statistical Physics and Chaos"),
    "climate": ("Meteorología y Minería de Datos", "Meteorology and Data Mining"),
    "support": ("Servicios y apoyo a la investigación", "Services and research support"),
}


def member_area_keys(line_raw):
    area = classify_area(line_raw)
    if area == "support":
        return ["support"]
    keys = [area]
    s = norm_key(line_raw)
    if area == "particles" and "experimental" in s:
        keys.append("experimental")
    if area == "statphys":
        keys.append("nonlinear")
    if area == "photonics":
        keys.append("nonlinear")
    if area == "experimental":
        keys.append("particles")
    return keys


def _member_key_name(x):
    raw = " ".join((x.get(k) or "").strip() for k in ("NombreMiembroIFCA", "Apellido1MiembroIFCA", "Apellido2MiembroIFCA"))
    return norm_key(unicodedata.normalize("NFKD", raw).encode("ascii", "ignore").decode("ascii"))


def _member_email(x):
    e = (x.get("E_x002d_mail") or "").strip()
    if e.lower().startswith("mailto:"):
        e = e[7:]
    return e.strip().lower()


def prep_members(legacy, assets, rewriter):
    es_items = legacy.api("es-es", "MembersIFCA")
    en_items = legacy.api("en-us", "MembersIFCA")
    en_by_email = {_member_email(x): x for x in en_items if _member_email(x)}
    en_by_name = {_member_key_name(x): x for x in en_items if _member_key_name(x)}
    used_en = set()
    pairs = []
    for e in es_items:
        if not _member_key_name(e) and not _member_email(e):
            continue
        match = en_by_email.get(_member_email(e)) or en_by_name.get(_member_key_name(e))
        if match is not None and str(match["Id"]) not in used_en:
            used_en.add(str(match["Id"]))
            pairs.append((e, match))
        else:
            pairs.append((e, None))
    for x in en_items:
        if str(x["Id"]) not in used_en and _member_key_name(x):
            pairs.append((None, x))
    out = {"es": [], "en": []}
    missing_photos = 0
    for es_m, en_m in pairs:
        # route ids per language
        es_id = es_m["Id"] if es_m else en_m["Id"]
        en_id = en_m["Id"] if en_m else es_m["Id"]
        route_es = f"/es-es/personal/{es_id}/"
        route_en = f"/en-us/staff/{en_id}/"
        for lang, primary, fallback in [("es", es_m or {}, en_m or {}), ("en", en_m or {}, es_m or {})]:
            m, m2 = primary, fallback
            def pick(field):
                v = m.get(field)
                if v in (None, "None", "", "[]"):
                    v = m2.get(field)
                return v if v not in (None, "None", "", "[]") else None
            first = (pick("NombreMiembroIFCA") or "").strip()
            last1 = (pick("Apellido1MiembroIFCA") or "").strip()
            last2 = (pick("Apellido2MiembroIFCA") or "").strip()
            name = " ".join(x for x in [first, last1, last2] if x).strip()
            if not name:
                name = str(m.get("Title") or m2.get("Title") or f"Member {es_id}")
            line_raw = pick("Linea_x0020_de_x0020_investigaci")
            area = classify_area(line_raw, lang)
            photo_src = pick("ImagenMiembroIFCA")
            photo = ""
            if isinstance(photo_src, str) and photo_src.strip().startswith("/"):
                photo = assets.register(photo_src.strip(), max_width=600, quality=80)
                if not photo:
                    missing_photos += 1
            base = ORIGIN + f"/{lang}-{'es' if lang == 'es' else 'us'}/"
            act = pick("ActividadMiembroIFCA")
            web = pick("SitioswebMiembroIFCA")
            pubs = pick("PublicacionesMiembroIFCA")
            cv = pick("CVMiembroIFCA")
            cv_html = ""
            if isinstance(cv, str) and cv.strip() and "href" in cv.lower():
                cv_html = rewriter.clean(cv, base, lang)
            email = (pick("E_x002d_mail") or "").strip()
            if email.lower().startswith("mailto:"):
                email = email[7:].strip()
            rec = {
                "id": int(m.get("Id") or (es_id if lang == "es" else en_id)),
                "name": name,
                "first": first,
                "last": " ".join(x for x in [last1, last2] if x),
                "position": pick("PuestoTrabajoMiembroIFCA"),
                "type": pick("TipoPersonaMiembroIFCA"),
                "subtype": pick("SubtipoMiembroIFCA"),
                "body": pick("Cuerpo"),
                "group": pick("GrupoMiembroIFCA"),
                "organization": pick("OrganizacionMiembroIFCA"),
                "office": pick("DespachoMiembroIFCA"),
                "phone": pick("TelefonoMiembroIFCA"),
                "email": email,
                "line_raw": line_raw,
                "area": area,
                "area_keys": member_area_keys(line_raw),
                "area_label": AREA_LABELS[area][0 if lang == "es" else 1],
                "photo": photo,
                "has_cv": bool(pick("CVMiembroIFCA")),
                "cv_html": cv_html,
                "websites_html": rewriter.clean(web, base, lang) if isinstance(web, str) and web.strip() else "",
                "activity_html": rewriter.clean(act, base, lang) if isinstance(act, str) and act.strip() else "",
                "publications_html": rewriter.clean(pubs, base, lang) if isinstance(pubs, str) and pubs.strip() else "",
                "route": route_es if lang == "es" else route_en,
                "alt_route": route_en if lang == "es" else route_es,
                "person_key": f"p{es_id}",
            }
            rec["initials"] = "".join([w[0] for w in name.split()[:2]]).upper() if name else "IF"
            out[lang].append(rec)
    for lang in ("es", "en"):
        out[lang].sort(key=lambda x: unicodedata.normalize("NFKD", x["name"]).encode("ascii", "ignore").decode().lower())
    log("  members:", len(out["es"]), "missing photos", missing_photos)
    return out


def prep_news(legacy, assets, rewriter, route_for_rec, url_to_route):
    out = {}
    for lang, web, prefix in [("es", "es-es", "/es-es/news/"), ("en", "en-us", "/en-us/news/")]:
        items_raw = legacy.api(web + "__news", "Paginas")
        out_items = []
        seen_slugs = {}
        for it in items_raw:
            title = (it.get("Title") or "").strip()
            if not title:
                continue
            fref = it.get("FileRef") or ""
            old_url = ORIGIN + fref if fref else ""
            legacy_url_path = unquote(urlsplit(old_url).path).rstrip("/").lower()
            # skip default / non-article pages
            leaf = str(it.get("FileLeafRef") or "")
            if leaf.lower() in ("default.aspx", "feed.aspx") or title.lower() in ("feed", "rss"):
                continue
            # slug
            slug = slugify(title, maxlen=84)
            if slug in seen_slugs:
                slug = f"{slug}-{it.get('Id')}"
            seen_slugs[slug] = True
            route = prefix + slug + "/"
            dt = parse_date(it.get("ArticleStartDate")) or parse_date(it.get("Created")) or datetime(2015, 1, 1)
            # body html from legacy page if available, else API content
            rec = legacy.pages_by_url.get(old_url) or legacy.pages_by_path.get(legacy_url_path)
            html_src = None
            base_url = old_url
            if rec and (LEGACY / rec["site_path"]).exists():
                soup = BeautifulSoup(legacy.page_html(rec) or "", "lxml")
                det = soup.select_one("#detalleSeccion") or soup.select_one("#contenidoSeccion")
                if det:
                    html_src = str(det)
                base_url = rec["url"]
            if not html_src:
                html_src = it.get("PublishingPageContent") or ""
                base_url = ORIGIN + f"/{web}/news/"
            body = rewriter.clean(html_src, base_url, lang)
            # sometimes detalleSeccion still has label text; remove leftovers
            body = re.sub(r"Contenido de la página", "", body)
            text = rewriter.text_from_html(body)
            if len(text) < 30 and it.get("PublishingPageContent"):
                body = rewriter.clean(it.get("PublishingPageContent") or "", ORIGIN + f"/{web}/news/", lang)
                text = rewriter.text_from_html(body)
            img = rewriter.first_image(body)
            seo = clean_plain(it.get("SeoMetaDescription") or "")
            if seo in ("&nbsp;", "nbsp;", "&amp;nbsp;"):
                seo = ""
            text = clean_plain(text)
            excerpt = seo if len(seo) > 30 else text[:220].rsplit(" ", 1)[0] + ("…" if len(text) > 220 else "")
            # metadata fields (tags)
            tags = []
            for f in ("MetadataResearchLinesIFCA", "MetadataLineasInvestigacionIFCA", "CentrosNoticiasIFCA"):
                v = it.get(f)
                if isinstance(v, list):
                    for x in v:
                        if isinstance(x, dict):
                            t = x.get("Label") or x.get("TermLabel") or x.get("Title")
                            if t:
                                tags.append(str(t))
            # legacy url map
            if old_url:
                url_to_route[legacy_url_path] = route
            out_items.append({
                "id": int(it.get("Id")),
                "slug": slug,
                "route": route,
                "title": title,
                "date": dt.strftime("%Y-%m-%d"),
                "date_label": fmt_date(dt, lang),
                "date_short": fmt_date(dt, lang, short=True),
                "year": dt.year,
                "month": dt.month,
                "day": dt.day,
                "excerpt": excerpt,
                "body_html": body,
                "text": text,
                "image": img,
                "legacy_url": old_url,
                "alt_route": f"/{'en-us/news/' if lang == 'es' else 'es-es/news/'}",
                "article_date_label": ("" if lang == "es" else ""),
            })
        out_items.sort(key=lambda x: (x["date"], x["id"]), reverse=True)
        out[lang] = out_items
        log(f"  news {lang}: {len(out_items)}")
    return out


def prep_seminars(legacy, assets, rewriter, url_to_route):
    en_items = legacy.api("en-us", "Seminars")
    es_items = {str(x["Id"]): x for x in legacy.api("es-es", "Seminars")}
    en_by_id = {str(x["Id"]): x for x in en_items}
    all_ids = sorted(set(en_by_id) | set(es_items), key=lambda x: int(x))
    out = {"es": [], "en": []}
    for lang in ("es", "en"):
        lang_prefix = "/es-es/seminarios/" if lang == "es" else "/en-us/seminars/"
        items = []
        for sid in all_ids:
            if lang == "en":
                src = en_by_id.get(sid) or es_items.get(sid) or {}
                fallback = es_items.get(sid) or {}
            else:
                src = es_items.get(sid) or en_by_id.get(sid) or {}
                fallback = en_by_id.get(sid) or {}
            title = (src.get("Title") or fallback.get("Title") or "").strip()
            if not title:
                continue
            desc = src.get("DescripcionProyectoIFCA")
            if not desc or len(str(desc)) < 30:
                desc = fallback.get("DescripcionProyectoIFCA")
            start = parse_dt(src.get("StartDate") or fallback.get("StartDate"))
            end = parse_dt(src.get("OData__EndDate") or fallback.get("OData__EndDate"))
            body = rewriter.clean(str(desc or ""), ORIGIN + f"/{lang}-{('es' if lang == 'es' else 'us')}/", lang)
            body = re.sub(r"Contenido de la página", "", body)
            text = rewriter.text_from_html(body)
            route = f"{lang_prefix}{sid}/"
            stype = src.get("TipoSesion") or fallback.get("TipoSesion") or ""
            if stype == "Seminars and Workshops":
                stype = "Seminario" if lang == "es" else "Seminar"
            items.append({
                "id": int(sid),
                "route": route,
                "title": title,
                "type": stype,
                "start": start.strftime("%Y-%m-%dT%H:%M:%S") if start else "",
                "end": end.strftime("%Y-%m-%dT%H:%M:%S") if end else "",
                "date_label": fmt_date(start, lang) if start else "",
                "date_iso": start.strftime("%Y-%m-%d") if start else "",
                "day": start.day if start else None,
                "month_short": (MONTHS_ES if lang == "es" else MONTHS_EN)[start.month - 1][:3] if start else "",
                "year": start.year if start else None,
                "time_label": start.strftime("%H:%M") if start else "",
                "end_date_label": fmt_date(end, lang) if end else "",
                "end_time_label": end.strftime("%H:%M") if end else "",
                "body_html": body,
                "text": text,
                "legacy_url": ORIGIN + f"/{lang}-{'es' if lang == 'es' else 'us'}/seminar?exp={sid}",
                "alt_route": (f"/en-us/seminars/{sid}/" if lang == "es" else f"/es-es/seminarios/{sid}/"),
            })
            url_to_route[(f"/{lang}-{'es' if lang == 'es' else 'us'}/seminar").lower()] = route
        # sort: dated newest first, undated last
        items.sort(key=lambda x: (x["start"] or "0000", x["id"]), reverse=True)
        out[lang] = items
        log(f"  seminars {lang}: {len(items)}")
    return out


def prep_projects(legacy, rewriter, url_to_route):
    es = {str(x["Id"]): x for x in legacy.api("es-es", "Projects")}
    en = {str(x["Id"]): x for x in legacy.api("en-us", "Projects")}
    all_ids = sorted(set(es) | set(en), key=lambda x: int(x))
    out = {"es": [], "en": []}
    for lang, primary, fallback in [("es", es, en), ("en", en, es)]:
        items = []
        prefix = "/es-es/proyectos/" if lang == "es" else "/en-us/projects/"
        for pid in all_ids:
            a = primary.get(pid) or fallback.get(pid) or {}
            b = fallback.get(pid) or {}
            title = (a.get("Title") or b.get("Title") or "").strip()
            if not title:
                continue
            desc = a.get("DescripcionProyectoIFCA") or b.get("DescripcionProyectoIFCA") or ""
            body = rewriter.clean(str(desc), ORIGIN + f"/{lang}-{'es' if lang == 'es' else 'us'}/", lang)
            body = re.sub(r"Contenido de la página", "", body)
            text = rewriter.text_from_html(body)
            dt = parse_date(a.get("StartDate") or b.get("StartDate"))
            items.append({
                "id": int(pid),
                "route": prefix + f"{pid}/",
                "title": title,
                "start_date": dt.strftime("%Y-%m-%d") if dt else "",
                "year": dt.year if dt else None,
                "date_label": fmt_date(dt, lang) if dt else "",
                "body_html": body,
                "text": text,
                "alt_route": (f"/en-us/projects/{pid}/" if lang == "es" else f"/es-es/proyectos/{pid}/"),
            })
            if "exp" in (f"/{lang}-{'es' if lang == 'es' else 'us'}/project"):
                pass
        items.sort(key=lambda x: (x["start_date"] or "", x["id"]), reverse=True)
        out[lang] = items
        log(f"  projects {lang}: {len(items)}")
    return out


def prep_publications(legacy):
    items = legacy.api("es-es", "Publications")
    out = []
    for it in items:
        doi = it.get("DOI")
        doi_url = ""
        if isinstance(doi, dict):
            doi_url = doi.get("Url") or doi.get("Description") or ""
        elif isinstance(doi, str) and doi.startswith("http"):
            doi_url = doi
        rec = {
            "id": int(it["Id"]),
            "title": (it.get("Title") or "").strip(),
            "source": (it.get("SourcePublicacion") or "").strip(),
            "authors": (it.get("AuthorsPublicacion") or "").strip(),
            "year": str(it.get("YearPublicacion") or "").strip(),
            "doi": doi_url.strip(),
            "route": f"/es-es/publicaciones/{it['Id']}/",
        }
        out.append(rec)
    out.sort(key=lambda x: (x["year"] or "", x["id"]), reverse=True)
    return out


def prep_jobs(legacy, rewriter):
    items = legacy.api("en-us", "JobVacancies")
    out = []
    for it in items:
        title = (it.get("Title") or "").strip()
        if not title:
            continue
        content = it.get("PublishingPageContent") or ""
        lang = "es" if re.search(r"[ñáéíóú¿¡]", title + " " + content[:500], re.I) else "en"
        body = rewriter.clean(str(content), ORIGIN + "/en-us/", "es")
        body = re.sub(r"Contenido de la página", "", body)
        text = rewriter.text_from_html(body)
        start = parse_dt(it.get("StartDate"))
        end = parse_dt(it.get("OData__EndDate"))
        out.append({
            "id": int(it["Id"]),
            "title": title,
            "start": start.strftime("%Y-%m-%d") if start else "",
            "end": end.strftime("%Y-%m-%d") if end else "",
            "start_label": fmt_date(start, "es") if start else "",
            "end_label": fmt_date(end, "es") if end else "",
            "closed": bool(end and end < datetime(2026, 12, 29)),
            "body_html": body,
            "text": text,
        })
    out.sort(key=lambda x: (x["start"] or "", x["id"]), reverse=True)
    log(f"  jobs: {len(out)}")
    return out


def prep_videos(legacy):
    out = {}
    for lang, web in [("es", "es-es"), ("en", "en-us")]:
        items = legacy.api(web, "VideosPortada")
        res = []
        seen = set()
        for it in items:
            url = (it.get("URLVideo") or "").strip()
            title = (it.get("Title") or "").strip()
            if not url or not title:
                continue
            m = re.search(r"(?:embed/|v=|youtu\.be/)([A-Za-z0-9_-]{6,})", url)
            vid = m.group(1) if m else ""
            dt = parse_date(it.get("ArticleStartDate")) or parse_date(it.get("Created"))
            key = vid or url
            if key in seen:
                continue
            seen.add(key)
            res.append({
                "id": int(it.get("Id") or 0),
                "title": title,
                "url": url.replace("http://", "https://"),
                "embed": f"https://www.youtube-nocookie.com/embed/{vid}" if vid else url,
                "video_id": vid,
                "date": dt.strftime("%Y-%m-%d") if dt else "",
                "date_label": fmt_date(dt, lang) if dt else "",
                "year": dt.year if dt else None,
            })
        res.sort(key=lambda x: (x["date"], x["id"]), reverse=True)
        out[lang] = res
        log(f"  videos {lang}: {len(res)}")
    return out


def strip_webpart_sections(body_html):
    """Remove legacy SharePoint webpart fallback blocks (group members table, group projects lists)
    from research-line pages; the new site renders that data from the structured API dumps."""
    if not body_html:
        return body_html
    soup = BeautifulSoup(body_html, "lxml")
    heads = list(soup.find_all(["h2", "h3"]))
    for h in heads:
        if getattr(h, "decomposed", False):
            continue
        txt = norm_key(h.get_text(" ", strip=True)).rstrip(":").strip()
        if re.match(r"^(?:(?:grupo|group)\s+)?(?:projects?|proyectos del grupo|miembros del grupo|group projects?|group project grants?|group members|members|this is a test)$", txt):
            remove = [h]
            sib = h.find_next_sibling()
            while sib is not None and sib.name not in ("h2",):
                remove.append(sib)
                sib = sib.find_next_sibling()
            for x in remove:
                try:
                    x.decompose()
                except Exception:
                    pass
    body = soup.body or soup
    return "".join(str(c) for c in body.contents).strip()


def prep_archive(legacy, rewriter, url_to_route):
    """Historical subsites ECFALC2016 & magistrales2017."""
    items = []
    for prefix in ("/ECFALC2016/Paginas/", "/magistrales2017/Paginas/"):
        for r in legacy.pages:
            p = unquote(urlsplit(r["url"]).path)
            if not p.lower().startswith(prefix.lower()):
                continue
            leaf = Path(p).stem
            slug = slugify(leaf)
            base_route = route_of(prefix.rsplit("/Paginas/", 1)[0] + "/")
            # route: /ecfalc2016/<slug>/ subject to config
            key = "ecfalc2016" if "ECFALC" in prefix else "magistrales2017"
            route = f"/archivo/{key}/{slug}/"
            fp = LEGACY / r["site_path"]
            body = ""
            if fp.exists():
                soup = BeautifulSoup(fp.read_text(encoding="utf-8", errors="replace"), "lxml")
                det = soup.select_one("#detalleSeccion") or soup.select_one("#contenidoSeccion")
                if det:
                    body = rewriter.clean(str(det), r["url"], "es")
            body = re.sub(r"Contenido de la página", "", body)
            text = rewriter.text_from_html(body)
            items.append({
                "key": key,
                "lang": "es",
                "slug": slug,
                "route": route,
                "title": r["title"] or leaf,
                "body_html": body,
                "text": text,
                "legacy_url": r["url"],
                "is_default": leaf.lower() == "default",
            })
            url_to_route[p.rstrip("/").lower()] = route
            url_to_route[("/" + prefix.strip("/") + "/" + leaf).lower()] = route
    items.sort(key=lambda x: (x["key"], not x["is_default"], x["title"]))
    log("  archive pages:", len(items))
    return items


HOME_SOURCES = {
    "hero-euclid": ("es-es/news/PublishingImages/Paginas/Un-equipo-cientifico-con-participacion-IFCA-obtiene-primeras-imagenes-telescopio-Euclid/Euclid_s_view_of_the_Horsehead_Nebula copia.jpg", 1800, 80),
    "research-galaxies": ("PublishingImages/Divulgacion/Euclid_s_view_of_spiral_galaxy_IC_342.jpg", 1400, 80),
    "research-cosmology": ("PublishingImages/Divulgacion/2000px Pie de foto 1. Abell 2390, captado por el telescopio espacial Euclid.jpg", 1400, 80),
    "research-particles": ("PublishingImages/Divulgacion/El experimento CMS en el Gran Colisionador de Hadrones.png", 1400, 80),
    "research-computing": ("PublishingImages/Divulgacion/piedra_ifca_16.jpg", 1400, 80),
    "research-nonlinear": ("es-es/news/PublishingImages/Paginas/Introduccion-a-la-Dinamica-no-Lineal/attractor.png", 1400, 80),
    "research-climate": ("PublishingImages/Divulgacion/CLIMA ASAMBLEA 2024-2.jpeg", 1400, 80),
}


def prep_home_images(assets):
    home = MEDIA / "home"
    home.mkdir(parents=True, exist_ok=True)
    for name, (rel, width, q) in HOME_SOURCES.items():
        src = LEGACY / "site" / rel
        if not src.exists():
            log("  ! home image missing", rel)
            continue
        dest = home / f"{name}.webp"
        try:
            assets._convert_image(src, dest, max_width=width, quality=q)
        except Exception as e:
            log("  ! home image failed", rel, e)
    # brand logos
    brand = MEDIA / "brand"
    brand.mkdir(parents=True, exist_ok=True)
    for f in ["logoIFCA.jpg", "logoIFCAblanco.png", "LogoMariaMaeztu.png", "logoMariaMaeztuBlanco.png", "logoUC.png", "logo_csic.png"]:
        src = LEGACY / "site" / "_catalogs" / "masterpage" / "ifca" / "images" / f
        if src.exists():
            shutil.copyfile(src, brand / f)


# ---------------------------------------------------------------------------
def main():
    legacy = Legacy()
    assets = Assets()
    # clean generated output
    CONTENT.mkdir(parents=True, exist_ok=True)
    if MEDIA.exists():
        # keep converted files for incremental runs; ensure dirs exist
        pass
    MEDIA.mkdir(parents=True, exist_ok=True)

    nodes, flat, by_key, url_to_route = build_route_config(legacy)
    custom_routes = set(CUSTOM_ROUTE_KEYS.keys()) | {"/es-es/", "/en-us/"}
    overview_routes = {n["route"] for n in by_key["es"].values() if n.get("overview") and n.get("route")} | {n["route"] for n in by_key["en"].values() if n.get("overview") and n.get("route")}
    pages_raw, route_for_rec = compute_page_records(legacy, url_to_route, custom_routes, overview_routes)

    # per-lang detail route templates
    detail_cfg = {
        "member": {"es": "/es-es/personal/{id}/", "en": "/en-us/staff/{id}/"},
        "seminar": {"es": "/es-es/seminarios/{id}/", "en": "/en-us/seminars/{id}/"},
        "project": {"es": "/es-es/proyectos/{id}/", "en": "/en-us/projects/{id}/"},
        "publication": {"es": "/es-es/publicaciones/{id}/", "en": "/es-us/publications/{id}/"},
    }

    class _RouteFmt:
        def __init__(self, vals, lang):
            self.vals = vals
            self.lang = lang
        def format(self, lang=None, id=None):
            l = lang if lang in ("es", "en") else self.lang
            return self.vals[l].format(id=id)

    valid_member_ids = {
        "es": {str(x["Id"]) for x in legacy.api("es-es", "MembersIFCA")},
        "en": {str(x["Id"]) for x in legacy.api("en-us", "MembersIFCA")},
    }
    valid_seminar_ids = {
        "es": {str(x["Id"]) for x in legacy.api("en-us", "Seminars")} | {str(x["Id"]) for x in legacy.api("es-es", "Seminars")},
    }
    valid_seminar_ids["en"] = set(valid_seminar_ids["es"])
    valid_project_ids = {
        "es": {str(x["Id"]) for x in legacy.api("es-es", "Projects")} | {str(x["Id"]) for x in legacy.api("en-us", "Projects")},
    }
    valid_project_ids["en"] = set(valid_project_ids["es"])
    valid_pub_ids = {
        "es": {str(x["Id"]) for x in legacy.api("es-es", "Publications")},
        "en": set(),
    }
    config_for_rewriter = {
        "_lang": "es",
        "valid_ids": {
            "member": valid_member_ids,
            "seminar": valid_seminar_ids,
            "project": valid_project_ids,
            "publication": valid_pub_ids,
        },
        "detail_routes": {
            "member": _RouteFmt(detail_cfg["member"], "es"),
            "seminar": _RouteFmt(detail_cfg["seminar"], "es"),
            "project": _RouteFmt(detail_cfg["project"], "es"),
            "publication": _RouteFmt(detail_cfg["publication"], "es"),
            "lang_prefix": None,
            "lang_detail": None,
        },
    }

    # map legacy static mirror paths of dynamic detail pages (e.g. /es-es/project__abc.html)
    # so that links inside legacy content are rewritten to the new pretty routes
    for row in legacy.urls:
        u = row.get("url") or ""
        mp = row.get("mirror_path") or ""
        if not mp or "exp=" not in u:
            continue
        pth = urlsplit(u).path.lower()
        try:
            q = dict(x.split("=", 1) for x in urlsplit(u).query.split("&") if "=" in x)
            eid = q.get("exp")
        except Exception:
            eid = None
        if not eid:
            continue
        low = unquote(pth)
        l = "es" if low.startswith("/es-es") else "en"
        dest = row.get("url") or ORIGIN
        if low.endswith("/member") and eid in valid_member_ids.get(l, set()):
            dest = detail_cfg["member"][l].format(id=eid)
        elif low.endswith("/seminar") and eid in valid_seminar_ids.get(l, set()):
            dest = detail_cfg["seminar"][l].format(id=eid)
        elif low.endswith("/project") and eid in valid_project_ids.get(l, set()):
            dest = detail_cfg["project"][l].format(id=eid)
        elif low.endswith("/publication") and l == "es" and eid in valid_pub_ids.get("es", set()):
            dest = detail_cfg["publication"]["es"].format(id=eid)
        url_to_route["/" + mp.lower()] = dest

    rewriter = HtmlRewriter(legacy, assets, url_to_route, config_for_rewriter)
    log("Preparing news ...")
    news = prep_news(legacy, assets, rewriter, route_for_rec, url_to_route)
    log("Preparing seminars ...")
    seminars = prep_seminars(legacy, assets, rewriter, url_to_route)
    log("Preparing projects ...")
    projects = prep_projects(legacy, rewriter, url_to_route)
    log("Preparing members ...")
    members = prep_members(legacy, assets, rewriter)
    log("Preparing publications ...")
    publications = prep_publications(legacy)
    log("Preparing jobs ...")
    jobs = prep_jobs(legacy, rewriter)
    log("Preparing videos ...")
    videos = prep_videos(legacy)
    log("Preparing archive ...")
    archive = prep_archive(legacy, rewriter, url_to_route)
    log("Preparing home/brand images ...")
    prep_home_images(assets)

    # html rewriter lookups for detail pages: patch rewrite_url source: detail routes resolved by _RouteFmt
    log("Preparing generic pages ...")
    research_extras = compute_research_extras(legacy)
    pages = []
    seen_routes = set()
    # navigation-derived section info
    node_by_route = {}
    for lang, n in flat:
        if n.get("route"):
            node_by_route.setdefault(n["route"], n)
    for lang in ("es", "en"):
        for n in by_key[lang].values():
            if n.get("route"):
                node_by_route.setdefault(n["route"], n)
    for r, route in pages_raw:
        if route in seen_routes:
            continue
        # skip archive legacy records handled separately
        p_low = unquote(urlsplit(r["url"]).path).lower()
        if p_low.startswith(("/ecfalc2016", "/magistrales2017")):
            continue
        seen_routes.add(route)
        lang = r["lang"]
        fp = LEGACY / r["site_path"]
        body = ""
        if fp.exists():
            soup = BeautifulSoup(fp.read_text(encoding="utf-8", errors="replace"), "lxml")
            det = soup.select_one("#detalleSeccion") or soup.select_one("#contenidoSeccion")
            if det:
                body = rewriter.clean(str(det), r["url"], lang)
        body = re.sub(r"Contenido de la página", "", body)
        if route.startswith(("/es-es/investigacion/", "/en-us/research/")):
            body = strip_webpart_sections(body)
        text = rewriter.text_from_html(body)
        if not body.strip():
            body = ""
        image = rewriter.first_image(body)
        node = node_by_route.get(route)
        pages.append({
            "lang": lang,
            "route": route,
            "legacy_url": r["url"],
            "title": (r["title"] or "").replace("\u200b", "").strip(),
            "h1": (r["h1"] or "").strip(),
            "body_html": body,
            "text": text,
            "word_count": len(text.split()),
            "image": image,
            "nav_key": node["key"] if node else None,
            "section_key": node.get("section_key") if node else None,
            "parent_key": node.get("parent_key") if node else None,
        })
    log("  generic pages:", len(pages))

    # overview pages: for every nav node with overview=True (not custom kind)
    overviews = []
    for lang in ("es", "en"):
        for n in by_key[lang].values():
            if not n.get("overview"):
                continue
            route = n.get("route")
            if route in CUSTOM_ROUTE_KEYS:
                continue
            overviews.append({
                "lang": lang, "route": route, "key": n["key"], "title": n["label"], "section_key": n["key"], "overview": True, "children": [c["key"] for c in n.get("children", [])],
            })

    # detail routes list for build
    detail_pages = []
    log("Writing content JSON ...")
    CONTENT.mkdir(parents=True, exist_ok=True)
    def dump(name, obj):
        with open(CONTENT / name, "w", encoding="utf-8") as f:
            json.dump(obj, f, ensure_ascii=False)

    # nav tree without children duplication issues
    def clean_nav(nodes_list):
        out = []
        for n in nodes_list:
            d = {"key": n["key"], "label": n["label"], "route": n.get("route")}
            if n.get("kind"):
                d["kind"] = n["kind"]
            if n.get("children"):
                d["children"] = clean_nav(n["children"])
            out.append(d)
        return out

    # research lines enriched
    research_lines = []
    for lang in ("es", "en"):
        for n in by_key[lang].values():
            if not n.get("area"):
                continue
            pge = next((p for p in pages if p["route"] == n["route"]), None)
            area = n["area"]
            exp = research_extras.get(unquote(urlsplit(n.get("legacy", "")).path).lower().rstrip("/"), {})
            mem = [m for m in members[lang] if area in m["area_keys"]]
            # fallback: if no members matched by area_keys but static fallback had IDs
            if len(mem) < 3 and exp.get("members"):
                fb = set(m["id"] for m in members[lang] if m["id"] in exp["members"])
                if len(fb) > len(mem):
                    mem = [m for m in members[lang] if m["id"] in fb]
            projs = [p for p in projects[lang] if p["id"] in set(exp.get("projects", []))]
            research_lines.append({
                "lang": lang,
                "key": n["key"],
                "title": n["label"],
                "route": n["route"],
                "area": area,
                "parent_key": n.get("parent_key"),
                "summary": (pge["text"][:260].rsplit(" ", 1)[0] + "…") if pge and len(pge["text"]) > 260 else (pge["text"] if pge else ""),
                "image": (pge or {}).get("image") or "",
                "member_ids": [m["id"] for m in mem],
                "project_ids": [p["id"] for p in projs],
                "members_count": len(mem),
                "word_count": (pge or {}).get("word_count", 0),
            })

    # explicit image for research cards fallback map (if page content has none)
    HOME_IMAGES = {
        "galaxies": "/media/home/research-galaxies.webp",
        "cosmology": "/media/home/research-cosmology.webp",
        "particles": "/media/home/research-particles.webp",
        "experimental": "/media/home/research-particles.webp",
        "computing": "/media/home/research-computing.webp",
        "nonlinear": "/media/home/research-nonlinear.webp",
        "photonics": "/media/home/research-nonlinear.webp",
        "statphys": "/media/home/research-nonlinear.webp",
        "climate": "/media/home/research-climate.webp",
    }
    for rl in research_lines:
        # curated cards for the main areas; sub-lines inherit their parent image
        area = rl["area"]
        if area in ("photonics", "statphys"):
            rl["image"] = HOME_IMAGES.get("nonlinear", "")
        elif area == "experimental":
            rl["image"] = HOME_IMAGES.get("particles", "")
        else:
            rl["image"] = HOME_IMAGES.get(area, rl["image"] or "")
        if not rl["image"]:
            rl["image"] = HOME_IMAGES.get(area, "")

    # alt routes for generic pages: match by nav key when available; else try slug-ish match in other lang
    alt_by_route = {}
    for lang in ("es", "en"):
        for n in by_key[lang].values():
            if not n.get("route"):
                continue
            other = "en" if lang == "es" else "es"
            on = by_key[other].get(n["key"])
            alt_by_route[n["route"]] = on["route"] if on and on.get("route") else ("/" + ("en-us/" if lang == "es" else "es-es/"))

    # dump all content
    dump("nav.json", {"es": clean_nav(NAV["es"]), "en": clean_nav(NAV["en"]), "alt": alt_by_route})
    dump("pages.json", {"pages": pages, "overviews": overviews, "research_lines": research_lines})
    dump("news.json", news)
    dump("members.json", members)
    dump("seminars.json", seminars)
    dump("projects.json", projects)
    dump("publications.json", publications)
    dump("jobs.json", jobs)
    dump("videos.json", videos)
    dump("archive.json", archive)

    # site-level config/constants
    site = {
        "generated_at": datetime.now().strftime("%Y-%m-%d"),
        "source_date": TODAY,
        "origin": ORIGIN,
        "name": {"es": "Instituto de Física de Cantabria", "en": "Institute of Physics of Cantabria"},
        "short_name": {"es": "IFCA", "en": "IFCA"},
        "tagline": {
            "es": "Centro mixto CSIC · Universidad de Cantabria",
            "en": "A joint centre of CSIC and the University of Cantabria",
        },
        "address": {
            "es": ["Edificio Juan Jordá", "Avenida de los Castros, s/n", "39005 Santander, Cantabria, España"],
            "en": ["Edificio Juan Jordá", "Avenida de los Castros, s/n", "39005 Santander, Cantabria, Spain"],
        },
        "social": [
            {"name": "X / Twitter", "url": "https://twitter.com/ifca_CSIC_UC", "icon": "x"},
            {"name": "Facebook", "url": "https://www.facebook.com/IFCA.CSICUC/", "icon": "fb"},
            {"name": "YouTube", "url": "https://www.youtube.com/channel/UCBtVE16yq5D45URtVNm1T3A", "icon": "yt"},
            {"name": "Instagram", "url": "https://www.instagram.com/ifca_csic_uc/", "icon": "ig"},
            {"name": "LinkedIn", "url": "https://www.linkedin.com/company/instituto-de-f-sica-de-cantabria-ifca-/", "icon": "in"},
        ],
        "institution_links": [
            {"name": "CSIC", "url": "https://www.csic.es/"},
            {"name": "Universidad de Cantabria", "url": "https://web.unican.es/"},
        ],
        "hero_image": "/media/home/hero-euclid.webp",
        "stats": [
            {"value": "6", "label": {"es": "líneas de investigación", "en": "research lines"}},
            {"value": "115", "label": {"es": "personal", "en": "staff"}},
            {"value": "235", "label": {"es": "publicaciones", "en": "publications"}},
            {"value": "26", "label": {"es": "proyectos en curso", "en": "ongoing projects"}},
            {"value": "5M€ / 2.3M€", "label": {"es": "financiación total / proyectos", "en": "total / project funding"}},
        ],
        "media_stats": assets.stats,
        "missing_asset_examples": sorted(assets.missing)[:15],
    }
    dump("site.json", site)
    log("Assets:", json.dumps(assets.stats, ensure_ascii=False))
    log("Done content JSON")


if __name__ == "__main__":
    main()
