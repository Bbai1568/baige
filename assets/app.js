(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var safeUrl = function (u) {
    try { var p = new URL(u, location.href); return /^https?:$/.test(p.protocol) ? p.href : '#'; }
    catch (e) { return '#'; }
  };
  var PAGE_SIZE = 9999;
  var SHARE_CODE = new URLSearchParams(location.search).get('sharecode') || '';
  function freshUrl(file) {
    var url = './' + file + '?t=' + Date.now();
    if (SHARE_CODE) url += '&sharecode=' + encodeURIComponent(SHARE_CODE);
    return url;
  }

  var state = {
    data: null,
    version: '',
    category: 'all',
    platform: 'all',
    sort: 'original',
    query: '',
    favOnly: false,
    page: 1,
    bannerIndex: 0,
    favorites: []
  };

  try { state.favorites = JSON.parse(localStorage.getItem('toolbox-favorites') || '[]') || []; } catch (e) { state.favorites = []; }

  function readBoot() {
    var el = document.getElementById('boot-data');
    if (!el) return null;
    try { return JSON.parse(el.textContent); } catch (e) { return null; }
  }

  function applyData(data, silent) {
    if (!data || !Array.isArray(data.resources)) return;
    state.data = data;
    state.version = data.site && data.site.version || '';
    renderAll();
    if (!silent) {
      var pill = $('#hero-updated');
      if (pill) pill.textContent = '实时同步 · ' + ((data.site && data.site.updatedAt) || '刚刚');
    }
  }

  function fetchDataNow() {
    return fetch(freshUrl('data.json'), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (data) { applyData(data, false); })
      .catch(function () {});
  }

  var lastCheck = 0;
  function fetchLatest(checkOnly) {
    var now = Date.now();
    if (now - lastCheck < 10000) return Promise.resolve();
    lastCheck = now;
    return fetch(freshUrl('version.json'), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (v) {
        if (!v || !v.version) return;
        if (state.version && v.version !== state.version) {
          showUpdateToast(v.notice || '发现新资源，点击立即刷新');
          if (!checkOnly) return fetchDataNow();
        }
      })
      .catch(function () {});
  }

  var toastTimer = null;
  function showUpdateToast(msg) {
    var toast = $('#update-toast');
    if (!toast) return;
    $('#update-toast-text').textContent = msg;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove('show'); }, 12000);
  }

  function renderHeader() {
    var site = state.data.site || {};
    $('#brand-name').textContent = site.name || '白哥工具箱';
    $('#brand-slogan').textContent = site.slogan || '';
    document.title = (site.name || '白哥工具箱') + ' - ' + (site.slogan || '资源库');
    var meta = $('meta[name="description"]');
    if (meta) meta.setAttribute('content', site.description || '');
    $('#hero-updated').textContent = '实时同步 · ' + (site.updatedAt || '刚刚');
    $('#footer-name').textContent = site.name || '白哥工具箱';
  }

  function renderQuickCategories() {
    var cats = state.data.categories || [];
    $('#quick-categories').innerHTML = cats.map(function (c) {
      return '<button type="button" class="quick-category-chip' + (state.category === c.id ? ' active' : '') +
        '" data-category="' + esc(c.id) + '" data-tone="' + esc(c.tone || 'all') + '" title="' + esc(c.description || '') + '">' +
        '<span class="quick-category-icon">' + esc(c.emoji || '✨') + '</span><span>' + esc(c.label) + '</span></button>';
    }).join('');
    $$('#header-nav .nav-link').forEach(function (b) {
      b.classList.toggle('active', b.dataset.category === state.category);
    });
  }

  function renderBanners() {
    var slides = state.data.banners || [];
    if (!slides.length) { $('#banner-wrap').style.display = 'none'; return; }
    $('#banner-track').innerHTML = slides.map(function (s) {
      return '<div class="banner-slide" data-tone="' + esc(s.tone || 'warm') + '">' +
        '<span class="banner-eyebrow">' + esc(s.eyebrow || '') + '</span>' +
        '<h2>' + esc(s.title || '') + '</h2>' +
        '<p>' + esc(s.subtitle || '') + '</p>' +
        '<button type="button" class="banner-action" data-banner-category="' + esc(s.category || 'all') + '">' + esc(s.action || '查看') + ' →</button>' +
        '</div>';
    }).join('');
    $('#banner-dots').innerHTML = slides.map(function (_, i) {
      return '<button type="button" class="banner-dot' + (i === 0 ? ' active' : '') + '" data-dot="' + i + '" aria-label="第' + (i + 1) + '张"></button>';
    }).join('');
    goBanner(0);
  }

  function goBanner(i) {
    var slides = state.data.banners || [];
    if (!slides.length) return;
    state.bannerIndex = (i + slides.length) % slides.length;
    $('#banner-track').style.transform = 'translateX(-' + (state.bannerIndex * 100) + '%)';
    $$('#banner-dots .banner-dot').forEach(function (d, idx) { d.classList.toggle('active', idx === state.bannerIndex); });
  }

  function renderPlatforms() {
    var sel = $('#platform-select');
    if (!sel) return;
    var list = state.data.platforms || [];
    sel.style.display = list.length > 1 ? '' : 'none';
    sel.innerHTML = list.map(function (p) {
      return '<option value="' + esc(p.id) + '"' + (state.platform === p.id ? ' selected' : '') + '>' + esc(p.label) + '</option>';
    }).join('');
  }

  function highlight(text, q) {
    var safe = esc(text);
    if (!q) return safe;
    var parts = q.trim().split(/\s+/).filter(Boolean).slice(0, 5);
    parts.forEach(function (p) {
      var re = new RegExp('(' + p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig');
      safe = safe.replace(re, '<mark>$1</mark>');
    });
    return safe;
  }

  function getFiltered() {
    var res = (state.data && state.data.resources) || [];
    var q = state.query.trim().toLowerCase();
    var terms = q.split(/\s+/).filter(Boolean);
    var cats = {};
    (state.data.categories || []).forEach(function (c) { cats[c.id] = c.label; });

    var list = res.filter(function (r) {
      if (!q && state.category !== 'all' && r.category !== state.category) return false;
      if (!q && state.platform !== 'all' && (!r.platforms || r.platforms.indexOf(state.platform) === -1)) return false;
      if (state.favOnly && state.favorites.indexOf(r.id) === -1) return false;
      if (terms.length) {
        var hay = [r.title, r.summary, r.type, r.bestFor, r.author, r.issue, r.code, r.alias,
          cats[r.category] || '', (r.tags || []).join(' ')].join(' ').toLowerCase();
        for (var i = 0; i < terms.length; i++) if (hay.indexOf(terms[i]) === -1) return false;
      }
      return true;
    });

    list.sort(function (a, b) {
      if (state.sort === 'original') return (a.order == null ? 9999 : a.order) - (b.order == null ? 9999 : b.order);
      if (state.sort === 'name') return String(a.title).localeCompare(String(b.title), 'zh-CN');
      if (state.sort === 'pinned') {
        var pa = a.pinned ? 1 : 0, pb = b.pinned ? 1 : 0;
        if (pa !== pb) return pb - pa;
      }
      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')) || ((b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
    });
    return list;
  }

  function isNew(updatedAt) {
    if (!updatedAt || !state.data || !state.data.site || !state.data.site.updatedAt) return false;
    return String(updatedAt).slice(0, 10) === String(state.data.site.updatedAt).slice(0, 10);
  }

  var lastGridKey = '';
  function renderFeed() {
    var list = getFiltered();
    var total = list.length;

    var catLabel = (state.data.categories || []).filter(function (c) { return c.id === state.category; })[0];
    $('#feed-title').textContent = state.query ? '搜索结果' : (catLabel ? catLabel.label : '资源列表');

    var status = $('#search-status');
    if (state.query) {
      status.classList.add('show');
      $('#search-status-text').textContent = '「' + state.query + '」找到 ' + total + ' 个相关资源';
    } else { status.classList.remove('show'); }

    if (!list.length) {
      var placeholder = state.query
        ? { title: '没有找到匹配的资源', desc: '换个关键词，或清除筛选条件再试试' }
        : { title: '敬请期待', desc: '内容正在整理中，很快与大家见面' };
      var emptyKey = 'empty:' + placeholder.title;
      if (emptyKey !== lastGridKey) {
        lastGridKey = emptyKey;
        $('#resource-grid').innerHTML = '<div class="empty-state"><strong>' + placeholder.title + '</strong>' + placeholder.desc + '</div>';
      }
      return;
    }

    var gridKey = state.query + '|' + list.map(function (r) { return r.id; }).join(',');
    if (gridKey === lastGridKey) return;
    lastGridKey = gridKey;
    $('#resource-grid').innerHTML = list.map(function (r) {
      return '<article class="resource-card" data-id="' + esc(r.id) + '">' +
        '<h3 class="card-title">' + highlight((r.issue ? r.issue + ' ' : '') + r.title, state.query) + '</h3>' +
        '</article>';
    }).join('');
  }

  function renderAll() {
    renderHeader();
    renderQuickCategories();
    renderBanners();
    renderPlatforms();
    renderFeed();
  }

  function openDetail(id) {
    var r = ((state.data && state.data.resources) || []).filter(function (x) { return x.id === id; })[0];
    if (!r) return;
    var linkList = Array.isArray(r.links) && r.links.length ? r.links : (r.link ? [{ label: '网盘链接', url: r.link, code: r.code || '' }] : []);
    var linkHtml = linkList.map(function (l, idx) {
      var url = safeUrl(l.url);
      if (!url || url === '#') return '';
      return '<div class="glass-link-card">' +
        '<div class="glass-link-label">' + esc(linkList.length > 1 ? (l.label || ('下载链接 ' + (idx + 1))) : '网盘链接') + '</div>' +
        '<div class="glass-link-url">' + esc(url) + '</div>' +
        (l.code ? '<button type="button" class="glass-code" data-copy="' + esc(l.code) + '">提取码 ' + esc(l.code) + ' · 点击复制</button>' : '') +
        '<div class="glass-actions">' +
          '<button type="button" class="glass-btn" data-copy="' + esc(url) + '">复制链接</button>' +
          '<a class="glass-btn primary" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">打开网盘 ↗</a>' +
        '</div></div>';
    }).join('');
    $('#modal-body').innerHTML =
      '<button type="button" class="modal-close" id="modal-close" aria-label="关闭">×</button>' +
      '<div class="modal-hint">点击或复制下方链接打开</div>' +
      '<h3 class="modal-head-title">' + esc((r.issue ? r.issue + ' ' : '') + r.title) + '</h3>' +
      (linkHtml || '<div class="no-link">暂无下载链接</div>');
    $('#modal-mask').classList.add('show');
    document.body.style.overflow = 'hidden';
  }

  function closeDetail() {
    $('#modal-mask').classList.remove('show');
    document.body.style.overflow = '';
  }

  function copyText(text) {
    var done = function () {
      var toast = $('#copy-toast');
      if (!toast) {
        toast = document.createElement('div');
        toast.id = 'copy-toast';
        toast.className = 'copy-toast';
        document.body.appendChild(toast);
      }
      toast.textContent = '已复制到剪贴板';
      toast.classList.add('show');
      clearTimeout(copyText._timer);
      copyText._timer = setTimeout(function () { toast.classList.remove('show'); }, 1800);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { fallbackCopy(text, done); });
    } else { fallbackCopy(text, done); }
  }

  function fallbackCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); done(); } catch (e) {}
    document.body.removeChild(ta);
  }

  function setQuery(q, focus) {
    state.query = q;
    state.page = 1;
    var input = $('#search-input');
    input.value = q;
    $('#search-clear').classList.toggle('show', !!q);
    renderFeed();
    if (focus) input.focus();
  }

  function debounce(fn, ms) {
    var t;
    return function () {
      var self = this, args = arguments;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  }

  function bindEvents() {
    var input = $('#search-input');
    input.addEventListener('input', debounce(function () {
      state.query = input.value;
      state.page = 1;
      $('#search-clear').classList.toggle('show', !!input.value);
      renderFeed();
    }, 90));

    $('#search-form').addEventListener('submit', function (e) {
      e.preventDefault();
      setQuery(input.value, false);
      $('#feed-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    $('#search-clear').addEventListener('click', function () { setQuery('', true); });
    $('#clear-search').addEventListener('click', function () { setQuery('', false); });

    document.addEventListener('click', function (e) {
      var t = e.target;
      var copyBtn = t.closest('[data-copy]');
      if (copyBtn) {
        copyText(copyBtn.dataset.copy || '');
        return;
      }

      var catBtn = t.closest('[data-category]');
      if (catBtn) {
        state.category = catBtn.dataset.category;
        state.favOnly = false; state.page = 1;
        setQuery('', false);
        renderQuickCategories();
        window.scrollTo(0, 0);
        return;
      }

      var bannerCat = t.closest('[data-banner-category]');
      if (bannerCat) {
        state.category = bannerCat.dataset.bannerCategory;
        state.favOnly = false; state.page = 1;
        setQuery('', false);
        renderQuickCategories();
        window.scrollTo(0, 0);
        return;
      }

      var dot = t.closest('[data-dot]');
      if (dot) { goBanner(Number(dot.dataset.dot)); return; }
      if (t.closest('#banner-prev')) { goBanner(state.bannerIndex - 1); return; }
      if (t.closest('#banner-next')) { goBanner(state.bannerIndex + 1); return; }

      var card = t.closest('.resource-card');
      if (card && !t.closest('a') && !t.closest('button')) { openDetail(card.dataset.id); return; }

      if (t.closest('#modal-close') || t.id === 'modal-mask') { closeDetail(); return; }
      if (t.closest('#header-search-btn')) { focusSearch(); return; }
      if (t.closest('#update-refresh')) {
        $('#update-toast').classList.remove('show');
        fetchDataNow();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (t.closest('#update-close')) { $('#update-toast').classList.remove('show'); return; }
    });

    $('#home-btn').addEventListener('click', function () {
      state.category = 'all';
      state.platform = 'all';
      state.query = '';
      $('#search-input').value = '';
      $('#search-clear').classList.remove('show');
      renderQuickCategories();
      renderFeed();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closeDetail(); $('#update-toast').classList.remove('show'); }
      if ((e.key === '/' && !/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
        e.preventDefault(); focusSearch();
      }
    });

    var bannerTimer = setInterval(function () {
      if (state.data && state.data.banners && state.data.banners.length > 1) goBanner(state.bannerIndex + 1);
    }, 6000);
    var wrap = $('#banner-wrap');
    wrap.addEventListener('mouseenter', function () { clearInterval(bannerTimer); });
    wrap.addEventListener('mouseleave', function () {
      bannerTimer = setInterval(function () { goBanner(state.bannerIndex + 1); }, 6000);
    });

    setInterval(function () { fetchLatest(true); }, 60000);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') fetchLatest(true); });
    window.addEventListener('online', function () { fetchLatest(true); });
  }

  function focusSearch() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(function () { $('#search-input').focus({ preventScroll: true }); }, 180);
  }

  function init() {
    var boot = readBoot();
    if (boot) applyData(boot, true);
    bindEvents();
    fetchLatest(false);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
