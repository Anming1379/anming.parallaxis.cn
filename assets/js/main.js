/* ==========================================================================
   Anming_cat — main.js
   主题 / 视差 / 进场 / 光标 / 复制 / 进度
   ========================================================================== */
(function () {
  'use strict';

  var root = document.documentElement;
  var reduceMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
  var fineMQ = window.matchMedia('(hover: hover) and (pointer: fine)');
  var darkMQ = window.matchMedia('(prefers-color-scheme: dark)');
  var STORE = 'anming.theme';
  var SECTION_ACCENT = { about: '--c1', story: '--c2', works: '--c4', contact: '--c3' };

  function reduced() { return reduceMQ.matches; }
  function isFine() { return fineMQ.matches && !reduced(); }
  function store(value) {
    try { localStorage.setItem(STORE, value); } catch (e) {}
  }
  function readStore() {
    try { return localStorage.getItem(STORE); } catch (e) { return null; }
  }

  /* ---------------------------------------------------------------------
     1. 主题
     --------------------------------------------------------------------- */
  var metaTheme = document.querySelector('meta[name="theme-color"]');

  function paint(theme) {
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
    if (metaTheme) metaTheme.setAttribute('content', theme === 'dark' ? '#0e0c15' : '#ffffff');
    barSection = '';
    onScrollUI();
  }

  function toggleTheme(origin) {
    var next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    store(next);

    if (!document.startViewTransition || reduced()) {
      paint(next);
      return;
    }

    var x = origin && typeof origin.clientX === 'number' ? origin.clientX : window.innerWidth * 0.5;
    var y = origin && typeof origin.clientY === 'number' ? origin.clientY : 0;
    var r = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );

    var vt = document.startViewTransition(function () { paint(next); });
    vt.ready.then(function () {
      root.animate(
        {
          clipPath: [
            'circle(0px at ' + x + 'px ' + y + 'px)',
            'circle(' + r + 'px at ' + x + 'px ' + y + 'px)'
          ]
        },
        {
          duration: 620,
          easing: 'cubic-bezier(.16,1,.3,1)',
          pseudoElement: '::view-transition-new(root)'
        }
      );
    }).catch(function () {});
  }

  window.addEventListener('keydown', function (e) {
    var t = e.target;
    var tag = t && t.tagName ? t.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || (t && t.isContentEditable)) return;

    var key = (e.key || '').toLowerCase();

    /* Shift + A：换主题。A 不在琴键映射里，钢琴开着也不会抢音 */
    if (e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey &&
        (e.code === 'KeyA' || key === 'a')) {
      e.preventDefault();
      toggleTheme(e);
      return;
    }

    /* 钢琴打开时，单独的 T 让给琴键；Ctrl / Alt 组合键仍然可以换主题 */
    if (root.getAttribute('data-piano') === 'open' && !e.ctrlKey && !e.altKey) return;

    if (key !== 't') return;

    /* Ctrl+Alt+T 与单独 T 一定有效；Ctrl+T 被浏览器占用来开新标签页 */
    if (e.ctrlKey && e.altKey) {
      e.preventDefault();
      toggleTheme(e);
    } else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      toggleTheme(e);
    }
  }, { passive: false });

  /* 没有手动选过主题时，跟随系统 */
  var onSystemTheme = function (e) {
    if (!readStore()) paint(e.matches ? 'dark' : 'light');
  };
  if (darkMQ.addEventListener) darkMQ.addEventListener('change', onSystemTheme);
  else if (darkMQ.addListener) darkMQ.addListener(onSystemTheme);

  /* ---------------------------------------------------------------------
     2. 视差（滚动 + 指针）
     --------------------------------------------------------------------- */
  var layers = Array.prototype.map.call(
    document.querySelectorAll('[data-parallax]'),
    function (el) {
      return {
        el: el,
        speed: parseFloat(el.getAttribute('data-parallax')) || 0,
        depth: parseFloat(el.getAttribute('data-depth')) || 0,
        last: ''
      };
    }
  );

  var mx = 0, my = 0;       /* 指针目标 -1..1 */
  var px = 0, py = 0;       /* 缓动后的指针 */
  var lastScroll = -1;
  var running = false;
  var progress = document.querySelector('.progress span');
  var barSection = '';
  var scrollHint = document.querySelector('.scroll-hint');

  function drawLayers(scrollY) {
    for (var i = 0; i < layers.length; i++) {
      var l = layers[i];
      var tx = -px * l.depth;
      var ty = -py * l.depth - scrollY * l.speed;
      var v = 'translate3d(' + tx.toFixed(2) + 'px,' + ty.toFixed(2) + 'px,0)';
      if (v !== l.last) {
        l.el.style.transform = v;
        l.last = v;
      }
    }
  }

  function tick() {
    var sy = window.pageYOffset;
    px += (mx - px) * 0.085;
    py += (my - py) * 0.085;

    var moving = Math.abs(mx - px) > 0.0005 || Math.abs(my - py) > 0.0005;
    var scrolled = sy !== lastScroll;

    if (moving || scrolled) {
      drawLayers(sy);
      lastScroll = sy;
    }

    if (moving) {
      window.requestAnimationFrame(tick);
    } else {
      running = false;
    }
  }

  function kick() {
    if (!running && layers.length && !reduced()) {
      running = true;
      window.requestAnimationFrame(tick);
    }
  }

  if (fineMQ.matches && !reduced()) {
    window.addEventListener('pointermove', function (e) {
      mx = (e.clientX / window.innerWidth) * 2 - 1;
      my = (e.clientY / window.innerHeight) * 2 - 1;
      kick();
    }, { passive: true });
  } else {
    /* 触屏：只保留轻微的滚动视差 */
    px = 0; py = 0;
  }

  if (!reduced()) {
    window.addEventListener('scroll', function () {
      if (layers.length) kick();
    }, { passive: true });
  }

  /* ---------------------------------------------------------------------
     3. 滚动进度 / 导航高亮 / 提示淡出
     --------------------------------------------------------------------- */
  var sections = Array.prototype.slice
    .call(document.querySelectorAll('main section[id]'))
    .filter(function (s) { return s.id; });

  var navLinks = Array.prototype.slice.call(document.querySelectorAll('[data-nav]'));

  function setActive(id) {
    for (var i = 0; i < navLinks.length; i++) {
      navLinks[i].classList.toggle('is-active', navLinks[i].getAttribute('data-nav') === id);
    }
  }

  var navRaf = false;
  function onScrollUI() {
    if (navRaf) return;
    navRaf = true;
    window.requestAnimationFrame(function () {
      navRaf = false;

      var sy = window.pageYOffset;
      var height = document.documentElement.scrollHeight - window.innerHeight;
      var p = height > 0 ? Math.min(1, Math.max(0, sy / height)) : 0;

      if (progress) progress.style.transform = 'scaleX(' + p.toFixed(4) + ')';

      if (scrollHint) scrollHint.style.opacity = sy > 140 ? '0' : '';

      if (sections.length) {
        var line = sy + window.innerHeight * 0.4;
        var current = sections[0].id;
        for (var i = 0; i < sections.length; i++) {
          if (sections[i].offsetTop <= line) current = sections[i].id;
        }
        if (p > 0.985) current = sections[sections.length - 1].id;
        setActive(current);

        if (current !== barSection) {
          barSection = current;
          var accent = SECTION_ACCENT[current];
          if (progress && accent) {
            progress.style.backgroundColor = getComputedStyle(root).getPropertyValue(accent).trim();
          }
        }
      }
    });
  }

  window.addEventListener('scroll', onScrollUI, { passive: true });
  window.addEventListener('resize', function () { onScrollUI(); kick(); }, { passive: true });
  onScrollUI();

  /* ---------------------------------------------------------------------
     4. 进场
     --------------------------------------------------------------------- */
  var reveals = document.querySelectorAll('[data-reveal]');

  if ('IntersectionObserver' in window && !reduced()) {
    var io = new IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) {
        if (entries[i].isIntersecting) {
          entries[i].target.classList.add('is-in');
          io.unobserve(entries[i].target);
        }
      }
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });

    for (var i = 0; i < reveals.length; i++) io.observe(reveals[i]);
  } else {
    for (var j = 0; j < reveals.length; j++) reveals[j].classList.add('is-in');
  }

  /* ---------------------------------------------------------------------
     5. 复制微信号
     --------------------------------------------------------------------- */
  var copyButtons = document.querySelectorAll('[data-copy]');

  Array.prototype.forEach.call(copyButtons, function (btn) {
    var label = btn.querySelector('.copy__t');
    var icon = btn.querySelector('.icon');
    var row = btn.closest('.links__row');
    var valueEl = row ? row.querySelector('.links__v') : null;
    var timer = null;

    btn.addEventListener('click', function () {
      var text = btn.getAttribute('data-copy') || '';

      var done = function (state) {
        var ok = state !== 'fail';
        if (label) label.textContent = state === 'ok' ? '已复制' : (state === 'selected' ? '已选中' : '复制失败');
        if (icon) {
          icon.classList.toggle('icon--check', ok);
          icon.classList.toggle('icon--copy', !ok);
        }
        btn.classList.toggle('is-copied', ok);
        clearTimeout(timer);
        timer = setTimeout(function () {
          if (label) label.textContent = '复制';
          if (icon) {
            icon.classList.remove('icon--check');
            icon.classList.add('icon--copy');
          }
          btn.classList.remove('is-copied');
        }, 1800);
      };

      var fallback = function () {
        legacyCopy(text, function (copied) {
          done(copied ? 'ok' : (selectText(valueEl) ? 'selected' : 'fail'));
        });
      };

      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(function () { done('ok'); }, fallback);
      } else {
        fallback();
      }
    });
  });

  /* 复制失败时，直接选中页面上的号码，让用户 Ctrl+C */
  function selectText(el) {
    if (!el || !window.getSelection || !document.createRange) return false;
    try {
      var range = document.createRange();
      range.selectNodeContents(el);
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      return true;
    } catch (e) {
      return false;
    }
  }

  function legacyCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:-1000px;left:-1000px;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    done(ok);
  }

  /* ---------------------------------------------------------------------
     6. 光标 + Hero 光斑
     --------------------------------------------------------------------- */
  var cursor = document.querySelector('.cursor');

  if (isFine() && cursor) {
    root.classList.add('has-cursor');

    var cx = -100, cy = -100, tx = -100, ty = -100;
    var primed = false;
    var cursorRunning = false;

    function cursorLoop() {
      cx += (tx - cx) * 0.6;
      cy += (ty - cy) * 0.6;
      cursor.style.transform = 'translate3d(' + cx.toFixed(2) + 'px,' + cy.toFixed(2) + 'px,0)';

      if (Math.abs(tx - cx) > 0.08 || Math.abs(ty - cy) > 0.08) {
        window.requestAnimationFrame(cursorLoop);
      } else {
        cursorRunning = false;
      }
    }

    window.addEventListener('pointermove', function (e) {
      showStar();
      tx = e.clientX;
      ty = e.clientY;
      if (!primed) {
        cx = tx; cy = ty;
        primed = true;
        cursor.style.transform = 'translate3d(' + cx + 'px,' + cy + 'px,0)';
      }
      if (!cursorRunning) {
        cursorRunning = true;
        window.requestAnimationFrame(cursorLoop);
      }

      var hot = e.target && e.target.closest ? e.target.closest('a,button,[data-copy]') : null;
      cursor.classList.toggle('is-hover', !!hot);
    }, { passive: true });

    window.addEventListener('pointerdown', function () { cursor.classList.add('is-down'); }, { passive: true });
    window.addEventListener('pointerup', function () { cursor.classList.remove('is-down'); }, { passive: true });

    /* 指针离开窗口 / 窗口失焦 / 标签页切走：星星淡出；回来再淡入 */
    function hideStar() { cursor.classList.add('is-away'); }
    function showStar() { cursor.classList.remove('is-away'); }

    document.documentElement.addEventListener('pointerleave', hideStar);
    document.documentElement.addEventListener('pointerenter', showStar);
    window.addEventListener('blur', hideStar);
    window.addEventListener('focus', showStar);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') hideStar();
      else showStar();
    });

    /* 指针进到 iframe（网易云播放器）里以后，父页面收不到 pointermove，
       星星会僵在 iframe 边上。进 iframe 和出窗口一样，都会来一次
       relatedTarget 为空的 pointerout，用它把星星收起来 */
    document.addEventListener('pointerout', function (e) {
      if (!e.relatedTarget) hideStar();
    }, true);
    /* 有的浏览器会直接给 iframe 元素发 pointerover，也收一下 */
    document.addEventListener('pointerover', function (e) {
      if (e.target && e.target.tagName === 'IFRAME') hideStar();
    }, true);
  }

  /* ---------------------------------------------------------------------
     6.5 头像悬停：随机换一个非紫色
     --------------------------------------------------------------------- */
  (function avatarTint() {
    var avatar = document.querySelector('.avatar');
    if (!avatar) return;
    var picks = ['--c2', '--c3', '--c4'];

    avatar.addEventListener('pointerenter', function (e) {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      avatar.style.setProperty('--av', 'var(' + picks[Math.floor(Math.random() * picks.length)] + ')');
    }, { passive: true });

    avatar.addEventListener('pointerleave', function () {
      avatar.style.removeProperty('--av');
    }, { passive: true });
  })();

  /* ---------------------------------------------------------------------
     7. 背景粒子（网格小方块 / 只做滚动视差，不跟鼠标）
     --------------------------------------------------------------------- */
  (function particles() {
    var canvas = document.getElementById('bg');
    if (!canvas || !canvas.getContext) return;

    var ctx = canvas.getContext('2d');
    var fxCanvas = document.getElementById('fx');
    var fxc = fxCanvas && fxCanvas.getContext ? fxCanvas.getContext('2d') : null;
    var W = 0, H = 0, dpr = 1;
    var dots = [];
    var ripples = [];
    var activeSection = '';
    var tone = [107, 75, 255];
    var toneTarget = [107, 75, 255];
    var toneCss = 'rgb(107,75,255)';
    var running = false;
    var raf = 0;
    var resizeTimer = null;
    var GRID = 46;

    function hexToRgb(value) {
      var hex = (value || '').trim();
      if (hex.charAt(0) === '#') {
        if (hex.length === 4) {
          hex = '#' + hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3];
        }
        return [
          parseInt(hex.slice(1, 3), 16),
          parseInt(hex.slice(3, 5), 16),
          parseInt(hex.slice(5, 7), 16)
        ];
      }
      return [107, 75, 255];
    }

    /* 颜色跟着当前区块的主色走 */
    function readTone() {
      var y = window.pageYOffset + window.innerHeight * 0.4;
      var current = 'about';
      for (var id in SECTION_ACCENT) {
        var el = document.getElementById(id);
        if (el && el.offsetTop <= y) current = id;
      }
      if (current === activeSection) return;
      activeSection = current;
      toneTarget = hexToRgb(getComputedStyle(root).getPropertyValue(SECTION_ACCENT[current]));
    }

    /* 远层网格纹理 + 中层漂浮方块 + 近层大方块，三层速度不同 */
    function seed() {
      dots = [];
      var cols = Math.ceil(W / GRID) + 1;
      var rows = Math.ceil(H / GRID) + 1;
      var gx, gy, i, n;

      for (gy = 0; gy < rows; gy++) {
        for (gx = 0; gx < cols; gx++) {
          if (Math.random() < 0.4) continue;
          dots.push({
            x: gx * GRID,
            y: gy * GRID,
            depth: 0.03 + (gx * 3 + gy * 5) % 5 * 0.02,
            s: Math.random() < 0.08 ? 3 : 2,
            a: 0.12 + Math.random() * 0.1,
            tw: 0.5 + Math.random() * 1.1,
            ph: Math.random() * Math.PI * 2
          });
        }
      }

      n = Math.max(14, Math.round((W * H) / 26000));
      for (i = 0; i < n; i++) {
        dots.push({
          x: Math.random() * W,
          y: Math.random() * H,
          depth: 0.22 + Math.random() * 0.3,
          s: 2 + Math.round(Math.random() * 2),
          a: 0.16 + Math.random() * 0.14,
          vx: (Math.random() - 0.5) * 0.05,
          vy: (Math.random() - 0.5) * 0.05,
          tw: 0.7 + Math.random() * 1.2,
          ph: Math.random() * Math.PI * 2
        });
      }

      n = Math.max(10, Math.round((W * H) / 60000));
      for (i = 0; i < n; i++) {
        dots.push({
          x: Math.random() * W,
          y: Math.random() * H,
          depth: 0.7 + Math.random() * 0.3,
          s: 3 + Math.round(Math.random() * 3),
          a: 0.24 + Math.random() * 0.16,
          vx: (Math.random() - 0.5) * 0.1,
          vy: (Math.random() - 0.5) * 0.1,
          tw: 0.8 + Math.random() * 1.2,
          ph: Math.random() * Math.PI * 2
        });
      }
    }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth;
      H = window.innerHeight;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.width = W + 'px';
      canvas.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (fxCanvas) {
        fxCanvas.width = Math.round(W * dpr);
        fxCanvas.height = Math.round(H * dpr);
        fxCanvas.style.width = W + 'px';
        fxCanvas.style.height = H + 'px';
        fxc.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      seed();
    }

    function makeBurst() {
      var n = 3 + Math.floor(Math.random() * 3);
      var parts = [];
      for (var i = 0; i < n; i++) {
        parts.push({
          a: Math.random() * Math.PI * 2,
          d: 40 + Math.random() * 100,
          s: 2 + Math.floor(Math.random() * 3),
          o: 0.45 + Math.random() * 0.4,
          delay: Math.random() * 0.18
        });
      }
      return parts;
    }

    /* 点击：小方框 + 四角短线 + 中心十字 + 飞散的小方块粒子 */
    function drawRipples(now) {
      if (!fxc) return;
      fxc.clearRect(0, 0, W, H);
      if (!ripples.length) return;

      fxc.lineWidth = 1;
      fxc.strokeStyle = toneCss;

      for (var i = ripples.length - 1; i >= 0; i--) {
        var rp = ripples[i];
        var age = (now - rp.t) / 600;
        if (age >= 1) { ripples.splice(i, 1); continue; }

        var ease = 1 - Math.pow(1 - age, 3);
        var scale = rp.scale || 1;
        var half = (6 + ease * 42) * scale;

        /* 随机飞散的小方块 */
        fxc.fillStyle = toneCss;
        for (var k = 0; k < rp.parts.length; k++) {
          var q = rp.parts[k];
          var pt = (age - q.delay) / (1 - q.delay);
          if (pt <= 0) continue;
          if (pt > 1) pt = 1;
          var pe = 1 - Math.pow(1 - pt, 2.4);
          fxc.globalAlpha = (1 - age) * q.o;
          fxc.fillRect(
            Math.round(rp.x + Math.cos(q.a) * q.d * pe),
            Math.round(rp.y + Math.sin(q.a) * q.d * pe),
            q.s, q.s
          );
        }

        fxc.globalAlpha = (1 - age) * 0.62;
        fxc.strokeRect(rp.x - half, rp.y - half, half * 2, half * 2);

        var gap = (4 + ease * 14) * scale;
        var len = 9 - age * 3;
        var c = half + gap;
        fxc.globalAlpha = (1 - age) * 0.85;
        fxc.beginPath();
        fxc.moveTo(rp.x - c, rp.y - c); fxc.lineTo(rp.x - c + len, rp.y - c);
        fxc.moveTo(rp.x - c, rp.y - c); fxc.lineTo(rp.x - c, rp.y - c + len);
        fxc.moveTo(rp.x + c, rp.y - c); fxc.lineTo(rp.x + c - len, rp.y - c);
        fxc.moveTo(rp.x + c, rp.y - c); fxc.lineTo(rp.x + c, rp.y - c + len);
        fxc.moveTo(rp.x - c, rp.y + c); fxc.lineTo(rp.x - c + len, rp.y + c);
        fxc.moveTo(rp.x - c, rp.y + c); fxc.lineTo(rp.x - c, rp.y + c - len);
        fxc.moveTo(rp.x + c, rp.y + c); fxc.lineTo(rp.x + c - len, rp.y + c);
        fxc.moveTo(rp.x + c, rp.y + c); fxc.lineTo(rp.x + c, rp.y + c - len);
        fxc.stroke();

        var cross = 2 + (1 - age) * 8;
        fxc.globalAlpha = (1 - age) * 0.35;
        fxc.beginPath();
        fxc.moveTo(rp.x - cross, rp.y); fxc.lineTo(rp.x + cross, rp.y);
        fxc.moveTo(rp.x, rp.y - cross); fxc.lineTo(rp.x, rp.y + cross);
        fxc.stroke();
      }
      fxc.globalAlpha = 1;
    }

    function frame(t) {
      raf = window.requestAnimationFrame(frame);
      if (document.hidden) return;

      t = t || 0;
      var sy = window.pageYOffset;
      var span = H + 120;
      var i, p, y;

      tone[0] += (toneTarget[0] - tone[0]) * 0.06;
      tone[1] += (toneTarget[1] - tone[1]) * 0.06;
      tone[2] += (toneTarget[2] - tone[2]) * 0.06;
      toneCss = 'rgb(' + (tone[0] | 0) + ',' + (tone[1] | 0) + ',' + (tone[2] | 0) + ')';

      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = toneCss;

      for (i = 0; i < dots.length; i++) {
        p = dots[i];

        if (p.vx) {
          p.x += p.vx;
          p.y += p.vy;
          if (p.x < -20) p.x = W + 20;
          else if (p.x > W + 20) p.x = -20;
          if (p.y < -20) p.y = H + 20;
          else if (p.y > H + 20) p.y = -20;
        }

        var speed = 0.1 + p.depth * 0.34;
        y = ((p.y - sy * speed) % span + span) % span - 60;
        ctx.globalAlpha = p.a * (0.72 + 0.28 * Math.sin(t * 0.001 * (p.tw || 1) + p.ph));
        ctx.fillRect(Math.round(p.x), Math.round(y), p.s, p.s);
      }

      drawRipples(t);
      ctx.globalAlpha = 1;
    }

    function start() {
      if (!running && !reduced()) {
        running = true;
        raf = window.requestAnimationFrame(frame);
      }
    }

    function stop() {
      running = false;
      window.cancelAnimationFrame(raf);
      ctx.clearRect(0, 0, W, H);
      if (fxc) fxc.clearRect(0, 0, W, H);
      ripples.length = 0;
    }

    readTone();
    resize();
    start();

    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(resize, 180);
    }, { passive: true });

    document.addEventListener('pointerdown', function (e) {
      if (reduced()) return;
      if (e.target && e.target.closest && e.target.closest('.piano, .piano-tab')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      ripples.push({ x: e.clientX, y: e.clientY, t: performance.now(), parts: makeBurst(), scale: 0.85 + Math.random() * 0.3 });
      if (!running) start();
    }, { passive: true });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stop();
      else start();
    });

    window.addEventListener('scroll', readTone, { passive: true });

    if (window.MutationObserver) {
      new MutationObserver(function () {
        activeSection = '';
        readTone();
      }).observe(root, {
        attributes: true,
        attributeFilter: ['data-theme']
      });
    }

    if (reduceMQ.addEventListener) {
      reduceMQ.addEventListener('change', function () {
        if (reduced()) stop();
        else start();
      });
    }
  })();

  /* ---------------------------------------------------------------------
     8. 首帧
     --------------------------------------------------------------------- */
  window.setTimeout(function () { root.classList.add('is-loaded'); }, 60);
})();
