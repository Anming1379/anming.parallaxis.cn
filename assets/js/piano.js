/* ---------------------------------------------------------------------------
   钢琴：屏幕右边的书签到浮动键盘
   - 音色只有 C3 / C4 / C5 / C6 四个采样，其余音按最近的 C 用 playbackRate 移调
   - 键位与踏板照搬 ATTM 的 PianoKeyMap：下排 Z-M，上排 Q-P，空格 / Shift 延音
   --------------------------------------------------------------------------- */
(function () {
  'use strict';

  var root = document.documentElement;
  var tab = document.getElementById('piano-tab');
  var panel = document.getElementById('piano-panel');
  if (!tab || !panel) return;

  var keysEl = document.getElementById('piano-keys');
  var rangeEl = document.getElementById('piano-range');
  var pedalBtn = document.getElementById('piano-pedal');
  var closeBtn = document.getElementById('piano-close');
  var hintEl = panel.querySelector('.piano__hint');
  var hintDefault = hintEl ? hintEl.textContent : '';

  var WHITE = [0, 2, 4, 5, 7, 9, 11];
  var BLACK = { 0: 1, 2: 3, 5: 6, 7: 8, 9: 10 };
  var SAMPLE_NOTES = [48, 60, 72, 84];
  var SAMPLE_FILES = { 48: 'C3', 60: 'C4', 72: 'C5', 84: 'C6' };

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
    held: {},
    pointers: {}
  };

  function midiOf(offset) { return (state.base + 1) * 12 + offset; }

  /* --------------------------------------------------------------- 键盘绘制 */
  function build() {
    var total = 21;
    var w = 100 / total;
    var html = '';
    var blacks = [];
    var wi = 0;
    var oct;
    var k;

    for (oct = 0; oct < 3; oct++) {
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

    keysEl.innerHTML = html;

    state.els = {};
    var all = keysEl.querySelectorAll('[data-note]');
    for (var j = 0; j < all.length; j++) {
      state.els[all[j].getAttribute('data-note')] = all[j];
    }

    if (rangeEl) {
      rangeEl.textContent = 'C' + state.base + ' - B' + (state.base + 2);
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

  function loadSamples() {
    if (state.ready || state.loading) return;
    var ctx = ensureCtx();
    if (!ctx) return;

    state.loading = true;
    if (hintEl) hintEl.textContent = '正在加载音色...';

    var done = 0;
    function finish(ok) {
      done++;
      if (done < SAMPLE_NOTES.length) return;
      state.loading = false;
      state.ready = ok;
      if (hintEl) {
        hintEl.textContent = ok ? hintDefault : '音色加载失败，检查 assets/piano';
      }
    }

    for (var i = 0; i < SAMPLE_NOTES.length; i++) {
      (function (note) {
        fetch('assets/piano/' + SAMPLE_FILES[note] + '.ogg')
          .then(function (r) {
            if (!r.ok) throw new Error('http');
            return r.arrayBuffer();
          })
          .then(function (buf) {
            return new Promise(function (res, rej) {
              ctx.decodeAudioData(buf, res, rej);
            });
          })
          .then(function (audio) {
            state.buffers[note] = audio;
            finish(true);
          })
          .catch(function () { finish(false); });
      }(SAMPLE_NOTES[i]));
    }
  }

  function nearestSample(note) {
    var best = SAMPLE_NOTES[0];
    var bestD = Math.abs(note - best);
    for (var i = 1; i < SAMPLE_NOTES.length; i++) {
      var d = Math.abs(note - SAMPLE_NOTES[i]);
      if (d < bestD) { best = SAMPLE_NOTES[i]; bestD = d; }
    }
    return best;
  }

  function releaseVoice(v) {
    var ctx = state.ctx;
    if (!ctx || !v) return;
    var t = ctx.currentTime;
    try {
      v.gain.gain.cancelScheduledValues(t);
      v.gain.gain.setTargetAtTime(0.0001, t, 0.06);
      v.src.stop(t + 0.34);
    } catch (e) {}
  }

  function noteOn(note) {
    var ctx = state.ctx;
    if (!ctx || !state.ready) { loadSamples(); return; }

    if (state.voices[note]) releaseVoice(state.voices[note]);
    delete state.sustain[note];

    var base = nearestSample(note);
    var buf = state.buffers[base];
    if (!buf) return;

    var src = ctx.createBufferSource();
    src.buffer = buf;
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
  function changeOctave(dir) {
    var next = state.base + dir;
    if (next < 0 || next > 7) return;
    releaseAll();
    state.base = next;
    build();
  }

  function openPanel() {
    if (state.open) return;
    state.open = true;
    panel.hidden = false;
    tab.classList.add('is-open');
    tab.setAttribute('aria-expanded', 'true');
    root.setAttribute('data-piano', 'open');
    ensureCtx();
    loadSamples();
    window.requestAnimationFrame(function () { panel.classList.add('is-open'); });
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
    tab.classList.remove('is-open');
    tab.setAttribute('aria-expanded', 'false');
    root.removeAttribute('data-piano');
    panel.classList.remove('is-open');
    window.setTimeout(function () {
      if (!state.open) panel.hidden = true;
    }, 340);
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

    var note = midiOf(off);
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
