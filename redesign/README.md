# Nueva web del IFCA (rediseño)

Web estática y moderna para el **Instituto de Física de Cantabria (IFCA, CSIC–Universidad de Cantabria)**, construida a partir del contenido extraído de la web anterior (`../legacy/`, que no se modifica) y lista para desplegarse en **GitHub Pages** con **GitHub Actions**.

- Sin dependencias npm ni framework: el generador es un único script de Node (`scripts/build.mjs`, ESM, Node ≥ 18).
- Sin backend: todo el contenido, las fichas y el buscador funcionan en cliente.
- Bilingüe ES / EN, responsive, accesible y con identidad visual científica y sobria.

## Estado actual

| Contenido | Cantidad |
| --- | ---: |
| Páginas HTML generadas | ~2.050 |
| Noticias | 639 ES · 218 EN |
| Personal | 121 fichas × 2 idiomas + directorio con filtros |
| Seminarios / eventos | 258 × 2 idiomas + agenda paginada |
| Proyectos | 57 × 2 idiomas |
| Publicaciones | 5 + listados ES/EN |
| Ofertas de empleo | 28 (página ES y EN) |
| Vídeos | 260 ES · 179 EN (enlazados a YouTube) |
| Páginas de contenido genéricas | 121 + 14 portadas de sección |
| Archivo histórico | ECFALC 2016 y Magistrales 2017 (19 páginas) |
| Recursos multimedia locales | 1.475 archivos (~430 MB: imágenes WebP + PDFs/documentos) |
| Salida `dist/` | ~500 MB |

## Diseño

- **Paleta**: azul marino profundo (`#0b1c33`, `#0e2340`) como color institucional, teal científico (`#0e7c86`, `#2aa7b2`) como acento, oro discreto (`#b9852f`) para archivo/avisos y fondos claros cálido-neutros (`#f5f6f4`, `#ffffff`).
- **Tipografía** (autoalojada en `public/fonts/`, variable woff2, licencia SIL OFL):
  - *Source Serif 4* para titulares (tono editorial y científico).
  - *Inter* para texto e interfaz.
- **Estructura**: cabecera fija con barra institucional, menú con desplegables en escritorio y panel acordeón en móvil; hero oscuro con imagen científica (Euclid/ESA) y panel de cifras; secciones con tarjetas editoriales; páginas de contenido con barra lateral de sección; pie oscuro con logos institucionales (IFCA, CSIC, UC, María de Maeztu).
- **Fondo animado científico**: capa `<canvas>` muy difuminada (`filter: blur`) en la portada (hero) y en la banda CTA que evoca auroras/nebulosas y velos de luz en movimiento: grandes manchas de luz que respiran y se desplazan muy despacio, ondas suaves y polvo tenue tipo bokeh. Movimiento lento, baja opacidad y paleta de la web; se pausa fuera de pantalla o con la pestaña oculta, se adapta a móvil y respeta `prefers-reduced-motion` (frame estático).
- **Componentes**: tarjetas de investigación, noticias (destacada + rejilla), agenda con insignias de fecha, directorio de personal con buscador y filtros por línea, perfiles, proyectos, publicaciones, empleo desplegable, galería de vídeos, buscador global y páginas de sección.
- **Accesibilidad**: HTML semántico, `skip-link`, foco visible, `aria-*`, contraste AA, `prefers-reduced-motion`, navegación por teclado en menús/acordeones.
- **Rendimiento**: CSS y JS únicos y pequeños (~30 KB + ~10 KB), fuentes variable precargadas, imágenes `loading="lazy"` con `decoding="async"`, sin librerías externas ni rastreadores.

## Estructura

```
redesign/
├── package.json              scripts npm (content / build / preview)
├── scripts/
│   ├── prepare_content.py    legacy/ → content/*.json + public/media/** (Python + Pillow + bs4)
│   └── build.mjs             generador estático sin dependencias → dist/
├── content/                  datos generados y versionados (JSON)
├── public/                   recursos estáticos que se copian a dist/
│   ├── fonts/                Inter + Source Serif 4 (woff2 variable)
│   ├── media/                imágenes WebP, PDFs, documentos, logos y portada
│   └── .nojekyll
├── src/
│   ├── styles/main.css       sistema de diseño completo
│   ├── scripts/main.js       menús, filtros de personal, buscador
│   └── favicon.svg
└── dist/                     salida del build (ignorada en git)
```

## Rutas principales

- `/` redirige a `/es-es/` (portada en español). `/es-es/` y `/en-us/`: portadas.
- Secciones con sus rutas heredadas en minúsculas: `/es-es/acerca-del-ifca/…`, `/es-es/investigacion/…`, `/es-es/transferencia-de-tecnologia/…`, `/es-es/educacion-y-divulgacion/…`, `/es-es/seminarios-y-congresos/…`, `/es-es/formacion/…`, `/es-es/comunicacion/…` y equivalentes `/en-us/…`.
- Portadas de sección generadas: `/es-es/investigacion/`, `/es-es/acerca-del-ifca/`, `/es-es/mdm/`, `/es-es/formacion/`, `/en-us/communication/`, etc.
- Noticias: `/es-es/news/` (+ `pagina/N/`) y `/es-es/news/<slug>/`; `/en-us/news/` (+ `page/N/`).
- Personal: `/es-es/acerca-del-ifca/personal/` (directorio con `?area=…`) y `/es-es/personal/<id>/`; `/en-us/about-ifca/staff/` y `/en-us/staff/<id>/`.
- Agenda: `/es-es/seminarios-y-congresos/` (+ `pagina/N/`) y `/es-es/seminarios/<id>/`; `/en-us/seminars-and-workshops/` y `/en-us/seminars/<id>/`.
- Proyectos: `/es-es/proyectos/` y `/es-es/proyectos/<id>/`; `/en-us/projects/`.
- Publicaciones: `/es-es/publicaciones/` (+ ficha), `/en-us/publications/`.
- Empleo: `/es-es/formacion/empleo-y-becas/`, `/en-us/training-and-employment/job-openings/`.
- Vídeos: `/es-es/comunicacion/videos/`, `/en-us/communication/videos/`.
- Buscador: `/es-es/buscar/?q=…`, `/en-us/search/?q=…` (índice estático `search-index.json`).
- Archivo histórico: `/archivo/`, `/archivo/ecfalc2016/…`, `/archivo/magistrales2017/…`.
- Compatibilidad con URLs antiguas con query: `es-es/member?exp=1`, `seminar?exp=…`, `project?exp=…` se redirigen con JS a la nueva ficha equivalente.

## Flujo de contenido (legacy → redesign)

`legacy/` es solo lectura y **no se sube al repositorio** (pesa ~4,5 GB y tiene archivos >100 MB; ver `.gitignore`). El contenido y los recursos ya están volcados en `redesign/content/` y `redesign/public/media/`, por lo que **GitHub Actions solo necesita Node** para construir la web.

Para regenerar el contenido desde `legacy/` (local, requiere Python 3.9+, `beautifulsoup4`, `lxml`, `Pillow`):

```bash
python3 scripts/prepare_content.py
```

Qué hace:

1. Mapea las páginas antiguas (incluidas URLs amigables y `.aspx`) a rutas limpias, eliminando duplicados y páginas basura.
2. Limpia el HTML enriquecido de SharePoint (estilos inline, webparts heredados, tablas de fallback) y reescribe enlaces e imágenes a rutas internas `/media/...` y nuevas rutas.
3. Convierte las imágenes referenciadas a WebP optimizado (máx. 1500 px, calidad 78; fotos de personal a 600 px) y copia PDFs/documentos (límite 45 MB por archivo; los vídeos no se copian y enlazan a YouTube o al servidor original).
4. Genera `content/*.json`:
   - `site.json`, `nav.json`, `pages.json` (páginas genéricas, portadas y líneas de investigación enriquecidas con personal/proyectos)
   - `news.json`, `members.json`, `seminars.json`, `projects.json`, `publications.json`, `jobs.json`, `videos.json`, `archive.json`

### Build

```bash
node scripts/build.mjs                       # BASE_PATH=/ (por defecto)
BASE_PATH=/ifca-web/ SITE_URL=https://usuario.github.io node scripts/build.mjs
python3 -m http.server 4321 -d dist          # previsualizar en local
```

El build genera todas las rutas como `ruta/index.html`, calcula `sitemap.xml`, `robots.txt`, `search-index.json`, `404.html` y prefija todos los enlaces internos con `BASE_PATH` para funcionar en páginas de proyecto de GitHub Pages (`https://usuario.github.io/<repo>/`).

## Despliegue en GitHub Pages

El workflow está en `.github/workflows/deploy-pages.yml` (raíz del repo):

1. En GitHub: **Settings → Pages → Source: GitHub Actions**.
2. Sube el repositorio con `redesign/` (y el workflow). `legacy/` queda fuera por `.gitignore`.
3. Cada push a `main` que toque `redesign/**` construye con Node 20 y publica `redesign/dist` con `actions/deploy-pages`.
4. El workflow calcula automáticamente `BASE_PATH` (`/` si el repo es `usuario.github.io`, `/<repo>/` si es un proyecto) y `SITE_URL` (`https://<usuario>.github.io`). Para dominio propio, edita `SITE_URL` en el workflow o en **Settings → Pages → Custom domain**.

> Si en el futuro se quiere regenerar contenido dentro de Actions, habría que descargar `legacy/` como artefacto externo (no cabe en el repo) y ejecutar `prepare_content.py` antes del build; el build actual no lo necesita.

## Notas y limitaciones

- Los **vídeos** (MP4/WMV, ~1,6 GB en el scraping) no se copian; se enlazan a YouTube o al archivo original. Las miniaturas de YouTube son externas (`i.ytimg.com`) y se ocultan si no cargan.
- Los **enlaces externos** (DOI, ADS, YouTube, redes, webs de colaboradores, documentos restringidos) se conservan como enlaces al destino original.
- 60 de las 121 personas no tenían fotografía disponible en el scraping: se muestra un avatar con iniciales.
- 128 referencias del contenido antiguo apuntaban a recursos inexistentes (404) y se mantienen como enlace externo a la web antigua.
- Los **PDFs y documentos** referenciados por el contenido sí se incluyen en `public/media/` (por eso el sitio ocupa ~430 MB, dentro del límite de 1 GB de GitHub Pages).
- El contenido editorial (textos, noticias, descripciones) es el de la web antigua, limpiado y maquetado con el nuevo sistema de diseño; las fechas de «próximos eventos» se calculan en tiempo de build a partir de los datos.
- Las fuentes *Inter* y *Source Serif 4* se distribuyen bajo SIL Open Font License.
