#!/usr/bin/env node
/**
 * Generador estático de la nueva web del IFCA (sin dependencias npm).
 *
 *   node scripts/build.mjs
 *
 * Variables de entorno:
 *   BASE_PATH   ruta base pública (por defecto "/"; en GitHub Pages: "/<repo>/")
 *   SITE_URL    origen público para canonical/sitemap (por defecto https://ifca.unican.es)
 *
 * Lee content/*.json + public/** y escribe dist/**.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONTENT = path.join(ROOT, 'content');
const PUBLIC = path.join(ROOT, 'public');
const SRC = path.join(ROOT, 'src');
const DIST = path.join(ROOT, 'dist');

const SITE_URL = (process.env.SITE_URL || 'https://ifca.unican.es').replace(/\/+$/, '');
let BASE = process.env.BASE_PATH || '/';
if (!BASE.startsWith('/')) BASE = '/' + BASE;
if (!BASE.endsWith('/')) BASE += '/';

const BUILD_DATE = new Date().toISOString().slice(0, 10);

// ---------------------------------------------------------------------------
// utilidades
// ---------------------------------------------------------------------------
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const site = readJson(path.join(CONTENT, 'site.json'));
const navData = readJson(path.join(CONTENT, 'nav.json'));
const pagesData = readJson(path.join(CONTENT, 'pages.json'));
const newsData = readJson(path.join(CONTENT, 'news.json'));
const membersData = readJson(path.join(CONTENT, 'members.json'));
const seminarsData = readJson(path.join(CONTENT, 'seminars.json'));
const projectsData = readJson(path.join(CONTENT, 'projects.json'));
const publications = readJson(path.join(CONTENT, 'publications.json'));
const jobs = readJson(path.join(CONTENT, 'jobs.json'));
const videosData = readJson(path.join(CONTENT, 'videos.json'));
const archiveData = readJson(path.join(CONTENT, 'archive.json'));

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function u(p) {
  if (!p) return BASE;
  if (/^(https?:|mailto:|tel:|#|data:)/i.test(p)) return p;
  if (p.startsWith('/')) return BASE + p.slice(1);
  return p;
}
function absUrl(route) {
  return SITE_URL + '/' + (BASE + String(route).replace(/^\/+/, '')).replace(/^\/+/, '');
}
function prefixHtml(html) {
  if (!html) return '';
  return html.replace(/\b(href|src|srcset|poster)="\/(?!\/)/g, `$1="${BASE}`);
}
function stripTags(html) {
  return String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}
function truncate(s, n = 160) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  if (s.length <= n) return s;
  return s.slice(0, n).replace(/\s+\S*$/, '') + '…';
}
function firstSentence(s, n = 170) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  const stop = s.search(/[.!?](\s|$)/);
  let out = stop > 30 && stop < n * 1.6 ? s.slice(0, stop + 1) : s;
  if (out.length > n) out = out.slice(0, n).replace(/\s+\S*$/, '') + '…';
  return out;
}

function slugify(s) {
  return String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

// ---------------------------------------------------------------------------
// textos de interfaz
// ---------------------------------------------------------------------------
const I18N = {
  es: {
    home: 'Inicio',
    skip: 'Saltar al contenido principal',
    menu: 'Menú',
    close: 'Cerrar',
    search: 'Buscar',
    searchTitle: 'Buscar en la web',
    searchPlaceholder: 'Busca noticias, personal, investigación…',
    searchHint: 'Escribe al menos dos caracteres para buscar.',
    results: (n) => `${n} resultado${n === 1 ? '' : 's'}`,
    noResults: 'No se han encontrado resultados.',
    readMore: 'Leer más',
    seeAll: 'Ver todo',
    allNews: 'Todas las noticias',
    allEvents: 'Ver toda la agenda',
    upcoming: 'Próximos eventos',
    recentEvents: 'Últimos eventos',
    agenda: 'Agenda',
    back: 'Volver',
    backToNews: 'Volver a noticias',
    backToAgenda: 'Volver a la agenda',
    prev: 'Anterior',
    next: 'Siguiente',
    page: 'Página',
    of: 'de',
    research: 'Líneas de investigación',
    allResearch: 'Toda la investigación',
    groupMembers: 'Personal del grupo',
    groupProjects: 'Proyectos del grupo',
    viewAllStaff: 'Ver todo el personal',
    relatedNews: 'Más noticias',
    contact: 'Contacto',
    email: 'Correo electrónico',
    phone: 'Teléfono',
    office: 'Despacho',
    organization: 'Organización',
    position: 'Puesto',
    area: 'Línea de investigación',
    activity: 'Sobre',
    cv: 'Currículum',
    websites: 'Sitios web',
    publications: 'Publicaciones',
    staffTitle: 'Personal',
    staffLead: (n) => `${n} personas: personal investigador, técnico y de apoyo a la investigación y gestión.`,
    filterArea: 'Filtrar por línea',
    allAreas: 'Todo el personal',
    filterPlaceholder: 'Buscar por nombre, puesto o línea de investigación…',
    noMembers: 'No hay personal que coincida con el filtro.',
    eventsTitle: 'Agenda',
    eventsLead: 'Seminarios, conferencias, talleres y actividades de divulgación científica del IFCA.',
    newsTitle: 'Noticias',
    newsLead: 'Actualidad científica y actividad institucional del Instituto de Física de Cantabria.',
    projectsTitle: 'Proyectos',
    projectsLead: 'Proyectos de investigación nacionales e internacionales en los que participa el IFCA.',
    publicationsTitle: 'Publicaciones',
    publicationsLead: 'Selección de publicaciones científicas del instituto.',
    journal: 'Revista',
    authors: 'Autores',
    year: 'Año',
    doi: 'DOI',
    jobsTitle: 'Empleo y becas',
    jobsEsTitle: 'Empleo y becas',
    jobsLead: 'Ofertas de empleo, becas y contratos disponibles en el IFCA.',
    jobsEnTitle: 'Job Vacancies',
    jobsEnLead: 'Job offers, grants and contracts at IFCA.',
    jobsClosed: 'Cerrada',
    jobsOpen: 'Abierta',
    startDate: 'Inicio',
    endDate: 'Fin',
    videosTitle: 'Vídeos',
    videosLead: 'Vídeos divulgativos y grabaciones de actividades del IFCA.',
    watchYoutube: 'Ver en YouTube',
    archiveNotice: 'Archivo histórico. Este contenido pertenece a una edición antigua del congreso y se conserva a título documental.',
    archiveTitle: 'Archivo histórico',
    archiveLead: 'Antiguos sitios web de congresos y actividades del IFCA que se conservan como archivo documental.',
    noContent: 'Contenido no disponible en la web original.',
    footerNote: 'Centro mixto perteneciente al Consejo Superior de Investigaciones Científicas (CSIC) y la Universidad de Cantabria (UC).',
    contactCta: '¿Quieres colaborar con el IFCA?',
    contactCtaText: 'Consulta nuestras capacidades de transferencia, ofertas de empleo o ponte en contacto con el instituto.',
    contactCtaBtn: 'Contacto',
    transferBtn: 'Transferencia de tecnología',
    jobsBtn: 'Empleo y becas',
    quickTitle: 'Explora el IFCA',
    videosSection: 'El IFCA en vídeo',
    youtubeChannel: 'Canal de YouTube del IFCA',
    statsTitle: 'El IFCA en cifras',
    historical: 'Archivo',
    language: 'English',
    langLabel: 'Idioma',
    homeTitle: 'Instituto de Física de Cantabria',
    heroLead: 'Centro mixto del CSIC y la Universidad de Cantabria dedicado a la investigación en ciencias básicas: desde las partículas elementales hasta las estructuras más grandes del Universo.',
    heroCta1: 'Explora la investigación',
    heroCta2: 'Conoce el IFCA',
    heroImageAlt: 'Imagen del telescopio espacial Euclid de la nebulosa Cabeza de Caballo',
    heroCredit: 'Imagen: Euclid / ESA',
    latestNews: 'Actualidad',
    newsSub: 'Lo último del IFCA',
    agendaSub: 'Seminarios y actividades',
    researchSub: 'Investigación de frontera en seis líneas',
    exploreSub: 'Investigación, transferencia, divulgación y formación',
    membersCount: (n) => `${n} personas`,
    projectsCount: (n) => `${n} proyectos`,
    breadcrumbHome: 'Inicio',
    sidebarSection: 'En esta sección',
    moreInSection: 'Más en esta sección',
  },
  en: {
    home: 'Home',
    skip: 'Skip to main content',
    menu: 'Menu',
    close: 'Close',
    search: 'Search',
    searchTitle: 'Search the website',
    searchPlaceholder: 'Search news, people, research…',
    searchHint: 'Type at least two characters to search.',
    results: (n) => `${n} result${n === 1 ? '' : 's'}`,
    noResults: 'No results found.',
    readMore: 'Read more',
    seeAll: 'See all',
    allNews: 'All news',
    allEvents: 'Full events calendar',
    upcoming: 'Upcoming events',
    recentEvents: 'Latest events',
    agenda: 'Events',
    back: 'Back',
    backToNews: 'Back to news',
    backToAgenda: 'Back to events',
    prev: 'Previous',
    next: 'Next',
    page: 'Page',
    of: 'of',
    research: 'Research lines',
    allResearch: 'All research',
    groupMembers: 'Group members',
    groupProjects: 'Group projects',
    viewAllStaff: 'View all staff',
    relatedNews: 'More news',
    contact: 'Contact',
    email: 'Email',
    phone: 'Phone',
    office: 'Office',
    organization: 'Organisation',
    position: 'Position',
    area: 'Research line',
    activity: 'About',
    cv: 'CV',
    websites: 'Websites',
    publications: 'Publications',
    staffTitle: 'Staff',
    staffLead: (n) => `${n} people: researchers, technical and support staff and administration.`,
    filterArea: 'Filter by research line',
    allAreas: 'All staff',
    filterPlaceholder: 'Search by name, position or research line…',
    noMembers: 'No staff match the current filter.',
    eventsTitle: 'Events',
    eventsLead: 'Seminars, conferences, workshops and public engagement activities at IFCA.',
    newsTitle: 'News',
    newsLead: 'Research news and institutional activity from the Institute of Physics of Cantabria.',
    projectsTitle: 'Projects',
    projectsLead: 'National and international research projects involving IFCA.',
    publicationsTitle: 'Publications',
    publicationsLead: 'Selection of scientific publications from the institute.',
    journal: 'Journal',
    authors: 'Authors',
    year: 'Year',
    doi: 'DOI',
    jobsTitle: 'Job Vacancies',
    jobsEsTitle: 'Empleo y becas',
    jobsLead: 'Job offers, grants and contracts at IFCA.',
    jobsEnTitle: 'Job Vacancies',
    jobsEnLead: 'Job offers, grants and contracts at IFCA.',
    jobsClosed: 'Closed',
    jobsOpen: 'Open',
    startDate: 'Start',
    endDate: 'End',
    videosTitle: 'Videos',
    videosLead: 'Outreach videos and recordings of IFCA activities.',
    watchYoutube: 'Watch on YouTube',
    archiveNotice: 'Historical archive. This content belongs to an old edition of the congress and is kept for documentary purposes.',
    archiveTitle: 'Historical archive',
    archiveLead: 'Old websites of IFCA congresses and activities kept as a documentary archive.',
    noContent: 'Content not available on the original website.',
    footerNote: 'A joint centre of the Spanish National Research Council (CSIC) and the University of Cantabria (UC).',
    contactCta: 'Would you like to collaborate with IFCA?',
    contactCtaText: 'Explore our technology transfer capabilities, job openings or get in touch with the institute.',
    contactCtaBtn: 'Contact',
    transferBtn: 'Technology transfer',
    jobsBtn: 'Job vacancies',
    quickTitle: 'Explore IFCA',
    videosSection: 'IFCA on video',
    youtubeChannel: 'IFCA YouTube channel',
    statsTitle: 'IFCA in figures',
    historical: 'Archive',
    language: 'Español',
    langLabel: 'Language',
    homeTitle: 'Institute of Physics of Cantabria',
    heroLead: 'A joint centre of CSIC and the University of Cantabria devoted to fundamental research: from elementary particles to the largest structures in the Universe.',
    heroCta1: 'Explore our research',
    heroCta2: 'About IFCA',
    heroImageAlt: 'Euclid space telescope image of the Horsehead Nebula',
    heroCredit: 'Image: Euclid / ESA',
    latestNews: 'News',
    newsSub: 'Latest from IFCA',
    agendaSub: 'Seminars and activities',
    researchSub: 'Frontier research across six lines',
    exploreSub: 'Research, transfer, outreach and training',
    membersCount: (n) => `${n} people`,
    projectsCount: (n) => `${n} projects`,
    breadcrumbHome: 'Home',
    sidebarSection: 'In this section',
    moreInSection: 'More in this section',
  },
};
const T = (lang) => I18N[lang];

// ---------------------------------------------------------------------------
// índices
// ---------------------------------------------------------------------------
const homeRoute = { es: '/es-es/', en: '/en-us/' };
const pages = pagesData.pages;
const overviews = pagesData.overviews;
const researchLines = pagesData.research_lines;

const pageByRoute = new Map(pages.map((p) => [p.route, p]));
const overviewByRoute = new Map(overviews.map((o) => [o.route, o]));
const researchLineByRoute = new Map(researchLines.map((r) => [r.lang + ':' + r.route, r]));
const researchByArea = new Map();
for (const r of researchLines) {
  const k = r.lang + ':' + r.area;
  if (!researchByArea.has(k) || r.parent_key === null || !researchLines.find((x) => x.lang === r.lang && x.route === researchByArea.get(k)?.route)?.parent_key) {
    // prefer parent line for main areas
  }
  if (!researchByArea.has(k)) researchByArea.set(k, r);
  else {
    const cur = researchByArea.get(k);
    if (cur.parent_key && !r.parent_key) researchByArea.set(k, r);
  }
}

// flatten nav
function flattenNav(nodes, lang, parent = null, section = null, out = []) {
  for (const n of nodes) {
    const node = { ...n, lang, parent_key: parent ? parent.key : null, section_key: section ? section.key : n.key };
    out.push(node);
    if (n.children) flattenNav(n.children, lang, node, section || node, out);
  }
  return out;
}
const navFlat = { es: flattenNav(navData.es, 'es'), en: flattenNav(navData.en, 'en') };
const navByKey = { es: new Map(navFlat.es.map((n) => [n.key, n])), en: new Map(navFlat.en.map((n) => [n.key, n])) };
const topByRoute = new Map();
for (const lang of ['es', 'en']) {
  for (const n of navFlat[lang]) {
    if (!n.parent_key && n.route) topByRoute.set(lang + ':' + n.route, n);
  }
}

const newsByLang = newsData;
const newsByRoute = new Map();
for (const lang of ['es', 'en']) for (const n of newsData[lang]) newsByRoute.set(n.route, n);
const membersByLang = membersData;
const memberByRoute = new Map();
for (const lang of ['es', 'en']) for (const m of membersData[lang]) memberByRoute.set(m.route, m);
const seminarsByLang = seminarsData;
const seminarByRoute = new Map();
for (const lang of ['es', 'en']) for (const s of seminarsData[lang]) seminarByRoute.set(s.route, s);
const projectsByLang = projectsData;
const projectByRoute = new Map();
for (const lang of ['es', 'en']) for (const p of projectsData[lang]) projectByRoute.set(p.route, p);
const publicationByRoute = new Map();
for (const p of publications) {
  publicationByRoute.set(`/es-es/publicaciones/${p.id}/`, p);
  publicationByRoute.set(`/en-us/publications/${p.id}/`, p);
}
const memberById = { es: new Map(membersData.es.map((m) => [m.id, m])), en: new Map(membersData.en.map((m) => [m.id, m])) };
const projectById = { es: new Map(projectsData.es.map((p) => [p.id, p])), en: new Map(projectsData.en.map((p) => [p.id, p])) };

// research lines (main areas only, per lang)
const MAIN_AREAS = ['galaxies', 'cosmology', 'particles', 'computing', 'nonlinear', 'climate'];
function mainResearchLines(lang) {
  return MAIN_AREAS.map((a) => researchLines.find((r) => r.lang === lang && r.area === a)).filter(Boolean);
}

// search index
const searchIndex = [];
const sitemapRoutes = new Set();
function addSearch(lang, kind, title, route, text, section = '') {
  if (!title || !route) return;
  searchIndex.push({ lang, kind, title, route, section, excerpt: truncate(text, 220), text: String(text || '').slice(0, 1400) });
}

// ---------------------------------------------------------------------------
// escritura de archivos
// ---------------------------------------------------------------------------
function writeFile(rel, content) {
  const dest = path.join(DIST, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, content);
}
function writeRoute(route, html, { sitemap = true } = {}) {
  const clean = route.replace(/^\/+|\/+$/g, '');
  writeFile(clean ? path.join(clean, 'index.html') : 'index.html', html);
  if (sitemap) sitemapRoutes.add(route);
}
function copyDir(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}
function copyFileToDist(relSrc, relDest) {
  const s = path.join(SRC, relSrc);
  const d = path.join(DIST, relDest);
  fs.mkdirSync(path.dirname(d), { recursive: true });
  fs.copyFileSync(s, d);
}

// ---------------------------------------------------------------------------
// iconos
// ---------------------------------------------------------------------------
const ICON = {
  search: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  chevron: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
  menu: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  close: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  pin: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s7-5.5 7-11a7 7 0 1 0-14 0c0 5.5 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/></svg>',
  mail: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
  phone: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5c0 8 7 15 15 15l2-4-4-2-2 2c-2.5-1-4.5-3-5.5-5.5l2-2-2-4L4 5Z"/></svg>',
  doc: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></svg>',
  external: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4 10 14M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  quote: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M7 7h5v5H9.5c0 2 1 3 2.5 3.5v2C8.5 17 6 14.5 6 11V7h1Zm9 0h5v5h-2.5c0 2 1 3 2.5 3.5v2c-3 0-5.5-2.5-5.5-6V7h.5Z"/></svg>',
};
const SOCIAL_ICONS = {
  x: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M17.5 3h3l-6.6 7.5L21.8 21h-6l-4.3-5.7L6.5 21h-3l7-8L2.2 3h6.2l3.9 5.2L17.5 3Zm-1 16h1.7L7.6 4.9H5.8L16.5 19Z"/></svg>',
  fb: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M13.5 21v-7h2.4l.4-3h-2.8V9.1c0-.9.3-1.5 1.6-1.5h1.4V4.9c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8V11H8v3h2.6v7h2.9Z"/></svg>',
  yt: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2 26 26 0 0 0 2 12a26 26 0 0 0 .4 4.8 2.5 2.5 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8A26 26 0 0 0 22 12a26 26 0 0 0-.4-4.8ZM10 15.2V8.8L15.5 12 10 15.2Z"/></svg>',
  ig: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none"/></svg>',
  in: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M6.5 8.8H3.6V21h2.9V8.8ZM5 7.4a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4ZM21 21h-2.9v-6.2c0-1.5-.5-2.5-1.8-2.5-1 0-1.6.7-1.9 1.4-.1.2-.1.6-.1.9V21h-2.9s.1-11.1 0-12.2h2.9v1.7c.4-.6 1.1-1.5 2.7-1.5 2 0 3.5 1.3 3.5 4.1V21Z"/></svg>',
};

// ---------------------------------------------------------------------------
// cabecera / pie / layout
// ---------------------------------------------------------------------------
function renderNavDesktop(lang, activeSection) {
  const t = T(lang);
  const items = navData[lang].map((n) => {
    const children = n.children || [];
    const has = children.length > 0;
    const wide = children.length > 7 ? ' dropdown--wide' : '';
    const active = activeSection && activeSection === n.key ? ' is-active' : '';
    const renderChild = (c) => {
      const sub = c.children && c.children.length
        ? `<ul class="sub">${c.children.map((cc) => `<li><a href="${u(cc.route)}">${esc(cc.label)}</a></li>`).join('')}</ul>`
        : '';
      return `<li><a href="${u(c.route)}">${esc(c.label)}</a>${sub}</li>`;
    };
    return `<li class="nav-group${active}${has ? ' has-children' : ''}">
      <a class="nav-link" href="${u(n.route)}">${esc(n.label)}</a>
      ${has ? `<button class="nav-caret" type="button" aria-label="${esc(t.menu)}: ${esc(n.label)}" aria-expanded="false">${ICON.chevron}</button>
      <div class="dropdown${wide}"><ul class="dropdown-list">${children.map(renderChild).join('')}</ul></div>` : ''}
    </li>`;
  }).join('');
  return `<nav class="nav-main" aria-label="${esc(t.menu)}"><ul>${items}</ul></nav>`;
}

function renderMobileNav(lang, activeSection) {
  const t = T(lang);
  const groups = navData[lang].map((n) => {
    const children = n.children || [];
    if (!children.length) return `<li><a class="m-link" href="${u(n.route)}">${esc(n.label)}</a></li>`;
    const renderChildren = (list) => list.map((c) => {
      if (c.children && c.children.length) {
        return `<li class="m-subgroup"><a href="${u(c.route)}">${esc(c.label)}</a><ul>${c.children.map(cc => `<li><a href="${u(cc.route)}">${esc(cc.label)}</a></li>`).join('')}</ul></li>`;
      }
      return `<li><a href="${u(c.route)}">${esc(c.label)}</a></li>`;
    }).join('');
    return `<li class="m-group"><details><summary><span>${esc(n.label)}</span>${ICON.chevron}</summary><ul class="m-children"><li><a class="m-overview" href="${u(n.route)}">${esc(n.label)} · ${lang === 'es' ? 'ver sección' : 'section overview'}</a></li>${renderChildren(children)}</ul></details></li>`;
  }).join('');
  return `<div class="mobile-nav" id="mobile-nav" hidden>
    <div class="mobile-nav__inner">
      <form class="mobile-search" action="${u(lang === 'es' ? '/es-es/buscar/' : '/en-us/search/')}" method="get" role="search">
        <label class="sr-only" for="m-search">${esc(t.search)}</label>
        <input id="m-search" name="q" type="search" placeholder="${esc(t.searchPlaceholder)}" autocomplete="off">
        <button type="submit" aria-label="${esc(t.search)}">${ICON.search}</button>
      </form>
      <ul class="m-list">${groups}</ul>
      <div class="mobile-nav__foot">
        <a href="${u(lang === 'es' ? '/es-es/acerca-del-ifca/como-llegar/' : '/en-us/about-ifca/how-to-arrive/')}">${esc(t.contact)}</a>
        <a href="${u(lang === 'es' ? '/es-es/formacion/empleo-y-becas/' : '/en-us/training-and-employment/job-openings/')}">${esc(lang === 'es' ? 'Empleo y becas' : 'Job Vacancies')}</a>
      </div>
    </div>
  </div>`;
}

function renderHeader(lang, activeSection, altRoute, route) {
  const t = T(lang);
  const searchRoute = lang === 'es' ? '/es-es/buscar/' : '/en-us/search/';
  const jobsRoute = lang === 'es' ? '/es-es/formacion/empleo-y-becas/' : '/en-us/training-and-employment/job-openings/';
  const contactRoute = lang === 'es' ? '/es-es/acerca-del-ifca/como-llegar/' : '/en-us/about-ifca/how-to-arrive/';
  const otherLabel = lang === 'es' ? 'EN' : 'ES';
  const otherTitle = lang === 'es' ? 'English version' : 'Versión en español';
  return `<a class="skip-link" href="#main">${esc(t.skip)}</a>
  <div class="topbar">
    <div class="container topbar__inner">
      <span class="topbar__brand">IFCA · CSIC / Universidad de Cantabria</span>
      <div class="topbar__links">
        <a href="${u(contactRoute)}">${esc(t.contact)}</a>
        <a href="${u(jobsRoute)}">${esc(lang === 'es' ? 'Empleo y becas' : 'Job Vacancies')}</a>
        <a class="lang-switch" href="${u(altRoute)}" lang="${lang === 'es' ? 'en' : 'es'}" title="${esc(otherTitle)}" hreflang="${lang === 'es' ? 'en' : 'es'}">${otherLabel}</a>
      </div>
    </div>
  </div>
  <header class="site-header" id="site-header">
    <div class="container header__inner">
      <a class="brand" href="${u(homeRoute[lang])}" aria-label="${esc(lang === 'es' ? 'IFCA — Inicio' : 'IFCA — Home')}">
        <img class="brand__logo" src="${u('/media/brand/logoIFCA.jpg')}" alt="IFCA — Instituto de Física de Cantabria" width="284" height="98">
      </a>
      ${renderNavDesktop(lang, activeSection)}
      <div class="header__actions">
        <a class="icon-btn" href="${u(searchRoute)}" aria-label="${esc(t.search)}" title="${esc(t.search)}">${ICON.search}</a>
        <button class="icon-btn menu-btn" type="button" aria-controls="mobile-nav" aria-expanded="false" aria-label="${esc(t.menu)}">${ICON.menu}</button>
      </div>
    </div>
    ${renderMobileNav(lang, activeSection)}
  </header>`;
}

function renderFooter(lang) {
  const t = T(lang);
  const byKey = (k) => navData[lang].find((n) => n.key === k);
  const col = (key, limit = 8) => {
    const n = byKey(key);
    if (!n) return '';
    const items = (n.children || []).slice(0, limit).map((c) => `<li><a href="${u(c.route)}">${esc(c.label)}</a></li>`).join('');
    return `<div class="footer-col"><h2>${esc(n.label)}</h2><ul>${items}</ul></div>`;
  };
  const about = byKey('about');
  const extraCol = `<div class="footer-col"><h2>${esc(lang === 'es' ? 'Explora' : 'Explore')}</h2><ul>
    <li><a href="${u(lang === 'es' ? '/es-es/investigacion/' : '/en-us/research/')}">${esc(lang === 'es' ? 'Investigación' : 'Research')}</a></li>
    <li><a href="${u(lang === 'es' ? '/es-es/proyectos/' : '/en-us/projects/')}">${esc(lang === 'es' ? 'Proyectos' : 'Projects')}</a></li>
    <li><a href="${u(lang === 'es' ? '/es-es/publicaciones/' : '/en-us/publications/')}">${esc(lang === 'es' ? 'Publicaciones' : 'Publications')}</a></li>
    <li><a href="${u(lang === 'es' ? '/es-es/news/' : '/en-us/news/')}">${esc(t.newsTitle)}</a></li>
    <li><a href="${u(lang === 'es' ? '/es-es/seminarios-y-congresos/' : '/en-us/seminars-and-workshops/')}">${esc(t.agenda)}</a></li>
    <li><a href="${u('/archivo/')}">${esc(t.historical)}</a></li>
  </ul></div>`;
  const social = site.social.map((s) => `<a class="social-link" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(s.name)}" title="${esc(s.name)}">${SOCIAL_ICONS[s.icon] || ''}</a>`).join('');
  const address = (site.address[lang] || site.address.es).map((l) => `<span>${esc(l)}</span>`).join('');
  const year = 2026;
  return `<footer class="site-footer">
    <div class="container footer__top">
      <div class="footer__brand">
        <img src="${u('/media/brand/logoIFCAblanco.png')}" alt="IFCA" width="160" height="56" loading="lazy">
        <p class="footer__note">${esc(t.footerNote)}</p>
        <address class="footer__address">${ICON.pin}<div>${address}</div></address>
        <div class="footer__social">${social}</div>
      </div>
      ${col('about', 6)}
      ${col('research', 7)}
      ${extraCol}
    </div>
    <div class="container footer__logos" aria-label="${esc(lang === 'es' ? 'Instituciones' : 'Institutions')}">
      <a href="https://www.csic.es/" target="_blank" rel="noopener noreferrer"><img src="${u('/media/brand/logo_csic.png')}" alt="CSIC — Consejo Superior de Investigaciones Científicas" height="40" loading="lazy"></a>
      <a href="https://web.unican.es/" target="_blank" rel="noopener noreferrer"><img src="${u('/media/brand/logoUC.png')}" alt="Universidad de Cantabria" height="40" loading="lazy"></a>
      <a href="${u(lang === 'es' ? '/es-es/mdm/' : '/en-us/mdm/')}"><img src="${u('/media/brand/logoMariaMaeztuBlanco.png')}" alt="Excelencia María de Maeztu" height="40" loading="lazy"></a>
    </div>
    <div class="footer__bottom">
      <div class="container footer__bottom-inner">
        <span>© ${year} IFCA — Instituto de Física de Cantabria · CSIC / Universidad de Cantabria</span>
        <span class="footer__meta">${esc(lang === 'es' ? 'Nueva web · contenido procedente de la web pública del IFCA' : 'New website · content sourced from the public IFCA website')}</span>
      </div>
    </div>
  </footer>`;
}

function renderLayout({
  lang, route, title, description = '', body = '', activeSection = null, altRoute = null,
  sectionKey = null, ogImage = null, bodyClass = '', extraHead = '', noindex = false, is404 = false,
}) {
  const t = T(lang);
  const fullTitle = title ? `${title} · ${lang === 'es' ? 'IFCA' : 'IFCA'}` : t.homeTitle;
  const desc = truncate(description || t.heroLead, 200);
  const canonical = absUrl(route);
  const og = ogImage ? absUrl(ogImage) : absUrl(site.hero_image);
  if (!altRoute) altRoute = homeRoute[lang === 'es' ? 'en' : 'es'];
  return `<!DOCTYPE html>
<html lang="${lang === 'es' ? 'es' : 'en'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(canonical)}">
${noindex ? '<meta name="robots" content="noindex">' : ''}
<link rel="alternate" hreflang="${lang === 'es' ? 'en' : 'es'}" href="${esc(absUrl(altRoute))}">
<link rel="icon" href="${u('/favicon.svg')}" type="image/svg+xml">
<meta property="og:type" content="website">
<meta property="og:site_name" content="IFCA — Instituto de Física de Cantabria">
<meta property="og:title" content="${esc(fullTitle)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(og)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="preload" href="${u('/fonts/inter-latin.woff2')}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${u('/assets/main.css')}">
${extraHead}
</head>
<body class="${esc(bodyClass)}" data-base="${esc(BASE)}" data-lang="${lang}" data-route="${esc(route)}">
${renderHeader(lang, activeSection, altRoute, route)}
<main id="main" tabindex="-1">
${body}
</main>
${renderFooter(lang)}
<script src="${u('/assets/main.js')}" defer></script>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// componentes de contenido
// ---------------------------------------------------------------------------
function crumbsHtml(lang, items) {
  if (!items || !items.length) return '';
  const all = [{ label: T(lang).home, route: homeRoute[lang] }, ...items];
  return `<nav class="breadcrumbs" aria-label="Breadcrumb"><ol>${all.map((c, i) => {
    const last = i === all.length - 1;
    if (last || !c.route) return `<li><span aria-current="page">${esc(c.label)}</span></li>`;
    return `<li><a href="${u(c.route)}">${esc(c.label)}</a></li>`;
  }).join('')}</ol></nav>`;
}

function pageHero({ lang, title, eyebrow = '', lead = '', crumbs = null, variant = '' }) {
  return `<section class="page-hero ${variant}">
    <div class="container">
      ${crumbs ? crumbsHtml(lang, crumbs) : ''}
      ${eyebrow ? `<p class="eyebrow">${esc(eyebrow)}</p>` : ''}
      <h1>${esc(title)}</h1>
      ${lead ? `<p class="page-hero__lead">${esc(lead)}</p>` : ''}
    </div>
  </section>`;
}

function sectionSidebar(lang, sectionKey, currentRoute, titleOverride = null) {
  const top = navByKey[lang].get(sectionKey);
  if (!top || !top.children || !top.children.length) return '';
  const t = T(lang);
  const renderItems = (list, level = 0) => `<ul class="side-list${level ? ' side-list--sub' : ''}">${list.map((c) => {
    const active = c.route === currentRoute ? ' is-active' : '';
    const childActive = c.children && c.children.some((cc) => cc.route === currentRoute);
    return `<li class="${active}${childActive ? ' has-active-child' : ''}"><a href="${u(c.route)}"${active ? ' aria-current="page"' : ''}>${esc(c.label)}</a>${c.children && c.children.length ? renderItems(c.children, level + 1) : ''}</li>`;
  }).join('')}</ul>`;
  return `<aside class="section-side" aria-label="${esc(t.sidebarSection)}">
    <div class="side-card">
      <p class="side-card__title">${esc(titleOverride || top.label)}</p>
      ${renderItems(top.children)}
    </div>
  </aside>`;
}

function proseBlock(html, lang) {
  if (!html || !html.trim()) {
    return `<div class="prose"><p class="empty-note">${esc(T(lang).noContent)}</p></div>`;
  }
  return `<div class="prose">${prefixHtml(html)}</div>`;
}

function newsCard(item, lang, { large = false } = {}) {
  const t = T(lang);
  const img = item.image ? `<div class="card__media"><img src="${u(item.image)}" alt="" loading="lazy" decoding="async"></div>` : `<div class="card__media card__media--fallback"><span>IFCA · ${esc(item.date_label)}</span></div>`;
  return `<article class="card news-card${large ? ' news-card--large' : ''}">
    <a class="card__link" href="${u(item.route)}" aria-label="${esc(item.title)}">
      ${img}
      <div class="card__body">
        <p class="card__meta"><time datetime="${esc(item.date)}">${esc(item.date_label)}</time></p>
        <h3 class="card__title">${esc(item.title)}</h3>
        ${large ? `<p class="card__excerpt">${esc(truncate(item.excerpt, 220))}</p>` : ''}
        <span class="card__more">${esc(t.readMore)} ${ICON.arrow}</span>
      </div>
    </a>
  </article>`;
}

function eventRow(item, lang, { showDate = true } = {}) {
  const t = T(lang);
  const badge = item.day
    ? `<div class="date-badge" aria-hidden="true"><span class="date-badge__day">${item.day}</span><span class="date-badge__month">${esc(item.month_short)}</span></div>`
    : `<div class="date-badge date-badge--tbd" aria-hidden="true"><span class="date-badge__month">${esc(t.agenda)}</span></div>`;
  const meta = [item.date_label, item.time_label, item.type].filter(Boolean).join(' · ');
  return `<article class="event-row">
    ${showDate ? badge : ''}
    <div class="event-row__body">
      <p class="event-row__meta">${esc(meta)}</p>
      <h3><a href="${u(item.route)}">${esc(item.title)}</a></h3>
    </div>
    <a class="event-row__go" href="${u(item.route)}" aria-label="${esc(item.title)}">${ICON.arrow}</a>
  </article>`;
}

function memberCard(m, lang) {
  const photo = m.photo
    ? `<img src="${u(m.photo)}" alt="Retrato de ${esc(m.name)}" loading="lazy" decoding="async">`
    : `<span class="avatar-initials" aria-hidden="true">${esc(m.initials)}</span>`;
  return `<article class="member-card">
    <a class="member-card__link" href="${u(m.route)}">
      <div class="member-card__photo">${photo}</div>
      <div class="member-card__body">
        <h3>${esc(m.name)}</h3>
        <p class="member-card__position">${esc(m.position || '')}</p>
        <p class="member-card__area">${esc(m.area_label || '')}</p>
      </div>
    </a>
  </article>`;
}

function projectCard(p, lang) {
  return `<article class="card project-card">
    <a class="card__link" href="${u(p.route)}">
      <div class="card__body">
        ${p.year ? `<p class="card__meta">${esc(String(p.year))}</p>` : ''}
        <h3 class="card__title">${esc(p.title)}</h3>
        <span class="card__more">${esc(T(lang).readMore)} ${ICON.arrow}</span>
      </div>
    </a>
  </article>`;
}

function pagination({ lang, current, total, baseRoute, pattern = 'pagina' }) {
  const t = T(lang);
  if (total <= 1) return '';
  const pageUrl = (n) => n <= 1 ? baseRoute : `${baseRoute}${pattern}/${n}/`;
  const nums = new Set([1, total, current - 1, current, current + 1]);
  const list = [...nums].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);
  let html = '';
  let prev = null;
  for (const n of list) {
    if (prev !== null && n - prev > 1) html += `<li class="page-gap" aria-hidden="true">…</li>`;
    html += n === current
      ? `<li><span aria-current="page">${n}</span></li>`
      : `<li><a href="${u(pageUrl(n))}" aria-label="${esc(t.page)} ${n}">${n}</a></li>`;
    prev = n;
  }
  return `<nav class="pagination" aria-label="${esc(t.page)}">
    ${current > 1 ? `<a class="pagination__prev" href="${u(pageUrl(current - 1))}" rel="prev">${ICON.arrow} ${esc(t.prev)}</a>` : '<span class="pagination__prev is-disabled"></span>'}
    <ul>${html}</ul>
    ${current < total ? `<a class="pagination__next" href="${u(pageUrl(current + 1))}" rel="next">${esc(t.next)} ${ICON.arrow}</a>` : '<span class="pagination__next is-disabled"></span>'}
  </nav>`;
}

function altFor(lang, route, navKey) {
  if (route === homeRoute[lang]) return homeRoute[lang === 'es' ? 'en' : 'es'];
  if (navData.alt && navData.alt[route]) return navData.alt[route];
  if (navKey) {
    const other = lang === 'es' ? 'en' : 'es';
    const n = navByKey[other].get(navKey);
    if (n && n.route) return n.route;
  }
  const other = lang === 'es' ? 'en' : 'es';
  const top = topByRoute.get(lang + ':' + (navFlat[lang].find((x) => x.route === route)?.section_key || ''));
  return homeRoute[other];
}

function describeNode(lang, node) {
  if (!node) return '';
  const p = pageByRoute.get(node.route);
  if (p && p.text) return firstSentence(p.text, 150);
  const custom = {
    staff: lang === 'es' ? 'Directorio del personal investigador, técnico y de apoyo del IFCA.' : 'Directory of IFCA researchers, technical and support staff.',
    jobs: lang === 'es' ? 'Ofertas de empleo, becas y contratos disponibles en el IFCA.' : 'Job offers, grants and contracts available at IFCA.',
    events: lang === 'es' ? 'Seminarios, conferencias, talleres y actividades de divulgación.' : 'Seminars, conferences, workshops and outreach activities.',
    news: lang === 'es' ? 'Actualidad científica e institucional del IFCA.' : 'Research and institutional news from IFCA.',
    videos: lang === 'es' ? 'Vídeos divulgativos y grabaciones de actividades.' : 'Outreach videos and recordings of activities.',
    projects: lang === 'es' ? 'Proyectos de investigación nacionales e internacionales.' : 'National and international research projects.',
    publications: lang === 'es' ? 'Publicaciones científicas del instituto.' : 'Scientific publications from the institute.',
  };
  if (node.kind && custom[node.kind]) return custom[node.kind];
  if (node.key === 'mdm') return lang === 'es' ? 'Programa de excelencia científica María de Maeztu.' : 'María de Maeztu excellence programme.';
  const o = overviewByRoute.get(node.route);
  if (o) {
    const top = navByKey[lang].get(node.key);
    return top ? (lang === 'es' ? `Sección ${node.label} del IFCA.` : `${node.label} section of IFCA.`) : '';
  }
  return '';
}

// ---------------------------------------------------------------------------
// HOME
// ---------------------------------------------------------------------------
const QUICK_LINKS = {
  es: [
    { route: '/es-es/transferencia-de-tecnologia/', title: 'Transferencia de tecnología', text: 'Capacidades científicas y tecnológicas, servicios y certificaciones del IFCA.', tag: 'Transferencia' },
    { route: '/es-es/educacion-y-divulgacion/', title: 'Divulgación', text: 'Actividades para acercar la ciencia a la sociedad: charlas, talleres, exposiciones y más.', tag: 'Divulgación' },
    { route: '/es-es/formacion/', title: 'Formación', text: 'Másteres, microcredenciales, programa senior y tesis doctorales.', tag: 'Formación' },
    { route: '/es-es/formacion/empleo-y-becas/', title: 'Empleo y becas', text: 'Ofertas de empleo, becas y contratos en el IFCA.', tag: 'Empleo' },
    { route: '/es-es/acerca-del-ifca/documentos/', title: 'Documentos', text: 'Documentos institucionales, memorias, planes y formularios.', tag: 'Institucional' },
    { route: '/es-es/publicaciones/', title: 'Publicaciones', text: 'Selección de publicaciones científicas del instituto.', tag: 'Ciencia' },
  ],
  en: [
    { route: '/en-us/technology-transfer/', title: 'Technology transfer', text: 'Scientific and technological capabilities, services and certifications at IFCA.', tag: 'Transfer' },
    { route: '/en-us/education-and-outreach/', title: 'Outreach', text: 'Activities bringing science closer to society: talks, workshops, exhibitions and more.', tag: 'Outreach' },
    { route: '/en-us/training/', title: 'Training', text: 'Master programmes, senior programme and PhD theses.', tag: 'Training' },
    { route: '/en-us/training-and-employment/job-openings/', title: 'Job Vacancies', text: 'Job offers, grants and contracts at IFCA.', tag: 'Jobs' },
    { route: '/en-us/about-ifca/documents/', title: 'Documents', text: 'Institutional documents, annual reports, plans and forms.', tag: 'About' },
    { route: '/en-us/publications/', title: 'Publications', text: 'Selection of scientific publications from the institute.', tag: 'Science' },
  ],
};

function renderHome(lang) {
  const t = T(lang);
  const altRoute = homeRoute[lang === 'es' ? 'en' : 'es'];
  const research = mainResearchLines(lang);
  const latestNews = newsByLang[lang].slice(0, 3);
  const eventsAll = seminarsByLang[lang];
  const upcoming = eventsAll.filter((e) => e.date_iso && e.date_iso >= site.source_date).sort((a, b) => (a.start > b.start ? 1 : -1));
  const past = eventsAll.filter((e) => !e.date_iso || e.date_iso < site.source_date);
  const homeEvents = [...upcoming, ...past].slice(0, 4);
  const vids = videosData[lang].slice(0, 3);
  const researchRoute = lang === 'es' ? '/es-es/investigacion/' : '/en-us/research/';
  const newsRoute = lang === 'es' ? '/es-es/news/' : '/en-us/news/';
  const eventsRoute = lang === 'es' ? '/es-es/seminarios-y-congresos/' : '/en-us/seminars-and-workshops/';
  const videosRoute = lang === 'es' ? '/es-es/comunicacion/videos/' : '/en-us/communication/videos/';
  const aboutRoute = lang === 'es' ? '/es-es/acerca-del-ifca/presentacion/' : '/en-us/about-ifca/presentation/';
  const contactRoute = lang === 'es' ? '/es-es/acerca-del-ifca/como-llegar/' : '/en-us/about-ifca/how-to-arrive/';
  const transferRoute = lang === 'es' ? '/es-es/transferencia-de-tecnologia/' : '/en-us/technology-transfer/';
  const jobsRoute = lang === 'es' ? '/es-es/formacion/empleo-y-becas/' : '/en-us/training-and-employment/job-openings/';

  const researchCards = research.map((r) => `<article class="research-card">
    <a class="research-card__link" href="${u(r.route)}">
      <div class="research-card__media"><img src="${u(r.image)}" alt="" loading="lazy" decoding="async"></div>
      <div class="research-card__body">
        <h3>${esc(r.title)}</h3>
        <p>${esc(truncate(r.summary, 135))}</p>
        <span class="card__more">${esc(t.readMore)} ${ICON.arrow}</span>
      </div>
    </a>
  </article>`).join('');

  const newsCards = latestNews.map((n, i) => newsCard(n, lang, { large: i === 0 })).join('');
  const eventRows = homeEvents.map((e) => eventRow(e, lang)).join('');
  const videoCards = vids.map((v) => `<a class="video-card" href="${u(videosRoute)}" aria-label="${esc(v.title)}">
      <div class="video-card__thumb">${v.video_id ? `<img src="https://i.ytimg.com/vi/${esc(v.video_id)}/hqdefault.jpg" alt="" loading="lazy" decoding="async">` : ''}<span class="video-card__play" aria-hidden="true">▶</span></div>
      <div class="video-card__body"><p class="card__meta">${esc(v.date_label || '')}</p><h3>${esc(v.title)}</h3></div>
    </a>`).join('');

  const quickCards = QUICK_LINKS[lang].map((q) => `<a class="quick-card" href="${u(q.route)}">
    <span class="quick-card__tag">${esc(q.tag)}</span>
    <h3>${esc(q.title)}</h3>
    <p>${esc(q.text)}</p>
    <span class="quick-card__arrow">${ICON.arrow}</span>
  </a>`).join('');

  const stats = site.stats.map((s) => `<div class="stat"><dt class="sr-only">${esc(s.label[lang])}</dt><dd><span class="stat__value">${esc(s.value)}</span><span class="stat__label">${esc(s.label[lang])}</span></dd></div>`).join('');

  const body = `
  <section class="hero">
    <div class="hero__bg" aria-hidden="true"></div>
    <canvas class="science-canvas" data-science-bg="hero" aria-hidden="true"></canvas>
    <div class="container hero__grid">
      <div class="hero__content">
        <p class="eyebrow eyebrow--light">${esc(site.tagline[lang])}</p>
        <h1>${esc(t.homeTitle)}</h1>
        <p class="hero__lead">${esc(t.heroLead)}</p>
        <div class="hero__actions">
          <a class="btn btn--primary" href="${u(researchRoute)}">${esc(t.heroCta1)} ${ICON.arrow}</a>
          <a class="btn btn--ghost" href="${u(aboutRoute)}">${esc(t.heroCta2)}</a>
        </div>
      </div>
      <figure class="hero__figure">
        <img src="${u(site.hero_image)}" alt="${esc(t.heroImageAlt)}" width="900" height="620" fetchpriority="high">
        <figcaption>${esc(t.heroCredit)}</figcaption>
      </figure>
    </div>
    <div class="container">
      <dl class="stats-bar" aria-label="${esc(t.statsTitle)}">${stats}</dl>
    </div>
  </section>

  <section class="section section--research">
    <div class="container">
      <div class="section-head">
        <div>
          <p class="eyebrow">${esc(t.research)}</p>
          <h2>${esc(t.researchSub)}</h2>
        </div>
        <a class="link-more" href="${u(researchRoute)}">${esc(t.allResearch)} ${ICON.arrow}</a>
      </div>
      <div class="research-grid">${researchCards}</div>
    </div>
  </section>

  <section class="section section--alt">
    <div class="container">
      <div class="section-head">
        <div>
          <p class="eyebrow">${esc(t.newsSub)}</p>
          <h2>${esc(t.latestNews)}</h2>
        </div>
        <a class="link-more" href="${u(newsRoute)}">${esc(t.allNews)} ${ICON.arrow}</a>
      </div>
      <div class="news-grid news-grid--home">${newsCards}</div>
    </div>
  </section>

  <section class="section">
    <div class="container">
      <div class="split-layout">
        <div class="split-main">
          <div class="section-head section-head--compact">
            <div>
              <p class="eyebrow">${esc(t.agendaSub)}</p>
              <h2>${esc(t.agenda)}</h2>
            </div>
            <a class="link-more" href="${u(eventsRoute)}">${esc(t.allEvents)} ${ICON.arrow}</a>
          </div>
          <div class="event-list">${eventRows}</div>
        </div>
        <aside class="split-aside">
          <div class="aside-card">
            <p class="eyebrow">${esc(t.videosSection)}</p>
            <div class="video-list">${videoCards}</div>
            <a class="link-more" href="${u(videosRoute)}">${esc(t.youtubeChannel)} ${ICON.arrow}</a>
          </div>
        </aside>
      </div>
    </div>
  </section>

  <section class="section section--alt">
    <div class="container">
      <div class="section-head">
        <div>
          <p class="eyebrow">${esc(t.exploreSub)}</p>
          <h2>${esc(t.quickTitle)}</h2>
        </div>
      </div>
      <div class="quick-grid">${quickCards}</div>
    </div>
  </section>

  <section class="cta-band">
    <canvas class="science-canvas" data-science-bg="light" aria-hidden="true"></canvas>
    <div class="container cta-band__inner">
      <div>
        <h2>${esc(t.contactCta)}</h2>
        <p>${esc(t.contactCtaText)}</p>
      </div>
      <div class="cta-band__actions">
        <a class="btn btn--light" href="${u(contactRoute)}">${esc(t.contactCtaBtn)} ${ICON.arrow}</a>
        <a class="btn btn--outline-light" href="${u(transferRoute)}">${esc(t.transferBtn)}</a>
        <a class="btn btn--outline-light" href="${u(jobsRoute)}">${esc(t.jobsBtn)}</a>
      </div>
    </div>
  </section>`;

  return renderLayout({
    lang, route: homeRoute[lang], title: '', description: t.heroLead, body, activeSection: null, altRoute, bodyClass: 'page-home',
  });
}

// ---------------------------------------------------------------------------
// PÁGINAS GENÉRICAS + OVERVIEWS
// ---------------------------------------------------------------------------
function renderGenericPage(lang, page) {
  const t = T(lang);
  const topNode = navByKey[lang].get(page.section_key || '');
  const crumbs = [];
  if (topNode && topNode.route !== page.route) crumbs.push({ label: topNode.label, route: topNode.route });
  if (page.parent_key) {
    const parent = navByKey[lang].get(page.parent_key);
    if (parent && parent.route !== page.route && parent.route !== topNode?.route) crumbs.push({ label: parent.label, route: parent.route });
  }
  const title = page.title || page.h1 || 'IFCA';
  const altRoute = altFor(lang, page.route, page.nav_key);
  const rl = researchLineByRoute.get(lang + ':' + page.route);
  const sidebar = page.section_key ? sectionSidebar(lang, page.section_key, page.route) : '';
  let extra = '';

  if (rl) {
    // related sub-lines
    const children = researchLines.filter((r) => r.lang === lang && r.parent_key === rl.key);
    if (children.length) {
      extra += `<section class="related-lines"><h2>${esc(lang === 'es' ? 'Sublíneas de investigación' : 'Research sub-lines')}</h2><div class="research-grid research-grid--sub">${children.map((c) => `<article class="card line-card"><a class="card__link" href="${u(c.route)}"><div class="card__body"><h3 class="card__title">${esc(c.title)}</h3><p class="card__excerpt">${esc(truncate(c.summary, 170))}</p><span class="card__more">${esc(t.readMore)} ${ICON.arrow}</span></div></a></article>`).join('')}</div></section>`;
    }
    // members
    const members = (rl.member_ids || []).map((id) => membersByLang[lang].find((m) => m.id === id)).filter(Boolean);
    if (members.length) {
      extra += `<section class="group-section"><div class="section-head section-head--compact"><div><p class="eyebrow">${esc(t.groupMembers)}</p><h2>${esc(t.membersCount(members.length))}</h2></div><a class="link-more" href="${u((lang === 'es' ? '/es-es/acerca-del-ifca/personal/' : '/en-us/about-ifca/staff/') + '?area=' + rl.area)}">${esc(t.viewAllStaff)} ${ICON.arrow}</a></div><div class="member-grid member-grid--compact">${members.map((m) => memberCard(m, lang)).join('')}</div></section>`;
    }
    // projects
    const projs = (rl.project_ids || []).map((id) => projectById[lang].get(id)).filter(Boolean);
    if (projs.length) {
      extra += `<section class="group-section"><div class="section-head section-head--compact"><div><p class="eyebrow">${esc(t.groupProjects)}</p><h2>${esc(t.projectsCount(projs.length))}</h2></div><a class="link-more" href="${u(lang === 'es' ? '/es-es/proyectos/' : '/en-us/projects/')}">${esc(t.projectsTitle)} ${ICON.arrow}</a></div><div class="card-grid card-grid--2">${projs.map((p) => projectCard(p, lang)).join('')}</div></section>`;
    }
  }

  const body = `${pageHero({ lang, title, eyebrow: topNode && topNode.key !== page.nav_key ? topNode.label : '', crumbs })}
  <section class="section section--page">
    <div class="container page-layout${sidebar ? ' page-layout--with-side' : ''}">
      ${sidebar}
      <article class="page-content">
        ${proseBlock(page.body_html, lang)}
        ${extra}
      </article>
    </div>
  </section>`;

  addSearch(lang, 'page', title, page.route, page.text, topNode?.label || '');
  return renderLayout({
    lang, route: page.route, title, description: firstSentence(page.text, 180), body, activeSection: page.section_key, altRoute, sectionKey: page.section_key, ogImage: page.image || null,
  });
}

function renderOverview(lang, ov) {
  const t = T(lang);
  const top = navByKey[lang].get(ov.key);
  const altRoute = altFor(lang, ov.route, ov.key);
  const isResearch = ov.route === (lang === 'es' ? '/es-es/investigacion/' : '/en-us/research/');
  let cardsHtml = '';

  if (isResearch) {
    const lines = mainResearchLines(lang);
    cardsHtml = `<div class="research-grid">${lines.map((r) => `<article class="research-card">
      <a class="research-card__link" href="${u(r.route)}">
        <div class="research-card__media"><img src="${u(r.image)}" alt="" loading="lazy" decoding="async"></div>
        <div class="research-card__body"><h3>${esc(r.title)}</h3><p>${esc(truncate(r.summary, 150))}</p><span class="card__more">${esc(t.readMore)} ${ICON.arrow}</span></div>
      </a></article>`).join('')}</div>
      <div class="overview-links">
        <a class="quick-card" href="${u(lang === 'es' ? '/es-es/proyectos/' : '/en-us/projects/')}"><span class="quick-card__tag">${esc(t.projectsTitle)}</span><h3>${esc(t.projectsTitle)}</h3><p>${esc(t.projectsLead)}</p><span class="quick-card__arrow">${ICON.arrow}</span></a>
        <a class="quick-card" href="${u(lang === 'es' ? '/es-es/publicaciones/' : '/en-us/publications/')}"><span class="quick-card__tag">${esc(t.publicationsTitle)}</span><h3>${esc(t.publicationsTitle)}</h3><p>${esc(t.publicationsLead)}</p><span class="quick-card__arrow">${ICON.arrow}</span></a>
      </div>`;
  } else {
    const children = (top?.children || []);
    cardsHtml = `<div class="overview-grid">${children.map((c) => {
      const desc = describeNode(lang, c);
      const hasSub = c.children && c.children.length;
      return `<article class="overview-card">
        <a class="overview-card__link" href="${u(c.route)}">
          <h3>${esc(c.label)}</h3>
          <p>${esc(desc || (lang === 'es' ? `Información sobre ${c.label}.` : `Information about ${c.label}.`))}</p>
          <span class="card__more">${esc(t.readMore)} ${ICON.arrow}</span>
        </a>
        ${hasSub ? `<ul class="overview-card__sub">${c.children.map((cc) => `<li><a href="${u(cc.route)}">${esc(cc.label)}</a></li>`).join('')}</ul>` : ''}
      </article>`;
    }).join('')}</div>`;
  }

  const leadMap = {
    es: {
      'about': 'Un centro mixto del CSIC y la Universidad de Cantabria dedicado a la investigación en ciencias básicas.',
      'research': 'Investigación de frontera en seis grandes líneas: del cosmos a las partículas elementales, la materia compleja, el clima y la computación avanzada.',
      'transfer': 'Transferencia de conocimiento y tecnología: capacidades científicas, servicios especializados y certificaciones de calidad.',
      'outreach': 'Actividades para acercar la ciencia y la investigación del IFCA a todos los públicos.',
      'training': 'Formación especializada, tesis doctorales y oportunidades de empleo en el IFCA.',
      'communication': 'Noticias, agenda, vídeos y recursos de comunicación del Instituto de Física de Cantabria.',
      'mdm': 'El IFCA es centro de excelencia científica María de Maeztu. Descubre el programa, sus líneas de actuación y las convocatorias.',
    },
    en: {
      'about': 'A joint centre of CSIC and the University of Cantabria devoted to fundamental research.',
      'research': 'Frontier research across six major lines: from the cosmos to elementary particles, complex matter, climate and advanced computing.',
      'transfer': 'Knowledge and technology transfer: scientific capabilities, specialised services and quality certifications.',
      'outreach': 'Activities bringing IFCA science and research closer to everyone.',
      'training': 'Specialised training, doctoral theses and job opportunities at IFCA.',
      'communication': 'News, events, videos and communication resources from the Institute of Physics of Cantabria.',
      'mdm': 'IFCA is a María de Maeztu centre of excellence. Discover the programme, its actions and calls.',
    },
  };
  const lead = leadMap[lang][ov.key] || '';
  const body = `${pageHero({ lang, title: ov.title, eyebrow: lang === 'es' ? 'Sección' : 'Section', lead, crumbs: top && top.route !== ov.route ? [] : [] })}
  <section class="section section--page">
    <div class="container">
      ${cardsHtml}
    </div>
  </section>`;
  addSearch(lang, 'section', ov.title, ov.route, lead, ov.title);
  return renderLayout({ lang, route: ov.route, title: ov.title, description: lead, body, activeSection: ov.key, altRoute, bodyClass: 'page-overview' });
}

// ---------------------------------------------------------------------------
// NOTICIAS
// ---------------------------------------------------------------------------
const NEWS_PER_PAGE = 12;
function renderNewsList(lang, pageNum) {
  const t = T(lang);
  const items = newsByLang[lang];
  const totalPages = Math.max(1, Math.ceil(items.length / NEWS_PER_PAGE));
  if (pageNum < 1 || pageNum > totalPages) return null;
  const baseRoute = lang === 'es' ? '/es-es/news/' : '/en-us/news/';
  const pattern = lang === 'es' ? 'pagina' : 'page';
  const route = pageNum === 1 ? baseRoute : `${baseRoute}${pattern}/${pageNum}/`;
  const slice = items.slice((pageNum - 1) * NEWS_PER_PAGE, pageNum * NEWS_PER_PAGE);
  const altRoute = lang === 'es' ? '/en-us/news/' : '/es-es/news/';
  let listHtml;
  if (pageNum === 1 && slice.length) {
    listHtml = `<article class="news-featured">${newsCard(slice[0], lang, { large: true })}</article>
      <div class="news-grid">${slice.slice(1).map((n) => newsCard(n, lang)).join('')}</div>`;
  } else {
    listHtml = `<div class="news-grid">${slice.map((n) => newsCard(n, lang)).join('')}</div>`;
  }
  const pag = pagination({ lang, current: pageNum, total: totalPages, baseRoute, pattern });
  const body = `${pageHero({ lang, title: t.newsTitle, eyebrow: lang === 'es' ? 'Comunicación' : 'Communication', lead: t.newsLead, crumbs: [{ label: t.newsTitle }] })}
  <section class="section section--page">
    <div class="container">
      <p class="results-note">${esc(lang === 'es' ? `${items.length} noticias publicadas` : `${items.length} news articles published`)}</p>
      ${listHtml}
      ${pag}
    </div>
  </section>`;
  return renderLayout({ lang, route, title: pageNum === 1 ? t.newsTitle : `${t.newsTitle} · ${t.page} ${pageNum}`, description: t.newsLead, body, activeSection: 'communication', altRoute, bodyClass: 'page-news' });
}

function renderNewsDetail(lang, item) {
  const t = T(lang);
  const all = newsByLang[lang];
  const idx = all.findIndex((n) => n.route === item.route);
  const related = [];
  for (let i = 1; i < all.length && related.length < 3; i++) {
    const cand = all[(idx + i) % all.length];
    if (cand && cand.route !== item.route) related.push(cand);
  }
  const baseRoute = lang === 'es' ? '/es-es/news/' : '/en-us/news/';
  const altRoute = lang === 'es' ? '/en-us/news/' : '/es-es/news/';
  const body = `<section class="page-hero page-hero--article">
    <div class="container container--narrow">
      ${crumbsHtml(lang, [{ label: t.newsTitle, route: baseRoute }, { label: item.title }])}
      <p class="eyebrow"><time datetime="${esc(item.date)}">${esc(item.date_label)}</time></p>
      <h1>${esc(item.title)}</h1>
    </div>
  </section>
  <article class="section section--article">
    <div class="container container--narrow">
      <div class="prose article-prose">${prefixHtml(item.body_html)}</div>
      <div class="article-footer">
        <a class="btn btn--ghost" href="${u(baseRoute)}">${ICON.arrow} ${esc(t.backToNews)}</a>
      </div>
    </div>
  </article>
  ${related.length ? `<section class="section section--alt section--related">
    <div class="container">
      <div class="section-head"><div><p class="eyebrow">${esc(t.relatedNews)}</p><h2>${esc(t.latestNews)}</h2></div><a class="link-more" href="${u(baseRoute)}">${esc(t.allNews)} ${ICON.arrow}</a></div>
      <div class="news-grid">${related.map((n) => newsCard(n, lang)).join('')}</div>
    </div>
  </section>` : ''}`;
  addSearch(lang, 'news', item.title, item.route, item.text, t.newsTitle);
  return renderLayout({ lang, route: item.route, title: item.title, description: item.excerpt || firstSentence(item.text, 180), body, activeSection: 'communication', altRoute, ogImage: item.image || null, bodyClass: 'page-article', extraHead: `<meta property="article:published_time" content="${esc(item.date)}">` });
}

// ---------------------------------------------------------------------------
// PERSONAL
// ---------------------------------------------------------------------------
function renderStaffDirectory(lang) {
  const t = T(lang);
  const route = lang === 'es' ? '/es-es/acerca-del-ifca/personal/' : '/en-us/about-ifca/staff/';
  const altRoute = lang === 'es' ? '/en-us/about-ifca/staff/' : '/es-es/acerca-del-ifca/personal/';
  const list = membersByLang[lang];
  const areas = [];
  const seen = new Set();
  for (const m of list) {
    if (!seen.has(m.area)) { seen.add(m.area); areas.push({ key: m.area, label: m.area_label, count: list.filter((x) => x.area === m.area).length }); }
  }
  const areaOrder = ['galaxies', 'cosmology', 'particles', 'experimental', 'computing', 'nonlinear', 'photonics', 'statphys', 'climate', 'support'];
  areas.sort((a, b) => areaOrder.indexOf(a.key) - areaOrder.indexOf(b.key));
  const chips = `<button class="filter-chip is-active" type="button" data-area="" aria-pressed="true">${esc(t.allAreas)} <span>${list.length}</span></button>` +
    areas.map((a) => `<button class="filter-chip" type="button" data-area="${esc(a.key)}" aria-pressed="false">${esc(a.label)} <span>${a.count}</span></button>`).join('');
  const body = `${pageHero({ lang, title: t.staffTitle, eyebrow: lang === 'es' ? 'El IFCA' : 'About IFCA', lead: t.staffLead(list.length), crumbs: [{ label: t.staffTitle }] })}
  <section class="section section--page">
    <div class="container">
      <div class="directory-tools" data-directory>
        <div class="directory-search">
          <label class="sr-only" for="staff-search">${esc(t.filterPlaceholder)}</label>
          <input id="staff-search" type="search" placeholder="${esc(t.filterPlaceholder)}" autocomplete="off" data-staff-search>
        </div>
        <div class="filter-chips" role="group" aria-label="${esc(t.filterArea)}">${chips}</div>
        <p class="directory-count" aria-live="polite" data-staff-count></p>
      </div>
      <div class="member-grid" data-staff-grid>
        ${list.map((m) => `<div class="member-grid__item" data-member data-name="${esc((m.name + ' ' + (m.position || '') + ' ' + (m.area_label || '') + ' ' + (m.line_raw || '')).toLowerCase())}" data-areas="${esc((m.area_keys || [m.area]).join(' '))}">${memberCard(m, lang)}</div>`).join('')}
      </div>
      <p class="empty-state" data-staff-empty hidden>${esc(t.noMembers)}</p>
    </div>
  </section>`;
  addSearch(lang, 'staff', t.staffTitle, route, t.staffLead(list.length) + ' ' + list.map((m) => m.name + ' ' + (m.position || '') + ' ' + m.area_label).join(' '), t.staffTitle);
  return renderLayout({ lang, route, title: t.staffTitle, description: t.staffLead(list.length), body, activeSection: 'about', altRoute, bodyClass: 'page-staff' });
}

function renderMemberDetail(lang, m) {
  const t = T(lang);
  const dirRoute = lang === 'es' ? '/es-es/acerca-del-ifca/personal/' : '/en-us/about-ifca/staff/';
  const photo = m.photo
    ? `<img src="${u(m.photo)}" alt="Retrato de ${esc(m.name)}" width="640" height="800" loading="lazy">`
    : `<span class="avatar-initials avatar-initials--xl" aria-hidden="true">${esc(m.initials)}</span>`;
  const infoRows = [];
  if (m.position) infoRows.push([t.position, esc(m.position)]);
  if (m.area_label) infoRows.push([t.area, esc(m.area_label)]);
  if (m.organization) infoRows.push([t.organization, esc(m.organization)]);
  if (m.office) infoRows.push([t.office, esc(m.office)]);
  if (m.phone) infoRows.push([t.phone, `<a href="tel:${esc(m.phone.replace(/\s+/g, ''))}">${esc(m.phone)}</a>`]);
  if (m.email) infoRows.push([t.email, `<a href="mailto:${esc(m.email)}">${esc(m.email)}</a>`]);
  if (m.type || m.subtype) infoRows.push([lang === 'es' ? 'Vinculación' : 'Affiliation', esc([m.type, m.subtype].filter(Boolean).join(' · '))]);
  const sections = [];
  if (m.activity_html) sections.push(`<section class="member-section"><h2>${esc(t.activity)}</h2>${proseBlock(m.activity_html, lang)}</section>`);
  if (m.cv_html) sections.push(`<section class="member-section"><h2>${esc(t.cv)}</h2>${proseBlock(m.cv_html, lang)}</section>`);
  if (m.websites_html) sections.push(`<section class="member-section"><h2>${esc(t.websites)}</h2>${proseBlock(m.websites_html, lang)}</section>`);
  if (m.publications_html) sections.push(`<section class="member-section"><h2>${esc(t.publications)}</h2>${proseBlock(m.publications_html, lang)}</section>`);
  const simple = sections.length === 0;
  const profileCard = `<div class="profile-card">
          <div class="profile-photo">${photo}</div>
          <dl class="profile-info">${infoRows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>
          <a class="btn btn--ghost btn--sm" href="${u(dirRoute + '?area=' + m.area)}">${ICON.arrow} ${esc(t.viewAllStaff)}</a>
        </div>`;
  const emptyNote = `<p class="empty-note">${esc(lang === 'es' ? 'Este perfil no incluye biografía en la web original. Puedes contactar con la persona a través de los datos de contacto.' : 'This profile has no biography on the original website. You can reach this person using the contact details.')}</p>`;
  const profileInner = simple
    ? `<div class="container profile-layout profile-layout--simple">${profileCard}${emptyNote}</div>`
    : `<div class="container profile-layout">
      <aside class="profile-aside">${profileCard}</aside>
      <div class="profile-main">${sections.join('')}</div>
    </div>`;
  const body = `${pageHero({ lang, title: m.name, eyebrow: m.position || t.staffTitle, crumbs: [{ label: t.staffTitle, route: dirRoute }, { label: m.name }] })}
  <section class="section section--page">
    ${profileInner}
  </section>`;
  addSearch(lang, 'staff', m.name, m.route, [m.name, m.position, m.area_label, m.activity_html ? stripTags(m.activity_html) : ''].join(' '), t.staffTitle);
  return renderLayout({ lang, route: m.route, title: m.name, description: [m.position, m.area_label].filter(Boolean).join(' · '), body, activeSection: 'about', altRoute: m.alt_route, ogImage: m.photo || null, bodyClass: 'page-profile' });
}

// ---------------------------------------------------------------------------
// SEMINARIOS / AGENDA
// ---------------------------------------------------------------------------
const EVENTS_PER_PAGE = 15;
function renderEventsList(lang, pageNum) {
  const t = T(lang);
  const items = seminarsByLang[lang];
  const totalPages = Math.max(1, Math.ceil(items.length / EVENTS_PER_PAGE));
  if (pageNum < 1 || pageNum > totalPages) return null;
  const baseRoute = lang === 'es' ? '/es-es/seminarios-y-congresos/' : '/en-us/seminars-and-workshops/';
  const pattern = lang === 'es' ? 'pagina' : 'page';
  const route = pageNum === 1 ? baseRoute : `${baseRoute}${pattern}/${pageNum}/`;
  const altRoute = lang === 'es' ? '/en-us/seminars-and-workshops/' : '/es-es/seminarios-y-congresos/';
  const upcoming = items.filter((e) => e.date_iso && e.date_iso >= site.source_date).sort((a, b) => (a.start > b.start ? 1 : -1));
  const slice = items.slice((pageNum - 1) * EVENTS_PER_PAGE, pageNum * EVENTS_PER_PAGE);
  const upcomingHtml = pageNum === 1 && upcoming.length
    ? `<section class="events-upcoming"><h2 class="list-heading">${esc(t.upcoming)}</h2><div class="event-list event-list--cards">${upcoming.map((e) => eventRow(e, lang)).join('')}</div></section>` : '';
  const heading = lang === 'es' ? (pageNum === 1 ? 'Todos los eventos' : `Eventos · ${t.page} ${pageNum}`) : (pageNum === 1 ? 'All events' : `Events · ${t.page} ${pageNum}`);
  const pag = pagination({ lang, current: pageNum, total: totalPages, baseRoute, pattern });
  const body = `${pageHero({ lang, title: t.eventsTitle, eyebrow: lang === 'es' ? 'Seminarios y Congresos' : 'Seminars and Workshops', lead: t.eventsLead, crumbs: [{ label: t.eventsTitle }] })}
  <section class="section section--page">
    <div class="container">
      ${upcomingHtml}
      <h2 class="list-heading">${esc(heading)}</h2>
      <div class="event-list">${slice.map((e) => eventRow(e, lang)).join('')}</div>
      ${pag}
    </div>
  </section>`;
  return renderLayout({ lang, route, title: pageNum === 1 ? t.eventsTitle : `${t.eventsTitle} · ${t.page} ${pageNum}`, description: t.eventsLead, body, activeSection: 'seminars', altRoute, bodyClass: 'page-events' });
}

function renderSeminarDetail(lang, s) {
  const t = T(lang);
  const baseRoute = lang === 'es' ? '/es-es/seminarios-y-congresos/' : '/en-us/seminars-and-workshops/';
  const meta = [];
  if (s.date_label) meta.push(`${s.date_label}${s.time_label ? ' · ' + s.time_label : ''}${s.end_date_label && s.end_date_label !== s.date_label ? ' – ' + s.end_date_label + (s.end_time_label ? ' · ' + s.end_time_label : '') : (s.end_time_label && s.end_time_label !== s.time_label ? ' – ' + s.end_time_label : '')}`);
  if (s.type) meta.push(s.type);
  const body = `${pageHero({ lang, title: s.title, eyebrow: meta.join(' · ') || t.agenda, crumbs: [{ label: t.agenda, route: baseRoute }, { label: s.title }] })}
  <section class="section section--page">
    <div class="container container--narrow">
      ${s.body_html ? `<div class="prose article-prose">${prefixHtml(s.body_html)}</div>` : `<p class="empty-note">${esc(t.noContent)}</p>`}
      <div class="article-footer"><a class="btn btn--ghost" href="${u(baseRoute)}">${ICON.arrow} ${esc(t.backToAgenda)}</a></div>
    </div>
  </section>`;
  addSearch(lang, 'event', s.title, s.route, [s.date_label, s.type, s.text].filter(Boolean).join(' '), t.agenda);
  return renderLayout({ lang, route: s.route, title: s.title, description: [s.date_label, s.type, firstSentence(s.text, 120)].filter(Boolean).join(' · '), body, activeSection: 'seminars', altRoute: s.alt_route, bodyClass: 'page-event-detail' });
}

// ---------------------------------------------------------------------------
// PROYECTOS / PUBLICACIONES / EMPLEO / VÍDEOS / ARCHIVO / BUSCAR
// ---------------------------------------------------------------------------
const PROJECTS_PER_PAGE = 12;
function renderProjectsList(lang, pageNum) {
  const t = T(lang);
  const items = projectsByLang[lang];
  const totalPages = Math.max(1, Math.ceil(items.length / PROJECTS_PER_PAGE));
  if (pageNum < 1 || pageNum > totalPages) return null;
  const baseRoute = lang === 'es' ? '/es-es/proyectos/' : '/en-us/projects/';
  const pattern = lang === 'es' ? 'pagina' : 'page';
  const route = pageNum === 1 ? baseRoute : `${baseRoute}${pattern}/${pageNum}/`;
  const altRoute = lang === 'es' ? '/en-us/projects/' : '/es-es/proyectos/';
  const slice = items.slice((pageNum - 1) * PROJECTS_PER_PAGE, pageNum * PROJECTS_PER_PAGE);
  const body = `${pageHero({ lang, title: t.projectsTitle, eyebrow: lang === 'es' ? 'Investigación' : 'Research', lead: t.projectsLead, crumbs: [{ label: t.projectsTitle }] })}
  <section class="section section--page"><div class="container"><div class="card-grid card-grid--3">${slice.map((p) => projectCard(p, lang)).join('')}</div>${pagination({ lang, current: pageNum, total: totalPages, baseRoute, pattern })}</div></section>`;
  return renderLayout({ lang, route, title: pageNum === 1 ? t.projectsTitle : `${t.projectsTitle} · ${t.page} ${pageNum}`, description: t.projectsLead, body, activeSection: 'research', altRoute, bodyClass: 'page-projects' });
}

function renderProjectDetail(lang, p) {
  const t = T(lang);
  const baseRoute = lang === 'es' ? '/es-es/proyectos/' : '/en-us/projects/';
  const body = `${pageHero({ lang, title: p.title, eyebrow: p.date_label || t.projectsTitle, crumbs: [{ label: t.projectsTitle, route: baseRoute }, { label: p.title }] })}
  <section class="section section--page"><div class="container container--narrow">
    ${p.body_html ? `<div class="prose article-prose">${prefixHtml(p.body_html)}</div>` : `<p class="empty-note">${esc(t.noContent)}</p>`}
    <div class="article-footer"><a class="btn btn--ghost" href="${u(baseRoute)}">${ICON.arrow} ${esc(t.back)}</a></div>
  </div></section>`;
  addSearch(lang, 'project', p.title, p.route, p.text, t.projectsTitle);
  return renderLayout({ lang, route: p.route, title: p.title, description: firstSentence(p.text, 170), body, activeSection: 'research', altRoute: p.alt_route, bodyClass: 'page-project-detail' });
}

function publicationRow(p, lang) {
  const t = T(lang);
  return `<article class="pub-row">
    <div class="pub-row__year">${esc(p.year)}</div>
    <div class="pub-row__body">
      <h3><a href="${u((lang === 'es' ? '/es-es/publicaciones/' : '/en-us/publications/') + p.id + '/')}">${esc(p.title)}</a></h3>
      <p class="pub-row__meta">${p.authors ? `${esc(p.authors)} · ` : ''}<em>${esc(p.source)}</em></p>
      ${p.doi ? `<a class="pub-row__doi" href="${esc(p.doi)}" target="_blank" rel="noopener noreferrer">${esc(p.doi)} ${ICON.external}</a>` : ''}
    </div>
  </article>`;
}

function renderPublicationsList(lang) {
  const t = T(lang);
  const route = lang === 'es' ? '/es-es/publicaciones/' : '/en-us/publications/';
  const altRoute = lang === 'es' ? '/en-us/publications/' : '/es-es/publicaciones/';
  const body = `${pageHero({ lang, title: t.publicationsTitle, eyebrow: lang === 'es' ? 'Investigación' : 'Research', lead: t.publicationsLead, crumbs: [{ label: t.publicationsTitle }] })}
  <section class="section section--page"><div class="container container--narrow">
    <div class="pub-list">${publications.map((p) => publicationRow(p, lang)).join('')}</div>
  </div></section>`;
  addSearch(lang, 'publications', t.publicationsTitle, route, publications.map((p) => p.title + ' ' + p.authors + ' ' + p.source).join(' '), t.publicationsTitle);
  return renderLayout({ lang, route, title: t.publicationsTitle, description: t.publicationsLead, body, activeSection: 'research', altRoute, bodyClass: 'page-publications' });
}

function renderPublicationDetail(lang, p) {
  const t = T(lang);
  const baseRoute = lang === 'es' ? '/es-es/publicaciones/' : '/en-us/publications/';
  const route = `${baseRoute}${p.id}/`;
  const altRoute = (lang === 'es' ? '/en-us/publications/' : '/es-es/publicaciones/') + p.id + '/';
  const body = `${pageHero({ lang, title: p.title, eyebrow: p.year, crumbs: [{ label: t.publicationsTitle, route: baseRoute }, { label: p.title }] })}
  <section class="section section--page"><div class="container container--narrow">
    <dl class="detail-table">
      ${p.authors ? `<div><dt>${esc(t.authors)}</dt><dd>${esc(p.authors)}</dd></div>` : ''}
      ${p.source ? `<div><dt>${esc(t.journal)}</dt><dd>${esc(p.source)}</dd></div>` : ''}
      ${p.year ? `<div><dt>${esc(t.year)}</dt><dd>${esc(p.year)}</dd></div>` : ''}
      ${p.doi ? `<div><dt>${esc(t.doi)}</dt><dd><a href="${esc(p.doi)}" target="_blank" rel="noopener noreferrer">${esc(p.doi)} ${ICON.external}</a></dd></div>` : ''}
    </dl>
    <div class="article-footer"><a class="btn btn--ghost" href="${u(baseRoute)}">${ICON.arrow} ${esc(t.back)}</a></div>
  </div></section>`;
  addSearch(lang, 'publication', p.title, route, [p.title, p.authors, p.source, p.year, p.doi].join(' '), t.publicationsTitle);
  return renderLayout({ lang, route, title: p.title, description: [p.authors, p.source, p.year].filter(Boolean).join(' · '), body, activeSection: 'research', altRoute, bodyClass: 'page-publication-detail' });
}

function renderJobsPage(lang) {
  const t = T(lang);
  const route = lang === 'es' ? '/es-es/formacion/empleo-y-becas/' : '/en-us/training-and-employment/job-openings/';
  const altRoute = lang === 'es' ? '/en-us/training-and-employment/job-openings/' : '/es-es/formacion/empleo-y-becas/';
  const title = lang === 'es' ? t.jobsEsTitle : t.jobsEnTitle;
  const list = jobs.map((j) => `<article class="job-card${j.closed ? ' is-closed' : ''}">
    <div class="job-card__head">
      <div>
        <p class="job-card__meta">${j.start_label ? `${esc(t.startDate)}: ${esc(j.start_label)}` : ''}${j.end_label ? ` · ${esc(t.endDate)}: ${esc(j.end_label)}` : ''}</p>
        <h3>${esc(j.title)}</h3>
      </div>
      <span class="status-pill ${j.closed ? 'status-pill--closed' : 'status-pill--open'}">${esc(j.closed ? t.jobsClosed : t.jobsOpen)}</span>
    </div>
    ${j.body_html ? `<details class="job-card__details"><summary>${esc(lang === 'es' ? 'Ver detalles de la oferta' : 'View job details')} ${ICON.chevron}</summary><div class="prose">${prefixHtml(j.body_html)}</div></details>` : ''}
  </article>`).join('');
  const body = `${pageHero({ lang, title, eyebrow: lang === 'es' ? 'Formación y empleo' : 'Training and employment', lead: lang === 'es' ? t.jobsLead : t.jobsEnLead, crumbs: [{ label: title }] })}
  <section class="section section--page"><div class="container container--narrow"><div class="job-list">${list}</div></div></section>`;
  addSearch(lang, 'jobs', title, route, jobs.map((j) => j.title).join(' '), title);
  return renderLayout({ lang, route, title, description: lang === 'es' ? t.jobsLead : t.jobsEnLead, body, activeSection: 'training', altRoute, bodyClass: 'page-jobs' });
}

const VIDEOS_PER_PAGE = 24;
function renderVideosList(lang, pageNum) {
  const t = T(lang);
  const items = videosData[lang];
  const totalPages = Math.max(1, Math.ceil(items.length / VIDEOS_PER_PAGE));
  if (pageNum < 1 || pageNum > totalPages) return null;
  const baseRoute = lang === 'es' ? '/es-es/comunicacion/videos/' : '/en-us/communication/videos/';
  const pattern = lang === 'es' ? 'pagina' : 'page';
  const route = pageNum === 1 ? baseRoute : `${baseRoute}${pattern}/${pageNum}/`;
  const altRoute = lang === 'es' ? '/en-us/communication/videos/' : '/es-es/comunicacion/videos/';
  const slice = items.slice((pageNum - 1) * VIDEOS_PER_PAGE, pageNum * VIDEOS_PER_PAGE);
  const cards = slice.map((v) => `<article class="video-item">
    <a href="${esc(v.url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(v.title)} (${esc(t.watchYoutube)})">
      <div class="video-item__thumb">${v.video_id ? `<img src="https://i.ytimg.com/vi/${esc(v.video_id)}/hqdefault.jpg" alt="" loading="lazy" decoding="async">` : ''}<span class="video-item__play" aria-hidden="true">▶</span></div>
      <div class="video-item__body"><p class="card__meta">${esc(v.date_label || '')}</p><h3>${esc(v.title)}</h3><span class="card__more">${esc(t.watchYoutube)} ${ICON.external}</span></div>
    </a>
  </article>`).join('');
  const body = `${pageHero({ lang, title: t.videosTitle, eyebrow: lang === 'es' ? 'Comunicación' : 'Communication', lead: t.videosLead, crumbs: [{ label: t.videosTitle }] })}
  <section class="section section--page"><div class="container"><div class="video-grid">${cards}</div>${pagination({ lang, current: pageNum, total: totalPages, baseRoute, pattern })}</div></section>`;
  return renderLayout({ lang, route, title: pageNum === 1 ? t.videosTitle : `${t.videosTitle} · ${t.page} ${pageNum}`, description: t.videosLead, body, activeSection: 'communication', altRoute, bodyClass: 'page-videos' });
}

function renderArchivePage(item) {
  const lang = 'en';
  const t = T(lang);
  const keyIndex = archiveData.filter((a) => a.key === item.key);
  const siblings = `<aside class="section-side"><div class="side-card"><p class="side-card__title">${esc(item.key === 'ecfalc2016' ? 'ECFALC 2016' : 'Masterclasses 2017')}</p><ul class="side-list">${keyIndex.map((a) => `<li class="${a.route === item.route ? 'is-active' : ''}"><a href="${u(a.route)}">${esc(a.title)}</a></li>`).join('')}</ul></div></aside>`;
  const body = `<div class="archive-banner"><div class="container">${esc(t.archiveNotice)}</div></div>
  ${pageHero({ lang, title: item.title, eyebrow: `${t.archiveTitle} · ${item.key === 'ecfalc2016' ? 'ECFALC 2016' : 'Masterclasses 2017'}`, crumbs: [{ label: t.archiveTitle, route: '/archivo/' }, { label: item.title }] })}
  <section class="section section--page"><div class="container page-layout page-layout--with-side">${siblings}<article class="page-content">${proseBlock(item.body_html, lang)}</article></div></section>`;
  return renderLayout({ lang, route: item.route, title: item.title, description: firstSentence(item.text, 160) || t.archiveNotice, body, activeSection: null, altRoute: homeRoute.en, bodyClass: 'page-archive' });
}

function renderArchiveIndex() {
  const lang = 'es';
  const t = T(lang);
  const groups = {};
  for (const a of archiveData) (groups[a.key] = groups[a.key] || []).push(a);
  const card = (key, title, desc) => `<div class="archive-col"><h2>${esc(title)}</h2><p class="muted">${esc(desc)}</p><ul class="archive-links">${(groups[key] || []).map((a) => `<li><a href="${u(a.route)}">${esc(a.title)}</a></li>`).join('')}</ul></div>`;
  const body = `<div class="archive-banner"><div class="container">${esc(t.archiveNotice)}</div></div>
  ${pageHero({ lang, title: t.archiveTitle, eyebrow: t.historical, lead: t.archiveLead, crumbs: [{ label: t.archiveTitle }] })}
  <section class="section section--page"><div class="container archive-grid">
    ${card('ecfalc2016', 'ECFALC 2016', 'European Conference on Fundamental and Applied Aspects of Large-scale Computing / congreso celebrado en Santander en 2016.')}
    ${card('magistrales2017', 'Clases Magistrales 2017', 'XIII Jornadas Internacionales de Clases Magistrales en Física de Partículas (Santander, 2017).')}
  </div></section>`;
  return renderLayout({ lang, route: '/archivo/', title: t.archiveTitle, description: t.archiveLead, body, altRoute: homeRoute.es, bodyClass: 'page-archive' });
}

function renderSearchPage(lang) {
  const t = T(lang);
  const route = lang === 'es' ? '/es-es/buscar/' : '/en-us/search/';
  const altRoute = lang === 'es' ? '/en-us/search/' : '/es-es/buscar/';
  const body = `${pageHero({ lang, title: t.searchTitle, eyebrow: t.search, lead: t.searchHint, crumbs: [{ label: t.searchTitle }] })}
  <section class="section section--page"><div class="container container--narrow">
    <form class="search-form" role="search" data-search-form>
      <label class="sr-only" for="q">${esc(t.search)}</label>
      <input id="q" name="q" type="search" placeholder="${esc(t.searchPlaceholder)}" autocomplete="off" autofocus>
      <button class="btn btn--primary" type="submit">${ICON.search} ${esc(t.search)}</button>
    </form>
    <p class="results-note" aria-live="polite" data-search-count></p>
    <div class="search-results" data-search-results></div>
    <p class="search-hint" data-search-hint>${esc(t.searchHint)}</p>
  </div></section>`;
  return renderLayout({ lang, route, title: t.searchTitle, description: t.searchHint, body, altRoute, noindex: true, bodyClass: 'page-search' });
}

function render404() {
  const lang = 'es';
  const t = T(lang);
  const body = `${pageHero({ lang, title: '404', eyebrow: 'Página no encontrada', lead: 'La página que buscas no existe o ha cambiado de dirección.', crumbs: [{ label: '404' }] })}
  <section class="section section--page"><div class="container container--narrow">
    <div class="card-grid card-grid--2">
      <a class="quick-card" href="${u('/es-es/')}"><span class="quick-card__tag">IFCA</span><h3>Volver a la portada</h3><p>Ir a la página de inicio en español.</p><span class="quick-card__arrow">${ICON.arrow}</span></a>
      <a class="quick-card" href="${u('/en-us/')}"><span class="quick-card__tag">IFCA</span><h3>Go to the English home page</h3><p>Visit the English version of the website.</p><span class="quick-card__arrow">${ICON.arrow}</span></a>
    </div>
  </div></section>`;
  return renderLayout({ lang, route: '/404.html', title: '404', description: 'Página no encontrada', body, altRoute: '/en-us/', noindex: true, bodyClass: 'page-404', is404: true });
}

// ---------------------------------------------------------------------------
// BUILD
// ---------------------------------------------------------------------------
function main() {
  log('Building redesign ...');
  if (fs.existsSync(DIST)) fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });

  // public/ static assets
  if (fs.existsSync(PUBLIC)) copyDir(PUBLIC, DIST);
  // css/js/favicon
  copyFileToDist('styles/main.css', 'assets/main.css');
  copyFileToDist('scripts/main.js', 'assets/main.js');
  copyFileToDist('favicon.svg', 'favicon.svg');

  let pageCount = 0;
  const writePage = (route, html) => { writeRoute(route, html); pageCount++; };

  // HOME
  for (const lang of ['es', 'en']) {
    writePage(homeRoute[lang], renderHome(lang));
    addSearch(lang, 'page', T(lang).homeTitle, homeRoute[lang], T(lang).heroLead + ' IFCA CSIC Universidad de Cantabria', '');
  }

  // GENERIC PAGES
  for (const page of pages) {
    writePage(page.route, renderGenericPage(page.lang, page));
  }

  // OVERVIEWS
  for (const ov of overviews) {
    writePage(ov.route, renderOverview(ov.lang, ov));
  }

  // NEWS
  for (const lang of ['es', 'en']) {
    const total = Math.max(1, Math.ceil(newsByLang[lang].length / NEWS_PER_PAGE));
    for (let n = 1; n <= total; n++) {
      const html = renderNewsList(lang, n);
      if (!html) continue;
      const base = lang === 'es' ? '/es-es/news/' : '/en-us/news/';
      const route = n === 1 ? base : `${base}${lang === 'es' ? 'pagina' : 'page'}/${n}/`;
      writePage(route, html);
    }
    for (const item of newsByLang[lang]) {
      writePage(item.route, renderNewsDetail(lang, item));
    }
  }

  // STAFF
  for (const lang of ['es', 'en']) {
    writePage(lang === 'es' ? '/es-es/acerca-del-ifca/personal/' : '/en-us/about-ifca/staff/', renderStaffDirectory(lang));
    for (const m of membersByLang[lang]) writePage(m.route, renderMemberDetail(lang, m));
  }

  // EVENTS
  for (const lang of ['es', 'en']) {
    const total = Math.max(1, Math.ceil(seminarsByLang[lang].length / EVENTS_PER_PAGE));
    for (let n = 1; n <= total; n++) {
      const html = renderEventsList(lang, n);
      if (!html) continue;
      const base = lang === 'es' ? '/es-es/seminarios-y-congresos/' : '/en-us/seminars-and-workshops/';
      const route = n === 1 ? base : `${base}${lang === 'es' ? 'pagina' : 'page'}/${n}/`;
      writePage(route, html);
    }
    for (const s of seminarsByLang[lang]) writePage(s.route, renderSeminarDetail(lang, s));
  }

  // PROJECTS
  for (const lang of ['es', 'en']) {
    const total = Math.max(1, Math.ceil(projectsByLang[lang].length / PROJECTS_PER_PAGE));
    for (let n = 1; n <= total; n++) {
      const html = renderProjectsList(lang, n);
      if (!html) continue;
      const base = lang === 'es' ? '/es-es/proyectos/' : '/en-us/projects/';
      const route = n === 1 ? base : `${base}${lang === 'es' ? 'pagina' : 'page'}/${n}/`;
      writePage(route, html);
    }
    for (const p of projectsByLang[lang]) writePage(p.route, renderProjectDetail(lang, p));
  }

  // PUBLICATIONS
  for (const lang of ['es', 'en']) {
    writePage(lang === 'es' ? '/es-es/publicaciones/' : '/en-us/publications/', renderPublicationsList(lang));
    for (const p of publications) writePage((lang === 'es' ? '/es-es/publicaciones/' : '/en-us/publications/') + p.id + '/', renderPublicationDetail(lang, p));
  }

  // JOBS / VIDEOS
  for (const lang of ['es', 'en']) {
    writePage(lang === 'es' ? '/es-es/formacion/empleo-y-becas/' : '/en-us/training-and-employment/job-openings/', renderJobsPage(lang));
    const total = Math.max(1, Math.ceil(videosData[lang].length / VIDEOS_PER_PAGE));
    for (let n = 1; n <= total; n++) {
      const html = renderVideosList(lang, n);
      if (!html) continue;
      const base = lang === 'es' ? '/es-es/comunicacion/videos/' : '/en-us/communication/videos/';
      const route = n === 1 ? base : `${base}${lang === 'es' ? 'pagina' : 'page'}/${n}/`;
      writePage(route, html);
    }
  }

  // ARCHIVE
  writePage('/archivo/', renderArchiveIndex());
  for (const a of archiveData) writePage(a.route, renderArchivePage(a));

  // SEARCH
  for (const lang of ['es', 'en']) writePage(lang === 'es' ? '/es-es/buscar/' : '/en-us/search/', renderSearchPage(lang), { sitemap: false });

  // 404
  writeFile('404.html', render404());

  // root entry point: send visitors to the Spanish home page
  writeFile('index.html', `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>IFCA — Instituto de Física de Cantabria</title>
<meta http-equiv="refresh" content="0; url=./es-es/">
<link rel="canonical" href="./es-es/">
<script>location.replace('./es-es/' + location.hash);</script>
</head>
<body>
<p><a href="./es-es/">Ir a la web del IFCA (español)</a> · <a href="./en-us/">Go to the English version</a></p>
</body>
</html>
`);

  // legacy query redirect stubs
  const stubs = [
    ['es-es/member/index.html', '/es-es/personal/ID/', 'es'],
    ['en-us/member/index.html', '/en-us/staff/ID/', 'en'],
    ['es-es/seminar/index.html', '/es-es/seminarios/ID/', 'es'],
    ['en-us/seminar/index.html', '/en-us/seminars/ID/', 'en'],
    ['es-es/project/index.html', '/es-es/proyectos/ID/', 'es'],
    ['en-us/project/index.html', '/en-us/projects/ID/', 'en'],
    ['es-es/publication/index.html', '/es-es/publicaciones/ID/', 'es'],
  ];
  for (const [dest, target, lang] of stubs) {
    const [pre, post] = target.split('ID');
    const expr = JSON.stringify(BASE + pre.slice(1)) + ' + encodeURIComponent(id) + ' + JSON.stringify(post || '');
    const html = `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>IFCA</title><script>
(function(){var p=new URLSearchParams(location.search);var id=p.get('exp')||p.get('ID')||p.get('id')||'';if(/^\\d+$/.test(id)){location.replace(${expr});}else{location.replace(${JSON.stringify(BASE + (lang === 'es' ? 'es-es/' : 'en-us/'))});}})();
</script></head><body></body></html>`;
    writeFile(dest, html);
  }

  // search index
  writeFile('search-index.json', JSON.stringify(searchIndex));
  log(`  html pages: ${pageCount}, search docs: ${searchIndex.length}, search-index bytes: ${fs.statSync(path.join(DIST, 'search-index.json')).size}`);

  // sitemap + robots
  const baseAbs = SITE_URL + '/';
  const urls = [...sitemapRoutes].sort().map((r) => `<url><loc>${esc(baseAbs + (BASE + r.replace(/^\/+/, '')).replace(/^\/+/, ''))}</loc></url>`).join('\n');
  writeFile('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
  writeFile('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${esc((SITE_URL + BASE).replace(/\/+$/, ''))}/sitemap.xml\n`);

  // resumen
  const sizeBytes = (dir) => {
    let total = 0;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) total += sizeBytes(p);
      else total += fs.statSync(p).size;
    }
    return total;
  };
  const totalMb = (sizeBytes(DIST) / 1e6).toFixed(1);
  log(`Done. dist size: ${totalMb} MB, routes in sitemap: ${sitemapRoutes.size}`);
}
function log(...a) { console.log(...a); }

main();
