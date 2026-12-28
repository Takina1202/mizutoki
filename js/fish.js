/* MIZUTOKI fish — original pixel-art fish, drawn pixel by pixel.
   Each species has its own body profile, pattern, fins and temperament.
   Swimming is a travelling bend from tail to head, snapped to whole pixels
   so the silhouette stays true pixel art (no rotated/blurred sprites). */
(function (root) {
  'use strict';

  var SPECIES = [
    { id:'kingyo', name:'金魚', sub:'人懐っこい', len:54, h:30, tailLen:22, tail:'fan', peak:.62, blunt:2.6, top:.52,
      c:{out:'#5b2410',dark:'#c94f12',main:'#f07d1e',light:'#ffb03a',belly:'#fff3e0',fin:'rgba(255,150,60,.55)',accent:'#e2541e'},
      pattern:'patches', speed:1, eye:2.6, dorsal:.34, anal:.3, pect:9, desc:'橙と白。近づくと寄ってくる。' },
    { id:'medaka', name:'メダカ', sub:'少し臆病', len:34, h:11, tailLen:9, tail:'round', peak:.55, blunt:1.7, top:.46,
      c:{out:'#3d545e',dark:'#93aeb5',main:'#c9dbdc',light:'#e6f0ee',belly:'#f4f8f2',fin:'rgba(200,225,225,.5)',accent:'#5f8291'},
      pattern:'medaka', speed:1.15, eye:1.9, dorsal:.5, anal:.55, pect:5, desc:'銀青の小さな影。群れの記憶。' },
    { id:'koi', name:'錦鯉', sub:'堂々としている', len:72, h:27, tailLen:18, tail:'fork', peak:.58, blunt:2.4, top:.5,
      c:{out:'#4a2c22',dark:'#d8cfc0',main:'#f6efe2',light:'#fffaf0',belly:'#fffdf6',fin:'rgba(250,240,220,.55)',accent:'#d63c22'},
      pattern:'koi', speed:.8, eye:2.2, dorsal:.3, anal:.26, pect:10, desc:'白地に緋の斑。ゆったりと巡る。' },
    { id:'clown', name:'クマノミ', sub:'元気で好奇心旺盛', len:44, h:24, tailLen:11, tail:'round', peak:.6, blunt:2.5, top:.52,
      c:{out:'#4a1e08',dark:'#d95d10',main:'#f5821f',light:'#ffa63d',belly:'#ffb84d',fin:'rgba(255,160,70,.6)',accent:'#ffffff'},
      pattern:'clown', speed:1.1, eye:2.4, dorsal:.36, anal:.32, pect:8, desc:'橙に白の三本帯。よく跳ねる。' },
    { id:'tang', name:'ナンヨウハギ', sub:'マイペース', len:58, h:30, tailLen:14, tail:'crescent', peak:.6, blunt:2.7, top:.52,
      c:{out:'#101c4e',dark:'#1c3fae',main:'#2b5ce6',light:'#4d86ff',belly:'#7fb0ff',fin:'rgba(70,120,255,.55)',accent:'#ffd83d'},
      pattern:'tang', speed:1.05, eye:2.3, dorsal:.34, anal:.3, pect:9, desc:'群青と黄色い尾。南の海の色。' },
    { id:'betta', name:'ベタ', sub:'優雅', len:48, h:22, tailLen:28, tail:'veil', peak:.64, blunt:2.3, top:.5,
      c:{out:'#2a0e33',dark:'#5e1a6e',main:'#93308f',light:'#c65bb0',belly:'#e08ac4',fin:'rgba(190,70,160,.45)',accent:'#ff7a59'},
      pattern:'betta', speed:.7, eye:2.2, dorsal:.55, anal:.68, pect:7, desc:'ヴェールのような鰭を引く。' },
    { id:'neon', name:'ネオンテトラ', sub:'光を集める', len:36, h:13, tailLen:10, tail:'fork', peak:.56, blunt:1.9, top:.48,
      c:{out:'#14313d',dark:'#1d6f8e',main:'#37c8e8',light:'#a8f2ff',belly:'#eef6ee',fin:'rgba(180,235,245,.5)',accent:'#e83a2e'},
      pattern:'neon', speed:1.2, eye:2, dorsal:.42, anal:.4, pect:5, desc:'青い光の線と赤い尾。' },
    { id:'angel', name:'エンゼルフィッシュ', sub:'静かに漂う', len:50, h:40, tailLen:16, tail:'filament', peak:.55, blunt:3.4, top:.5,
      c:{out:'#2c3440',dark:'#8fa3b0',main:'#cfdde2',light:'#eef4f2',belly:'#f8fbf6',fin:'rgba(205,225,230,.45)',accent:'#232a33'},
      pattern:'angel', speed:.65, eye:2.3, dorsal:1.0, anal:1.0, pect:6, desc:'銀の円盤に黒い帯。' },
    { id:'guppy', name:'グッピー', sub:'よく泳ぎ回る', len:38, h:15, tailLen:18, tail:'guppyfan', peak:.66, blunt:2, top:.48,
      c:{out:'#173d3a',dark:'#1d7a72',main:'#2fb3a3',light:'#7fe0cd',belly:'#e6f4e4',fin:'rgba(255,150,60,.6)',accent:'#ff8a3d'},
      pattern:'guppy', speed:1.25, eye:2.1, dorsal:.6, anal:.4, pect:6, desc:'孔雀のような尾を広げる。' },
    { id:'puffer', name:'フグ', sub:'のんびり屋', len:46, h:34, tailLen:10, tail:'round', peak:.6, blunt:3, top:.52,
      c:{out:'#4d3d16',dark:'#a98c3a',main:'#d9bc62',light:'#efdc96',belly:'#fbf3d8',fin:'rgba(240,220,150,.55)',accent:'#6e5a24'},
      pattern:'puffer', speed:.6, eye:2.8, dorsal:.28, anal:.28, pect:8, desc:'丸い体に小さな鰭。驚くと膨らむ。' },
    { id:'mola', name:'マンボウ', sub:'ゆったり', len:64, h:50, tailLen:6, tail:'clavus', peak:.58, blunt:3.6, top:.5,
      c:{out:'#33424e',dark:'#6e8896',main:'#9db6c0',light:'#c8dade',belly:'#eef4f0',fin:'rgba(170,200,205,.55)',accent:'#54707e'},
      pattern:'mola', speed:.45, eye:2.2, dorsal:1.05, anal:1.05, pect:7, desc:'月を眺めるような大きな円盤。' },
    { id:'suikage', name:'透影', sub:'水刻の魚', len:50, h:24, tailLen:20, tail:'veil', peak:.6, blunt:2.5, top:.5,
      c:{out:'#2a5f74',dark:'#8fd0dc',main:'#c4eef2',light:'#dcf8f4',belly:'#f2fdf8',fin:'rgba(160,230,235,.4)',accent:'#ff9db4'},
      pattern:'glass', speed:.85, eye:2.5, dorsal:.5, anal:.55, pect:8, desc:'透き通る体に小さな灯り。水刻だけの魚。' }
  ];
  var BY_ID = {}; SPECIES.forEach(function (s) { BY_ID[s.id] = s; });

  var rgbCache = {};
  function rgb(col) {
    if (rgbCache[col]) return rgbCache[col];
    var out;
    if (col[0] === '#') {
      var n = parseInt(col.slice(1), 16);
      out = [n >> 16 & 255, n >> 8 & 255, n & 255];
    } else {
      var m = col.match(/[\d.]+/g) || [0, 0, 0];
      out = [+m[0], +m[1], +m[2]];
    }
    return (rgbCache[col] = out);
  }
  function mix(a, b, t) {
    var A = rgb(a), B = rgb(b);
    return 'rgb(' + Math.round(A[0] + (B[0] - A[0]) * t) + ',' +
      Math.round(A[1] + (B[1] - A[1]) * t) + ',' + Math.round(A[2] + (B[2] - A[2]) * t) + ')';
  }
  function hash(x, y) { var n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); }
  function blob(u, v, seed) {
    return Math.sin(u * 11 + seed) + Math.sin(v * 9 - seed * 1.7) + Math.sin((u + v) * 6 + seed * .6);
  }

  function profile(sp, u) {
    var v = u < sp.peak ? (u / sp.peak) * .5 : .5 + (u - sp.peak) / (1 - sp.peak) * .5;
    var d = Math.abs(2 * v - 1);
    var p = Math.pow(Math.max(0, 1 - Math.pow(d, sp.blunt)), 1 / sp.blunt * .9);
    if (sp.pattern !== 'mola' && u < .22) p *= .45 + .55 * (u / .22);     // caudal peduncle
    if (sp.pattern === 'mola' && u < .14) p = Math.max(p, .78);        // truncated rear
    if (u > .93) p *= 1 - Math.pow((u - .93) / .07, 1.6) * .52;          // rounded head / mouth
    return p;
  }

  function bodyColor(sp, u, t, x, y) {
    var c = sp.c, col;
    if (t < .3) col = mix(c.dark, c.main, .3);
    else if (t < .68) col = c.main;
    else col = mix(c.light, c.belly, .45);
    switch (sp.pattern) {
      case 'patches': // goldfish white patches
        if (blob(u, t, 7.3) > 1.42 && t > .3) col = mix('#fff6e8', c.light, .18);
        if (u > .8 && t < .4) col = mix(c.accent, c.main, .35);
        break;
      case 'koi':
        if (blob(u, t, 5.3) > .85) col = mix(c.accent, '#f2762e', t * .5);
        if (blob(u, t, 9.1) > 2.25) col = '#33302e';
        break;
      case 'clown': {
        var bands = [[.13, .24], [.47, .6], [.8, .92]];
        for (var i = 0; i < 3; i++) {
          if (u > bands[i][0] - .025 && u < bands[i][1] + .025) col = '#2b1a10';
          if (u >= bands[i][0] && u <= bands[i][1]) col = t < .5 ? '#ffffff' : '#ffeedd';
        }
        break;
      }
      case 'tang':
        if (t < .3 && u < .88) col = mix('#101c4e', '#1c3fae', u);
        if (u < .16) col = '#ffd83d';
        break;
      case 'neon':
        if (t > .3 && t < .52) col = mix('#37c8e8', '#c8fbff', .65);
        else if (t >= .52 && u < .66 - t * .28) col = mix('#e83a2e', '#ff7a4d', t - .5);
        else if (t <= .3) col = mix('#2a6b7d', '#2b8aa8', u);
        break;
      case 'angel': {
        var ab = [[.18, .3], [.48, .62], [.82, .94]];
        for (var j = 0; j < 3; j++) if (u > ab[j][0] && u < ab[j][1]) col = mix('#232a33', '#46525e', t);
        break;
      }
      case 'betta':
        if (t < .3) col = mix(col, '#7fe8e0', .25);
        if (t > .75) col = mix(col, c.accent, .35);
        break;
      case 'guppy':
        if (t > .68) col = mix(col, '#b8fff2', .3);
        if (u > .78) col = mix(col, '#ffd23d', .3);
        break;
      case 'puffer':
        if (hash(Math.floor(x / 3), Math.floor(y / 3)) > .86 && t < .8) col = c.accent;
        break;
      case 'mola':
        if (hash(Math.floor(x / 4), Math.floor(y / 4)) > .92) col = mix(col, c.accent, .35);
        break;
      case 'medaka':
        if (Math.abs(t - .48) < .07) col = mix(col, '#5f8291', .55);
        if (t < .2) col = mix(col, '#8fb4ac', .5);
        break;
      case 'glass':
        col = mix(col, '#ffffff', .35);
        if (Math.abs(t - .5) < .045) col = '#e8fff8';
        if (Math.abs(u - .62) < .028 && Math.abs(t - .52) < .085) col = c.accent; // small heart-light
        break;
    }
    return col;
  }

  /* Draw one fish. opts: dir(1|-1), phase, amp, blink(0..1), breath(0..1),
     inflate(1..1.35), pitch(-1..1), alpha, scale, celebrate(0..1) */
  function drawFish(ctx, sp, cx, cy, o) {
    o = o || {};
    var dir = o.dir || 1, phase = o.phase || 0, amp = o.amp == null ? 1 : o.amp;
    var scale = o.scale || 1, inflate = o.inflate || 1;
    var L = sp.len * .92, H = sp.h * 1.14 * inflate, TL = sp.tailLen * .95;
    var chunk = Math.max(2.2, sp.len / 17); /* low-res chunky dot, PIXELKIN-style */
    ctx.save();
    if (o.alpha != null) ctx.globalAlpha = o.alpha;
    function bend(u) { return Math.round(Math.sin(phase - u * 2.4) * amp * 3.2 * Math.pow(1 - u, 1.4)); }
    function px(lx, ly, col) {
      var gx = Math.round(lx / chunk) * chunk, gy = Math.round(ly / chunk) * chunk;
      var x0 = Math.round(cx + dir * (gx - chunk / 2) * scale);
      var x1 = Math.round(cx + dir * (gx + chunk / 2) * scale);
      var y0 = Math.round(cy + (gy - chunk / 2) * scale);
      var y1 = Math.round(cy + (gy + chunk / 2) * scale);
      ctx.fillStyle = col;
      ctx.fillRect(Math.min(x0, x1), Math.min(y0, y1),
                   Math.max(1, Math.abs(x1 - x0)), Math.max(1, Math.abs(y1 - y0)));
    }
    var pitch = (o.pitch || 0) * .16;

    /* --- tail fin --- */
    var tailWag = Math.sin(phase) * amp;
    for (var tx = 0; tx < TL; tx += 1) {
      var tu = tx / TL;                                  // 0 at body, 1 at tip
      var lx = -L / 2 - tx + 2;
      var spread;
      switch (sp.tail) {
        case 'fan': spread = H * (.3 + tu * .58) * (1 - Math.pow(tu,3) * .32); break;
        case 'veil': spread = H * (.26 + tu * .66) * (1 - Math.pow(tu,3) * .22); break;
        case 'guppyfan': spread = H * (.26 + tu * .84) * (1 - Math.pow(tu, 3) * .38); break;
        case 'fork': spread = H * (.26 + tu * .52); break;
        case 'crescent': spread = H * (.28 + tu * .66); break;
        case 'filament': spread = H * (.34 + tu * .5); break;
        case 'clavus': spread = H * .42 * (1 - tu * .3); break;
        default: spread = H * (.26 + tu * .38) * (1 - tu * tu * .42);
      }
      var cyOff = bend(0) + Math.round(tailWag * tu * tu * 7) + pitch * lx;
      for (var ty = -spread; ty <= spread; ty += 1) {
        var tt = Math.abs(ty) / (spread || 1);
        if (sp.tail === 'fork' && tu > .55 && tt < (tu - .55) * 1.5) continue;      // fork notch
        if (sp.tail === 'crescent' && tu > .5 && tt < (tu - .5) * 1.1) continue;
        if (sp.tail === 'fan' && tu > .8 && tt < .18) continue;                      // double-tail split
        var col = sp.c.fin;
        if (sp.pattern === 'guppy' && hash(Math.floor(tx / 3), Math.floor((ty + spread) / 3)) > .78) col = 'rgba(60,40,90,.55)';
        if (sp.pattern === 'tang') col = 'rgba(255,216,61,.85)';
        if (sp.pattern === 'betta' && (tx + Math.floor(Math.abs(ty))) % 4 === 0) col = 'rgba(255,122,89,.4)';
        if ((tx + Math.floor(Math.abs(ty))) % 5 === 0) col = 'rgba(255,255,255,.20)';
        if (tt > .96) col = 'rgba(30,60,75,.5)';
        px(lx, (cyOff + ty), col);
      }
    }
    /* angel / mola trailing filaments */
    if (sp.tail === 'filament' || sp.id === 'angel') {
      for (var f = 0; f < 2; f++) {
        var fy = (f ? 1 : -1) * H * .3;
        for (var fx = 0; fx < TL * 1.5; fx++) {
          px(-L / 2 - fx,
             (bend(0) + fy + Math.sin(phase - fx * .12) * fx * .06 * amp + (f ? fx * .14 : -fx * .1)),
             sp.c.fin);
        }
      }
    }

    /* --- dorsal & anal fins (behind body) --- */
    function finBand(isTop, heightRatio, u0, u1, colFn) {
      for (var i = 0; i <= L; i++) {
        var u = i / L; if (u < u0 || u > u1) continue;
        var half = profile(sp, u) * H / 2;
        var fh = Math.sin((u - u0) / (u1 - u0) * Math.PI) * H * heightRatio * .42;
        if (sp.id === 'angel' || sp.id === 'mola') fh = Math.pow(Math.sin(Math.pow((u - u0) / (u1 - u0), .72) * Math.PI), 1.2) * H * heightRatio * .52;
        var lx2 = -L / 2 + i;
        var base = (isTop ? -half * sp.top * 2 : half * (1 - sp.top) * 2);
        for (var j = 0; j < fh; j++) {
          var edge = j > fh - 1.6;
          px(lx2, (bend(u) + base + (isTop ? -j : j) + pitch * lx2),
             edge ? 'rgba(30,60,75,.45)' : colFn(u, j));
        }
      }
    }
    finBand(true, sp.dorsal, .12, .82, function (u, j) {
      return sp.pattern === 'clown' && u > .47 && u < .6 ? 'rgba(255,255,255,.75)' : sp.c.fin;
    });
    finBand(false, sp.anal, .1, .72, function () { return sp.c.fin; });

    /* --- body --- */
    var breath = o.breath || 0;
    for (var i2 = 0; i2 <= L; i2++) {
      var u2 = i2 / L;
      var half2 = profile(sp, u2) * H / 2 * (1 + breath * .03 * Math.sin(u2 * Math.PI));
      var topH = half2 * sp.top * 2, botH = half2 * (1 - sp.top) * 2;
      var lx3 = -L / 2 + i2;
      var y0 = bend(u2) + pitch * lx3;
      var yTop = Math.round(-topH), yBot = Math.round(botH);
      for (var yy = yTop; yy <= yBot; yy++) {
        var t = (yy - yTop) / Math.max(1, yBot - yTop);
        var col2;
        if (yy === yTop || yy === yBot || i2 === 0 || i2 >= L - 1) col2 = sp.c.out;
        else col2 = bodyColor(sp, u2, t, i2, yy);
        /* gill curve */
        var gillU = .76 + breath * .012;
        if (Math.abs(u2 - gillU + Math.abs(t - .5) * .05) < .012 && t > .12 && t < .88) col2 = mix(sp.c.dark, sp.c.out, .5);
        px(lx3, (y0 + yy), col2);
      }
    }

    /* --- pectoral fin (front, flapping on its own period) --- */
    var flap = Math.sin(phase * 1.7 + 1.2) * .5 + .5;
    var pcx = L * .18, pcy = H * .14 + bend(.68);
    var pr = sp.pect * .78 * (0.75 + flap * .45);
    for (var a = 0; a < pr; a++) {
      var pw = Math.sin(a / pr * Math.PI) * pr * .42;
      for (var b = -pw; b <= pw; b++) {
        px((pcx - a * .85), (pcy + b + a * .5 + pitch * pcx),
           a > pr - 1.6 ? 'rgba(30,60,75,.4)' : sp.c.fin);
      }
    }
    /* pelvic fin */
    for (var p = 0; p < sp.pect * .8; p++) {
      px((L * .08 - p * .6), (H * .34 + p + bend(.58)), sp.c.fin);
    }

    /* --- eye & mouth --- */
    var eyeX = L * .36, eyeY = -H * .13 + bend(.86) + pitch * eyeX;
    var er = sp.eye * 1.15, blink = o.blink || 0;
    for (var ex = -er - 1; ex <= er + 1; ex++) for (var ey = -er - 1; ey <= er + 1; ey++) {
      var dd = Math.sqrt(ex * ex + ey * ey);
      if (dd > er + .6) continue;
      var ecol = dd > er - .4 ? (sp.id === 'kingyo' ? '#d98a1e' : sp.c.out) : '#14181f';
      if (blink > .5 && Math.abs(ey) > er * .25) ecol = sp.c.main;
      px((eyeX + ex), (eyeY + ey), ecol);
    }
    if (blink <= .5) px((eyeX + er * .35), (eyeY - er * .4), '#ffffff');
    /* blush cheek */
    px(eyeX - er * 1.9, eyeY + er * 1.25, 'rgba(255,150,160,.75)');
    px(eyeX - er * 1.9 + chunk, eyeY + er * 1.25, 'rgba(255,150,160,.55)');
    var mouthOpen = breath > .72 || (o.celebrate || 0) > 0;
    var mx = L / 2 - 1, my = H * .02 + bend(1) + pitch * mx;
    px(mx, my, sp.c.out);
    if (mouthOpen) { px(mx, my + 1, sp.c.out); px(mx - 1, my + .5, sp.c.out); }
    if (sp.id === 'puffer') { px(mx + 1, my, sp.c.out); px(mx + 1, my + 1, '#fff6e0'); }

    ctx.restore();
    return { w: L + TL, h: H * 1.9, cx: cx, cy: cy };
  }

  /* Render a still sprite (for selector / icon / exports). */
  function sprite(sp, scale, phase) {
    var pad = 6;
    var w = Math.ceil((sp.len + sp.tailLen) * scale) + pad * 2;
    var h = Math.ceil(sp.h * 2.3 * scale) + pad * 2;
    var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    var ctx = cv.getContext('2d'); ctx.imageSmoothingEnabled = false;
    drawFish(ctx, sp, w / 2 + sp.tailLen * scale * .32, h / 2, { phase: phase || 1.1, amp: .8, scale: scale, breath: .4 });
    return cv;
  }

  root.MizutokiFish = { SPECIES: SPECIES, BY_ID: BY_ID, drawFish: drawFish, sprite: sprite, mix: mix };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.MizutokiFish;
})(typeof self !== 'undefined' ? self : this);
