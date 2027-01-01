/* ==========================================================================
   main.js — motion, sound, sparkles, copy button and the little details
   that turn the letter into a small experience.
   ========================================================================== */
(function () {
  'use strict';

  const docEl = document.documentElement;
  docEl.classList.remove('no-js');
  docEl.classList.add('js');

  const $ = function (selector, ctx) { return (ctx || document).querySelector(selector); };
  const $$ = function (selector, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(selector)); };
  const clamp = function (v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; };
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia && window.matchMedia('(pointer: fine)').matches;

  /* ================================================================ bloom */
  const bloomCanvas = $('#bloom');
  if (bloomCanvas && typeof window.BloomArt === 'function') {
    try {
      new window.BloomArt(bloomCanvas);
    } catch (err) {
      // Keep the rest of the page alive even if canvas painting fails.
      if (window.console && console.warn) console.warn('Bloom render failed:', err);
    }
  }

  /* ========================================================= ambient dust */
  (function initAmbient() {
    const canvas = $('#ambient');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let W = 0, H = 0, dpr = 1, particles = [], raf = 0, last = 0, resizeTimer = 0;
    const palette = [
      [255, 213, 235], [255, 225, 237], [255, 205, 228],
      [255, 235, 210], [244, 186, 146], [216, 240, 198],
    ];
    const glyphs = ['·', '.', '+', '*', '·', '+', '.', '·'];

    function buildParticles() {
      particles = [];
      const count = Math.max(30, Math.min(82, Math.round((W * H) / 26000)));
      for (let i = 0; i < count; i++) {
        const color = palette[Math.floor(Math.random() * palette.length)];
        particles.push({
          x: Math.random() * W,
          y: Math.random() * H,
          vx: (Math.random() - 0.5) * 0.12,
          vy: -(0.035 + Math.random() * 0.2),
          size: 6 + Math.random() * 9,
          glyph: glyphs[Math.floor(Math.random() * glyphs.length)],
          color: color,
          alpha: 0.1 + Math.random() * 0.32,
          phase: Math.random() * Math.PI * 2,
          twinkle: 0.35 + Math.random() * 1.05,
        });
      }
    }

    function drawStatic(t) {
      ctx.clearRect(0, 0, W, H);
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const a = p.alpha * (0.55 + 0.45 * Math.sin(t * p.twinkle + p.phase));
        ctx.font = '500 ' + p.size.toFixed(1) + 'px "JetBrains Mono", Consolas, monospace';
        ctx.fillStyle = 'rgba(' + p.color[0] + ',' + p.color[1] + ',' + p.color[2] + ',' + Math.max(0.02, a).toFixed(3) + ')';
        ctx.fillText(p.glyph, p.x, p.y);
      }
    }

    function step(now) {
      raf = 0;
      const dt = Math.min(48, now - (last || now));
      last = now;
      const k = dt / 16.67;
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.x += p.vx * k + Math.sin(now * 0.00028 + p.phase) * 0.035 * k;
        p.y += p.vy * k;
        if (p.y < -24) { p.y = H + 16; p.x = Math.random() * W; }
        if (p.x < -24) p.x = W + 18;
        if (p.x > W + 24) p.x = -18;
      }
      drawStatic(now * 0.001);
      if (!reduceMotion && !document.hidden) raf = requestAnimationFrame(step);
    }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth;
      H = window.innerHeight;
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildParticles();
      drawStatic(1.2);
      if (!reduceMotion && !raf && !document.hidden) {
        last = 0;
        raf = requestAnimationFrame(step);
      }
    }

    function onResize() {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(resize, 140);
    }

    resize();
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
      } else if (!raf && !reduceMotion) {
        last = 0;
        raf = requestAnimationFrame(step);
      }
    });
  })();

  /* ==================================================== header + progress */
  const header = $('#siteHeader');
  const scrollBar = $('#scrollBar');
  const toc = $('#toc');
  const tocProgress = $('#tocProgress');
  const article = $('#letterArticle');
  const tocLinks = toc ? $$('a', toc) : [];
  const tocSections = tocLinks.map(function (link) {
    return { link: link, el: $(link.getAttribute('href')) };
  });
  let ticking = false;

  function updateScrollUI() {
    ticking = false;
    const y = window.scrollY || window.pageYOffset || 0;
    const max = docEl.scrollHeight - window.innerHeight;
    if (header) header.classList.toggle('is-scrolled', y > 24);
    if (scrollBar) scrollBar.style.transform = 'scaleX(' + (max > 0 ? clamp(y / max, 0, 1) : 0).toFixed(5) + ')';

    if (tocLinks.length) {
      const line = window.innerHeight * 0.38;
      let active = 0;
      for (let i = 0; i < tocSections.length; i++) {
        const s = tocSections[i];
        if (s.el && s.el.getBoundingClientRect().top <= line) active = i;
      }
      if (window.innerHeight + y >= docEl.scrollHeight - 4) active = tocSections.length - 1;
      for (let i = 0; i < tocSections.length; i++) {
        const isActive = i === active;
        tocSections[i].link.classList.toggle('is-active', isActive);
        if (isActive) tocSections[i].link.setAttribute('aria-current', 'location');
        else tocSections[i].link.removeAttribute('aria-current');
      }
      if (article && tocProgress) {
        const rect = article.getBoundingClientRect();
        const total = Math.max(1, rect.height - window.innerHeight * 0.55);
        const done = clamp((window.innerHeight * 0.46 - rect.top) / total, 0, 1);
        tocProgress.style.height = (done * 100).toFixed(2) + '%';
      }
    }
  }

  function requestScrollUI() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(updateScrollUI);
  }

  window.addEventListener('scroll', requestScrollUI, { passive: true });
  window.addEventListener('resize', requestScrollUI);
  updateScrollUI();

  /* TOC links: smooth scroll and a small sparkle trail at the click point. */
  tocLinks.forEach(function (link) {
    link.addEventListener('click', function () {
      const target = $(link.getAttribute('href'));
      if (!target) return;
      // Let the browser handle focus/scroll; just close the active state lag.
      setTimeout(requestScrollUI, 350);
    });
  });

  /* ============================================================== reveal */
  (function initReveal() {
    const items = $$('[data-reveal]');
    if (!items.length) return;
    if (reduceMotion || !('IntersectionObserver' in window)) {
      items.forEach(function (el) { el.classList.add('is-visible'); });
      return;
    }
    const observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -7% 0px', threshold: 0.06 });
    items.forEach(function (el) { observer.observe(el); });
    // Anything already in view on first paint should not wait for the observer.
    requestAnimationFrame(function () {
      items.forEach(function (el) {
        const r = el.getBoundingClientRect();
        if (r.top < window.innerHeight * 0.94 && r.bottom > 0) el.classList.add('is-visible');
      });
    });
  })();

  /* ==================================================== parallax + cursor */
  (function initParallax() {
    if (!finePointer || reduceMotion) return;
    const glow = $('#cursorGlow');
    const visual = $('#heroVisual');
    const canvas = $('#bloom');
    let gx = window.innerWidth * 0.5, gy = window.innerHeight * 0.45, tgx = gx, tgy = gy;
    let px = 0, py = 0, tpx = 0, tpy = 0, prot = 0, trot = 0;
    let visible = false, raf = 0;

    function frame() {
      raf = 0;
      gx += (tgx - gx) * 0.11;
      gy += (tgy - gy) * 0.11;
      px += (tpx - px) * 0.08;
      py += (tpy - py) * 0.08;
      prot += (trot - prot) * 0.08;
      if (glow) glow.style.transform = 'translate3d(' + gx.toFixed(1) + 'px,' + gy.toFixed(1) + 'px,0)';
      if (canvas) canvas.style.transform = 'translate3d(' + px.toFixed(2) + 'px,' + py.toFixed(2) + 'px,0) rotate(' + prot.toFixed(3) + 'deg)';
      const stillMoving = Math.abs(tgx - gx) + Math.abs(tgy - gy) + Math.abs(tpx - px) + Math.abs(tpy - py) + Math.abs(trot - prot) > 0.02;
      if (stillMoving && visible) raf = requestAnimationFrame(frame);
    }
    function wake() {
      if (!raf) raf = requestAnimationFrame(frame);
    }

    window.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') return;
      visible = true;
      tgx = e.clientX; tgy = e.clientY;
      if (glow && !glow.classList.contains('is-on')) glow.classList.add('is-on');
      if (visual && canvas) {
        const r = visual.getBoundingClientRect();
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const nx = clamp((e.clientX - cx) / (r.width * 0.62), -1, 1);
        const ny = clamp((e.clientY - cy) / (r.height * 0.62), -1, 1);
        tpx = nx * 11; tpy = ny * 8; trot = nx * 1.05;
      }
      wake();
    }, { passive: true });

    document.addEventListener('pointerleave', function () {
      visible = false;
      tpx = 0; tpy = 0; trot = 0;
      if (glow) glow.classList.remove('is-on');
      wake();
    });
    document.addEventListener('mouseleave', function () {
      visible = false;
      if (glow) glow.classList.remove('is-on');
      wake();
    });
  })();

  /* ============================================================ toast + fx */
  const toast = $('#toast');
  const fxLayer = $('#fxLayer');
  let toastTimer = 0;

  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove('is-visible'); }, 2800);
  }

  const fxColors = ['#ff8fbe', '#ffc2dd', '#ffd9c9', '#fff0f6', '#ff6ba8', '#ffb3d6', '#ffe3ee'];
  const fxGlyphs = ['♥', '♥', '♡', '♡', '✦', '✧', '+', '*', '·'];
  const fxEmoji = ['❤', '💗', '💖'];

  function spawnFx(x, y, options) {
    if (!fxLayer) return;
    const opt = options || {};
    const count = opt.count || 12;
    const radius = opt.radius || 120;
    const spread = opt.spread === undefined ? 2.1 : opt.spread;
    const direction = opt.direction === undefined ? -Math.PI / 2 : opt.direction;
    const emojiChance = opt.emojiChance === undefined ? 0.22 : opt.emojiChance;
    const gravity = opt.rise === undefined ? 1.15 : opt.rise;
    const durBase = opt.duration || 1.15;

    for (let i = 0; i < count; i++) {
      const el = document.createElement('span');
      const useEmoji = Math.random() < emojiChance;
      el.className = 'fx' + (useEmoji ? ' emoji' : '');
      el.textContent = useEmoji ? fxEmoji[Math.floor(Math.random() * fxEmoji.length)] : fxGlyphs[Math.floor(Math.random() * fxGlyphs.length)];
      const angle = direction + (Math.random() - 0.5) * spread;
      const dist = radius * (0.32 + Math.random() * 0.82);
      const dx = Math.cos(angle) * dist + (opt.driftX || 0) * (0.5 + Math.random());
      const dy = Math.sin(angle) * dist * gravity + (opt.driftY || 0) * (0.5 + Math.random());
      const dur = durBase + Math.random() * 0.7;
      el.style.left = x.toFixed(1) + 'px';
      el.style.top = y.toFixed(1) + 'px';
      el.style.setProperty('--dx', dx.toFixed(1) + 'px');
      el.style.setProperty('--dy', dy.toFixed(1) + 'px');
      el.style.setProperty('--rot', ((Math.random() - 0.5) * 100).toFixed(0) + 'deg');
      el.style.setProperty('--scale', (0.72 + Math.random() * 0.82).toFixed(2));
      el.style.setProperty('--dur', dur.toFixed(2) + 's');
      el.style.setProperty('--size', (useEmoji ? 15 + Math.random() * 15 : 13 + Math.random() * 15).toFixed(0) + 'px');
      el.style.setProperty('--color', fxColors[Math.floor(Math.random() * fxColors.length)]);
      fxLayer.appendChild(el);
      const remove = function () { if (el.parentNode) el.parentNode.removeChild(el); };
      el.addEventListener('animationend', remove, { once: true });
      setTimeout(remove, (dur + 0.4) * 1000);
    }
  }

  const sealMessages = ['ديما ديما 🤍', 'قلوب على قلوب ❤️', 'يا رب سنة سعيدة 🥹', 'وكل عام وأنتِ حبيبتي ✨', 'ديما ديما ❤️'];
  let sealIndex = 0;

  $$('.js-hearts').forEach(function (button) {
    button.addEventListener('click', function (event) {
      if (reduceMotion) {
        // Even with reduced motion, a tiny static acknowledgment is fine.
      }
      const rect = button.getBoundingClientRect();
      const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
      button.classList.remove('is-bumped');
      void button.offsetWidth;
      button.classList.add('is-bumped');
      setTimeout(function () { button.classList.remove('is-bumped'); }, 600);

      if (button.dataset.burst === 'seal') {
        spawnFx(cx, cy, { count: 38, radius: 235, spread: Math.PI * 2, direction: 0, rise: 0.72, emojiChance: 0.26, duration: 1.2 });
        spawnFx(cx, cy - 10, { count: 10, radius: 105, spread: 2.4, direction: -Math.PI / 2, rise: 1.2, emojiChance: 0.35, duration: 1.35 });
        sealIndex = (sealIndex + 1) % sealMessages.length;
        showToast(sealMessages[sealIndex]);
      } else {
        spawnFx(cx, cy - 4, { count: 24, radius: 165, spread: 2.25, direction: -Math.PI / 2, rise: 1.15, emojiChance: 0.26, duration: 1.2 });
        showToast('قلوب هلبا… لعيونك 🤍');
      }
      if (event.detail > 0) event.preventDefault();
    });
  });

  /* Tiny sparkles wherever the hero or the finale is tapped. */
  document.addEventListener('pointerdown', function (event) {
    if (reduceMotion) return;
    if (event.button !== undefined && event.button !== 0) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest('a, button, input, textarea, select')) return;
    const zone = target.closest('.hero, .finale');
    if (!zone) return;
    spawnFx(event.clientX, event.clientY, {
      count: 7, radius: 72, spread: Math.PI * 2, direction: 0, rise: 0.9,
      emojiChance: 0.08, duration: 0.85,
    });
  }, { passive: true });

  /* ========================================================= secret gate */
  (function initGate() {
    const gate = $('#gate');
    if (!gate) return;

    const SECRET = '1005';
    const STORE_KEY = 'mehoosh.gate.v1';
    const digits = $$('.gate-digit', gate);
    const pin = $('#gatePin', gate);
    const form = $('#gateForm', gate);
    const error = $('#gateError', gate);
    const submit = $('#gateSubmit', gate);
    const label = $('.gate-submit-label', gate);
    const card = $('.gate-card', gate);
    if (!digits.length || !pin || !form || !submit) return;

    let autoTimer = 0;
    let busy = false;
    let unlocked = false;

    function markPassed() {
      unlocked = true;
      docEl.classList.add('gate-passed');
      gate.hidden = true;
      gate.setAttribute('aria-hidden', 'true');
    }

    // Already unlocked on a previous visit (head script flagged it before paint).
    if (docEl.classList.contains('gate-passed')) {
      markPassed();
      return;
    }

    // Keep the page behind the gate out of the tab order and screen readers.
    const behind = $$('.skip-link, .site-header, #top, .site-footer');
    behind.forEach(function (el) { el.inert = true; });

    function value() {
      return digits.map(function (d) { return d.value; }).join('');
    }

    function setError(message) {
      if (!error) return;
      error.textContent = message;
      error.classList.toggle('is-visible', Boolean(message));
    }

    function shake() {
      pin.classList.remove('is-wrong');
      void pin.offsetWidth;
      pin.classList.add('is-wrong');
    }

    function scheduleCheck(delay) {
      clearTimeout(autoTimer);
      if (value().length === 4) {
        autoTimer = setTimeout(check, delay === undefined ? 150 : delay);
      }
    }

    function fillFrom(start, chars) {
      for (let i = 0; i < chars.length && start + i < digits.length; i++) {
        digits[start + i].value = chars[i];
        digits[start + i].classList.add('is-filled');
      }
      const next = Math.min(start + chars.length, digits.length - 1);
      digits[next].focus();
      if (digits[next].value) try { digits[next].select(); } catch (err) { /* noop */ }
      scheduleCheck();
    }

    function clearInputs() {
      digits.forEach(function (d) {
        d.value = '';
        d.readOnly = false;
        d.classList.remove('is-filled');
      });
    }

    function reject() {
      if (busy || unlocked) return;
      busy = true;
      clearTimeout(autoTimer);
      setError('الرمز غلط… جربي مرة ثانية 🤍');
      shake();
      digits.forEach(function (d) { d.readOnly = true; });
      const wait = reduceMotion ? 30 : 460;
      setTimeout(function () {
        clearInputs();
        pin.classList.remove('is-wrong');
        busy = false;
        if (finePointer) {
          digits[0].focus();
        } else {
          digits[0].blur();
          digits[digits.length - 1].blur();
        }
      }, wait);
    }

    function unlock() {
      if (busy || unlocked) return;
      unlocked = true;
      clearTimeout(autoTimer);
      setError('');
      pin.classList.add('is-ok');
      digits.forEach(function (d) { d.readOnly = true; d.blur(); });
      submit.disabled = true;
      submit.classList.add('is-ok');
      if (label) label.textContent = 'أهلاً بيكِ 🤍';
      try { localStorage.setItem(STORE_KEY, 'open'); } catch (err) { /* private mode */ }

      const rect = card.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height * 0.42;
      spawnFx(cx, cy, { count: 34, radius: 200, spread: Math.PI * 2, direction: 0, rise: 0.8, emojiChance: 0.3, duration: 1.25 });
      spawnFx(cx, cy - 12, { count: 12, radius: 112, spread: 2.6, direction: -Math.PI / 2, rise: 1.2, emojiChance: 0.35, duration: 1.35 });

      const tLeave = reduceMotion ? 40 : 420;
      const tDone = reduceMotion ? 60 : 500;
      setTimeout(function () { gate.classList.add('is-leaving'); }, tLeave);
      setTimeout(function () {
        behind.forEach(function (el) { el.inert = false; });
        markPassed();
        // Let the hero/bloom layouts re-measure now that the page is free.
        window.dispatchEvent(new Event('resize'));
      }, tLeave + tDone);
    }

    function check() {
      if (busy || unlocked) return;
      const code = value();
      if (code.length < 4) return;
      if (code === SECRET) unlock();
      else reject();
    }

    digits.forEach(function (input, index) {
      input.addEventListener('focus', function () {
        if (input.value) {
          try { input.select(); } catch (err) { /* noop */ }
        }
      });

      input.addEventListener('input', function () {
        if (unlocked || busy) return;
        clearTimeout(autoTimer);
        setError('');
        let raw = input.value.replace(/[^0-9]/g, '');
        if (raw.length > 1) {
          // Autofill or IME that slipped past maxlength: spread it forward.
          fillFrom(index, raw.slice(0, digits.length - index));
          return;
        }
        input.value = raw;
        input.classList.toggle('is-filled', raw.length === 1);
        if (raw && index < digits.length - 1) {
          const next = digits[index + 1];
          next.focus();
          try { next.select(); } catch (err) { /* noop */ }
        }
        scheduleCheck();
      });

      input.addEventListener('keydown', function (event) {
        if (unlocked || busy) return;
        const key = event.key;
        if (key === 'Backspace') {
          if (!input.value && index > 0) {
            event.preventDefault();
            const prev = digits[index - 1];
            prev.value = '';
            prev.classList.remove('is-filled');
            prev.focus();
            clearTimeout(autoTimer);
          }
          return;
        }
        if (key === 'ArrowLeft') {
          if (index > 0) { event.preventDefault(); digits[index - 1].focus(); }
          return;
        }
        if (key === 'ArrowRight') {
          if (index < digits.length - 1) { event.preventDefault(); digits[index + 1].focus(); }
          return;
        }
        if (key === 'Delete' || key === 'Tab' || key === 'Enter' || key === 'Escape') return;
        if (/^[0-9]$/.test(key) && !event.ctrlKey && !event.metaKey && !event.altKey) {
          const selected = input.selectionStart !== input.selectionEnd;
          if (input.value && !selected) {
            // maxlength would swallow the key; overwrite the digit and move on.
            event.preventDefault();
            input.value = key;
            input.classList.add('is-filled');
            if (index < digits.length - 1) {
              const next = digits[index + 1];
              next.focus();
              try { next.select(); } catch (err) { /* noop */ }
            }
            scheduleCheck();
          }
          return;
        }
        if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) event.preventDefault();
      });

      input.addEventListener('paste', function (event) {
        if (unlocked || busy) return;
        event.preventDefault();
        const data = (event.clipboardData || window.clipboardData);
        const text = data ? String(data.getData('text') || '') : '';
        const nums = text.replace(/[^0-9]/g, '');
        if (!nums) return;
        clearTimeout(autoTimer);
        setError('');
        fillFrom(index, nums.slice(0, digits.length - index));
      });
    });

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      if (unlocked || busy) return;
      clearTimeout(autoTimer);
      const code = value();
      if (code.length < 4) {
        setError('اكتبي الأرقام الأربعة كاملة 🤍');
        shake();
        if (finePointer) {
          const empty = digits.filter(function (d) { return !d.value; })[0];
          if (empty) empty.focus();
        }
        return;
      }
      if (code === SECRET) unlock();
      else reject();
    });

    // Clear the "incomplete" shake class if it was only for the submit warning.
    pin.addEventListener('animationend', function () {
      if (!busy) pin.classList.remove('is-wrong');
    });

    // Wait for the card's entrance, then put the cursor in the first box on desktop.
    if (finePointer) {
      setTimeout(function () {
        if (!unlocked && !busy) {
          digits[0].focus();
          try { digits[0].select(); } catch (err) { /* noop */ }
        }
      }, reduceMotion ? 80 : 420);
    }
  })();

  /* ============================================================ copy text */
  const copyBtn = $('#copyBtn');

  function buildMessage() {
    if (!letterBody) return '';
    const paragraphs = $$('.p, .final-wish', letterBody).map(function (p) {
      return (p.innerText || p.textContent || '')
        .replace(/\u00a0/g, ' ')
        .replace(/[ \t]+/g, ' ')
        .replace(/\s*\n\s*/g, ' ')
        .trim();
    }).filter(Boolean);
    const date = '1/1/2027                          12:00';
    const hearts = new Array(12).join('❤️');
    return '(' + date + '\n' + hearts + '\n' + paragraphs.join('\n\n') + ')';
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (err) { /* fall through to execCommand */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.left = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (err) {
      return false;
    }
  }

  if (copyBtn) {
    const label = $('.btn-label', copyBtn);
    let copyReset = 0;
    copyBtn.addEventListener('click', async function () {
      const text = buildMessage();
      if (!text) return;
      const ok = await copyText(text);
      if (ok) {
        copyBtn.classList.add('is-copied');
        if (label) label.textContent = 'تم النسخ ✓';
        showToast('تم نسخ الرسالة كاملة 🤍');
        const rect = copyBtn.getBoundingClientRect();
        if (!reduceMotion) spawnFx(rect.left + rect.width / 2, rect.top + rect.height / 2, { count: 12, radius: 105, spread: 2.4, direction: -Math.PI / 2, emojiChance: 0.3, duration: 1 });
        clearTimeout(copyReset);
        copyReset = setTimeout(function () {
          copyBtn.classList.remove('is-copied');
          if (label) label.textContent = 'انسخي الرسالة';
        }, 2600);
      } else {
        showToast('تعذّر النسخ التلقائي… حدّدي النص وانسخيه يدوياً 🤍');
      }
    });
  }

  /* ========================================================== ambient pad */
  (function initWhisper() {
    const button = $('#soundToggle');
    if (!button) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    let audio = null, soundOn = false, chordTimer = 0, chordIndex = 0;
    const MASTER = 0.55;
    const CHORDS = [
      [146.83, 220.00, 329.63, 440.00, 554.37],
      [123.47, 185.00, 293.66, 369.99, 440.00],
      [98.00, 146.83, 246.94, 392.00, 493.88],
      [110.00, 164.81, 261.63, 329.63, 440.00],
    ];

    function setUI(on) {
      button.classList.toggle('is-on', on);
      button.setAttribute('aria-pressed', on ? 'true' : 'false');
      button.setAttribute('aria-label', on ? 'إيقاف الهمس' : 'تشغيل الهمس');
      button.setAttribute('title', on ? 'إيقاف الهمس' : 'تشغيل الهمس');
    }

    function buildAudio() {
      if (!AC) return null;
      const ctx = new AC();
      const master = ctx.createGain();
      master.gain.value = 0;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1500;
      filter.Q.value = 0.35;
      filter.connect(master);
      master.connect(ctx.destination);
      return { ctx: ctx, master: master, filter: filter };
    }

    function playChord(index, when, dur) {
      if (!audio) return;
      const ctx = audio.ctx;
      const chord = CHORDS[index % CHORDS.length];
      for (let i = 0; i < chord.length; i++) {
        const freq = chord[i];
        const peak = 0.085 / (1 + i * 0.55);
        const cutoff = i === chord.length - 1 ? 'sine' : 'triangle';
        for (let d = 0; d < 2; d++) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = cutoff;
          osc.frequency.value = freq;
          osc.detune.value = (d === 0 ? -4.5 : 5.0) + (Math.random() * 4 - 2);
          gain.gain.setValueAtTime(0.0001, when);
          gain.gain.linearRampToValueAtTime(peak, when + 2.4);
          gain.gain.setValueAtTime(peak, when + dur - 2.6);
          gain.gain.linearRampToValueAtTime(0.0001, when + dur);
          osc.connect(gain);
          gain.connect(audio.filter);
          osc.start(when);
          osc.stop(when + dur + 0.15);
          osc.onended = function () {
            try { osc.disconnect(); gain.disconnect(); } catch (err) { /* noop */ }
          };
        }
      }
    }

    function startChordLoop() {
      clearInterval(chordTimer);
      const ctx = audio.ctx;
      playChord(chordIndex++, ctx.currentTime + 0.12, 8.6);
      chordTimer = setInterval(function () {
        if (!soundOn || !audio) return;
        playChord(chordIndex++, audio.ctx.currentTime + 0.1, 8.6);
      }, 6400);
    }

    async function toggle() {
      if (!soundOn) {
        try {
          if (!audio) audio = buildAudio();
          if (!audio) throw new Error('AudioContext unavailable');
          await audio.ctx.resume();
          const ctx = audio.ctx;
          soundOn = true;
          audio.master.gain.cancelScheduledValues(ctx.currentTime);
          audio.master.gain.setValueAtTime(Math.max(0.0001, audio.master.gain.value), ctx.currentTime);
          audio.master.gain.linearRampToValueAtTime(MASTER, ctx.currentTime + 2.0);
          startChordLoop();
          setUI(true);
        } catch (err) {
          soundOn = false;
          setUI(false);
          showToast('الصوت غير متاح في هذا المتصفح 🤍');
        }
      } else {
        soundOn = false;
        clearInterval(chordTimer);
        if (audio) {
          const ctx = audio.ctx;
          audio.master.gain.cancelScheduledValues(ctx.currentTime);
          audio.master.gain.setValueAtTime(audio.master.gain.value, ctx.currentTime);
          audio.master.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.7);
        }
        setUI(false);
      }
    }

    button.addEventListener('click', toggle);

    /* Pause the pad while the tab is hidden, then pick the whisper back up. */
    document.addEventListener('visibilitychange', function () {
      if (!audio) return;
      const ctx = audio.ctx;
      if (document.hidden && soundOn) {
        clearInterval(chordTimer);
        try { ctx.suspend(); } catch (err) { /* noop */ }
      } else if (!document.hidden && soundOn && ctx.state === 'suspended') {
        ctx.resume().then(function () {
          audio.master.gain.cancelScheduledValues(ctx.currentTime);
          audio.master.gain.setValueAtTime(0.0001, ctx.currentTime);
          audio.master.gain.linearRampToValueAtTime(MASTER, ctx.currentTime + 1.2);
          startChordLoop();
        }).catch(function () { /* noop */ });
      }
    });
  })();
})();
