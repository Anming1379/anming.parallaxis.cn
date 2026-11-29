/* ---------------------------------------------------------------------------
   钢琴：屏幕右边的书签 + 抽屉键盘
   - 书签和键盘是一个整体，一起从右边滑出来（书签是抽屉的把手）
   - 电脑键盘绝对映射：Z 永远 = C4（MIDI 60），和当前显示的八度无关
   - 音色 C3 / C4 / C5 / C6 / C7，其余音按最近的 C 用 playbackRate 移调
   - 采样用 Cache API 缓存，坏掉或丢了才静默重下
   --------------------------------------------------------------------------- */
(function () {
  'use strict';

  var root = document.documentElement;
  var dock = document.getElementById('piano-dock');
  var tab = document.getElementById('piano-tab');
  var panel = document.getElementById('piano-panel');
  if (!dock || !tab || !panel) return;

  var keysEl = document.getElementById('piano-keys');
  var rangeEl = document.getElementById('piano-range');
  var pedalBtn = document.getElementById('piano-pedal');
  var closeBtn = document.getElementById('piano-close');

  var WHITE = [0, 2, 4, 5, 7, 9, 11];
  var BLACK = { 0: 1, 2: 3, 5: 6, 7: 8, 9: 10 };
  var SAMPLE_NOTES = [48, 60, 72, 84, 96];
  var SAMPLE_FILES = { 48: 'C3', 60: 'C4', 72: 'C5', 84: 'C6', 96: 'C7' };
  var CACHE_NAME = 'anming-piano-v1';

  /* Z 永远是 C4：电脑键盘和声音是绝对对应的 */
  var ABS_BASE = 60;

  /* 键位照搬 ATTM：下排 Z-M 一个八度，上排 Q-P 继续往上 */
  var KEYMAP = {
    KeyZ: 0, KeyS: 1, KeyX: 2, KeyD: 3, KeyC: 4, KeyV: 5, KeyG: 6,
    KeyB: 7, KeyH: 8, KeyN: 9, KeyJ: 10, KeyM: 11,
    Comma: 12, KeyL: 13, Period: 14, Semicolon: 15, Slash: 16,
    KeyQ: 12, Digit2: 13, KeyW: 14, Digit3: 15, KeyE: 16, KeyR: 17, Digit5: 18,
    KeyT: 19, Digit6: 20, KeyY: 21, Digit7: 22, KeyU: 23, KeyI: 24, Digit9: 25,
    KeyO: 26, Digit0: 27, KeyP: 28, BracketLeft: 29, Equal: 30, BracketRight: 31,
    Backslash: 33
  };

  var state = {
    open: false,
    base: 4,
    latched: false,
    pedal: false,
    pedalKeys: { Space: false, ShiftLeft: false, ShiftRight: false },
    ctx: null,
    master: null,
    buffers: {},
    ready: false,
    loading: false,
    voices: {},
    sustain: {},
    els: {},
    octEl: null,
    held: {},
    pointers: {}
  };

  function reduced() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /* 当前窗口里的音高（只用于画键盘） */
  function midiOf(offset) { return (state.base + 1) * 12 + offset; }

  /* --------------------------------------------------------------- 键盘绘制 */
  function build() {
    var total = 14;
    var w = 100 / total;
    var html = '';
    var blacks = [];
    var wi = 0;
    var oct;
    var k;

    for (oct = 0; oct < 2; oct++) {
      for (k = 0; k < 7; k++) {
        var semi = WHITE[k];
        var note = midiOf(oct * 12 + semi);
        var lab = semi === 0
          ? '<span class="pkey__lab">C' + (state.base + oct) + '</span>'
          : '';
        html += '<button class="pkey pkey--w" type="button" tabindex="-1" data-note="' +
          note + '" style="left:' + (wi * w) + '%;width:' + w + '%">' + lab + '</button>';
        if (BLACK[semi] != null) {
          blacks.push({ x: (wi + 1) * w, note: midiOf(oct * 12 + BLACK[semi]) });
        }
        wi++;
      }
    }

    var bw = w * 0.56;
    for (var i = 0; i < blacks.length; i++) {
      html += '<button class="pkey pkey--b" type="button" tabindex="-1" data-note="' +
        blacks[i].note + '" style="left:' + (blacks[i].x - bw / 2) + '%;width:' + bw + '%"></button>';
    }

    keysEl.innerHTML = '<div class="piano__oct">' + html + '</div>';
    state.octEl = keysEl.firstElementChild;

    state.els = {};
    var all = keysEl.querySelectorAll('[data-note]');
    for (var j = 0; j < all.length; j++) {
      state.els[all[j].getAttribute('data-note')] = all[j];
    }

    if (rangeEl) {
      rangeEl.textContent = 'C' + state.base + ' - B' + (state.base + 1);
    }
  }

  /* ----------------------------------------------------------------- 声音 */
  function makeImpulse(ctx, sec, decay) {
    var rate = ctx.sampleRate;
    var len = Math.floor(rate * sec);
    var buf = ctx.createBuffer(2, len, rate);
    for (var c = 0; c < 2; c++) {
      var d = buf.getChannelData(c);
      for (var i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
      }
    }
    return buf;
  }

  function ensureCtx() {
    if (state.ctx) {
      if (state.ctx.state === 'suspended') state.ctx.resume();
      return state.ctx;
    }

    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;

    var ctx = new AC();
    var master = ctx.createGain();
    master.gain.value = 0.9;

    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    comp.attack.value = 0.003;
    comp.release.value = 0.25;

    var conv = ctx.createConvolver();
    conv.buffer = makeImpulse(ctx, 1.7, 2.6);
    var wet = ctx.createGain();
    wet.gain.value = 0.2;

    master.connect(comp);
    master.connect(conv);
    conv.connect(wet);
    wet.connect(comp);
    comp.connect(ctx.destination);

    state.ctx = ctx;
    state.master = master;
    return ctx;
  }

  /* ------------------------------------------------------- 采样：缓存 + 自愈 */
  function sampleUrl(note) {
    return 'assets/piano/' + SAMPLE_FILES[note] + '.ogg';
  }

  function fetchResponse(url) {
    return fetch(url).then(function (res) {
      if (!res.ok) throw new Error('http ' + res.status);
      return res;
    });
  }

  function decodeResponse(ctx, res) {
    return res.arrayBuffer().then(function (buf) {
      return new Promise(function (ok, fail) {
        ctx.decodeAudioData(buf, ok, fail);
      });
    });
  }

  function readSample(url) {
    if (typeof caches === 'undefined') {
      return fetchResponse(url).then(function (res) {
        return { res: res, cache: null, cached: false };
      });
    }
    return caches.open(CACHE_NAME).then(function (cache) {
      return cache.match(url).then(function (hit) {
        if (hit) return { res: hit, cache: cache, cached: true };
        return fetchResponse(url).then(function (res) {
          var copy = res.clone();
          cache.put(url, copy).catch(function () {});
          return { res: res, cache: cache, cached: false };
        });
      });
    });
  }

  function loadOne(ctx, note) {
    var url = sampleUrl(note);
    return readSample(url).then(function (got) {
      return decodeResponse(ctx, got.res).catch(function (err) {
        if (!got.cached || !got.cache) throw err;
        /* 缓存里的那份解不开：删掉，静默重下一份 */
        return got.cache.delete(url).then(function () {
          return fetchResponse(url);
        }).then(function (res) {
          var copy = res.clone();
          got.cache.put(url, copy).catch(function () {});
          return decodeResponse(ctx, res);
        });
      });
    });
  }

  function loadSamples() {
    if (state.ready || state.loading) return;
    var ctx = ensureCtx();
    if (!ctx) return;

    state.loading = true;
    var done = 0;
    var okCount = 0;

    function finish(ok) {
      done++;
      if (ok) okCount++;
      if (done < SAMPLE_NOTES.length) return;
      state.loading = false;
      state.ready = okCount > 0;
    }

    for (var i = 0; i < SAMPLE_NOTES.length; i++) {
      (function (note) {
        loadOne(ctx, note).then(function (audio) {
          state.buffers[note] = audio;
          finish(true);
        }).catch(function () { finish(false); });
      }(SAMPLE_NOTES[i]));
    }
  }

  /* 只在已经加载好的采样里挑最近的 C */
  function pickSample(note) {
    var best = null;
    var bestD = Infinity;
    for (var i = 0; i < SAMPLE_NOTES.length; i++) {
      var n = SAMPLE_NOTES[i];
      if (!state.buffers[n]) continue;
      var d = Math.abs(note - n);
      if (d < bestD) { bestD = d; best = n; }
    }
    return best;
  }

  function releaseVoice(v) {
    var ctx = state.ctx;
    if (!ctx || !v) return;
    var t = ctx.currentTime;
    try {
      v.gain.gain.cancelScheduledValues(t);
      v.gain.gain.setTargetAtTime(0.0001, t, 0.24);
      v.src.stop(t + 2.4);
    } catch (e) {}
  }

  function noteOn(note) {
    var ctx = state.ctx;
    if (!ctx || !state.ready) { loadSamples(); return; }

    if (state.voices[note]) releaseVoice(state.voices[note]);
    delete state.sustain[note];

    var base = pickSample(note);
    if (base == null) return;

    var src = ctx.createBufferSource();
    src.buffer = state.buffers[base];
    src.playbackRate.value = Math.pow(2, (note - base) / 12);

    var g = ctx.createGain();
    var t = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.008);

    src.connect(g);
    g.connect(state.master);

    var voice = { src: src, gain: g };
    state.voices[note] = voice;
    src.onended = function () {
      if (state.voices[note] === voice) delete state.voices[note];
    };
    src.start(t);
  }

  function noteOff(note) {
    var v = state.voices[note];
    if (!v) return;
    if (state.pedal) { state.sustain[note] = true; return; }
    releaseVoice(v);
  }

  function releaseAll() {
    for (var k in state.voices) releaseVoice(state.voices[k]);
    state.voices = {};
    state.sustain = {};
    state.held = {};
    state.pointers = {};
    var down = keysEl.querySelectorAll('.is-down');
    for (var i = 0; i < down.length; i++) down[i].classList.remove('is-down');
  }

  /* ----------------------------------------------------------------- 踏板 */
  function setPedal(on) {
    if (state.pedal === on) return;
    state.pedal = on;
    if (pedalBtn) {
      pedalBtn.classList.toggle('is-on', on);
      pedalBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    keysEl.classList.toggle('is-pedal', on);

    if (!on) {
      for (var k in state.sustain) {
        if (state.voices[k]) releaseVoice(state.voices[k]);
      }
      state.sustain = {};
    }
  }

  function updatePedal() {
    setPedal(!!(state.latched || state.pedalKeys.Space ||
      state.pedalKeys.ShiftLeft || state.pedalKeys.ShiftRight));
  }

  /* ------------------------------------------------------------- 八度 / 开关 */
  /* 换八度：新的一排从"来的方向"滑进来（往高走 = 从右边进） */
  function slideOctave(dir) {
    var el = state.octEl;
    if (!el || !el.animate || reduced()) return;
    var d = Math.round(el.offsetWidth * 0.42) * (dir > 0 ? 1 : -1);
    el.animate(
      [
        { transform: 'translate3d(' + d + 'px,0,0)', opacity: 0.2 },
        { transform: 'translate3d(0,0,0)', opacity: 1 }
      ],
      { duration: 260, easing: 'cubic-bezier(0.22, 0.8, 0.25, 1)' }
    );
  }

  function changeOctave(dir) {
    var next = state.base + dir;
    if (next < 0 || next > 7) return;
    state.base = next;
    build();
    slideOctave(dir);
  }

  function openPanel() {
    if (state.open) return;
    state.open = true;
    dock.classList.add('is-open');
    tab.setAttribute('aria-expanded', 'true');
    root.setAttribute('data-piano', 'open');
    ensureCtx();
    loadSamples();
  }

  function closePanel() {
    if (!state.open) return;
    state.open = false;
    releaseAll();
    state.latched = false;
    state.pedalKeys.Space = false;
    state.pedalKeys.ShiftLeft = false;
    state.pedalKeys.ShiftRight = false;
    setPedal(false);
    dock.classList.remove('is-open');
    tab.setAttribute('aria-expanded', 'false');
    root.removeAttribute('data-piano');
  }

  /* ----------------------------------------------------------------- 键盘 */
  function isTyping(t) {
    if (!t || !t.tagName) return false;
    var tag = t.tagName.toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || t.isContentEditable;
  }

  function onKeyDown(e) {
    if (!state.open || isTyping(e.target)) return;
    if (e.metaKey || e.altKey) return;

    if (e.code === 'Escape') {
      e.preventDefault();
      closePanel();
      return;
    }

    if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      e.preventDefault();
      state.pedalKeys[e.code] = true;
      updatePedal();
      return;
    }

    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight' ||
        e.code === 'ArrowUp' || e.code === 'ArrowDown') {
      if (e.ctrlKey || e.shiftKey) {
        e.preventDefault();
        if (!e.repeat) {
          changeOctave((e.code === 'ArrowLeft' || e.code === 'ArrowDown') ? -1 : 1);
        }
      }
      return;
    }

    if (e.ctrlKey) return;

    var off = KEYMAP[e.code];
    if (off == null) return;

    e.preventDefault();
    if (e.repeat || state.held[e.code] != null) return;

    var note = ABS_BASE + off;
    state.held[e.code] = note;
    if (state.els[note]) state.els[note].classList.add('is-down');
    noteOn(note);
  }

  function onKeyUp(e) {
    if (!state.open) return;

    if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      state.pedalKeys[e.code] = false;
      updatePedal();
      return;
    }

    var note = state.held[e.code];
    if (note == null) return;
    delete state.held[e.code];
    if (state.els[note]) state.els[note].classList.remove('is-down');
    noteOff(note);
  }

  window.addEventListener('keydown', onKeyDown, { passive: false });
  window.addEventListener('keyup', onKeyUp);

  /* -------------------------------------------------------- 鼠标 / 触屏 */
  keysEl.addEventListener('pointerdown', function (e) {
    var el = e.target.closest ? e.target.closest('[data-note]') : null;
    if (!el) return;
    e.preventDefault();
    ensureCtx();
    loadSamples();

    var note = Number(el.getAttribute('data-note'));
    state.pointers[e.pointerId] = note;
    el.classList.add('is-down');
    noteOn(note);

    if (el.setPointerCapture) {
      try { el.setPointerCapture(e.pointerId); } catch (err) {}
    }
  });

  function pointerUp(e) {
    var note = state.pointers[e.pointerId];
    if (note == null) return;
    delete state.pointers[e.pointerId];
    if (state.els[note]) state.els[note].classList.remove('is-down');
    noteOff(note);
  }
  window.addEventListener('pointerup', pointerUp, true);
  window.addEventListener('pointercancel', pointerUp, true);

  window.addEventListener('blur', function () {
    if (!state.open) return;
    state.pedalKeys.Space = false;
    state.pedalKeys.ShiftLeft = false;
    state.pedalKeys.ShiftRight = false;
    releaseAll();
    updatePedal();
  });

  /* ----------------------------------------------------------------- 控件 */
  tab.addEventListener('click', function () {
    if (state.open) closePanel();
    else openPanel();
  });

  if (closeBtn) closeBtn.addEventListener('click', closePanel);

  var octBtns = panel.querySelectorAll('[data-oct]');
  for (var i = 0; i < octBtns.length; i++) {
    (function (btn) {
      btn.addEventListener('click', function () {
        changeOctave(Number(btn.getAttribute('data-oct')));
      });
    }(octBtns[i]));
  }

  if (pedalBtn) {
    pedalBtn.addEventListener('click', function () {
      state.latched = !state.latched;
      updatePedal();
    });
  }

  build();
}());
