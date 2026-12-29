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

  // ---------- miniaturas YouTube: ocultar si fallan ----------
  Array.prototype.forEach.call(document.querySelectorAll('.video-card__thumb img, .video-item__thumb img'), function (img) {
    img.addEventListener('error', function () {
      img.style.display = 'none';
    });
  });
})();
