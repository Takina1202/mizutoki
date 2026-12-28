/* MIZUTOKI app — UI, fish behaviour, storage, sheets.
   Timer maths lives in core.js; drawing in fish.js / aquarium.js; sound in audio.js. */
(function () {
  'use strict';
  var Core = window.MizutokiCore, Fish = window.MizutokiFish, Aq = window.MizutokiAquarium;
  var $ = function (id) { return document.getElementById(id); };
  var params = new URLSearchParams(location.search);
  var PURPOSES = ['勉強', '読書', '仕事', '音楽制作', '運動', '休憩', '就寝前', 'その他'];
  var PRESETS = [1, 3, 5, 10, 15, 20, 25, 30, 45, 50, 60, 90, 120];

  /* ---------- settings & persistence ---------- */
  var settings = {
    theme: 'auto', fish: 'kingyo', fishNames: {}, music: true, sfx: true,
    endSound: true, volume: .55, focusHide: true, wakeLock: false,
    reduced: window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches,
    powerSaver: false, goalMin: 60, mode: 'stopwatch', countdownMs: 25 * 60000, purpose: ''
  };
  try {
    var saved = JSON.parse(localStorage.getItem('mizutoki.settings.v1') || 'null');
    if (saved) Object.keys(settings).forEach(function (k) { if (k in saved) settings[k] = saved[k]; });
  } catch (e) {}
  if (params.get('theme')) settings.theme = params.get('theme');
  if (params.get('fish') && Fish.BY_ID[params.get('fish')]) settings.fish = params.get('fish');
  if (params.get('mode')) settings.mode = params.get('mode');
  function saveSettings() {
    try { localStorage.setItem('mizutoki.settings.v1', JSON.stringify(settings)); } catch (e) { toast('設定を保存できませんでした'); }
  }

  var records = [];
  var db = null, dbReady = new Promise(function (resolve) {
    if (!window.indexedDB) return resolve(false);
    var req = indexedDB.open('mizutoki', 1);
    req.onupgradeneeded = function () { req.result.createObjectStore('records', { keyPath: 'id' }); };
    req.onsuccess = function () { db = req.result; resolve(true); };
    req.onerror = function () { resolve(false); };
  });
  function idb(op, arg) {
    return dbReady.then(function (ok) {
      if (!ok) return null;
      return new Promise(function (resolve) {
        var tx = db.transaction('records', op === 'getAll' ? 'readonly' : 'readwrite');
        var store = tx.objectStore('records'), req;
        if (op === 'getAll') req = store.getAll();
        else if (op === 'put') req = store.put(arg);
        else if (op === 'delete') req = store.delete(arg);
        else if (op === 'clear') req = store.clear();
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { resolve(null); };
      });
    });
  }
  function persistRecord(r) {
    if (db) idb('put', r);
    else try { localStorage.setItem('mizutoki.records.v1', JSON.stringify(records)); } catch (e) { toast('記録の保存に失敗しました。バックアップをおすすめします'); }
  }
  function loadRecords() {
    return idb('getAll').then(function (all) {
      if (all && all.length) records = all.map(Core.validateRecord).filter(Boolean);
      else {
        try { records = (JSON.parse(localStorage.getItem('mizutoki.records.v1') || '[]')).map(Core.validateRecord).filter(Boolean); }
        catch (e) { records = []; }
        if (db && records.length) records.forEach(function (r) { idb('put', r); });
      }
      records.sort(function (a, b) { return b.startAt - a.startAt; });
    });
  }

  /* ---------- timer ---------- */
  var timer = Core.newTimer(settings.mode, settings.countdownMs, Date.now());
  var lastRecord = null, resultShown = false;
  function saveTimer() {
    try { localStorage.setItem('mizutoki.timer.v1', JSON.stringify(timer)); } catch (e) {}
  }
  function restoreTimer() {
    var raw = null;
    try { raw = JSON.parse(localStorage.getItem('mizutoki.timer.v1') || 'null'); } catch (e) {}
    if (!raw || !raw.status || !Array.isArray(raw.segments)) return;
    timer = raw;
    settings.mode = timer.mode;
    if (timer.mode === 'countdown' && timer.targetMs) settings.countdownMs = timer.targetMs;
    var now = Date.now();
    if (Core.clockAnomaly(timer, now)) {
      if (timer.status === 'RUNNING') Core.pause(timer, timer.segments[timer.segments.length - 1].start + Math.min(now - timer.segments[timer.segments.length - 1].start, 12 * 3600000));
      setTimeout(function () { toast('端末の時計の変更を検知したため、安全に一時停止しました'); }, 600);
      saveTimer();
    }
    if (Core.isExpired(timer, now)) finishTimer(true);
  }
  window.addEventListener('storage', function (e) {
    if (e.key === 'mizutoki.timer.v1' && e.newValue) {
      try { timer = JSON.parse(e.newValue); renderUI(); } catch (err) {}
    }
  });

  /* ---------- theme ---------- */
  function effectiveTheme() {
    return settings.theme === 'auto' ? Core.autoTheme(new Date().getHours()) : settings.theme;
  }
  var themeNow = effectiveTheme(), themeFrom = null, themeBlendStart = 0;
  var audio = new window.MizutokiAudio.Engine();
  function syncAudio() {
    audio.musicOn = settings.music; audio.sfxOn = settings.sfx;
    audio.endSoundOn = settings.endSound; audio.setVolume(settings.volume);
    audio.theme = themeNow;
  }
  function applyTheme(next, instant) {
    if (next === themeNow && !instant) return;
    themeFrom = themeNow; themeNow = next; themeBlendStart = performance.now();
    document.body.dataset.theme = next;
    document.querySelector('meta[name="theme-color"]').setAttribute('content',
      next === 'night' ? '#10192E' : next === 'morning' ? '#489EAD' : '#197F9F');
    buildStatics();
    if (audio.playing) audio.setTheme(next); else audio.theme = next;
    renderUI();
  }

  /* ---------- tank rendering ---------- */
  var tank = $('tank'), tctx = tank.getContext('2d');
  tctx.imageSmoothingEnabled = false;
  var W = 216, H = 300, lay = Aq.layout(W, H), staticNow = null, staticFrom = null;
  function buildStatics() {
    lay = Aq.layout(W, H);
    staticFrom = themeFrom ? Aq.renderStatic(W, H, Aq.PALETTES[themeFrom], themeFrom, lay) : null;
    staticNow = Aq.renderStatic(W, H, Aq.PALETTES[themeNow], themeNow, lay);
  }
  function resizeTank() {
    var r = $('tankWrap').getBoundingClientRect();
    if (r.width < 40 || r.height < 40) return;
    var newH = Math.round(Math.max(190, Math.min(400, W * r.height / r.width)));
    if (newH !== H || tank.width !== W) {
      H = newH; tank.width = W; tank.height = H; buildStatics();
      fish.x = Math.min(fish.x, W - 30); fish.y = Math.min(fish.y, H - 40);
    }
  }
  if (window.ResizeObserver) new ResizeObserver(resizeTank).observe($('tankWrap'));

  /* fish behaviour */
  var fish = {
    x: 108, y: 130, vx: 0, vy: 0, dir: 1, phase: 0, amp: .35,
    tx: 108, ty: 130, retarget: 0, hoverUntil: 0, blinkUntil: 0, nextBlink: 2000,
    reactUntil: 0, inflate: 1, celebrateUntil: 0, lastTap: 0
  };
  var bubbles = [], ripples = [];
  function species() { return Fish.BY_ID[settings.fish] || Fish.SPECIES[0]; }
  function fishName() { return settings.fishNames[settings.fish] || species().name; }
  function spawnBubbles(x, y, n) {
    for (var i = 0; i < n && bubbles.length < 90; i++) bubbles.push({
      x: x + (Math.random() - .5) * 10, y: y + (Math.random() - .5) * 6,
      r: 1 + Math.random() * 2.2, v: .25 + Math.random() * .5, ph: Math.random() * 6.28
    });
  }
  function pickTarget(now) {
    var sp = species(), m = sp.len / 2 + 14;
    if (timer.status === 'RUNNING') {
      fish.tx = m + Math.random() * Math.max(10, W - m * 2);
      fish.ty = 42 + Math.random() * Math.max(20, lay.sandY - 84);
      if (Math.random() < .22) fish.hoverUntil = now + 1600 + Math.random() * 2600;
    } else if (timer.status === 'COMPLETED') {
      fish.tx = W / 2; fish.ty = H * .42;
    } else {
      fish.tx = W / 2 + (Math.random() - .5) * W * .36;
      fish.ty = H * .4 + (Math.random() - .5) * H * .18;
    }
    fish.retarget = now + 2600 + Math.random() * 3400;
  }
  function updateFish(dt, now) {
    var sp = species();
    var running = timer.status === 'RUNNING';
    var targetAmp = running ? 1 : timer.status === 'COMPLETED' ? .9 : .38;
    if (now < fish.reactUntil) targetAmp = 1.5;
    fish.amp += (targetAmp - fish.amp) * Math.min(1, dt * 2.2);
    fish.phase += dt * (2.2 + fish.amp * 4.6) * (settings.reduced ? .55 : 1);
    if (now > fish.retarget) pickTarget(now);
    var hovering = now < fish.hoverUntil && running;
    var dx = fish.tx - fish.x, dy = fish.ty - fish.y;
    var dist = Math.hypot(dx, dy) || 1;
    var maxSpeed = (running ? 26 : 9) * sp.speed * (settings.reduced ? .6 : 1);
    if (now < fish.reactUntil) maxSpeed *= 1.7;
    var desired = hovering ? 0 : Math.min(maxSpeed, dist * .55);
    var dvx = dx / dist * desired, dvy = dy / dist * desired * .72;
    var ease = Math.min(1, dt * (running ? 1.15 : .8));
    fish.vx += (dvx - fish.vx) * ease; fish.vy += (dvy - fish.vy) * ease;
    fish.x += fish.vx * dt; fish.y += fish.vy * dt;
    var m = sp.len / 2 + 8;
    fish.x = Math.max(m * .55, Math.min(W - m * .55, fish.x));
    fish.y = Math.max(30, Math.min(lay.sandY - sp.h * .55, fish.y));
    if (Math.abs(fish.vx) > 2.4) fish.dir = fish.vx > 0 ? 1 : -1;
    if (now > fish.nextBlink) { fish.blinkUntil = now + 150; fish.nextBlink = now + 1800 + Math.random() * 3400; }
    var targetInflate = (settings.fish === 'puffer' && now < fish.reactUntil) ? 1.32 : 1;
    fish.inflate += (targetInflate - fish.inflate) * Math.min(1, dt * 5);
    if (running && Math.random() < dt * .14) spawnBubbles(fish.x + fish.dir * sp.len * .45, fish.y - 4, 1);
  }
  function drawTank(nowMs, dt) {
    var time = nowMs / 1000;
    var blend = themeFrom ? Math.min(1, (nowMs - themeBlendStart) / 1400) : 1;
    var pal = blend < 1 ? Aq.blendPalettes(Aq.PALETTES[themeFrom], Aq.PALETTES[themeNow], blend)
                        : Aq.PALETTES[themeNow];
    if (staticFrom && blend < 1) {
      tctx.globalAlpha = 1; tctx.drawImage(staticFrom, 0, 0);
      tctx.globalAlpha = blend; tctx.drawImage(staticNow, 0, 0); tctx.globalAlpha = 1;
    } else if (staticNow) tctx.drawImage(staticNow, 0, 0);
    if (blend >= 1) themeFrom = null;
    Aq.drawDynamic(tctx, W, H, pal, themeNow, lay, time,
      { reduced: settings.reduced, dtScale: dt * 30, hideFarFish: settings.powerSaver });
    /* ripples */
    ripples = ripples.filter(function (r) { return nowMs - r.at < 900; });
    ripples.forEach(function (r) {
      var t = (nowMs - r.at) / 900, rad = 3 + t * 17;
      tctx.strokeStyle = 'rgba(255,255,255,' + (.5 * (1 - t)) + ')'; tctx.lineWidth = 1;
      tctx.beginPath(); tctx.ellipse(r.x, r.y, rad, rad * .42, 0, 0, 6.29); tctx.stroke();
    });
    /* main fish */
    var sp = species();
    var breath = (Math.sin(time * 1.7) + 1) / 2;
    var pitch = Math.max(-1, Math.min(1, fish.vy / 16)) * fish.dir;
    Fish.drawFish(tctx, sp, fish.x, fish.y, {
      dir: fish.dir, phase: fish.phase, amp: fish.amp,
      blink: nowMs < fish.blinkUntil ? 1 : 0, breath: breath,
      inflate: fish.inflate, pitch: pitch,
      celebrate: nowMs < fish.celebrateUntil ? 1 : 0
    });
    Aq.drawForeground(tctx, W, H, pal, lay, time, { reduced: settings.reduced });
    /* bubbles */
    bubbles = bubbles.filter(function (b) { return b.y > 8; });
    bubbles.forEach(function (b) {
      b.y -= b.v * dt * 30; b.x += Math.sin(time * 3 + b.ph) * .14;
      tctx.strokeStyle = 'rgba(255,255,255,.75)'; tctx.lineWidth = 1;
      tctx.beginPath(); tctx.arc(Math.round(b.x), Math.round(b.y), b.r, 0, 6.29); tctx.stroke();
      tctx.fillStyle = 'rgba(255,255,255,.9)';
      tctx.fillRect(Math.round(b.x - b.r * .4), Math.round(b.y - b.r * .5), 1, 1);
    });
  }

  /* ---------- pixel clock ---------- */
  var DIGITS = {
    '0':['01110','10001','10001','10001','10001','10001','01110'],
    '1':['00100','01100','00100','00100','00100','00100','01110'],
    '2':['01110','10001','00001','00010','00100','01000','11111'],
    '3':['11111','00010','00100','00010','00001','10001','01110'],
    '4':['00010','00110','01010','10010','11111','00010','00010'],
    '5':['11111','10000','11110','00001','00001','10001','01110'],
    '6':['00110','01000','10000','11110','10001','10001','01110'],
    '7':['11111','00001','00010','00100','01000','01000','01000'],
    '8':['01110','10001','10001','01110','10001','10001','01110'],
    '9':['01110','10001','10001','01111','00001','00010','01100'],
    ':':['00000','00100','00100','00000','00100','00100','00000']
  };
  var clockCtx = $('clock').getContext('2d');
  var lastClockText = '', lastClockState = '';
  function drawClock(text, stateKey) {
    if (text === lastClockText && stateKey === lastClockState) return;
    lastClockText = text; lastClockState = stateKey;
    var ctx = clockCtx, S = 6;
    ctx.clearRect(0, 0, 282, 42);
    var ink = getComputedStyle(document.body).getPropertyValue('--ink').trim() || '#173d4a';
    var soft = getComputedStyle(document.body).getPropertyValue('--accent').trim() || '#ef7d1e';
    for (var pass = 0; pass < 2; pass++) {
      ctx.fillStyle = pass === 0 ? soft : ink;
      var off = pass === 0 ? 2 : 0;
      for (var ci = 0; ci < text.length; ci++) {
        var glyph = DIGITS[text[ci]]; if (!glyph) continue;
        for (var y = 0; y < 7; y++) for (var x = 0; x < 5; x++) {
          if (glyph[y][x] === '1') {
            if (text[ci] === ':' && stateKey === 'paused-blink') continue;
            ctx.fillRect(ci * 36 + x * S + off, y * S + off, S - 1, S - 1);
          }
        }
      }
    }
    $('clock').setAttribute('aria-label', text);
  }

  /* ---------- UI rendering ---------- */
  function todayMs(now) {
    var stats = Core.statistics(records, now);
    var extra = 0;
    if (timer.status === 'RUNNING' || timer.status === 'PAUSED') {
      var segs = timer.segments.map(function (s) { return { start: s.start, end: s.end == null ? now : s.end }; });
      extra = Core.allocateByDay(segs)[Core.dayKey(now)] || 0;
    }
    return { stats: stats, today: stats.today + extra };
  }
  function renderUI() {
    var now = Date.now(), st = timer.status;
    var elapsed = Core.elapsedMs(timer, now);
    var display = timer.mode === 'countdown'
      ? (st === 'IDLE' ? settings.countdownMs : Core.remainingMs(timer, now)) : elapsed;
    var blink = st === 'PAUSED' && Math.floor(now / 600) % 2 === 0;
    drawClock(Core.formatHMS(display), blink ? 'paused-blink' : st + themeNow);
    $('modeStopwatch').setAttribute('aria-selected', settings.mode === 'stopwatch');
    $('modeCountdown').setAttribute('aria-selected', settings.mode === 'countdown');
    var main = $('mainBtn'), sub = $('subBtn');
    sub.classList.remove('end');
    if (st === 'IDLE') {
      main.textContent = 'はじめる';
      sub.textContent = settings.mode === 'countdown' ? Core.formatHMS(settings.countdownMs).replace(/^00:/, '') + ' 設定' : 'きろく';
      $('statusText').textContent = settings.mode === 'countdown'
        ? Core.formatJP(settings.countdownMs) + '、水の中で過ごします' : '魚は静かに呼吸しています';
      $('statePill').className = '';
    } else if (st === 'RUNNING') {
      main.textContent = '一時停止'; sub.textContent = '終了'; sub.classList.add('end');
      $('statusText').textContent = timer.mode === 'countdown'
        ? '計測中 ・ 経過 ' + Core.formatHMS(elapsed) : '計測中 — スマホを置いてどうぞ';
      $('statePill').textContent = '● 計測中'; $('statePill').className = 'show';
    } else if (st === 'PAUSED') {
      main.textContent = '再開する'; sub.textContent = '終了'; sub.classList.add('end');
      $('statusText').textContent = '一時停止中 ・ ' + fishName() + 'も休んでいます';
      $('statePill').textContent = '一時停止'; $('statePill').className = 'show';
    } else if (st === 'COMPLETED') {
      main.textContent = 'もう一度'; sub.textContent = 'とじる';
      $('statusText').textContent = '計測を記録しました';
      $('statePill').textContent = '完了'; $('statePill').className = 'show';
    }
    $('discardRow').hidden = !(st === 'PAUSED' || st === 'RUNNING');
    $('resultPanel').hidden = !(st === 'COMPLETED' && resultShown);
    var t = todayMs(now);
    $('todayText').textContent = '今日 ' + Core.formatJP(t.today) + ' / 目標 ' + settings.goalMin + '分';
    $('goalFill').style.width = Math.min(100, t.today / (settings.goalMin * 60000) * 100) + '%';
    $('fishBtnValue').textContent = fishName();
    $('themeBtnValue').textContent = settings.theme === 'auto' ? '自動・' + themeLabel(themeNow) : themeLabel(themeNow);
    $('recordsBtnValue').textContent = '今日 ' + Core.formatJP(t.today);
    document.title = st === 'RUNNING'
      ? Core.formatHMS(display) + ' ・ 水刻 MIZUTOKI' : '水刻 — MIZUTOKI｜ドット絵の水族館タイマー';
  }
  function themeLabel(t) { return t === 'morning' ? '朝' : t === 'day' ? '昼' : '夜'; }
  function updateDate() {
    var d = new Date();
    $('dateLine').textContent = Core.dateLabel(d) + ' ・ ' + Core.fiscalYear(d) + '年度';
    if (settings.theme === 'auto') applyTheme(effectiveTheme());
  }
  var toastTimer = null;
  function toast(msg) {
    var el = $('toast'); el.textContent = msg; el.hidden = false;
    requestAnimationFrame(function () { el.classList.add('show'); });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('show');
      setTimeout(function () { el.hidden = true; }, 380);
    }, 3200);
  }
  function announce(msg) { $('srLive').textContent = msg; }
  var fishTagTimer = null;
  function showFishTag(text) {
    var el = $('fishTag'); el.textContent = text; el.classList.add('show');
    clearTimeout(fishTagTimer);
    fishTagTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

  /* ---------- timer actions ---------- */
  var wakeLockObj = null;
  function requestWakeLock() {
    if (!settings.wakeLock || !navigator.wakeLock || timer.status !== 'RUNNING') return;
    navigator.wakeLock.request('screen').then(function (w) { wakeLockObj = w; }).catch(function () {});
  }
  function releaseWakeLock() { if (wakeLockObj) { wakeLockObj.release().catch(function () {}); wakeLockObj = null; } }

  function startTimer() {
    var now = Date.now();
    if (timer.status === 'COMPLETED' || timer.status === 'IDLE') {
      timer = Core.newTimer(settings.mode, settings.countdownMs, now);
      resultShown = false; lastRecord = null;
    }
    var wasPaused = timer.status === 'PAUSED';
    Core.start(timer, now);
    saveTimer(); renderUI(); requestWakeLock();
    syncAudio();
    if (settings.music) audio.startMusic(themeNow);
    if (!wasPaused) {
      audio.startChime();
      spawnBubbles(fish.x + fish.dir * species().len * .45, fish.y - 6, 9);
      showFishTag(fishName() + 'が泳ぎはじめました');
      fish.retarget = 0;
    }
    announce(wasPaused ? '計測を再開しました' : '計測を開始しました');
    lastInteraction = now;
  }
  function pauseTimer() {
    Core.pause(timer, Date.now()); saveTimer(); renderUI();
    audio.stopMusic(true); releaseWakeLock();
    announce('一時停止しました');
  }
  function finishTimer(expired) {
    var now = Date.now();
    if (!Core.finish(timer, now)) return;
    saveTimer(); releaseWakeLock();
    audio.stopMusic(true);
    var duration = Core.elapsedMs(timer, now);
    resultShown = true;
    if (duration >= 1000) {
      lastRecord = Core.recordFromTimer(timer, {
        fish: settings.fish, theme: themeNow, purpose: settings.purpose,
        tz: (Intl.DateTimeFormat().resolvedOptions().timeZone || '')
      }, now);
      records.unshift(lastRecord); persistRecord(lastRecord);
    } else lastRecord = null;
    $('resultTitle').textContent = expired ? '時間になりました' : 'おつかれさま';
    $('resultSub').textContent = Core.formatJP(duration) + ' を記録しました' +
      (timer.mode === 'countdown' ? '（設定 ' + Core.formatJP(timer.targetMs) + '）' : '');
    buildPurposeChips();
    $('memoInput').value = '';
    fish.celebrateUntil = performance.now() + 4200; fish.retarget = 0;
    spawnBubbles(fish.x, fish.y - 10, 16);
    showFishTag(fishName() + 'が迎えにきました');
    if (expired) {
      audio.endChime(true);
      if (navigator.vibrate) navigator.vibrate([120, 80, 120]);
    } else audio.endChime(false);
    announce('計測が完了しました。' + Core.formatJP(duration));
    document.body.classList.remove('focus');
    renderUI();
  }
  function discardTimer() {
    timer = Core.newTimer(settings.mode, settings.countdownMs, Date.now());
    resultShown = false; lastRecord = null;
    saveTimer(); audio.stopMusic(true); releaseWakeLock(); renderUI();
    toast('計測を破棄しました');
  }
  function buildPurposeChips() {
    var box = $('purposeChips'); box.innerHTML = '';
    PURPOSES.forEach(function (p) {
      var b = document.createElement('button');
      b.className = 'chip' + (lastRecord && lastRecord.purpose === p ? ' on' : '');
      b.textContent = p;
      b.onclick = function () {
        settings.purpose = settings.purpose === p ? '' : p; saveSettings();
        if (lastRecord) { lastRecord.purpose = settings.purpose; persistRecord(lastRecord); }
        buildPurposeChips();
      };
      box.appendChild(b);
    });
  }
  $('memoInput').addEventListener('change', function () {
    if (lastRecord) { lastRecord.memo = this.value.slice(0, 80); persistRecord(lastRecord); toast('メモを保存しました'); }
  });

  $('mainBtn').addEventListener('click', function () {
    if (timer.status === 'RUNNING') pauseTimer(); else startTimer();
  });
  $('subBtn').addEventListener('click', function () {
    var st = timer.status;
    if (st === 'RUNNING' || st === 'PAUSED') finishTimer(false);
    else if (st === 'COMPLETED') {
      timer = Core.newTimer(settings.mode, settings.countdownMs, Date.now());
      resultShown = false; saveTimer(); renderUI();
    } else if (settings.mode === 'countdown') openSheet('timeSheet');
    else openSheet('recordsSheet');
  });
  var discardArmed = false, discardTimerId = null;
  $('discardBtn').addEventListener('click', function () {
    if (!discardArmed) {
      discardArmed = true; this.textContent = '本当に破棄しますか？もう一度タップ';
      this.classList.add('armed');
      discardTimerId = setTimeout(function () { resetDiscard(); }, 3500);
    } else { resetDiscard(); discardTimer(); }
  });
  function resetDiscard() {
    discardArmed = false; clearTimeout(discardTimerId);
    $('discardBtn').textContent = 'この計測を破棄する';
    $('discardBtn').classList.remove('armed');
  }
  function setMode(mode) {
    if (timer.status === 'RUNNING' || timer.status === 'PAUSED') {
      toast('計測中はモードを切り替えられません。終了してからどうぞ'); return;
    }
    settings.mode = mode; saveSettings();
    timer = Core.newTimer(mode, settings.countdownMs, Date.now());
    resultShown = false; saveTimer(); renderUI();
  }
  $('modeStopwatch').addEventListener('click', function () { setMode('stopwatch'); });
  $('modeCountdown').addEventListener('click', function () { setMode('countdown'); });

  /* ---------- sheets ---------- */
  var openSheetId = null;
  function openSheet(id) {
    closeSheets(true);
    openSheetId = id;
    var el = $(id); el.hidden = false;
    $('backdrop').hidden = false;
    requestAnimationFrame(function () {
      el.classList.add('open'); $('backdrop').classList.add('show');
    });
    document.body.classList.remove('focus');
    if (id === 'recordsSheet') renderRecords();
    if (id === 'settingsSheet') renderSettings();
    if (id === 'fishSheet') { buildFishGrid(); }
    lastInteraction = Date.now();
  }
  function closeSheets(instant) {
    document.querySelectorAll('.sheet').forEach(function (el) {
      el.classList.remove('open');
      if (instant) el.hidden = true;
      else setTimeout(function () { if (!el.classList.contains('open')) el.hidden = true; }, 400);
    });
    $('backdrop').classList.remove('show');
    setTimeout(function () { if (!openSheetId) $('backdrop').hidden = true; }, instant ? 0 : 320);
    openSheetId = null;
  }
  $('backdrop').addEventListener('click', function () { closeSheets(); });
  document.querySelectorAll('[data-close]').forEach(function (b) {
    b.addEventListener('click', function () { closeSheets(); });
  });
  $('fishBtn').addEventListener('click', function () { openSheet('fishSheet'); });
  $('themeBtn').addEventListener('click', function () { openSheet('themeSheet'); });
  $('recordsBtn').addEventListener('click', function () { openSheet('recordsSheet'); });
  $('settingsBtn').addEventListener('click', function () { openSheet('settingsSheet'); });

  /* fish selector */
  var fishPreviews = [];
  function buildFishGrid() {
    var grid = $('fishGrid'); grid.innerHTML = ''; fishPreviews = [];
    Fish.SPECIES.forEach(function (sp) {
      var card = document.createElement('button');
      card.className = 'fish-card' + (sp.id === settings.fish ? ' on' : '');
      card.setAttribute('aria-label', sp.name + 'を選ぶ');
      var cv = document.createElement('canvas'); cv.width = 104; cv.height = 62;
      var fn = document.createElement('span'); fn.className = 'fn';
      fn.textContent = settings.fishNames[sp.id] || sp.name;
      var fs = document.createElement('span'); fs.className = 'fs'; fs.textContent = sp.sub;
      card.appendChild(cv); card.appendChild(fn); card.appendChild(fs);
      card.onclick = function () {
        settings.fish = sp.id; saveSettings();
        fish.inflate = 1; fish.retarget = 0;
        spawnBubbles(fish.x, fish.y - 8, 7);
        showFishTag(fishName() + 'がきました');
        buildFishGrid(); renderUI(); drawLogo();
      };
      grid.appendChild(card);
      fishPreviews.push({ sp: sp, ctx: cv.getContext('2d'), phase: Math.random() * 6 });
    });
    var sp = species();
    $('fishDesc').textContent = sp.name + ' — ' + sp.desc;
    $('fishNameInput').value = settings.fishNames[settings.fish] || '';
    $('fishNameInput').placeholder = '例：' + sp.name + 'の名前';
  }
  $('fishNameInput').addEventListener('change', function () {
    var v = this.value.trim().slice(0, 12);
    if (v) settings.fishNames[settings.fish] = v; else delete settings.fishNames[settings.fish];
    saveSettings(); buildFishGrid(); renderUI();
    toast(v ? '名前を「' + v + '」にしました' : '名前を戻しました');
  });

  /* theme selector */
  function buildThemeGrid() {
    var grid = $('themeGrid'); grid.innerHTML = '';
    var defs = [
      { id: 'morning', name: '朝', desc: '夜明けの水辺。淡い桃色と水色。', css: 'linear-gradient(180deg,#FFD6B8,#BDE7E6 45%,#489EAD)' },
      { id: 'day', name: '昼', desc: '透明度の高い青。砂に光の模様。', css: 'linear-gradient(180deg,#A4E9E6,#5FD2DB 45%,#197F9F)' },
      { id: 'night', name: '夜', desc: '月明かりと発光する微粒子。', css: 'linear-gradient(180deg,#255570,#152847 60%,#10192E)' },
      { id: 'auto', name: '自動', desc: '時刻に合わせて静かに移り変わる。', css: 'linear-gradient(90deg,#FFD6B8,#5FD2DB 50%,#152847)' }
    ];
    defs.forEach(function (d) {
      var b = document.createElement('button');
      b.className = 'theme-card' + (settings.theme === d.id ? ' on' : '');
      b.innerHTML = '<div class="theme-swatch" style="background:' + d.css + '"></div>' +
        '<span class="tn">' + d.name + '</span><span class="td">' + d.desc + '</span>';
      b.onclick = function () {
        settings.theme = d.id; saveSettings();
        applyTheme(effectiveTheme()); buildThemeGrid();
        toast(d.id === 'auto' ? '自動にしました（今は' + themeLabel(themeNow) + '）' : themeLabel(d.id) + 'の水槽にしました');
      };
      grid.appendChild(b);
    });
  }

  /* time setting */
  function syncTimeSheet() {
    var ms = settings.countdownMs;
    $('timeSelected').textContent = Core.formatHMS(ms);
    $('customH').value = Math.floor(ms / 3600000);
    $('customM').value = Math.floor(ms / 60000) % 60;
    $('customS').value = Math.floor(ms / 1000) % 60;
    document.querySelectorAll('.preset').forEach(function (b) {
      b.classList.toggle('on', +b.dataset.min * 60000 === ms);
    });
  }
  function buildTimeSheet() {
    var grid = $('presetGrid'); grid.innerHTML = '';
    PRESETS.forEach(function (min) {
      var b = document.createElement('button');
      b.className = 'pbtn preset'; b.dataset.min = min;
      b.textContent = min >= 60 ? (min / 60) + '時間' : min + '分';
      b.onclick = function () { settings.countdownMs = min * 60000; syncTimeSheet(); };
      grid.appendChild(b);
    });
    document.querySelectorAll('[data-drum]').forEach(function (b) {
      b.onclick = function () {
        var parts = b.dataset.drum.split(','), unit = parts[0], delta = +parts[1];
        var h = +$('customH').value || 0, m = +$('customM').value || 0, s = +$('customS').value || 0;
        if (unit === 'h') h = Math.max(0, Math.min(99, h + delta));
        if (unit === 'm') m = (m + delta + 60) % 60;
        if (unit === 's') s = (s + delta + 60) % 60;
        settings.countdownMs = ((h * 60 + m) * 60 + s) * 1000;
        syncTimeSheet();
      };
    });
    ['customH', 'customM', 'customS'].forEach(function (id) {
      $(id).addEventListener('change', function () {
        var h = Math.max(0, Math.min(99, +$('customH').value || 0));
        var m = Math.max(0, Math.min(59, +$('customM').value || 0));
        var s = Math.max(0, Math.min(59, +$('customS').value || 0));
        settings.countdownMs = ((h * 60 + m) * 60 + s) * 1000;
        syncTimeSheet();
      });
    });
    $('timeDecide').onclick = function () {
      if (settings.countdownMs < 1000) { toast('1秒以上に設定してください'); return; }
      saveSettings();
      if (timer.status === 'IDLE' || timer.status === 'COMPLETED') {
        settings.mode = 'countdown';
        timer = Core.newTimer('countdown', settings.countdownMs, Date.now());
        resultShown = false; saveTimer();
      }
      closeSheets(); renderUI();
      toast(Core.formatJP(settings.countdownMs) + 'に設定しました');
    };
    syncTimeSheet();
  }

  /* ---------- records & statistics ---------- */
  var selectedDay = null, editingId = null;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function renderRecords() {
    var now = Date.now(), stats = Core.statistics(records, now);
    var body = $('recordsBody');
    if (!records.length) {
      body.innerHTML = '<div class="empty-note">まだ記録がありません。<br>魚と一緒に時間を過ごすと、<br>ここに静かに積もっていきます。</div>' +
        dataActionsHTML();
      bindDataActions(); return;
    }
    var fy = Core.fiscalYear(new Date(now));
    var html = '<div class="stat-grid">' +
      stat(Core.formatJP(stats.today), '今日') + stat(Core.formatJP(stats.yesterday), '昨日') +
      stat(Core.formatJP(stats.thisWeek), '今週') + stat(Core.formatJP(stats.thisMonth), '今月') +
      stat(Core.formatJP(stats.thisYear), '今年') + stat(Core.formatJP(stats.thisFiscalYear), fy + '年度') +
      stat(Core.formatJP(stats.total), '累計') + stat(stats.count + '回', '計測回数') +
      stat(Core.formatJP(stats.average), '平均') + stat(Core.formatJP(stats.longest), '最長') +
      stat(Math.min(999, Math.round(stats.today / (settings.goalMin * 60000) * 100)) + '%', '今日の目標') +
      stat(Core.formatJP(stats.thisWeek / 7), '今週の日平均') + '</div>';
    html += '<p class="section-title">直近14日</p><canvas id="barChart" width="440" height="150"></canvas>';
    html += '<p class="section-title">' + new Date(now).getFullYear() + '年' + (new Date(now).getMonth() + 1) + '月</p><div id="heatmap"></div>';
    html += '<p class="section-title">曜日ごとの平均</p><p class="note">' +
      ['月', '火', '水', '木', '金', '土', '日'].map(function (d, i) {
        return d + ' ' + Core.formatJP(stats.weekdayAvg[(i + 1) % 7]);
      }).join('　') + '</p>';
    html += '<p class="section-title">時間帯の傾向</p><p class="note">' +
      ['深夜', '朝', '昼', '夜'].map(function (d, i) { return d + ' ' + Core.formatJP(stats.hourBuckets[i]); }).join('　') + '</p>';
    var list = records.filter(function (r) {
      return !selectedDay || Core.dayKey(r.startAt) === selectedDay;
    }).slice(0, 60);
    html += '<p class="section-title">' + (selectedDay ? selectedDay + ' の記録' : '最近の記録') +
      (selectedDay ? ' <button class="mini-btn" id="clearDay">すべて表示</button>' : '') + '</p>';
    if (!list.length) html += '<p class="note">この日の記録はありません。</p>';
    list.forEach(function (r) {
      var d = new Date(r.startAt);
      html += '<div class="record-row"><div class="rr-main">' +
        '<div class="rr-time">' + Core.formatJP(r.durationMs) + (r.edited ? ' <span style="font-size:10px;color:var(--accent)">修正済み</span>' : '') + '</div>' +
        '<div class="rr-meta">' + Core.dateLabel(d) + ' ' + Core.pad(d.getHours()) + ':' + Core.pad(d.getMinutes()) +
        ' ・ ' + (r.mode === 'countdown' ? 'カウントダウン' : 'ストップウォッチ') +
        (r.purpose ? ' ・ ' + esc(r.purpose) : '') + (r.memo ? ' ・ ' + esc(r.memo) : '') + '</div></div>' +
        '<button class="mini-btn" data-edit="' + r.id + '">編集</button>' +
        '<button class="mini-btn danger" data-del="' + r.id + '">削除</button></div>';
      if (editingId === r.id) {
        html += '<div class="edit-box">' +
          '<label>時間（分）</label><input type="number" id="editMin" min="1" max="100000" value="' + Math.max(1, Math.round(r.durationMs / 60000)) + '">' +
          '<label>用途</label><select id="editPurpose"><option value="">（なし）</option>' +
          PURPOSES.map(function (p) { return '<option' + (r.purpose === p ? ' selected' : '') + '>' + p + '</option>'; }).join('') + '</select>' +
          '<label>メモ</label><input type="text" id="editMemo" maxlength="80" value="' + esc(r.memo) + '">' +
          '<div class="data-actions"><button class="mini-btn" id="editSave">保存する</button>' +
          '<button class="mini-btn" id="editCancel">やめる</button></div></div>';
      }
    });
    html += '<p class="section-title">データ</p>' + dataActionsHTML() +
      '<p class="note">記録はこの端末の中だけに保存されます。ブラウザのデータを消すと記録も消えるため、ときどきJSONバックアップを保存してください。Safariとホーム画面版では保存場所が分かれる場合があります。その場合はJSONで移行できます。</p>';
    body.innerHTML = html;
    drawBarChart(stats, now); drawHeatmap(stats, now);
    var cd = $('clearDay'); if (cd) cd.onclick = function () { selectedDay = null; renderRecords(); };
    body.querySelectorAll('[data-edit]').forEach(function (b) {
      b.onclick = function () { editingId = editingId === b.dataset.edit ? null : b.dataset.edit; renderRecords(); };
    });
    body.querySelectorAll('[data-del]').forEach(function (b) {
      b.onclick = function () {
        if (!b.classList.contains('armed')) {
          b.classList.add('armed'); b.textContent = '本当に削除？';
          setTimeout(function () { b.classList.remove('armed'); b.textContent = '削除'; }, 3200);
          return;
        }
        records = records.filter(function (r) { return r.id !== b.dataset.del; });
        if (db) idb('delete', b.dataset.del);
        else try { localStorage.setItem('mizutoki.records.v1', JSON.stringify(records)); } catch (e) {}
        renderRecords(); renderUI(); toast('記録を削除しました');
      };
    });
    var es = $('editSave');
    if (es) es.onclick = function () {
      var r = records.find(function (x) { return x.id === editingId; });
      if (r) {
        var min = Math.max(1, +$('editMin').value || 1);
        r.durationMs = min * 60000;
        r.segments = [{ start: r.startAt, end: r.startAt + r.durationMs }];
        r.endAt = r.startAt + r.durationMs;
        r.purpose = $('editPurpose').value; r.memo = $('editMemo').value.slice(0, 80);
        r.edited = true; persistRecord(r);
      }
      editingId = null; renderRecords(); renderUI(); toast('記録を修正しました');
    };
    var ec = $('editCancel'); if (ec) ec.onclick = function () { editingId = null; renderRecords(); };
    bindDataActions();
    function stat(v, label) { return '<div class="stat"><b>' + v + '</b><span>' + label + '</span></div>'; }
  }
  function dataActionsHTML() {
    return '<div class="data-actions">' +
      '<button class="mini-btn" id="exportJson">JSONバックアップ</button>' +
      '<button class="mini-btn" id="exportCsv">CSV書き出し</button>' +
      '<button class="mini-btn" id="importJson">JSON復元</button>' +
      '<button class="mini-btn danger" id="clearAll">全記録を削除</button></div>' +
      '<input type="file" id="importFile" accept="application/json,.json" hidden>';
  }
  function download(name, content, type) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type: type }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 800);
  }
  function bindDataActions() {
    var stamp = Core.dayKey(Date.now());
    if ($('exportJson')) $('exportJson').onclick = function () {
      download('mizutoki-backup-' + stamp + '.json', JSON.stringify({
        app: 'MIZUTOKI', version: 1, exportedAt: new Date().toISOString(), records: records
      }, null, 2), 'application/json');
      toast('バックアップを保存しました');
    };
    if ($('exportCsv')) $('exportCsv').onclick = function () {
      download('mizutoki-records-' + stamp + '.csv', '\uFEFF' + Core.toCSV(records), 'text/csv');
      toast('CSVを保存しました');
    };
    if ($('importJson')) $('importJson').onclick = function () { $('importFile').click(); };
    if ($('importFile')) $('importFile').onchange = function () {
      var file = this.files[0]; if (!file) return;
      file.text().then(function (text) {
        var data;
        try { data = JSON.parse(text); } catch (e) { toast('ファイルを読み取れませんでした'); return; }
        var incoming = (Array.isArray(data) ? data : data.records || [])
          .map(Core.validateRecord).filter(Boolean);
        var known = {}; records.forEach(function (r) { known[r.id] = 1; });
        var added = 0;
        incoming.forEach(function (r) {
          if (!known[r.id]) { records.push(r); persistRecord(r); added++; }
        });
        records.sort(function (a, b) { return b.startAt - a.startAt; });
        renderRecords(); renderUI();
        toast(added ? added + '件を復元しました（重複は除きました）' : '新しい記録はありませんでした');
      }).catch(function () { toast('ファイルを読み取れませんでした'); });
    };
    if ($('clearAll')) $('clearAll').onclick = function () {
      if (!this.classList.contains('armed')) {
        this.classList.add('armed'); this.textContent = '本当に全て削除？';
        var self = this;
        setTimeout(function () { self.classList.remove('armed'); self.textContent = '全記録を削除'; }, 3500);
        return;
      }
      records = [];
      if (db) idb('clear');
      try { localStorage.removeItem('mizutoki.records.v1'); } catch (e) {}
      renderRecords(); renderUI(); toast('全ての記録を削除しました');
    };
  }
  function drawBarChart(stats, now) {
    var cv = $('barChart'); if (!cv) return;
    var ctx = cv.getContext('2d'); ctx.imageSmoothingEnabled = false;
    var days = [];
    for (var i = 13; i >= 0; i--) {
      var t = Core.startOfDay(now) - i * Core.DAY + 43200000;
      days.push({ key: Core.dayKey(t), ms: stats.byDay[Core.dayKey(t)] || 0, d: new Date(t) });
    }
    var max = Math.max(settings.goalMin * 60000, Math.max.apply(null, days.map(function (d) { return d.ms; })));
    var bw = cv.width / 14;
    ctx.fillStyle = 'rgba(120,140,140,.35)';
    var goalY = 128 - (settings.goalMin * 60000 / max) * 104;
    for (var gx = 0; gx < cv.width; gx += 8) ctx.fillRect(gx, goalY, 5, 2);
    days.forEach(function (d, i) {
      var h = Math.round(d.ms / max * 104);
      var x = Math.round(i * bw + 5), w = Math.round(bw - 10);
      ctx.fillStyle = i === 13 ? '#ef7d1e' : '#29AFC4';
      for (var y = 0; y < h; y += 6) ctx.fillRect(x, 128 - y - 5, w, 5);
      if (d.ms > 0) {
        ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--ink');
        ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(String(Math.round(d.ms / 60000)), x + w / 2, 128 - h - 6);
      }
      ctx.fillStyle = 'rgba(110,130,135,.9)'; ctx.font = '12px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(String(d.d.getDate()), x + w / 2, 146);
    });
  }
  function drawHeatmap(stats, now) {
    var box = $('heatmap'); if (!box) return;
    var d = new Date(now), first = new Date(d.getFullYear(), d.getMonth(), 1);
    var last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    var offset = (first.getDay() + 6) % 7, html = '';
    ['月', '火', '水', '木', '金', '土', '日'].forEach(function (w) { html += '<div class="heat-head">' + w + '</div>'; });
    for (var i = 0; i < offset; i++) html += '<div></div>';
    var max = Math.max(1, Math.max.apply(null, Object.keys(stats.byDay).map(function (k) { return stats.byDay[k]; }).concat([1])));
    for (var day = 1; day <= last; day++) {
      var key = d.getFullYear() + '-' + Core.pad(d.getMonth() + 1) + '-' + Core.pad(day);
      var ms = stats.byDay[key] || 0, ratio = ms / max;
      var bg = ms === 0 ? '' : 'background:rgba(41,175,196,' + (.22 + ratio * .78) + ');color:' + (ratio > .55 ? '#fff' : 'inherit');
      html += '<button class="heat-cell' + (day === d.getDate() ? ' today' : '') + '" style="' + bg +
        '" data-day="' + key + '" aria-label="' + key + ' ' + Core.formatJP(ms) + '">' + day + '</button>';
    }
    box.innerHTML = html;
    box.querySelectorAll('[data-day]').forEach(function (b) {
      b.onclick = function () { selectedDay = b.dataset.day; renderRecords(); };
    });
  }

  /* ---------- settings sheet ---------- */
  function switchRow(key, title, desc) {
    return '<div class="set-row"><div class="sr-text"><b>' + title + '</b><span>' + desc + '</span></div>' +
      '<button class="switch" role="switch" aria-checked="' + !!settings[key] + '" data-setting="' + key +
      '" aria-label="' + title + '"></button></div>';
  }
  function renderSettings() {
    $('settingsBody').innerHTML =
      '<p class="section-title">音</p>' +
      switchRow('music', '音楽', '和音だけの静かな音楽。計測中と、音ボタンで再生します。') +
      '<div class="set-row"><div class="sr-text"><b>音量</b><span>初期値は控えめです。</span></div>' +
      '<input type="range" id="volumeRange" min="0" max="100" value="' + Math.round(settings.volume * 100) + '" aria-label="音量"></div>' +
      switchRow('sfx', 'ボタンと水の音', '押す音、気泡、魚の反応音。') +
      switchRow('endSound', '終了の和音', 'カウントダウン終了時に穏やかな和音を鳴らします。') +
      '<p class="section-title">表示</p>' +
      switchRow('focusHide', '集中表示', '計測開始から10秒で操作UIを静かに隠します。タップで戻ります。') +
      switchRow('wakeLock', '画面を消さない', '計測中だけ画面スリープを防ぎます（対応端末のみ、電池を使います）。') +
      switchRow('reduced', '動きを減らす', '魚と水草の動きを穏やかにします。') +
      switchRow('powerSaver', '省電力表示', '描画を15fpsにし、遠くの魚を止めます。') +
      '<div class="set-row"><div class="sr-text"><b>1日の目標</b><span>時計の下の進捗バーに使います。</span></div>' +
      '<select class="goal-select" id="goalSelect" aria-label="1日の目標">' +
      [15, 30, 45, 60, 90, 120, 180, 240].map(function (m) {
        return '<option value="' + m + '"' + (settings.goalMin === m ? ' selected' : '') + '>' + m + '分</option>';
      }).join('') + '</select></div>' +
      '<p class="section-title">ホーム画面に追加</p>' +
      '<p class="note">iPhone：Safariでこのページを開き、共有ボタン →「ホーム画面に追加」。金魚のアイコンで、アプリのように全画面で開けます。<br>' +
      'Android：Chromeのメニュー →「アプリをインストール」または「ホーム画面に追加」。<br>' +
      '一度開けば、オフラインでもタイマー・魚・音楽・記録が使えます。</p>' +
      '<p class="section-title">プライバシーと制約</p>' +
      '<p class="note">アカウント不要。記録はこの端末の中だけに保存され、外部へ送信されません。広告・追跡・解析はありません。<br>' +
      '画面ロック中や別アプリ使用中も、開始・終了時刻から正しく計測します。ただしOSの制限により、ロック中の終了音は保証できません。復帰した時点で、設定時間までを正しく記録します。</p>' +
      '<p class="section-title">水刻について</p>' +
      '<p class="note">水刻 MIZUTOKI v1.0<br>スマートフォンを置いている間、小さな魚が静かに泳ぎ続ける、ドット絵の水族館タイマーです。</p>';
    $('settingsBody').querySelectorAll('[data-setting]').forEach(function (b) {
      b.onclick = function () {
        var key = b.dataset.setting;
        settings[key] = !settings[key]; saveSettings();
        b.setAttribute('aria-checked', settings[key]);
        syncAudio(); updateSoundBtn();
        if (key === 'music') {
          if (settings.music && timer.status === 'RUNNING') audio.startMusic(themeNow);
          if (!settings.music) audio.stopMusic(true);
        }
        if (key === 'wakeLock') { if (settings.wakeLock) requestWakeLock(); else releaseWakeLock(); }
        if (key === 'focusHide' && !settings.focusHide) document.body.classList.remove('focus');
      };
    });
    $('volumeRange').addEventListener('input', function () {
      settings.volume = this.value / 100; saveSettings(); syncAudio();
    });
    $('goalSelect').addEventListener('change', function () {
      settings.goalMin = +this.value; saveSettings(); renderUI();
    });
  }

  /* ---------- sound button & icons ---------- */
  var ICON_SOUND = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16 8.5a5 5 0 010 7l-1.2-1.2a3.4 3.4 0 000-4.6L16 8.5z"/><path d="M18.5 6a8.5 8.5 0 010 12l-1.2-1.2a6.9 6.9 0 000-9.6L18.5 6z"/></svg>';
  var ICON_MUTE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16 9l6 6M22 9l-6 6" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round"/></svg>';
  var ICON_GEAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.3 2h3.4l.5 3.1a7 7 0 012.4 1.4l2.9-1.2 2.4 2.4-1.2 2.9a7 7 0 011.4 2.4l3.1.5v3.4l-3.1.5a7 7 0 01-1.4 2.4l1.2 2.9-2.4 2.4-2.9-1.2a7 7 0 01-2.4 1.4l-.5 3.1h-3.4l-.5-3.1a7 7 0 01-2.4-1.4l-2.9 1.2-2.4-2.4 1.2-2.9a7 7 0 01-1.4-2.4L2 13.9v-3.4l3.1-.5a7 7 0 011.4-2.4L5.3 4.7l2.4-2.4 2.9 1.2a7 7 0 012.4-1.4L10.3 2zm1.7 6.2a3.8 3.8 0 100 7.6 3.8 3.8 0 000-7.6z" transform="scale(.92) translate(1 1)"/></svg>';
  function updateSoundBtn() {
    $('soundBtn').innerHTML = settings.music ? ICON_SOUND : ICON_MUTE;
    $('soundBtn').setAttribute('aria-pressed', settings.music);
  }
  $('settingsBtn').innerHTML = ICON_GEAR;
  $('soundBtn').addEventListener('click', function () {
    settings.music = !settings.music; saveSettings(); syncAudio(); updateSoundBtn();
    if (settings.music) { audio.startMusic(themeNow); toast('音楽を再生します'); }
    else { audio.stopMusic(true); toast('音楽を止めました'); }
  });

  /* ---------- tank interaction ---------- */
  var lastInteraction = Date.now();
  var REACTIONS = {
    kingyo: ['こちらを見ています', '寄ってきました', '嬉しそうです'],
    medaka: ['少し驚きました', 'すっと離れました', '様子を見ています'],
    betta: ['優雅に振り向きました', '鰭を広げました'],
    puffer: ['軽く膨らみました', 'ぷくっとしました'],
    mola: ['ゆったり反応しました', 'のんびりこちらを見ています']
  };
  $('tankWrap').addEventListener('pointerdown', function (e) {
    lastInteraction = Date.now();
    var wasFocus = document.body.classList.contains('focus');
    if (wasFocus) document.body.classList.remove('focus');
    var r = tank.getBoundingClientRect();
    var lx = (e.clientX - r.left) / r.width * W;
    var ly = (e.clientY - r.top) / r.height * H;
    var sp = species();
    var dist = Math.hypot(lx - fish.x, ly - fish.y);
    var now = performance.now();
    if (dist < sp.len * .62 + 12) {
      if (now - fish.lastTap < 650) return;
      fish.lastTap = now;
      fish.reactUntil = now + 1500; fish.blinkUntil = now + 180;
      var roll = Math.random();
      if (settings.fish === 'medaka' || roll < .3) {          // shy: dart away
        fish.tx = fish.x + (fish.x < W / 2 ? 60 : -60); fish.ty = fish.y + (Math.random() - .5) * 50;
      } else if (roll < .62) {                                 // approach
        fish.tx = lx + (lx < fish.x ? 26 : -26); fish.ty = ly;
      } else {                                                 // loop
        fish.celebrateUntil = now + 1400; fish.vy -= 9;
      }
      fish.retarget = now + 2200;
      spawnBubbles(fish.x + fish.dir * sp.len * .45, fish.y - 5, 6);
      audio.fishTap();
      var pool = REACTIONS[settings.fish] || ['こちらを見ています', '気泡を出しました', '尾鰭を大きく振りました'];
      showFishTag(fishName() + '：' + pool[Math.floor(Math.random() * pool.length)]);
    } else {
      ripples.push({ x: lx, y: ly, at: now });
      spawnBubbles(lx, ly, 3);
      audio.bubble();
    }
  });
  document.addEventListener('pointerdown', function () { lastInteraction = Date.now(); }, true);

  /* physical button press feedback + sounds */
  document.addEventListener('pointerdown', function (e) {
    var b = e.target.closest && e.target.closest('.pbtn');
    if (b && !b.disabled) { b.classList.add('pressed'); audio.buttonDown(); }
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (type) {
    document.addEventListener(type, function (e) {
      var b = e.target.closest && e.target.closest('.pbtn.pressed');
      if (b) { b.classList.remove('pressed'); if (type === 'pointerup') audio.buttonUp(); }
    }, true);
  });
  document.addEventListener('keydown', function (e) {
    var tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
    if (e.code === 'Space') { e.preventDefault(); if (!openSheetId) $('mainBtn').click(); }
    else if (e.key === 'Escape') closeSheets();
    else if (e.key === 'f') openSheet('fishSheet');
    else if (e.key === 't') openSheet('themeSheet');
    else if (e.key === 'r') openSheet('recordsSheet');
  });

  /* ---------- lifecycle ---------- */
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { saveTimer(); }
    else {
      updateDate();
      if (Core.isExpired(timer, Date.now())) finishTimer(true);
      renderUI(); requestWakeLock();
      if (audio.ctx && audio.ctx.state === 'suspended' && timer.status === 'RUNNING' && settings.music) audio.ctx.resume();
    }
  });
  window.addEventListener('pagehide', saveTimer);
  window.addEventListener('pageshow', function () { renderUI(); });

  /* ---------- logo ---------- */
  function drawLogo() {
    var cv = $('logoFish'), ctx = cv.getContext('2d');
    ctx.imageSmoothingEnabled = false; ctx.clearRect(0, 0, cv.width, cv.height);
    Fish.drawFish(ctx, species(), 44, 23, { phase: 1.2, amp: .7, scale: .62, breath: .5 });
  }

  /* ---------- main loop ---------- */
  var lastFrame = 0, lastTickSecond = -1;
  function loop(nowMs) {
    requestAnimationFrame(loop);
    var fps = settings.powerSaver ? 15 : 30;
    if (nowMs - lastFrame < 1000 / fps - 2) return;
    var dt = Math.min(.12, (nowMs - lastFrame) / 1000 || .033);
    lastFrame = nowMs;
    updateFish(dt, nowMs);
    drawTank(nowMs, dt);
    if (openSheetId === 'fishSheet') {
      fishPreviews.forEach(function (p, i) {
        p.phase += dt * 5;
        var ctx = p.ctx; ctx.clearRect(0, 0, 104, 62);
        var scale = Math.min(92 / (p.sp.len + p.sp.tailLen), 44 / (p.sp.h * 1.55));
        Fish.drawFish(ctx, p.sp, 52 + p.sp.tailLen * scale * .3, 31,
          { phase: p.phase, amp: .95, scale: scale, breath: (Math.sin(nowMs / 600 + i) + 1) / 2 });
      });
    }
    var now = Date.now(), sec = Math.floor(now / 1000);
    if (sec !== lastTickSecond) {
      lastTickSecond = sec;
      if (Core.isExpired(timer, now)) finishTimer(true);
      renderUI();
      if (sec % 20 === 0) updateDate();
      if (settings.focusHide && timer.status === 'RUNNING' && !openSheetId &&
          now - lastInteraction > 10000) document.body.classList.add('focus');
    }
  }

  /* ---------- init ---------- */
  function seedDemo() {
    if (!params.get('seed')) return;
    var now = Date.now(), demo = [];
    for (var i = 0; i < 16; i++) {
      var start = Core.startOfDay(now) - i * Core.DAY + (9 + (i % 5)) * 3600000;
      var dur = (12 + ((i * 37) % 55)) * 60000;
      demo.push(Core.validateRecord({
        id: 'demo-' + i, startAt: start, endAt: start + dur, durationMs: dur,
        mode: i % 2 ? 'countdown' : 'stopwatch', targetMs: dur, completed: true,
        fish: 'kingyo', theme: 'day', purpose: PURPOSES[i % PURPOSES.length], memo: '',
        segments: [{ start: start, end: start + dur }]
      }));
    }
    records = demo.filter(Boolean);
  }
  document.body.dataset.theme = themeNow;
  syncAudio(); updateSoundBtn(); buildThemeGrid(); buildTimeSheet();
  resizeTank(); buildStatics(); drawLogo(); updateDate();
  loadRecords().then(function () {
    seedDemo();
    restoreTimer();
    if (params.get('demo') === 'running' && timer.status === 'IDLE') {
      timer = Core.newTimer(settings.mode, settings.countdownMs, Date.now());
      Core.start(timer, Date.now() - 754000); saveTimer();
    }
    renderUI();
    if (params.get('sheet')) openSheet(params.get('sheet') + 'Sheet');
  });
  requestAnimationFrame(loop);
  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }
})();
