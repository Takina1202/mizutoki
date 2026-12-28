/* MIZUTOKI aquarium — layered pixel-art water.
   Static layer (gradient, far rocks, rocks, sand) is pre-rendered;
   dynamic layer (rays, caustics, seaweed, particles, bubbles) animates.
   Layout is seeded, so morning/day/night share one place and only the
   light changes. */
(function (root) {
  'use strict';

  var PALETTES = {
    morning: { top:'#BDE7E6', mid:'#83CFD3', deep:'#489EAD', floor:'#286983',
      ray:'rgba(255,241,214,.13)', glow:'#FFD6B8', sand:'#f2dfba', sandDark:'#d9bd8a',
      rockFar:'#5d9aa8', rock:'#7a8b84', rockDark:'#4c5f5c', rockLight:'#a8b8a4',
      weed:'#3e8f6e', weedDark:'#27634c', weedLight:'#79c491', coral:'#f2a18c',
      surface:'rgba(255,246,224,.85)', particle:'rgba(255,250,235,.55)', vignette:'rgba(40,105,131,.28)' },
    day: { top:'#A4E9E6', mid:'#5FD2DB', deep:'#29AFC4', floor:'#197F9F',
      ray:'rgba(228,250,244,.14)', glow:'#E4FAF4', sand:'#f4e7c3', sandDark:'#dec491',
      rockFar:'#3d93ad', rock:'#6d857c', rockDark:'#40564f', rockLight:'#9db8a6',
      weed:'#2e9e6b', weedDark:'#1c6e4a', weedLight:'#6fd598', coral:'#ff9d7e',
      surface:'rgba(240,255,250,.9)', particle:'rgba(255,255,255,.5)', vignette:'rgba(17,83,111,.26)' },
    night: { top:'#255570', mid:'#1C3B5D', deep:'#152847', floor:'#10192E',
      ray:'rgba(178,222,217,.09)', glow:'#B2DED9', sand:'#8d94a4', sandDark:'#5d6579',
      rockFar:'#1d3550', rock:'#33465c', rockDark:'#1b2938', rockLight:'#548CA0',
      weed:'#17483f', weedDark:'#0e2f2a', weedLight:'#276355', coral:'#7a6aa8',
      surface:'rgba(178,222,217,.55)', particle:'rgba(190,235,230,.6)', vignette:'rgba(8,14,28,.45)' }
  };

  function rng(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function hexRgb(h) { var n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function mixHex(a, b, t) {
    if (a[0] !== '#' || b[0] !== '#') return t < .5 ? a : b;
    var A = hexRgb(a), B = hexRgb(b);
    return 'rgb(' + A.map(function (v, i) { return Math.round(v + (B[i] - v) * t); }).join(',') + ')';
  }
  function blendPalettes(a, b, t) {
    var out = {};
    Object.keys(a).forEach(function (k) { out[k] = mixHex(a[k], b[k], t); });
    return out;
  }

  function layout(W, H) {
    var r = rng(20261228);
    var sandY = Math.round(H * .86);
    var weeds = [];
    var clusters = [.04, .1, .16, .8, .88, .95, .3, .68];
    clusters.forEach(function (fx, ci) {
      var n = 2 + Math.floor(r() * 3);
      for (var i = 0; i < n; i++) weeds.push({
        x: fx * W + (r() - .5) * 16, h: H * (.13 + r() * .24) * (ci > 5 ? .55 : 1),
        w: 2 + r() * 2.4, phase: r() * 6.28, lean: (r() - .5) * .5,
        back: ci > 5, tone: r()
      });
    });
    var rocks = [
      { x: W * .13, y: sandY + 6, rx: W * .15, ry: H * .055 },
      { x: W * .87, y: sandY + 7, rx: W * .16, ry: H * .062 },
      { x: W * .58, y: sandY + 10, rx: W * .1, ry: H * .045 },
      { x: W * .34, y: sandY + 12, rx: W * .07, ry: H * .035 }
    ];
    var shells = [], pebbles = [], i;
    for (i = 0; i < 26; i++) pebbles.push({ x: r() * W, y: sandY + 4 + r() * (H - sandY - 6), s: 1 + r() * 2, t: r() });
    for (i = 0; i < 7; i++) shells.push({ x: r() * W, y: sandY + 6 + r() * (H - sandY - 10), t: r() });
    var snow = [];
    for (i = 0; i < 64; i++) snow.push({ x: r() * W, y: r() * H, s: r() < .8 ? 1 : 2, v: .015 + r() * .05, ph: r() * 6.28 });
    var farFish = [];
    for (i = 0; i < 4; i++) farFish.push({ x: r() * W, y: H * (.18 + r() * .4), dir: r() < .5 ? 1 : -1, v: .05 + r() * .06, ph: r() * 6.28 });
    return { sandY: sandY, weeds: weeds, rocks: rocks, shells: shells, pebbles: pebbles, snow: snow, farFish: farFish };
  }

  function renderStatic(W, H, pal, theme, lay) {
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var ctx = cv.getContext('2d'); ctx.imageSmoothingEnabled = false;
    var r = rng(777);
    /* water gradient in pixel bands with dither */
    for (var y = 0; y < H; y++) {
      var t = y / H;
      var col = t < .42 ? mixHex(pal.top, pal.mid, t / .42)
        : t < .78 ? mixHex(pal.mid, pal.deep, (t - .42) / .36)
        : mixHex(pal.deep, pal.floor, (t - .78) / .22);
      ctx.fillStyle = col; ctx.fillRect(0, y, W, 1);
    }
    for (var d = 0; d < W * H * .012; d++) {
      ctx.fillStyle = r() < .5 ? 'rgba(255,255,255,.05)' : 'rgba(0,40,60,.05)';
      ctx.fillRect(Math.floor(r() * W), Math.floor(r() * H), 1, 1);
    }
    /* glow: morning sun / day bright surface / night moon */
    var gx = theme === 'morning' ? W * .22 : theme === 'night' ? W * .78 : W * .5;
    var grad = ctx.createRadialGradient(gx, -H * .08, 4, gx, -H * .08, W * .85);
    grad.addColorStop(0, pal.ray.replace(/[\d.]+\)$/, '.55)'));
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H * .7);
    if (theme === 'night') { /* moon disc seen through water */
      ctx.fillStyle = 'rgba(220,245,240,.8)';
      for (var my = -9; my <= 9; my++) for (var mx = -9; mx <= 9; mx++)
        if (mx * mx + my * my <= 72) ctx.fillRect(Math.round(gx + mx), Math.round(H * .07 + my), 1, 1);
      ctx.fillStyle = 'rgba(160,205,205,.5)';
      ctx.fillRect(Math.round(gx - 4), Math.round(H * .07 - 3), 3, 2);
      ctx.fillRect(Math.round(gx + 2), Math.round(H * .07 + 3), 4, 2);
    }
    if (theme === 'morning') { /* peach dawn wash near the surface */
      var mg = ctx.createLinearGradient(0, 0, 0, H * .42);
      mg.addColorStop(0, 'rgba(255,214,184,.42)');
      mg.addColorStop(1, 'rgba(255,214,184,0)');
      ctx.fillStyle = mg; ctx.fillRect(0, 0, W, H * .42);
    }
    /* far terrain silhouette */
    ctx.fillStyle = pal.rockFar; ctx.globalAlpha = .5;
    ctx.beginPath(); ctx.moveTo(0, H);
    for (var fx = 0; fx <= W; fx += 4) {
      var fy = lay.sandY - 14 - Math.abs(Math.sin(fx * .021 + 1.3)) * H * .16 - Math.sin(fx * .11) * 3;
      ctx.lineTo(fx, fy);
    }
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;

    /* sand */
    for (var sx = 0; sx < W; sx++) {
      var edge = lay.sandY + Math.round(Math.sin(sx * .045 + 2) * 3 + Math.sin(sx * .013) * 2);
      for (var sy = edge; sy < H; sy++) {
        var st = (sy - edge) / Math.max(1, H - edge);
        ctx.fillStyle = mixHex(pal.sand, pal.sandDark, st * .8);
        ctx.fillRect(sx, sy, 1, 1);
      }
      ctx.fillStyle = mixHex(pal.sand, '#ffffff', .35); ctx.fillRect(sx, edge, 1, 1);
    }
    lay.pebbles.forEach(function (p) {
      ctx.fillStyle = p.t < .5 ? pal.sandDark : pal.rock;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), Math.ceil(p.s), Math.max(1, Math.ceil(p.s * .6)));
    });
    lay.shells.forEach(function (s) {
      ctx.fillStyle = s.t < .5 ? '#f6d9c8' : '#e8c8d8';
      var x = Math.round(s.x), yy = Math.round(s.y);
      ctx.fillRect(x - 2, yy, 5, 1); ctx.fillRect(x - 1, yy - 1, 3, 1); ctx.fillRect(x, yy - 2, 1, 1);
      ctx.fillStyle = 'rgba(120,80,70,.5)'; ctx.fillRect(x, yy, 1, 1);
    });
    /* one small starfish */
    ctx.fillStyle = theme === 'night' ? '#8a6a7a' : '#e88a5e';
    var stx = Math.round(W * .46), sty = lay.sandY + Math.round((H - lay.sandY) * .55);
    [[0,0],[0,-2],[0,-1],[-2,1],[-1,0],[2,1],[1,0],[-1,2],[1,2]].forEach(function (o) {
      ctx.fillRect(stx + o[0], sty + o[1], 1, 1);
    });

    /* rocks with shading, speckles, moss */
    lay.rocks.forEach(function (rock, ri) {
      var rr = rng(100 + ri);
      for (var x = Math.floor(rock.x - rock.rx); x <= rock.x + rock.rx; x++) {
        for (var y2 = Math.floor(rock.y - rock.ry); y2 <= rock.y + rock.ry; y2++) {
          var nx = (x - rock.x) / rock.rx, ny = (y2 - rock.y) / rock.ry;
          var wob = Math.sin(Math.atan2(ny, nx) * 5 + ri * 2) * .09;
          if (nx * nx + ny * ny > 1 + wob) continue;
          if (y2 > lay.sandY + (H - lay.sandY) * .8) continue;
          var light = .5 - ny * .5 - nx * .18;
          var col = light > .72 ? pal.rockLight : light > .42 ? pal.rock : pal.rockDark;
          if (rr() > .93) col = pal.rockDark;
          if (ny < -.55 && rr() > .72) col = pal.weed;      // moss cap
          ctx.fillStyle = col; ctx.fillRect(x, y2, 1, 1);
        }
      }
      /* coral / anemone dots on the two big rocks */
      if (ri < 2) for (var ci = 0; ci < 14; ci++) {
        var cx2 = rock.x + (rr() - .5) * rock.rx * 1.3;
        var cy2 = rock.y - rock.ry * (.55 + rr() * .4);
        ctx.fillStyle = pal.coral; ctx.fillRect(Math.round(cx2), Math.round(cy2), 2, 2);
        ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillRect(Math.round(cx2), Math.round(cy2) - 1, 1, 1);
      }
    });

    /* vignette */
    var vg = ctx.createRadialGradient(W / 2, H * .44, W * .34, W / 2, H * .5, W * .95);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, pal.vignette);
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    return cv;
  }

  function drawWeed(ctx, pal, lay, W, H, time, backOnly, swayAmp) {
    lay.weeds.forEach(function (wd) {
      if (!!wd.back !== backOnly) return;
      var baseY = lay.sandY + 6;
      var col = wd.tone < .4 ? pal.weedDark : wd.tone < .8 ? pal.weed : pal.weedLight;
      var steps = Math.floor(wd.h / 2);
      for (var i = 0; i < steps; i++) {
        var t = i / steps;
        var sway = Math.sin(time * .7 + wd.phase + t * 2.6) * (1 + t * t * 7) * swayAmp + wd.lean * t * 8;
        var x = Math.round(wd.x + sway), y = Math.round(baseY - i * 2);
        var wdt = Math.max(1, Math.round(wd.w * (1 - t * .65)));
        ctx.fillStyle = col; ctx.fillRect(x, y, wdt, 2);
        if (i % 4 === 2 && t > .15 && t < .9) {          // side leaf
          var side = (i / 4) % 2 < 1 ? 1 : -1;
          ctx.fillStyle = pal.weedLight;
          ctx.fillRect(x + side * wdt, y - 1, side * 3, 1);
          ctx.fillRect(x + side * (wdt + 2), y - 2, side * 2, 1);
        }
      }
    });
  }

  function drawDynamic(ctx, W, H, pal, theme, lay, time, opts) {
    opts = opts || {};
    var swayAmp = opts.reduced ? .25 : 1;
    /* distant fish silhouettes */
    if (root.MizutokiFish && !opts.hideFarFish) {
      lay.farFish.forEach(function (f) {
        f.x += f.dir * f.v * (opts.dtScale || 1);
        if (f.x > W + 26) { f.x = -26; } if (f.x < -26) { f.x = W + 26; }
        root.MizutokiFish.drawFish(ctx, root.MizutokiFish.BY_ID.medaka, f.x,
          f.y + Math.sin(time * .5 + f.ph) * 4,
          { dir: f.dir, phase: time * 6 + f.ph, amp: .9, scale: .42, alpha: theme === 'night' ? .07 : .1 });
      });
    }
    drawWeed(ctx, pal, lay, W, H, time, true, swayAmp);
    /* light rays */
    var slant = theme === 'morning' ? .42 : theme === 'night' ? .18 : .26;
    ctx.fillStyle = pal.ray;
    for (var i = 0; i < 4; i++) {
      var rx = W * (.12 + i * .24) + Math.sin(time * .16 + i * 1.7) * 9;
      var rw = 13 + (i % 2) * 11 + Math.sin(time * .23 + i) * 3;
      ctx.beginPath();
      ctx.moveTo(rx, 0); ctx.lineTo(rx + rw, 0);
      ctx.lineTo(rx + rw + H * slant, H * .92); ctx.lineTo(rx + H * slant, H * .92);
      ctx.closePath(); ctx.fill();
    }
    /* caustics on the sand */
    if (theme !== 'night' || true) {
      ctx.fillStyle = theme === 'night' ? 'rgba(178,222,217,.16)' : 'rgba(255,255,244,.34)';
      for (var cx = 0; cx < W; cx += 2) {
        for (var cy = lay.sandY + 2; cy < H - 1; cy += 2) {
          var v = Math.sin(cx * .32 + time * 1.1) + Math.sin(cy * .55 - time * .8) + Math.sin((cx + cy) * .18 + time * .5);
          if (v > 2.25) ctx.fillRect(cx, cy, 2, 1);
        }
      }
    }
    /* marine snow / plankton */
    lay.snow.forEach(function (p, i) {
      p.y += p.v * (opts.dtScale || 1); p.x += Math.sin(time * .6 + p.ph) * .05;
      if (p.y > H) { p.y = -2; p.x = (i * 47) % W; }
      var tw = theme === 'night' ? (Math.sin(time * 1.6 + p.ph * 3) > .55 ? 1 : .35) : .8;
      ctx.globalAlpha = tw;
      ctx.fillStyle = theme === 'night' && i % 5 === 0 ? 'rgba(150,255,225,.9)' : pal.particle;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), p.s, p.s);
    });
    ctx.globalAlpha = 1;
    /* surface shimmer */
    ctx.fillStyle = pal.surface;
    for (var sx2 = 0; sx2 < W; sx2 += 2) {
      var sy2 = Math.round(2 + Math.sin(sx2 * .14 + time * 1.4) * 1.4 + Math.sin(sx2 * .045 - time * .7));
      if ((sx2 / 2 + Math.floor(time * 2)) % 4 !== 0) ctx.fillRect(sx2, sy2, 2, 1);
    }
  }

  function drawForeground(ctx, W, H, pal, lay, time, opts) {
    drawWeed(ctx, pal, lay, W, H, time, false, opts && opts.reduced ? .25 : 1);
  }

  root.MizutokiAquarium = {
    PALETTES: PALETTES, blendPalettes: blendPalettes, layout: layout,
    renderStatic: renderStatic, drawDynamic: drawDynamic, drawForeground: drawForeground
  };
})(typeof self !== 'undefined' ? self : this);
