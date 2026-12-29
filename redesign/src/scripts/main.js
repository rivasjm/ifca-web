/* IFCA — nueva web · interacciones (sin dependencias) */
(function () {
  'use strict';
  var base = (document.body && document.body.dataset.base) || '/';
  var lang = (document.body && document.body.dataset.lang) || 'es';

  // ---------- cabecera: sombra al hacer scroll ----------
  var header = document.getElementById('site-header');
  if (header) {
    var onScroll = function () {
      header.classList.toggle('is-scrolled', window.scrollY > 8);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  // ---------- menú móvil ----------
  var menuBtn = document.querySelector('.menu-btn');
  var mobileNav = document.getElementById('mobile-nav');
  if (menuBtn && mobileNav) {
    var setMenu = function (open) {
      mobileNav.hidden = !open;
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      menuBtn.innerHTML = open
        ? '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>'
        : '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
    };
    menuBtn.addEventListener('click', function () {
      setMenu(mobileNav.hidden);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !mobileNav.hidden) {
        setMenu(false);
        menuBtn.focus();
      }
    });
    mobileNav.addEventListener('click', function (e) {
      var a = e.target.closest('a');
      if (a) setMenu(false);
    });
  }

  // ---------- menús desplegables escritorio ----------
  var navGroups = Array.prototype.slice.call(document.querySelectorAll('.nav-group.has-children'));
  navGroups.forEach(function (group) {
    var btn = group.querySelector('.nav-caret');
    if (!btn) return;
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      var wasOpen = group.classList.contains('open');
      navGroups.forEach(function (g) {
        g.classList.remove('open');
        var b = g.querySelector('.nav-caret');
        if (b) b.setAttribute('aria-expanded', 'false');
      });
      if (!wasOpen) {
        group.classList.add('open');
        btn.setAttribute('aria-expanded', 'true');
      }
    });
  });
  document.addEventListener('click', function (e) {
    if (!e.target.closest('.nav-group')) {
      navGroups.forEach(function (g) {
        g.classList.remove('open');
        var b = g.querySelector('.nav-caret');
        if (b) b.setAttribute('aria-expanded', 'false');
      });
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      navGroups.forEach(function (g) {
        g.classList.remove('open');
        var b = g.querySelector('.nav-caret');
        if (b) b.setAttribute('aria-expanded', 'false');
      });
    }
  });

  // ---------- directorio de personal ----------
  var directory = document.querySelector('[data-directory]');
  if (directory) {
    var grid = document.querySelector('[data-staff-grid]');
    var items = grid ? Array.prototype.slice.call(grid.querySelectorAll('[data-member]')) : [];
    var searchInput = directory.querySelector('[data-staff-search]');
    var chips = Array.prototype.slice.call(directory.querySelectorAll('.filter-chip'));
    var countEl = directory.querySelector('[data-staff-count]');
    var emptyEl = document.querySelector('[data-staff-empty]');
    var activeArea = '';
    var labels = lang === 'es'
      ? { count: function (n, total) { return n + ' de ' + total + ' personas'; } }
      : { count: function (n, total) { return n + ' of ' + total + ' people'; } };

    var urlArea = new URLSearchParams(window.location.search).get('area');
    if (urlArea) {
      activeArea = urlArea;
      chips.forEach(function (c) {
        var on = c.dataset.area === urlArea;
        c.classList.toggle('is-active', on);
        c.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    function applyFilter() {
      var q = (searchInput ? searchInput.value : '').trim().toLowerCase();
      var visible = 0;
      items.forEach(function (item) {
        var areas = (item.dataset.areas || '').split(/\s+/);
        var areaOk = !activeArea || areas.indexOf(activeArea) !== -1;
        var textOk = !q || (item.dataset.name || '').indexOf(q) !== -1;
        var show = areaOk && textOk;
        item.hidden = !show;
        if (show) visible++;
      });
      if (countEl) countEl.textContent = labels.count(visible, items.length);
      if (emptyEl) emptyEl.hidden = visible !== 0;
    }
    if (searchInput) searchInput.addEventListener('input', applyFilter);
    chips.forEach(function (chip) {
      chip.addEventListener('click', function () {
        activeArea = chip.dataset.area || '';
        chips.forEach(function (c) {
          var on = c === chip;
          c.classList.toggle('is-active', on);
          c.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        try {
          var url = new URL(window.location.href);
          if (activeArea) url.searchParams.set('area', activeArea); else url.searchParams.delete('area');
          window.history.replaceState({}, '', url);
        } catch (err) {}
        applyFilter();
      });
    });
    applyFilter();
  }

  // ---------- buscador estático ----------
  var searchForm = document.querySelector('[data-search-form]');
  if (searchForm) {
    var form = searchForm;
    var input = form.querySelector('input[type="search"]') || document.getElementById('q');
    var resultsEl = document.querySelector('[data-search-results]');
    var countText = document.querySelector('[data-search-count]');
    var hintEl = document.querySelector('[data-search-hint]');
    var indexPromise = null;
    var strings = lang === 'es'
      ? { results: function (n) { return n + (n === 1 ? ' resultado' : ' resultados'); }, no: 'No se han encontrado resultados.', hint: 'Escribe al menos dos caracteres para buscar.', kinds: { page: 'Página', section: 'Sección', news: 'Noticia', staff: 'Personal', event: 'Evento', project: 'Proyecto', publication: 'Publicación', jobs: 'Empleo' } }
      : { results: function (n) { return n + (n === 1 ? ' result' : ' results'); }, no: 'No results found.', hint: 'Type at least two characters to search.', kinds: { page: 'Page', section: 'Section', news: 'News', staff: 'Staff', event: 'Event', project: 'Project', publication: 'Publication', jobs: 'Jobs' } };

    function esc(s) {
      return String(s || '').replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
      });
    }
    function loadIndex() {
      if (!indexPromise) {
        indexPromise = fetch(base + 'search-index.json').then(function (r) { return r.json(); }).catch(function () { return []; });
      }
      return indexPromise;
    }
    function renderResults(query, docs) {
      var q = query.trim().toLowerCase();
      if (q.length < 2) {
        resultsEl.innerHTML = '';
        countText.textContent = '';
        if (hintEl) hintEl.hidden = false;
        return;
      }
      if (hintEl) hintEl.hidden = true;
      var terms = q.split(/\s+/).filter(Boolean);
      var scored = [];
      docs.forEach(function (d) {
        if (d.lang !== lang) return;
        var title = (d.title || '').toLowerCase();
        var hay = (title + ' ' + (d.excerpt || '') + ' ' + (d.section || '') + ' ' + (d.text || '')).toLowerCase();
        var ok = terms.every(function (t) { return hay.indexOf(t) !== -1; });
        if (!ok) return;
        var score = 0;
        terms.forEach(function (t) {
          if (title.indexOf(t) !== -1) score += 10;
          if ((d.title || '').toLowerCase().indexOf(q) !== -1) score += 8;
        });
        score += (d.text || '').toLowerCase().split(q).length - 1;
        scored.push({ d: d, score: score });
      });
      scored.sort(function (a, b) { return b.score - a.score || (a.d.title || '').localeCompare(b.d.title || ''); });
      var top = scored.slice(0, 60);
      countText.textContent = strings.results(scored.length);
      if (!top.length) {
        resultsEl.innerHTML = '<p class="empty-note">' + esc(strings.no) + '</p>';
        return;
      }
      resultsEl.innerHTML = top.map(function (r) {
        var d = r.d;
        var kind = strings.kinds[d.kind] || d.kind || '';
        var href = base + String(d.route || '').replace(/^\/+/, '');
        var meta = kind;
        if (d.section && d.section.toLowerCase() !== kind.toLowerCase() && d.kind !== 'news') meta += ' · ' + d.section;
        return '<a class="search-result" href="' + href + '">' +
          '<span class="search-result__meta">' + esc(meta) + '</span>' +
          '<h3>' + esc(d.title) + '</h3>' +
          (d.excerpt ? '<p>' + esc(d.excerpt) + '</p>' : '') +
          '</a>';
      }).join('');
    }
    var currentQuery = new URLSearchParams(window.location.search).get('q') || '';
    if (input && currentQuery) input.value = currentQuery;
    if (currentQuery) {
      loadIndex().then(function (docs) { renderResults(currentQuery, docs); });
    }
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!input) return;
      var q = input.value.trim();
      try {
        var url = new URL(window.location.href);
        if (q) url.searchParams.set('q', q); else url.searchParams.delete('q');
        window.history.replaceState({}, '', url);
      } catch (err) {}
      loadIndex().then(function (docs) { renderResults(q, docs); });
    });
    if (input) {
      var timer = null;
      input.addEventListener('input', function () {
        clearTimeout(timer);
        timer = setTimeout(function () {
          var q = input.value.trim();
          loadIndex().then(function (docs) { renderResults(q, docs); });
        }, 180);
      });
    }
  }

  // ---------- fondo científico animado (auroras difuminadas y velos de luz) ----------
  (function initScienceBackgrounds() {
    var canvases = Array.prototype.slice.call(document.querySelectorAll('canvas[data-science-bg]'));
    if (!canvases.length) return;
    var reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    canvases.forEach(function (canvas) {
      var ctx = canvas.getContext && canvas.getContext('2d');
      if (!ctx) return;
      var variant = canvas.getAttribute('data-science-bg') || 'hero';
      var parent = canvas.parentElement;
      var W = 0, H = 0, dpr = 1, blobs = [], ribbons = [], dust = [], seed = 2.3;
      function rand() { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }
      function setup() {
        var rect = parent.getBoundingClientRect();
        W = Math.max(320, rect.width); H = Math.max(240, rect.height);
        dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
        canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        var small = W < 720;
        seed = 2.3;
        // grandes manchas de luz (auroras/nebulosas) que se desplazan y respiran muy despacio
        var palette = variant === 'light'
          ? [
              { c: '120, 225, 230', a: 0.34 },
              { c: '210, 245, 240', a: 0.26 },
              { c: '235, 205, 140', a: 0.16 },
              { c: '20, 95, 110', a: 0.30 }
            ]
          : [
              { c: '18, 142, 148', a: 0.42 },
              { c: '34, 96, 168', a: 0.36 },
              { c: '60, 190, 196', a: 0.22 },
              { c: '196, 150, 70', a: 0.12 }
            ];
        blobs = palette.map(function (p, i) {
          return {
            c: p.c, a: p.a * (small ? 0.75 : 1),
            x: [0.82, 0.24, 0.58, 0.92][i],
            y: [0.24, 0.86, 0.82, 0.62][i],
            r: (small ? 0.52 : 0.46) + rand() * 0.26,
            ax: 0.06 + rand() * 0.08, ay: 0.05 + rand() * 0.07,
            sx: 0.035 + rand() * 0.035, sy: 0.03 + rand() * 0.04,
            px: rand() * Math.PI * 2, py: rand() * Math.PI * 2,
            squash: 0.62 + rand() * 0.5,
            rot: rand() * Math.PI, rs: (rand() - 0.5) * 0.03
          };
        });
        ribbons = [
          { y: 0.58, amp: 0.10, k: 1.6, sp: 0.11, w: small ? 70 : 110, c: '143, 214, 220', a: variant === 'light' ? 0.10 : 0.13, ph: 0.4 },
          { y: 0.72, amp: 0.08, k: 2.1, sp: -0.08, w: small ? 60 : 95, c: variant === 'light' ? '255, 255, 255' : '80, 170, 220', a: variant === 'light' ? 0.08 : 0.10, ph: 2.2 }
        ];
        dust = [];
        var n = small ? 14 : 26;
        for (var i = 0; i < n; i++) {
          var ang = rand() * Math.PI * 2;
          dust.push({
            x: rand() * W, y: rand() * H,
            vx: Math.cos(ang) * (0.008 + rand() * 0.018), vy: Math.sin(ang) * (0.006 + rand() * 0.014),
            r: 1.2 + rand() * 2.4, a: 0.05 + rand() * 0.12,
            ph: rand() * Math.PI * 2, sp: 0.25 + rand() * 0.5,
            gold: rand() < 0.14
          });
        }
      }
      function draw(time) {
        ctx.clearRect(0, 0, W, H);
        var m = Math.max(W, H);
        ctx.globalCompositeOperation = variant === 'light' ? 'source-over' : 'lighter';
        // manchas de luz difuminadas
        for (var i = 0; i < blobs.length; i++) {
          var b = blobs[i];
          var x = (b.x + Math.sin(time * b.sx + b.px) * b.ax) * W;
          var y = (b.y + Math.cos(time * b.sy + b.py) * b.ay) * H;
          var r = b.r * m * (0.92 + 0.10 * Math.sin(time * 0.05 + b.px));
          var pulse = 0.85 + 0.15 * Math.sin(time * 0.07 + b.py);
          var alpha = b.a * pulse;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(b.rot + time * b.rs);
          ctx.scale(1, b.squash);
          var g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
          g.addColorStop(0, 'rgba(' + b.c + ', ' + alpha.toFixed(3) + ')');
          g.addColorStop(0.42, 'rgba(' + b.c + ', ' + (alpha * 0.55).toFixed(3) + ')');
          g.addColorStop(0.75, 'rgba(' + b.c + ', ' + (alpha * 0.16).toFixed(3) + ')');
          g.addColorStop(1, 'rgba(' + b.c + ', 0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        }
        // velos/ondas de luz muy suaves
        ctx.lineCap = 'round';
        for (var k = 0; k < ribbons.length; k++) {
          var rb = ribbons[k];
          ctx.beginPath();
          for (var xStep = -40; xStep <= W + 40; xStep += 24) {
            var u = xStep / W;
            var yy = rb.y * H + Math.sin(u * Math.PI * rb.k + time * rb.sp + rb.ph) * rb.amp * H + Math.sin(u * Math.PI * rb.k * 0.47 - time * rb.sp * 0.6) * rb.amp * H * 0.38;
            if (xStep === -40) ctx.moveTo(xStep, yy); else ctx.lineTo(xStep, yy);
          }
          var lg = ctx.createLinearGradient(0, 0, W, 0);
          lg.addColorStop(0, 'rgba(' + rb.c + ', 0)');
          lg.addColorStop(0.25, 'rgba(' + rb.c + ', ' + rb.a.toFixed(3) + ')');
          lg.addColorStop(0.72, 'rgba(' + rb.c + ', ' + (rb.a * 0.75).toFixed(3) + ')');
          lg.addColorStop(1, 'rgba(' + rb.c + ', 0)');
          ctx.strokeStyle = lg;
          ctx.lineWidth = rb.w;
          ctx.stroke();
        }
        ctx.globalCompositeOperation = 'source-over';
        // polvo muy tenue (bokeh)
        for (var d = 0; d < dust.length; d++) {
          var p = dust[d];
          if (!reduced) {
            p.x += p.vx; p.y += p.vy;
            if (p.x < -20) p.x = W + 20; else if (p.x > W + 20) p.x = -20;
            if (p.y < -20) p.y = H + 20; else if (p.y > H + 20) p.y = -20;
          }
          var tw = reduced ? 1 : (0.55 + 0.45 * Math.sin(time * p.sp + p.ph));
          var al = p.a * tw;
          var col = p.gold ? '226, 179, 86' : '200, 238, 240';
          var dg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
          dg.addColorStop(0, 'rgba(' + col + ', ' + al.toFixed(3) + ')');
          dg.addColorStop(0.4, 'rgba(' + col + ', ' + (al * 0.45).toFixed(3) + ')');
          dg.addColorStop(1, 'rgba(' + col + ', 0)');
          ctx.fillStyle = dg;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
        }
      }
      var running = false, visible = true, raf = 0, last = 0, t = 0;
      function frame(now) {
        raf = 0;
        if (!running) return;
        var dt = Math.min(0.05, (now - last) / 1000 || 0.016);
        last = now; t += dt;
        draw(t);
        raf = window.requestAnimationFrame(frame);
      }
      function start() {
        if (reduced || running || !visible || document.hidden) return;
        running = true; last = performance.now();
        raf = window.requestAnimationFrame(frame);
      }
      function stop() { running = false; if (raf) window.cancelAnimationFrame(raf); raf = 0; }
      setup(); draw(0);
      if (!reduced) {
        if ('IntersectionObserver' in window) {
          var io = new IntersectionObserver(function (entries) { visible = entries[0].isIntersecting; if (visible) start(); else stop(); }, { threshold: 0.01 });
          io.observe(parent);
        }
        document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else if (visible) start(); });
        var resizeTimer = null;
        window.addEventListener('resize', function () { clearTimeout(resizeTimer); resizeTimer = setTimeout(function () { stop(); setup(); draw(t); start(); }, 160); });
        start();
      }
    });
  })();

  // ---------- miniaturas YouTube: ocultar si fallan ----------
  Array.prototype.forEach.call(document.querySelectorAll('.video-card__thumb img, .video-item__thumb img'), function (img) {
    img.addEventListener('error', function () {
      img.style.display = 'none';
    });
  });
})();
