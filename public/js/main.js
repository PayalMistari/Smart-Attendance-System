/* =====================================================================
   SmartFace - main.js
   Shared helpers: API client, session, toast, animations, and navbar.
   ===================================================================== */
(function () {
  'use strict';

  const TOKEN_KEY = 'smartface.token';
  const USER_KEY = 'smartface.user';

  /* ------------------------------------------------------------------ */
  /* Icons                                                              */
  /* ------------------------------------------------------------------ */
  const ICONS = {
    success: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/></svg>',
    error: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v4.5M12 16h.01"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>'
  };

  /* ------------------------------------------------------------------ */
  /* Small utilities                                                    */
  /* ------------------------------------------------------------------ */
  function qs(selector, root) { return (root || document).querySelector(selector); }

  function qsa(selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)); }

  function escapeHtml(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function initials(name) {
    return String(name || '?').trim().split(/\s+/).slice(0, 2)
      .map(function (part) { return part.charAt(0).toUpperCase(); }).join('');
  }

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  /** '2026-11-14' -> '14 Nov 2026' */
  function formatDate(value) {
    if (!value) return '—';
    const parts = String(value).split('-');
    if (parts.length !== 3) return value;
    const monthIndex = parseInt(parts[1], 10) - 1;
    return parts[2] + ' ' + (MONTHS[monthIndex] || parts[1]) + ' ' + parts[0];
  }

  /** '2026-11-14' -> 'Friday' */
  function weekday(value) {
    const d = new Date(String(value) + 'T00:00:00');
    if (isNaN(d.getTime())) return '';
    return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getDay()];
  }

  /** '13:32:10' -> '1:32 PM' */
  function formatTime(value) {
    if (!value) return '—';
    const parts = String(value).split(':');
    if (parts.length < 2) return value;
    let hours = parseInt(parts[0], 10);
    const suffix = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
    return hours + ':' + parts[1] + ' ' + suffix;
  }

  function todayKey() {
    const d = new Date();
    const p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  /* ------------------------------------------------------------------ */
  /* Toast                                                              */
  /* ------------------------------------------------------------------ */
  function toast(message, type, title) {
    const kind = type || 'info';
    let stack = qs('#toast-stack');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'toast-stack';
      document.body.appendChild(stack);
    }

    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    const heading = title || (kind === 'success' ? 'Success' : kind === 'error' ? 'Error' : 'Info');
    el.innerHTML = (ICONS[kind] || ICONS.info) +
      '<div><b>' + escapeHtml(heading) + '</b><span>' + escapeHtml(message) + '</span></div>';
    stack.appendChild(el);

    setTimeout(function () {
      el.classList.add('out');
      setTimeout(function () { el.remove(); }, 300);
    }, kind === 'error' ? 5200 : 3600);
  }

  /* ------------------------------------------------------------------ */
  /* Session                                                            */
  /* ------------------------------------------------------------------ */
  function getToken() { return localStorage.getItem(TOKEN_KEY) || ''; }

  function getUser() {
    try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch (e) { return null; }
  }

  function setSession(token, user, role) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(Object.assign({}, user, { role: role })));
  }

  function clearSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }

  /* ------------------------------------------------------------------ */
  /* API client                                                         */
  /* ------------------------------------------------------------------ */
  async function api(path, options) {
    const opts = options || {};
    const headers = {};
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';

    const token = getToken();
    if (token && opts.auth !== false) headers['Authorization'] = 'Bearer ' + token;

    let res;
    try {
      res = await fetch('/api' + path, {
        method: opts.method || 'GET',
        headers: headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined
      });
    } catch (e) {
      const netError = new Error('Could not connect to the server. Open RUN.bat and keep the SmartFace window open.');
      netError.status = 0;
      throw netError;
    }

    let data = {};
    try { data = await res.json(); } catch (e) { data = {}; }

    if (!res.ok || data.ok === false) {
      const error = new Error(data.message || ('Request failed (' + res.status + ')'));
      error.status = res.status;
      error.data = data;
      throw error;
    }
    return data;
  }

  /** Login-page guard: redirects to login if the session expires. */
  async function guardedApi(path, options, loginPage) {
    try {
      return await api(path, options);
    } catch (error) {
      if (error.status === 401 || error.status === 403) {
        clearSession();
        toast(error.message, 'error', 'Session Expired');
        setTimeout(function () { window.location.replace(loginPage); }, 1200);
      }
      throw error;
    }
  }

  /** Role guard - checks the session when a page loads. */
  function requireRole(role, redirectTo) {
    const user = getUser();
    if (!getToken() || !user || user.role !== role) {
      window.location.replace(redirectTo || (role === 'admin' ? 'admin-login.html' : 'student-login.html'));
      return null;
    }
    return user;
  }

  async function logout(redirectTo, role) {
    const path = role === 'admin' ? '/admin/logout' : role === 'student' ? '/student/logout' : null;
    if (path) {
      try { await api(path, { method: 'POST' }); } catch (e) { /* The local session is still cleared below. */ }
    }
    clearSession();
    window.location.replace(redirectTo || 'index.html');
  }

  /* ------------------------------------------------------------------ */
  /* UI: navbar                                                         */
  /* ------------------------------------------------------------------ */
  function initNavbar() {
    const navbar = qs('#navbar');
    if (navbar) {
      const onScroll = function () {
        navbar.classList.toggle('scrolled', window.scrollY > 40);
      };
      onScroll();
      window.addEventListener('scroll', onScroll, { passive: true });
    }

    const toggle = qs('#navToggle');
    const links = qs('#navLinks');
    const actions = qs('#navActions');
    if (toggle && links) {
      toggle.addEventListener('click', function () {
        const open = toggle.classList.toggle('open');
        toggle.setAttribute('aria-expanded', String(open));
        links.classList.toggle('open', open);
        if (actions) actions.classList.toggle('open', open);
      });
      qsa('a', links).forEach(function (a) {
        a.addEventListener('click', function () {
          toggle.classList.remove('open');
          links.classList.remove('open');
          if (actions) actions.classList.remove('open');
        });
      });
    }

    /* Scroll-spy */
    const sections = qsa('section[id]');
    const navLinks = qsa('#navLinks a');
    if (sections.length && navLinks.length) {
      const spy = function () {
        const y = window.scrollY + window.innerHeight * 0.32;
        let current = sections[0].id;
        sections.forEach(function (s) { if (s.offsetTop <= y) current = s.id; });
        navLinks.forEach(function (a) {
          a.classList.toggle('active', a.getAttribute('href') === '#' + current);
        });
      };
      spy();
      window.addEventListener('scroll', spy, { passive: true });
    }
  }

  /* ------------------------------------------------------------------ */
  /* UI: reveal on scroll                                               */
  /* ------------------------------------------------------------------ */
  function initReveal(root) {
    const items = qsa('.reveal', root);
    if (!items.length) return;

    if (!('IntersectionObserver' in window)) {
      items.forEach(function (el) { el.classList.add('in'); });
      return;
    }

    const observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.14, rootMargin: '0px 0px -60px 0px' });

    items.forEach(function (el) { observer.observe(el); });
  }

  function initCountUp() {
    const counters = qsa('[data-count]');
    if (!counters.length) return;

    const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function finish(counter) {
      const target = Number(counter.dataset.count);
      const decimals = Number(counter.dataset.decimals) || 0;
      if (!Number.isFinite(target)) return;
      counter.textContent = (counter.dataset.prefix || '') + target.toFixed(decimals) + (counter.dataset.suffix || '');
    }

    function animate(counter) {
      if (counter.dataset.counted) return;
      counter.dataset.counted = 'true';
      const target = Number(counter.dataset.count);
      const decimals = Number(counter.dataset.decimals) || 0;
      if (!Number.isFinite(target)) return;
      if (reducedMotion) {
        finish(counter);
        return;
      }

      const prefix = counter.dataset.prefix || '';
      const suffix = counter.dataset.suffix || '';
      const start = performance.now();
      const duration = 1400;
      function frame(now) {
        const progress = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - progress, 3);
        counter.textContent = prefix + (target * eased).toFixed(decimals) + suffix;
        if (progress < 1) requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    }

    if (reducedMotion || !('IntersectionObserver' in window)) {
      counters.forEach(animate);
      return;
    }

    const observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          animate(entry.target);
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.5 });
    counters.forEach(function (counter) { observer.observe(counter); });
  }

  function initHeroEffects() {
    const hero = qs('.hero');
    const media = qs('.hero-media');
    if (!hero || !media) return;

    const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const finePointer = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
    if (!reducedMotion && finePointer) {
      let frameId = 0;
      let tiltX = 0;
      let tiltY = 0;
      function applyTilt() {
        media.style.setProperty('--tilt-x', tiltX + 'deg');
        media.style.setProperty('--tilt-y', tiltY + 'deg');
        frameId = 0;
      }
      hero.addEventListener('pointermove', function (event) {
        const bounds = hero.getBoundingClientRect();
        const x = (event.clientX - bounds.left) / bounds.width - 0.5;
        const y = (event.clientY - bounds.top) / bounds.height - 0.5;
        tiltX = (-x * 1.4).toFixed(2);
        tiltY = (y * 1.1).toFixed(2);
        if (!frameId) frameId = requestAnimationFrame(applyTilt);
      });
      hero.addEventListener('pointerleave', function () {
        tiltX = 0;
        tiltY = 0;
        if (!frameId) frameId = requestAnimationFrame(applyTilt);
      });
    }

    const glow = qs('#cursor-glow');
    if (glow && !reducedMotion && finePointer) {
      let frameId = 0;
      let x = 0;
      let y = 0;
      document.addEventListener('pointermove', function (event) {
        x = event.clientX;
        y = event.clientY;
        if (frameId) return;
        frameId = requestAnimationFrame(function () {
          glow.style.transform = 'translate3d(' + x + 'px, ' + y + 'px, 0) translate(-50%, -50%)';
          frameId = 0;
        });
      }, { passive: true });
    }
  }

  function initClickRipple() {
    const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return;

    document.addEventListener('pointerdown', function (event) {
      if (event.button !== 0 || !event.target.closest) return;
      const target = event.target.closest('a, button');
      if (!target || target.disabled) return;

      const bounds = target.getBoundingClientRect();
      const size = Math.max(bounds.width, bounds.height) * 2;
      const ripple = document.createElement('span');
      ripple.className = 'click-ripple';
      ripple.style.width = size + 'px';
      ripple.style.height = size + 'px';
      ripple.style.left = (event.clientX - bounds.left - size / 2) + 'px';
      ripple.style.top = (event.clientY - bounds.top - size / 2) + 'px';
      if (window.getComputedStyle(target).position === 'static') {
        target.classList.add('ripple-host');
      }
      target.appendChild(ripple);
      ripple.addEventListener('animationend', function () { ripple.remove(); }, { once: true });
    });
  }

  function initPremiumLoader() {
    const loader = qs('#siteLoader');
    if (!loader) return;

    const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const minimumDuration = reducedMotion ? 180 : 700;
    const startedAt = performance.now();
    let dismissed = false;

    function dismiss() {
      if (dismissed) return;
      dismissed = true;
      const delay = Math.max(0, minimumDuration - (performance.now() - startedAt));
      window.setTimeout(function () {
        document.body.classList.add('app-ready');
        document.body.removeAttribute('aria-busy');
        loader.setAttribute('aria-hidden', 'true');
        window.setTimeout(function () { loader.remove(); }, reducedMotion ? 20 : 500);
      }, delay);
    }

    document.body.setAttribute('aria-busy', 'true');
    if (document.readyState === 'complete') {
      dismiss();
    } else {
      window.addEventListener('load', dismiss, { once: true });
      window.setTimeout(dismiss, 7000);
    }
  }

  function initCustomCursor() {
    const finePointer = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
    const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!finePointer || reducedMotion) return;

    const cursor = document.createElement('span');
    cursor.className = 'custom-cursor';
    cursor.setAttribute('aria-hidden', 'true');
    const trail = document.createElement('span');
    trail.className = 'cursor-trail';
    trail.setAttribute('aria-hidden', 'true');
    document.body.appendChild(trail);
    document.body.appendChild(cursor);
    document.body.classList.add('custom-cursor-enabled');

    document.addEventListener('pointermove', function (event) {
      const position = event.clientX + 'px';
      cursor.style.left = position;
      cursor.style.top = event.clientY + 'px';
      trail.style.left = position;
      trail.style.top = event.clientY + 'px';
      document.body.classList.add('custom-cursor-visible');
    }, { passive: true });
    document.addEventListener('pointerleave', function () {
      document.body.classList.remove('custom-cursor-visible');
    });
  }

  function initScrollToTop() {
    const button = qs('#scrollTopBtn');
    if (!button) return;

    function updateVisibility() {
      const visible = window.scrollY > 420;
      button.classList.toggle('visible', visible);
      button.setAttribute('aria-hidden', String(!visible));
      button.tabIndex = visible ? 0 : -1;
    }

    button.addEventListener('click', function () {
      const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
    });
    window.addEventListener('scroll', updateVisibility, { passive: true });
    updateVisibility();
  }

  /* ------------------------------------------------------------------ */
  /* UI: misc                                                           */
  /* ------------------------------------------------------------------ */
  function initYear() {
    const el = qs('#year');
    if (el) el.textContent = new Date().getFullYear();
  }

  function initContactForm() {
    const form = qs('#contactForm');
    if (!form) return;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      const name = qs('#cName', form).value.trim();
      const email = qs('#cEmail', form).value.trim();
      const message = qs('#cMessage', form).value.trim();

      if (!name || !email || !message) {
        toast('Please enter your name, email, and message.', 'error', 'Missing Details');
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        toast('Enter a valid email address.', 'error', 'Invalid Email');
        return;
      }
      form.reset();
      toast('Thank you, ' + name + '! Your message has been received. We will contact you soon.', 'success', 'Message Sent');
    });
  }

  function initPasswordToggles() {
    qsa('[data-toggle-password]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const input = qs('#' + btn.getAttribute('data-toggle-password'));
        if (!input) return;
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        btn.textContent = show ? 'Hide' : 'Show';
      });
    });
  }

  /* ------------------------------------------------------------------ */
  /* Boot                                                               */
  /* ------------------------------------------------------------------ */
  function init() {
    initPremiumLoader();
    initCustomCursor();
    initNavbar();
    initReveal();
    initCountUp();
    initHeroEffects();
    initClickRipple();
    initScrollToTop();
    initYear();
    initContactForm();
    initPasswordToggles();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.SmartFace = {
    ICONS: ICONS,
    qs: qs,
    qsa: qsa,
    api: api,
    guardedApi: guardedApi,
    toast: toast,
    escapeHtml: escapeHtml,
    initials: initials,
    formatDate: formatDate,
    formatTime: formatTime,
    weekday: weekday,
    todayKey: todayKey,
    getToken: getToken,
    getUser: getUser,
    setSession: setSession,
    clearSession: clearSession,
    requireRole: requireRole,
    logout: logout,
    initReveal: initReveal
  };
})();
