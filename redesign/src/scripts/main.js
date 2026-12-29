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

  // ---------- fondo científico animado (constelaciones + órbitas) ----------
  (function initScienceBackgrounds() {
    var canvases = Array.prototype.slice.call(document.querySelectorAll('canvas[data-science-bg]'));
    if (!canvases.length) return;
    var reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    canvases.forEach(function (canvas) {
      var ctx = canvas.getContext && canvas.getContext('2d');
      if (!ctx) return;
      var variant = canvas.getAttribute('data-science-bg') || 'hero';
      var parent = canvas.parentElement;
      var W = 0, H = 0, dpr = 1, dust = [], orbits = [], seed = 1.7;
      function rand() { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }
      function setup() {
        var rect = parent.getBoundingClientRect();
        W = Math.max(320, rect.width); H = Math.max(240, rect.height);
        dpr = Math.min(window.devicePixelRatio || 1, 1.75);
        canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
        canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        var small = W < 720;
        seed = 1.7;
        var count = Math.round(Math.min(small ? 32 : 74, (W * H) / (small ? 13500 : 17000)));
        dust = [];
        for (var i = 0; i < count; i++) {
          var ang = rand() * Math.PI * 2;
          var sp = 0.012 + rand() * 0.032;
          dust.push({
            x: rand() * W, y: rand() * H,
            vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
            r: 0.55 + rand() * 1.35,
            base: 0.16 + rand() * 0.36,
            phase: rand() * Math.PI * 2,
            tw: 0.35 + rand() * 0.9,
            gold: rand() < 0.08
          });
        }
        var cx = W * (small ? 0.68 : 0.77);
        var cy = H * (small ? 0.67 : 0.44);
        var baseR = Math.min(W, H) * (small ? 0.23 : 0.37);
        var defs = [
          { rx: baseR * 1.18, ry: baseR * 0.42, rot: -0.62, rotSpeed: 0.014, speed: 0.1, color: 'teal', phase: 0.3 },
          { rx: baseR * 0.96, ry: baseR * 0.36, rot: 0.32, rotSpeed: -0.018, speed: -0.14, color: 'white', phase: 2.1 },
          { rx: baseR * 0.72, ry: baseR * 0.56, rot: 1.12, rotSpeed: 0.02, speed: 0.18, color: 'gold', phase: 4.4 }
        ];
        orbits = defs.map(function (d) {
          return {
            cx: cx, cy: cy,
            rx: small ? d.rx * 0.9 : d.rx, ry: small ? d.ry * 0.9 : d.ry,
            baseRot: d.rot, rotSpeed: d.rotSpeed, speed: d.speed, color: d.color, phase: d.phase
          };
        });
      }
      function rgbOf(color) {
        if (color === 'gold') return '226, 179, 86';
        if (color === 'teal') return '143, 214, 220';
        return '255, 255, 255';
      }
      function draw(time) {
        ctx.clearRect(0, 0, W, H);
        var dim = (variant === 'light' ? 0.62 : 1) * (W < 720 ? 0.62 : 1);
        var i, j;
        for (i = 0; i < dust.length; i++) {
          var p = dust[i];
          if (!reduced) {
            p.x += p.vx; p.y += p.vy;
            if (p.x < -12) p.x = W + 12; else if (p.x > W + 12) p.x = -12;
            if (p.y < -12) p.y = H + 12; else if (p.y > H + 12) p.y = -12;
          }
        }
        // constelaciones: líneas finas entre partículas cercanas
        var maxD = W < 720 ? 94 : 132;
        var maxD2 = maxD * maxD;
        ctx.lineWidth = 0.7;
        for (i = 0; i < dust.length; i++) {
          for (j = i + 1; j < dust.length; j++) {
            var dx = dust[i].x - dust[j].x, dy = dust[i].y - dust[j].y;
            var d2 = dx * dx + dy * dy;
            if (d2 < maxD2) {
              var a = (1 - Math.sqrt(d2) / maxD) * 0.11 * dim;
              ctx.strokeStyle = 'rgba(143, 214, 220, ' + a.toFixed(3) + ')';
              ctx.beginPath(); ctx.moveTo(dust[i].x, dust[i].y); ctx.lineTo(dust[j].x, dust[j].y); ctx.stroke();
            }
          }
        }
        // polvo estelar titilante
        for (i = 0; i < dust.length; i++) {
          var q = dust[i];
          var tw = reduced ? 1 : (0.62 + 0.38 * Math.sin(time * q.tw + q.phase));
          var al = q.base * tw * dim;
          var col = q.gold ? '217, 164, 65' : (i % 3 === 0 ? '143, 214, 220' : '255, 255, 255');
          ctx.fillStyle = 'rgba(' + col + ', ' + al.toFixed(3) + ')';
          ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2); ctx.fill();
        }
        // sistema orbital: anillos elípticos con partículas y estela
        for (var o = 0; o < orbits.length; o++) {
          var orb = orbits[o];
          var rot = orb.baseRot + (reduced ? 0 : time * orb.rotSpeed);
          var core = rgbOf(orb.color);
          ctx.save();
          ctx.translate(orb.cx, orb.cy);
          ctx.rotate(rot);
          ctx.strokeStyle = 'rgba(' + core + ', ' + ((orb.color === 'gold' ? 0.13 : 0.1) * dim).toFixed(3) + ')';
          ctx.lineWidth = 1.1;
          ctx.beginPath(); ctx.ellipse(0, 0, orb.rx, orb.ry, 0, 0, Math.PI * 2); ctx.stroke();
          var theta = orb.phase + (reduced ? 0 : time * orb.speed);
          var trailLen = 0.55;
          for (var s = 0; s < 14; s++) {
            var t1 = theta - trailLen * (s / 14), t2 = theta - trailLen * ((s + 1) / 14);
            var ta = (1 - s / 14) * 0.34 * dim;
            ctx.strokeStyle = 'rgba(' + core + ', ' + ta.toFixed(3) + ')';
            ctx.lineWidth = 1.7;
            ctx.beginPath(); ctx.ellipse(0, 0, orb.rx, orb.ry, 0, t1, t2); ctx.stroke();
          }
          var px = Math.cos(theta) * orb.rx, py = Math.sin(theta) * orb.ry;
          var halo = ctx.createRadialGradient(px, py, 0, px, py, 15);
          halo.addColorStop(0, 'rgba(' + core + ', ' + (0.75 * dim).toFixed(3) + ')');
          halo.addColorStop(1, 'rgba(' + core + ', 0)');
          ctx.fillStyle = halo;
          ctx.beginPath(); ctx.arc(px, py, 15, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = 'rgba(' + core + ', ' + Math.min(1, 0.92 * dim).toFixed(3) + ')';
          ctx.beginPath(); ctx.arc(px, py, 2.4, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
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
        running = true;
        last = performance.now();
        raf = window.requestAnimationFrame(frame);
      }
      function stop() {
        running = false;
        if (raf) window.cancelAnimationFrame(raf);
        raf = 0;
      }
      setup();
      draw(0);
      if (!reduced) {
        if ('IntersectionObserver' in window) {
          var io = new IntersectionObserver(function (entries) {
            visible = entries[0].isIntersecting;
            if (visible) start(); else stop();
          }, { threshold: 0.02 });
          io.observe(parent);
        }
        document.addEventListener('visibilitychange', function () {
          if (document.hidden) stop(); else if (visible) start();
        });
        var resizeTimer = null;
        window.addEventListener('resize', function () {
          clearTimeout(resizeTimer);
          resizeTimer = setTimeout(function () { stop(); setup(); draw(t); start(); }, 150);
        });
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
