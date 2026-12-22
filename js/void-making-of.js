/* Making VOID: the story of the page. One swarm (js/void-swarm.js) behind the
   whole article; scrolling walks it from shape to shape. A few small
   simulations (a flock, three species, a ring of fire, a walking body) lead
   it where a single still shape would not do.

   Everything here is a sketch written for this post; none of VOID's own code
   is used. With reduced motion the swarm stands still and changes scene
   without flying; without WebGL2 every scene shows a still instead. */
(function () {
  "use strict";

  var doc = document.documentElement;
  var canvas = document.getElementById("swarm");
  if (!canvas || !window.Swarm || !window.Shapes) {
    doc.classList.add("no-gl");
    return;
  }
  var Shapes = window.Shapes;
  var rand = window.Swarm.random(2026);
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var DIST = 3.6;
  var REF_DENSITY = 220000 / (3.6 * 3.6);
  // vw, vh: the canvas (the large viewport, steady while a URL bar comes and
  // goes). page: the visible height, which only the scroll position needs.
  var vw = canvas.clientWidth || window.innerWidth;
  var vh = canvas.clientHeight || window.innerHeight;
  var page = window.innerHeight;
  var aspect = vw / vh;
  var narrow = aspect < 0.85;
  var small = Math.min(vw, vh) < 700;
  var N = small ? 90000 : 220000;
  var maxDpr = small ? 1.6 : 1.75;

  var swarm;
  try {
    swarm = new window.Swarm(canvas, { count: N, dprMax: maxDpr });
  } catch (err) {
    doc.classList.add("no-gl");
    return;
  }

  /* ----------------------------------------------------------- helpers -- */

  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }
  function smooth(v) {
    v = clamp(v, 0, 1);
    return v * v * (3 - 2 * v);
  }
  function lerp(a, b, t) {
    return a + (b - a) * t;
  }
  function $(sel, ctx) {
    return (ctx || document).querySelector(sel);
  }
  function $$(sel, ctx) {
    return Array.prototype.slice.call((ctx || document).querySelectorAll(sel));
  }

  // Put a box of half-width bw, half-height bh inside a region of the screen
  // (centre cx, cy and half-size rw, rh, all in clip units).
  function fit(bw, bh, cx, cy, rw, rh) {
    return { focal: Math.min((rh * DIST) / bh, (rw * DIST * aspect) / bw), sx: cx, sy: cy };
  }

  // Brightness that stays the same whatever the size the swarm is drawn at.
  function gain(focal, size) {
    // grains are held at a pixel or more (see the renderer), which adds light
    var grain = ((size || 1.5) * (swarm.h || vh)) / 900;
    var held = Math.max(1, 1.45 / grain);
    var density = (N * held * held) / (focal * focal);
    return clamp(Math.pow(REF_DENSITY / density, 0.8), 0.4, 2.2);
  }

  /* -------------------------------------------------------------- sims -- */

  var CAP = 4096;

  function leadSet() {
    return { pos: new Float32Array(CAP * 4), col: new Uint8Array(CAP * 4), n: 0 };
  }

  function lead(set, i, x, y, vx, vy, c, a) {
    var p = set.pos;
    var q = set.col;
    p[i * 4] = x;
    p[i * 4 + 1] = y;
    p[i * 4 + 2] = vx;
    p[i * 4 + 3] = vy;
    q[i * 4] = c[0];
    q[i * 4 + 1] = c[1];
    q[i * 4 + 2] = c[2];
    q[i * 4 + 3] = a < 0 ? 0 : a > 1 ? 255 : a * 255;
  }

  var SPECIES = [Shapes.EMBER, Shapes.ICE, Shapes.PALE];

  // Neighbour search over flat arrays: sort into cells, look at nine of them.
  function Cells(n) {
    this.items = new Int32Array(n);
    this.of = new Int32Array(n);
    this.start = new Int32Array(1);
    this.fill = new Int32Array(1);
  }
  Cells.prototype.build = function (x, y, n, minX, minY, size, gx, gy) {
    var total = gx * gy;
    if (this.start.length !== total + 1) {
      this.start = new Int32Array(total + 1);
      this.fill = new Int32Array(total);
    }
    var start = this.start;
    start.fill(0);
    var i, c;
    for (i = 0; i < n; i++) {
      var cx = ((x[i] - minX) / size) | 0;
      var cy = ((y[i] - minY) / size) | 0;
      cx = cx < 0 ? 0 : cx >= gx ? gx - 1 : cx;
      cy = cy < 0 ? 0 : cy >= gy ? gy - 1 : cy;
      c = cy * gx + cx;
      this.of[i] = c;
      start[c + 1]++;
    }
    for (c = 0; c < total; c++) start[c + 1] += start[c];
    this.fill.set(start.subarray(0, total));
    for (i = 0; i < n; i++) this.items[this.fill[this.of[i]]++] = i;
  };

  // Three rules, each one switchable.
  function Flock() {
    var n = narrow ? 800 : 1500;
    var x = new Float32Array(n), y = new Float32Array(n), vx = new Float32Array(n), vy = new Float32Array(n);
    var rules = { separation: true, alignment: true, cohesion: true };
    var t = 0;
    var cells = new Cells(n);
    var set = leadSet();
    set.n = n;
    var W = aspect;
    for (var i = 0; i < n; i++) {
      x[i] = (rand() * 2 - 1) * W;
      y[i] = rand() * 2 - 1;
      var a = rand() * Math.PI * 2;
      vx[i] = Math.cos(a) * 0.4;
      vy[i] = Math.sin(a) * 0.4;
    }
    function step(dt) {
      W = aspect;
      t += dt;
      // a place the flock keeps returning to, and turns about
      var hx = (narrow ? 0 : W * 0.3) + Math.sin(t * 0.34) * W * (narrow ? 0.35 : 0.3);
      var hy = (narrow ? 0.28 : 0.08) + Math.sin(t * 0.47 + 1) * 0.34;
      var view = 0.13, view2 = view * view, near2 = 0.045 * 0.045;
      var gx = Math.ceil((2 * W) / view), gy = Math.ceil(2 / view);
      cells.build(x, y, n, -W, -1, view, gx, gy);
      for (var i = 0; i < n; i++) {
        var sx = 0, sy = 0, ax = 0, ay = 0, cx = 0, cy = 0, count = 0;
        var ci = ((x[i] + W) / view) | 0, cj = ((y[i] + 1) / view) | 0;
        for (var oy = -1; oy <= 1; oy++) {
          var yy = cj + oy;
          if (yy < 0 || yy >= gy) continue;
          for (var ox = -1; ox <= 1; ox++) {
            var xx = ci + ox;
            if (xx < 0 || xx >= gx) continue;
            var cell = yy * gx + xx;
            for (var k = cells.start[cell], end = cells.start[cell + 1]; k < end; k++) {
              var j = cells.items[k];
              if (j === i) continue;
              var dx = x[j] - x[i], dy = y[j] - y[i];
              var d2 = dx * dx + dy * dy;
              if (d2 > view2) continue;
              if (d2 < near2) { sx -= dx; sy -= dy; }
              ax += vx[j]; ay += vy[j];
              cx += dx; cy += dy;
              count++;
            }
          }
        }
        if (rules.separation) { vx[i] += sx * 18 * dt; vy[i] += sy * 18 * dt; }
        if (count) {
          if (rules.alignment) { vx[i] += (ax / count - vx[i]) * 4.2 * dt; vy[i] += (ay / count - vy[i]) * 4.2 * dt; }
          if (rules.cohesion) { vx[i] += (cx / count) * 5 * dt; vy[i] += (cy / count) * 5 * dt; }
        }
        var ox2 = hx - x[i], oy2 = hy - y[i];
        var far = Math.sqrt(ox2 * ox2 + oy2 * oy2) + 0.25;
        vx[i] += (ox2 * 0.4 - (oy2 / far) * 0.2) * dt + (rand() - 0.5) * 2.4 * dt;
        vy[i] += (oy2 * 0.4 + (ox2 / far) * 0.2) * dt + (rand() - 0.5) * 2.4 * dt;
        var sp = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]) || 1e-6;
        var lim = sp > 0.62 ? 0.62 / sp : sp < 0.26 ? 0.26 / sp : 1;
        vx[i] *= lim; vy[i] *= lim;
      }
      var wx = W + 0.05;
      for (i = 0; i < n; i++) {
        x[i] += vx[i] * dt; y[i] += vy[i] * dt;
        if (x[i] > wx) x[i] -= 2 * wx; else if (x[i] < -wx) x[i] += 2 * wx;
        if (y[i] > 1.05) y[i] -= 2.1; else if (y[i] < -1.05) y[i] += 2.1;
      }
    }
    function write() {
      for (var i = 0; i < n; i++) lead(set, i, x[i], y[i], vx[i], vy[i], i % 17 === 0 ? Shapes.EMBER : Shapes.BONE, 0.85);
    }
    return { set: set, step: step, write: write, rules: rules };
  }

  var PRESETS = {
    chase: [0.5, 1, -1, -1, 0.5, 1, 1, -1, 0.5],
    kin: [1, -0.5, -0.5, -0.5, 1, -0.5, -0.5, -0.5, 1],
    cells: [-0.5, 1, 0.5, 0.5, -0.5, 1, 1, 0.5, -0.5]
  };

  // Particle life: three species and a 3x3 matrix of who likes whom.
  function Life() {
    var n = narrow ? 520 : 1700;
    var x = new Float32Array(n), y = new Float32Array(n), vx = new Float32Array(n), vy = new Float32Array(n);
    var sp = new Uint8Array(n);
    var matrix = PRESETS.chase.slice();
    var cells = new Cells(n);
    var set = leadSet();
    set.n = n;
    var W = aspect;
    function seed() {
      for (var i = 0; i < n; i++) {
        x[i] = (rand() * 2 - 1) * W;
        y[i] = rand() * 2 - 1;
        vx[i] = vy[i] = 0;
        sp[i] = i % 3;
      }
    }
    seed();
    function step(dt) {
      W = aspect;
      var rMax = 0.17;
      var gx = Math.max(3, Math.floor((2 * W) / rMax)), gy = Math.floor(2 / rMax);
      var cw = (2 * W) / gx, ch = 2 / gy;
      var i, k;
      // the grid wraps, so cells are addressed modulo
      var of = cells.of;
      var total = gx * gy;
      if (cells.start.length !== total + 1) { cells.start = new Int32Array(total + 1); cells.fill = new Int32Array(total); }
      var start = cells.start;
      start.fill(0);
      for (i = 0; i < n; i++) {
        var a = Math.min(gx - 1, Math.max(0, ((x[i] + W) / cw) | 0));
        var b = Math.min(gy - 1, Math.max(0, ((y[i] + 1) / ch) | 0));
        of[i] = b * gx + a;
        start[of[i] + 1]++;
      }
      for (i = 0; i < total; i++) start[i + 1] += start[i];
      cells.fill.set(start.subarray(0, total));
      for (i = 0; i < n; i++) cells.items[cells.fill[of[i]]++] = i;

      var friction = Math.pow(0.5, dt / 0.04);
      var beta = 0.3;
      for (i = 0; i < n; i++) {
        var xi = x[i], yi = y[i], row = sp[i] * 3, fx = 0, fy = 0;
        var cx = of[i] % gx, cy = (of[i] / gx) | 0;
        for (var oy = -1; oy <= 1; oy++) {
          for (var ox = -1; ox <= 1; ox++) {
            var cell = ((cy + oy + gy) % gy) * gx + ((cx + ox + gx) % gx);
            for (k = start[cell]; k < start[cell + 1]; k++) {
              var j = cells.items[k];
              if (j === i) continue;
              var dx = x[j] - xi, dy = y[j] - yi;
              if (dx > W) dx -= 2 * W; else if (dx < -W) dx += 2 * W;
              if (dy > 1) dy -= 2; else if (dy < -1) dy += 2;
              var r = Math.sqrt(dx * dx + dy * dy);
              if (r <= 0 || r >= rMax) continue;
              var q = r / rMax;
              var f = q < beta ? q / beta - 1 : matrix[row + sp[j]] * (1 - Math.abs(2 * q - 1 - beta) / (1 - beta));
              fx += (dx / r) * f;
              fy += (dy / r) * f;
            }
          }
        }
        vx[i] = vx[i] * friction + fx * rMax * 9 * dt;
        vy[i] = vy[i] * friction + fy * rMax * 9 * dt;
      }
      for (i = 0; i < n; i++) {
        x[i] += vx[i] * dt; y[i] += vy[i] * dt;
        if (x[i] > W) x[i] -= 2 * W; else if (x[i] < -W) x[i] += 2 * W;
        if (y[i] > 1) y[i] -= 2; else if (y[i] < -1) y[i] += 2;
      }
    }
    function write() {
      for (var i = 0; i < n; i++) lead(set, i, x[i], y[i], 0, 0, SPECIES[sp[i]], 0.9);
    }
    return { set: set, step: step, write: write, matrix: matrix, seed: seed };
  }

  // Emitters on a ring, each spark born bright, ageing, going out (Reeves).
  function Fire() {
    var n = narrow ? 1000 : 2000;
    var x = new Float32Array(n), y = new Float32Array(n), vx = new Float32Array(n), vy = new Float32Array(n);
    var age = new Float32Array(n), life = new Float32Array(n);
    var set = leadSet();
    set.n = n;
    var t = 0, head = 0;
    var HOT = [255, 244, 214], AMBER = [255, 162, 70], RED = [225, 78, 40];
    life.fill(0);
    function step(dt) {
      t += dt;
      var reach = Math.min(1.15, aspect * 0.66);
      var spawn = Math.round(n * dt * 0.95);
      for (var s = 0; s < spawn; s++) {
        var i = head;
        head = (head + 1) % n;
        var a = rand() * Math.PI * 2;
        // one of three wavefronts, each sweeping outward and starting again
        var front = (t / 6.5 + (s % 3) / 3) % 1;
        var rr = (0.16 + Math.pow(front, 0.8) * (reach - 0.16)) * (0.98 + rand() * 0.04);
        x[i] = Math.cos(a) * rr;
        y[i] = -0.3 + Math.sin(a) * rr * 0.34;
        vx[i] = Math.cos(a) * (0.02 + rand() * 0.07);
        vy[i] = 0.08 + rand() * 0.34;
        age[i] = 0;
        life[i] = 0.45 + rand() * 1.0;
      }
      for (var j = 0; j < n; j++) {
        if (age[j] >= life[j]) continue;
        age[j] += dt;
        vy[j] -= 0.1 * dt;
        x[j] += vx[j] * dt;
        y[j] += vy[j] * dt;
      }
    }
    function write() {
      for (var i = 0; i < n; i++) {
        if (age[i] >= life[i]) { lead(set, i, 9, 9, 0, 0, RED, 0); continue; }
        var a = age[i] / life[i];
        lead(set, i, x[i], y[i], vx[i], vy[i], a < 0.2 ? HOT : a < 0.6 ? AMBER : RED, 1 - a * 0.85);
      }
    }
    return { set: set, step: step, write: write };
  }

  // Points drifting over a grid, and a probe that only asks nine cells.
  function Drift() {
    var n = narrow ? 420 : 900;
    var x = new Float32Array(n), y = new Float32Array(n), vx = new Float32Array(n), vy = new Float32Array(n);
    var set = leadSet();
    set.n = n;
    var t = 0;
    var probe = { x: 0, y: 0, last: -9 };
    var stats = { checked: 0, near: 0, lines: [], n: n, R: 0.22 };
    for (var i = 0; i < n; i++) {
      x[i] = (rand() * 2 - 1) * aspect;
      y[i] = rand() * 2 - 1;
      var a = rand() * Math.PI * 2, s = 0.012 + rand() * 0.04;
      vx[i] = Math.cos(a) * s;
      vy[i] = Math.sin(a) * s;
    }
    function step(dt) {
      t += dt;
      for (var i = 0; i < n; i++) {
        x[i] += vx[i] * dt; y[i] += vy[i] * dt;
        if (x[i] > aspect) x[i] -= 2 * aspect; else if (x[i] < -aspect) x[i] += 2 * aspect;
        if (y[i] > 1) y[i] -= 2; else if (y[i] < -1) y[i] += 2;
      }
      if (t - probe.last > 3.5) {
        probe.x = Math.sin(t * 0.3) * aspect * (narrow ? 0.4 : 0.55) + (narrow ? 0 : aspect * 0.18);
        probe.y = Math.sin(t * 0.47 + 1) * 0.55 + (narrow ? 0.3 : 0.05);
      }
    }
    function write() {
      var R = stats.R;
      var pcx = Math.floor((probe.x + aspect) / R), pcy = Math.floor((probe.y + 1) / R);
      var checked = 0, near = 0;
      stats.lines.length = 0;
      for (var i = 0; i < n; i++) {
        var cand = Math.abs(Math.floor((x[i] + aspect) / R) - pcx) <= 1 && Math.abs(Math.floor((y[i] + 1) / R) - pcy) <= 1;
        var c = Shapes.BONE, a = 0.3;
        if (cand) {
          checked++;
          a = 0.8;
          var dx = x[i] - probe.x, dy = y[i] - probe.y;
          if (dx * dx + dy * dy < R * R) {
            near++;
            c = Shapes.EMBER;
            a = 1;
            stats.lines.push(x[i], y[i]);
          }
        }
        lead(set, i, x[i], y[i], 0, 0, c, a);
      }
      stats.checked = checked;
      stats.near = near;
    }
    return { set: set, step: step, write: write, probe: probe, stats: stats, now: function () { return t; } };
  }

  // A walking figure built from a skeleton, and the past it trails.
  function Walker() {
    var n = narrow ? 2200 : 4000;
    var set = leadSet();
    set.n = n;
    var mode = "echo";
    var phase = 0;
    // [from joint, to joint, radius from, radius to, share of leaders]
    var PARTS = [
      ["hip", "neck", 0.08, 0.112, 0.2], ["head", "head", 0.095, 0.095, 0.09], ["neck", "head", 0.038, 0.038, 0.02],
      ["hip", "kneeL", 0.074, 0.048, 0.13], ["kneeL", "footL", 0.048, 0.03, 0.11], ["footL", "toeL", 0.03, 0.02, 0.025],
      ["hip", "kneeR", 0.074, 0.048, 0.13], ["kneeR", "footR", 0.048, 0.03, 0.11], ["footR", "toeR", 0.03, 0.02, 0.025],
      ["shoulder", "elbowL", 0.048, 0.034, 0.05], ["elbowL", "handL", 0.034, 0.022, 0.05],
      ["shoulder", "elbowR", 0.048, 0.034, 0.05], ["elbowR", "handR", 0.034, 0.022, 0.05]
    ];
    var total = PARTS.reduce(function (t, p) { return t + p[4]; }, 0);
    var parts = new Uint8Array(n), u = new Float32Array(n), v = new Float32Array(n), slot = new Float32Array(n);
    for (var i = 0; i < n; i++) {
      var r = rand() * total, k = 0;
      while (r > PARTS[k][4] && k < PARTS.length - 1) r -= PARTS[k++][4];
      parts[i] = k;
      u[i] = rand();
      var th = rand() * Math.PI * 2, rr = Math.sqrt(rand());
      v[i] = Math.cos(th) * rr;
      // the outline carries more of the figure than the inside
      if (rand() < 0.45) v[i] = v[i] < 0 ? -0.92 - rand() * 0.1 : 0.92 + rand() * 0.1;
      slot[i] = rand();
    }
    function joints(p) {
      var J = {};
      var bob = 0.028 * Math.abs(Math.cos(p));
      J.hip = [0, -0.02 + bob];
      J.neck = [0.055, 0.46 + bob];
      J.shoulder = [0.045, 0.41 + bob];
      J.head = [0.09, 0.62 + bob];
      [["L", 0], ["R", Math.PI]].forEach(function (side) {
        var s = side[1];
        var th = 0.52 * Math.sin(p + s);
        var bend = 1.05 * Math.max(0, Math.cos(p + s));
        var knee = [J.hip[0] + 0.4 * Math.sin(th), J.hip[1] - 0.4 * Math.cos(th)];
        var foot = [knee[0] + 0.4 * Math.sin(th - bend), knee[1] - 0.4 * Math.cos(th - bend)];
        J["knee" + side[0]] = knee;
        J["foot" + side[0]] = foot;
        J["toe" + side[0]] = [foot[0] + 0.1 * Math.cos(th - bend), foot[1] + 0.1 * Math.sin(th - bend)];
        var up = -0.42 * Math.sin(p + s);
        var elbow = [J.shoulder[0] + 0.26 * Math.sin(up), J.shoulder[1] - 0.26 * Math.cos(up)];
        var fold = up + 0.25 + 0.3 * Math.max(0, -Math.sin(p + s));
        J["elbow" + side[0]] = elbow;
        J["hand" + side[0]] = [elbow[0] + 0.24 * Math.sin(fold), elbow[1] - 0.24 * Math.cos(fold)];
      });
      return J;
    }
    var POSES = { now: 1, echo: 5, sculpt: 7 };
    function write() {
      var count = POSES[mode], cache = [], k;
      for (k = 0; k < count; k++) {
        var p = mode === "sculpt" ? phase * 0.25 + k * 0.9 : phase - k * 0.5;
        cache.push(joints(p));
      }
      for (var i = 0; i < n; i++) {
        var pose = 0;
        if (mode === "echo") pose = slot[i] < 0.52 ? 0 : 1 + Math.min(3, ((slot[i] - 0.52) / 0.12) | 0);
        else if (mode === "sculpt") pose = Math.min(6, (slot[i] * 7) | 0);
        var J = cache[pose];
        var part = PARTS[parts[i]];
        var a = J[part[0]], b = J[part[1]];
        var x, y;
        var rad = lerp(part[2], part[3], u[i]);
        if (parts[i] === 1) {
          var ang = u[i] * Math.PI * 2;
          x = a[0] + Math.cos(ang) * part[2] * Math.abs(v[i]);
          y = a[1] + Math.sin(ang) * part[2] * 1.18 * Math.abs(v[i]);
        } else {
          var dx = b[0] - a[0], dy = b[1] - a[1], len = Math.sqrt(dx * dx + dy * dy) || 1;
          x = a[0] + dx * u[i] - (dy / len) * rad * v[i];
          y = a[1] + dy * u[i] + (dx / len) * rad * v[i];
        }
        var far = parts[i] >= 6 && parts[i] <= 8 || parts[i] >= 11 ? 0.55 : 1;
        var ink = 0.9 * far, col = Shapes.BONE;
        if (mode === "echo") {
          x += 0.55 - pose * 0.34 - pose * pose * 0.018 * Math.abs(v[i]) * (1 + slot[i] * 2);
          y += pose * pose * 0.011 * Math.sin(u[i] * 37 + slot[i] * 61);
          x += pose * 0.045 * Math.sin(u[i] * 53 + slot[i] * 29);
          ink *= 1 - pose * 0.19;
          if (pose > 1) col = Shapes.EMBER;
        } else if (mode === "sculpt") {
          x += -1.26 + pose * 0.42;
          ink *= 0.22 + 0.13 * pose;
        }
        lead(set, i, x * 1.0, y * 1.0 + 0.0, 0, 0, col, ink);
      }
    }
    return {
      set: set,
      step: function (dt) { phase += dt * 3.3; },
      write: write,
      setMode: function (m) { mode = m; },
      mode: function () { return mode; }
    };
  }

  var sims = {};
  var MAKE = { flock: Flock, life: Life, fire: Fire, drift: Drift, walker: Walker };
  var WARM = { flock: 180, life: 260, fire: 120, drift: 1, walker: 1 };

  function upload(name) {
    var s = sims[name];
    s.write();
    swarm.leaders(name, s.set.pos, s.set.col, s.set.n);
  }

  function warm(name) {
    var s = sims[name];
    var from = performance.now();
    while (s.cold > 0 && performance.now() - from < 10) {
      s.step(1 / 60);
      s.cold--;
    }
    upload(name);
    if (s.cold > 0) setTimeout(function () { warm(name); }, 24);
    else wake();
  }

  function sim(name) {
    if (!sims[name]) {
      sims[name] = MAKE[name]();
      sims[name].cold = WARM[name];
      warm(name);
    }
    return sims[name];
  }

  /* ------------------------------------------------------------ scenes -- */

  // A side of a pose: a still shape, or a cloud led by a simulation.
  function still(shape) {
    return { shape: shape, lead: null, rad: [0.02, 0], alpha: 1 };
  }
  function led(name, radius, stretch, alpha) {
    return { shape: "cloud", lead: name, rad: [radius, stretch], alpha: alpha };
  }

  var state = { form: "tone", line: 0, yaw: 0, pitch: 0 };

  function heroCam() {
    return narrow ? fit(0.82, 0.96, 0, 0.34, 0.98, 0.58) : fit(0.82, 0.95, 0.36, -0.07, 0.56, 0.85);
  }

  function pose(a, b, m, cam, extra) {
    var p = {
      from: a, to: b, m: m, focal: cam.focal, sx: cam.sx, sy: cam.sy, yaw: 0, pitch: 0,
      exposure: 1.3, size: 1.5, bloom: 0.18, trail: 0, count: N, scatter: 0.55, drift: 1, dof: 0.45, focus: DIST
    };
    for (var k in extra) p[k] = extra[k];
    return p;
  }

  var SCENES = {
    hero: function (p, t) {
      var cam = heroCam();
      var face = still("face");
      return pose(face, face, 0, cam, {
        yaw: 0.26 + Math.sin(t * 0.16) * 0.1 + state.yaw * 0.16,
        pitch: state.pitch * 0.07,
        exposure: 1.3 * gain(cam.focal)
      });
    },
    crowd: function (p, t) {
      var cam = heroCam();
      var zoom = lerp(1.55, 2.9, smooth(p));
      var focal = cam.focal * zoom;
      var P = [-0.2, 0.16];
      var T = narrow ? [0.06, 0.34] : [0.3, 0.06];
      var face = still("face");
      return pose(face, face, 0, { focal: focal, sx: T[0] - (P[0] * focal) / (DIST * aspect), sy: T[1] - (P[1] * focal) / DIST }, {
        yaw: 0.16 + state.yaw * 0.1, pitch: state.pitch * 0.05,
        exposure: 1.9 * gain(cam.focal, 1.9), size: 1.9, dof: 1.1, focus: DIST - 0.3
      });
    },
    forget: function (p) {
      var m = smooth((p - 0.06) / 0.82);
      var a = heroCam();
      var b = narrow ? fit(1.7, 1.1, 0, 0.3, 1.25, 0.6) : fit(1.7, 1.1, 0.2, 0, 0.95, 1.0);
      return pose(still("face"), still("dust"), m, { focal: lerp(a.focal, b.focal, m), sx: lerp(a.sx, b.sx, m), sy: lerp(a.sy, b.sy, m) }, {
        yaw: 0.26 + m * 0.3, scatter: 0.6, trail: 0.45 * Math.sin(m * Math.PI), exposure: 1.3 * gain(lerp(a.focal, b.focal, m))
      });
    },
    remember: function (p) {
      var cam = heroCam();
      var back = smooth(p / 0.42);
      var few = 3000;
      var count;
      if (p < 0.55) count = N * Math.pow(few / N, smooth(p / 0.26));
      else count = few * Math.pow(N / few, smooth((p - 0.55) / 0.36));
      var sparse = Math.log(N / count) / Math.log(N / few);
      var target = state.line > 0.5 ? "line" : "face";
      var a, b, m;
      if (p < 0.42) { a = still("dust"); b = still(target); m = back; }
      else { a = still("face"); b = still(ready.line ? "line" : "face"); m = state.line; }
      var spread = narrow ? fit(1.7, 1.1, 0, 0.3, 1.25, 0.6) : fit(1.7, 1.1, 0.2, 0, 0.95, 1.0);
      var f = lerp(spread.focal, cam.focal, back);
      return pose(a, b, m, { focal: f, sx: lerp(spread.sx, cam.sx, back), sy: lerp(spread.sy, cam.sy, back) }, {
        yaw: lerp(0.56, 0.2, back), count: count, size: lerp(1.5, 3.4, sparse),
        exposure: 1.3 * gain(f) * Math.pow(N / count, 0.5), scatter: 0.45
      });
    },
    particle: function () {
      var cam = narrow ? fit(0.88, 1.0, 0.02, 0.36, 0.92, 0.52) : fit(1.3, 0.85, 0.48, 0.03, 0.5, 0.74);
      var o = still("orbs");
      return pose(o, o, 0, cam, { exposure: 1.5 * gain(cam.focal, 1.8), size: 1.8 });
    },
    fire: function () {
      var s = led("fire", 0.011, 3, narrow ? 0.85 : 0.6);
      return pose(s, s, 0, { focal: DIST, sx: narrow ? 0 : 0.34, sy: narrow ? 0.52 : 0.2 }, { trail: 0.55, exposure: 1.7, size: 1.6, bloom: 0.35, drift: 0.4, scatter: 0.35 });
    },
    flock: function () {
      var s = led("flock", 0.0058, 1.7, narrow ? 0.46 : 0.38);
      return pose(s, s, 0, { focal: DIST, sx: 0, sy: 0 }, { trail: 0.52, exposure: 1.5, size: 1.4, bloom: 0.3, drift: 0.2, scatter: 0.35 });
    },
    species: function () {
      var s = led("life", narrow ? 0.012 : 0.017, 0, narrow ? 0.4 : 0.36);
      return pose(s, s, 0, { focal: DIST, sx: 0, sy: 0 }, { trail: 0.45, exposure: 1.5, size: 1.7, bloom: 0.34, drift: 0.2, scatter: 0.35 });
    },
    grid: function () {
      var s = led("drift", 0.007, 0, narrow ? 0.26 : 0.18);
      return pose(s, s, 0, { focal: DIST, sx: 0, sy: 0 }, { exposure: 1.3, size: 1.6, drift: 0.2, scatter: 0.35 });
    },
    body: function () {
      var cam = narrow ? fit(1.15, 1.0, 0, 0.3, 0.98, 0.58) : fit(1.45, 0.92, 0.22, 0.02, 0.74, 0.9);
      var s = led("walker", 0.012, 0, narrow ? 0.36 : 0.26);
      return pose(s, s, 0, cam, { trail: 0, exposure: 1.35, size: 1.5, bloom: 0.25, drift: 0.2, scatter: 0.35 });
    },
    hood: function (p, t) {
      var cam = narrow ? fit(1.36, 0.45, 0, 0.36, 0.96, 0.42) : fit(1.36, 0.5, 0, 0.22, 0.92, 0.6);
      var w = still("word");
      return pose(w, w, 0, cam, { yaw: Math.sin(t * 0.2) * 0.1 + state.yaw * 0.1, exposure: 1.1 * gain(cam.focal), size: 1.5 });
    },
    pocket: function (p, t) {
      var cam = narrow ? fit(0.62, 1.1, 0, 0.32, 0.6, 0.6) : fit(0.62, 1.1, 0.4, 0, 0.5, 0.88);
      var s = still("pocket");
      return pose(s, s, 0, cam, { yaw: Math.sin(t * 0.3) * 0.28 + state.yaw * 0.12, exposure: 1.25 * gain(cam.focal), size: 1.5 });
    },
    weather: function (p, t) {
      var cam = narrow ? fit(0.82, 0.96, 0, 0.3, 0.98, 0.62) : fit(0.82, 0.95, 0, 0.14, 0.9, 0.82);
      var face = still("face");
      return pose(face, face, 0, cam, {
        yaw: Math.sin(t * 0.22) * 0.34 + state.yaw * 0.14, pitch: state.pitch * 0.06, exposure: 1.3 * gain(cam.focal)
      });
    }
  };

  var sections = $$("[data-scene]");
  var list = sections.map(function (el) {
    return { el: el, name: el.getAttribute("data-scene"), cap: $(".cap", el), p: 0, tr: 0 };
  });

  // Where the page stands: which scene is arriving, and how far along.
  function measure() {
    var k = 0;
    for (var i = 0; i < list.length; i++) {
      var r = list[i].el.getBoundingClientRect();
      var s = list[i];
      s.tr = i === 0 ? 1 : clamp((page - r.top) / (page * 0.9), 0, 1);
      s.p = clamp(-r.top / Math.max(1, r.height - page), 0, 1);
      if (s.tr > 0) k = i;
    }
    return k;
  }

  function endSide(p) { return p.m >= 0.5 ? p.to : p.from; }
  function startSide(p) { return p.m <= 0.5 ? p.from : p.to; }

  function compose(k, t) {
    var cur = list[k];
    var now = SCENES[cur.name](cur.p, t);
    if (k === 0 || cur.tr >= 1) return { pose: now, k: k, tr: 1 };
    var prev = list[k - 1];
    var was = SCENES[prev.name](1, t);
    var tr = cur.tr;
    if (reduce) tr = tr < 0.5 ? 0 : 1;
    var e = smooth(tr);
    var from = endSide(was), to = startSide(now);
    var mixed = {
      from: from, to: to, m: tr,
      count: Math.exp(lerp(Math.log(was.count), Math.log(now.count), e)),
      scatter: from.shape === to.shape && !from.lead && !to.lead ? 0.04 : now.scatter
    };
    ["focal", "sx", "sy", "yaw", "pitch", "exposure", "size", "bloom", "trail", "drift", "dof", "focus"].forEach(function (key) {
      mixed[key] = lerp(was[key], now[key], e);
    });
    mixed.trail = Math.max(mixed.trail, 0.35 * Math.sin(Math.PI * tr));
    return { pose: mixed, k: k, tr: tr };
  }

  /* --------------------------------------------------------- overlays -- */

  // The names under the sixteen orbs, placed where the orbs were drawn.
  var ORBS = narrow ? { x0: -0.63, dx: 0.42, y0: 0.75, dy: 0.5, r: 0.12 } : { x0: -0.9, dx: 0.6, y0: 0.6, dy: 0.4, r: 0.13 };
  $$("#orbs-labels [data-cell-at]").forEach(function (el) {
    var k = +el.getAttribute("data-cell-at");
    el.setAttribute("data-x", ORBS.x0 + (k % 4) * ORBS.dx);
    el.setAttribute("data-y", ORBS.y0 - ((k / 4) | 0) * ORBS.dy - ORBS.r - 0.015);
  });
  $$("#orbs-labels [data-row-at]").forEach(function (el) {
    var k = +el.getAttribute("data-row-at");
    el.setAttribute("data-x", ORBS.x0 - ORBS.r);
    el.setAttribute("data-y", ORBS.y0 - k * ORBS.dy + ORBS.r + 0.085);
  });

  var over = document.getElementById("overlay");
  var og = over ? over.getContext("2d") : null;
  var orbLabels = $$("#orbs-labels span");
  var orbBox = document.getElementById("orbs-labels");
  var gridReadout = $("[data-grid-readout]");
  var stateReadout = $("[data-state-readout]");
  var countReadout = $("[data-count-readout]");

  function project(pose, x, y) {
    return [
      (((x * pose.focal) / (DIST * aspect) + pose.sx + 1) / 2) * vw,
      ((1 - ((y * pose.focal) / DIST + pose.sy)) / 2) * vh
    ];
  }

  function weight(comp, name) {
    var a = list[comp.k].name === name ? comp.tr : 0;
    var b = comp.tr < 1 && comp.k > 0 && list[comp.k - 1].name === name ? 1 - comp.tr : 0;
    return Math.max(a, b);
  }

  var gridWasDrawn = false;
  function drawGrid(comp) {
    if (!og) return;
    var w = weight(comp, "grid");
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (over.width !== Math.round(vw * dpr) || over.height !== Math.round(vh * dpr)) {
      over.width = Math.round(vw * dpr);
      over.height = Math.round(vh * dpr);
    }
    if (w <= 0.01 || !sims.drift) {
      if (gridWasDrawn) og.clearRect(0, 0, over.width, over.height);
      gridWasDrawn = false;
      return;
    }
    gridWasDrawn = true;
    var d = sims.drift, R = d.stats.R, p = comp.pose;
    og.setTransform(dpr, 0, 0, dpr, 0, 0);
    og.clearRect(0, 0, vw, vh);
    var alpha = smooth(w * 1.4 - 0.4);
    var pcx = Math.floor((d.probe.x + aspect) / R), pcy = Math.floor((d.probe.y + 1) / R);
    var a = project(p, -aspect + (pcx - 1) * R, -1 + (pcy + 2) * R);
    var b = project(p, -aspect + (pcx + 2) * R, -1 + (pcy - 1) * R);
    og.fillStyle = "rgba(241,240,236," + 0.055 * alpha + ")";
    og.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
    og.strokeStyle = "rgba(241,240,236," + 0.11 * alpha + ")";
    og.lineWidth = 1;
    og.beginPath();
    for (var gx = -aspect; gx <= aspect + 1e-6; gx += R) {
      var x0 = project(p, gx, 1), x1 = project(p, gx, -1);
      og.moveTo(x0[0], x0[1]);
      og.lineTo(x1[0], x1[1]);
    }
    for (var gy = -1; gy <= 1 + 1e-6; gy += R) {
      var y0 = project(p, -aspect, gy), y1 = project(p, aspect, gy);
      og.moveTo(y0[0], y0[1]);
      og.lineTo(y1[0], y1[1]);
    }
    og.stroke();
    var c = project(p, d.probe.x, d.probe.y);
    var edge = project(p, d.probe.x + R, d.probe.y);
    og.strokeStyle = "rgba(241,240,236," + 0.55 * alpha + ")";
    og.beginPath();
    og.arc(c[0], c[1], edge[0] - c[0], 0, Math.PI * 2);
    og.stroke();
    og.strokeStyle = "rgba(255,126,60," + 0.6 * alpha + ")";
    og.beginPath();
    for (var i = 0; i < d.stats.lines.length; i += 2) {
      var q = project(p, d.stats.lines[i], d.stats.lines[i + 1]);
      og.moveTo(c[0], c[1]);
      og.lineTo(q[0], q[1]);
    }
    og.stroke();
    og.fillStyle = "rgba(255,255,255," + alpha + ")";
    og.beginPath();
    og.arc(c[0], c[1], 4, 0, Math.PI * 2);
    og.fill();
  }

  function drawLabels(comp) {
    if (!orbBox) return;
    var w = smooth(weight(comp, "particle") * 2 - 1);
    orbBox.style.opacity = w;
    if (w <= 0) return;
    orbLabels.forEach(function (el) {
      var q = project(comp.pose, +el.getAttribute("data-x"), +el.getAttribute("data-y"));
      el.style.transform = "translate(" + q[0].toFixed(1) + "px," + q[1].toFixed(1) + "px)";
    });
  }

  var rail = $$(".rail a");
  var lastActive = -1;
  var lastStateText = "", lastCountText = "", lastGridText = "";

  function dress(comp) {
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (!s.cap) continue;
      var next = list[i + 1];
      var o = (i === 0 ? 1 : smooth(s.tr * 1.8 - 0.8)) * (next ? 1 - smooth(next.tr * 2.2) : 1);
      if (reduce) o = 1;
      if (Math.abs(o - s.o) > 0.004 || s.o === undefined) {
        s.o = o;
        s.cap.style.opacity = o.toFixed(3);
        s.cap.classList.toggle("is-away", o < 0.1);
      }
    }
    var active = comp.tr >= 0.5 ? comp.k : comp.k - 1;
    if (active !== lastActive) {
      lastActive = active;
      rail.forEach(function (a, n) {
        if (n === active) a.setAttribute("aria-current", "true");
        else a.removeAttribute("aria-current");
      });
    }
    if (stateReadout && list[comp.k].name === "forget") {
      var m = smooth((list[comp.k].p - 0.06) / 0.82);
      var word = m < 0.1 ? "Reconstruct" : m < 0.38 ? "Alive" : m < 0.72 ? "Drift" : "Void";
      if (word !== lastStateText) stateReadout.textContent = lastStateText = word;
    }
    if (countReadout && list[comp.k].name === "remember") {
      var label = (Math.round(comp.pose.count / 100) * 100).toLocaleString("en-US") + " particles";
      if (label !== lastCountText) countReadout.textContent = lastCountText = label;
    }
    if (gridReadout && sims.drift && weight(comp, "grid") > 0) {
      var st = sims.drift.stats;
      var text = st.checked + " asked, not " + st.n;
      if (text !== lastGridText) gridReadout.textContent = lastGridText = text;
    }
  }

  /* -------------------------------------------------------------- loop -- */

  var ready = {};
  var playing = !reduce;
  var clock = 4;
  var last = 0;
  var raf = 0;
  var pointer = { x: 0, y: 0, at: -9, strength: 0 };
  var outro = $(".after");
  // What a slow machine gives up, one rung at a time: resolution first.
  var RUNGS = [
    { dpr: maxDpr, share: 1, bloom: 1 },
    { dpr: 1.25, share: 1, bloom: 1 },
    { dpr: 1.1, share: 0.75, bloom: 0 },
    { dpr: 1, share: 0.55, bloom: 0 },
    { dpr: 0.75, share: 0.4, bloom: 0 }
  ];
  var costs = 16, rung = 0, lastDrop = 0;

  var intro = null;

  function sideReady(s) {
    return s.lead ? ready.cloud : ready[s.shape];
  }

  function frame(dt) {
    var k = measure();
    var comp = compose(k, clock);
    var p = comp.pose;

    // the first arrival: the dust gathers into the face
    if (intro !== null) {
      var arrive = (clock - intro) / 2.6;
      if (arrive >= 1 || k > 0 || !playing) intro = null;
      else if (ready.face) {
        p.from = still("dust");
        p.to = still("face");
        p.m = arrive;
        p.scatter = 0.3;
        p.trail = 0.4 * Math.sin(Math.PI * arrive);
      }
    }

    if (!sideReady(p.from) || !sideReady(p.to)) {
      // the shape is still being made: show the face meanwhile
      if (!ready.face) return;
      p.from = p.to = still("face");
    }

    var used = {};
    [p.from, p.to].forEach(function (s) {
      if (!s.lead || used[s.lead]) return;
      used[s.lead] = true;
      var m = sim(s.lead);
      if (playing) m.step(Math.min(dt, 0.03));
      m.write();
      swarm.leaders(s.lead, m.set.pos, m.set.col, m.set.n);
    });

    var target = state.form === "line" ? 1 : 0;
    state.line += clamp(target - state.line, -dt * 1.6, dt * 1.6);
    if (!playing) state.line = target;

    var age = clock - pointer.at;
    pointer.strength = playing && age < 1.6 ? 1 - age / 1.6 : 0;

    var scale = playing ? 1 : 0;
    swarm.render({
      a: p.from.shape, b: p.to.shape, mix: p.from === p.to ? 0 : p.m,
      leadA: p.from.lead, leadB: p.to.lead, radA: p.from.rad, radB: p.to.rad, alphaA: p.from.alpha, alphaB: p.to.alpha,
      time: clock, yaw: p.yaw, pitch: p.pitch, dist: DIST, focal: p.focal, sx: p.sx, sy: p.sy,
      exposure: p.exposure, size: p.size, bloom: p.bloom * RUNGS[rung].bloom, trail: playing ? p.trail : 0,
      count: p.count * RUNGS[rung].share, scatter: reduce ? 0 : p.scatter, drift: p.drift * scale, dof: p.dof, focus: p.focus,
      pointer: [pointer.x, pointer.y, pointer.strength]
    });

    drawGrid(comp);
    drawLabels(comp);
    dress(comp);
    if (!doc.classList.contains("gl-ready")) doc.classList.add("gl-ready");
  }

  function covered() {
    return outro && outro.getBoundingClientRect().top <= 0;
  }

  function tick(now) {
    raf = 0;
    var spent = now - last;
    var dt = Math.min(0.05, Math.max(0.001, spent / 1000));
    last = now;
    if (document.hidden || covered()) return;
    if (playing) clock += dt;
    frame(dt);
    // A long gap is a tab asleep, not a slow frame.
    if (spent > 0 && spent < 250) costs = costs * 0.93 + spent * 0.07;
    if (costs > 27 && rung < RUNGS.length - 1 && now - lastDrop > 1800 && clock > 6) {
      rung++;
      swarm.dprMax = Math.min(maxDpr, RUNGS[rung].dpr);
      lastDrop = now;
      costs = 18;
    }
    if (playing) raf = requestAnimationFrame(tick);
  }

  function wake() {
    if (!raf && !document.hidden) {
      last = performance.now();
      raf = requestAnimationFrame(tick);
    }
  }

  window.addEventListener("scroll", wake, { passive: true });
  window.addEventListener("resize", function () {
    vw = canvas.clientWidth || window.innerWidth;
    vh = canvas.clientHeight || window.innerHeight;
    page = window.innerHeight;
    aspect = vw / vh;
    narrow = aspect < 0.85;
    wake();
  });
  document.addEventListener("visibilitychange", wake);

  function point(e) {
    pointer.x = (e.clientX / vw) * 2 - 1;
    pointer.y = 1 - (e.clientY / vh) * 2;
    pointer.at = clock;
    state.yaw = pointer.x;
    state.pitch = pointer.y;
    if (sims.drift) {
      var x = pointer.x * aspect;
      var y = pointer.y;
      sims.drift.probe.x = x;
      sims.drift.probe.y = y;
      sims.drift.probe.last = sims.drift.now();
    }
    if (!playing) wake();
  }
  window.addEventListener("pointermove", point, { passive: true });
  window.addEventListener("pointerdown", point, { passive: true });

  /* ---------------------------------------------------------- controls -- */

  // A change made while paused shows its consequence as a new still.
  function settle(name, steps) {
    var s = sim(name);
    if (!playing) for (var i = 0; i < steps; i++) s.step(1 / 60);
    wake();
  }

  $$("[data-rule]").forEach(function (b) {
    b.addEventListener("click", function () {
      var rules = sim("flock").rules;
      var key = b.getAttribute("data-rule");
      rules[key] = !rules[key];
      b.setAttribute("aria-pressed", rules[key] ? "true" : "false");
      settle("flock", 90);
    });
  });

  var cellButtons = $$("[data-cell]");
  var NAMES = ["ember", "ice", "bone"];
  var STEPS = [-1, -0.5, 0, 0.5, 1];
  function mark(name) {
    $$("[data-preset]").forEach(function (b) {
      b.setAttribute("aria-pressed", b.getAttribute("data-preset") === name ? "true" : "false");
    });
  }
  function syncMatrix() {
    var m = sims.life ? sims.life.matrix : PRESETS.chase;
    cellButtons.forEach(function (b) {
      var i = +b.getAttribute("data-cell");
      var v = m[i];
      b.style.setProperty("--a", Math.abs(v));
      b.setAttribute("data-sign", v > 0 ? "+" : v < 0 ? "-" : "0");
      var verb = v > 0 ? "is drawn to" : v < 0 ? "flees" : "ignores";
      b.setAttribute("aria-label", NAMES[(i / 3) | 0] + " " + verb + " " + NAMES[i % 3] + " (" + v + "). Press to change.");
    });
  }
  cellButtons.forEach(function (b) {
    b.addEventListener("click", function () {
      var m = sim("life").matrix;
      var i = +b.getAttribute("data-cell");
      m[i] = STEPS[(STEPS.indexOf(m[i]) + 1) % STEPS.length];
      mark("");
      syncMatrix();
      settle("life", 200);
    });
  });
  $$("[data-preset]").forEach(function (b) {
    b.addEventListener("click", function () {
      var life = sim("life");
      var name = b.getAttribute("data-preset");
      for (var i = 0; i < 9; i++) life.matrix[i] = name === "random" ? STEPS[(rand() * STEPS.length) | 0] : PRESETS[name][i];
      life.seed();
      mark(name);
      syncMatrix();
      settle("life", 260);
    });
  });
  syncMatrix();

  $$("[data-view]").forEach(function (b) {
    b.addEventListener("click", function () {
      sim("walker").setMode(b.getAttribute("data-view"));
      $$("[data-view]").forEach(function (o) { o.setAttribute("aria-pressed", o === b ? "true" : "false"); });
      settle("walker", 0);
    });
  });

  var makeLine = null;
  $$("[data-form]").forEach(function (b) {
    b.addEventListener("click", function () {
      state.form = b.getAttribute("data-form");
      $$("[data-form]").forEach(function (o) { o.setAttribute("aria-pressed", o === b ? "true" : "false"); });
      if (state.form === "line" && !ready.line && makeLine) makeLine();
      wake();
    });
  });

  var pauseButton = document.getElementById("pause");
  function syncPause() {
    if (!pauseButton) return;
    pauseButton.textContent = playing ? "Pause" : "Play";
    pauseButton.setAttribute("aria-pressed", playing ? "false" : "true");
  }
  if (pauseButton) {
    pauseButton.addEventListener("click", function () {
      playing = !playing;
      syncPause();
      wake();
    });
  }
  syncPause();

  /* ------------------------------------------------------------- shapes -- */

  var face = canvas.getAttribute("data-face");
  var fontsReady = document.fonts && document.fonts.load ? document.fonts.load("340px 'PTSans Regular'").catch(function () {}) : Promise.resolve();

  Shapes.photo(face, { cy: 0.1 }).then(function (field) {
    swarm.shape("dust", Shapes.dust(N));
    ready.dust = true;
    var faceShape = Shapes.face(field, N);
    swarm.shape("face", faceShape);
    ready.face = true;
    if (playing && window.scrollY < page * 0.2) intro = clock;
    wake();
    makeLine = function () {
      swarm.shape("line", Shapes.face(field, N, { line: true }));
      ready.line = true;
      wake();
    };
    // The rest, one a turn, so the page stays responsive while they are made.
    var queue = [
      function () { swarm.shape("cloud", Shapes.cloud(N)); ready.cloud = true; },
      function () { swarm.shape("orbs", Shapes.orbs(N, [7, 15], ORBS)); ready.orbs = true; },
      function () { return fontsReady.then(function () { swarm.shape("word", Shapes.word("no server", N)); ready.word = true; }); },
      function () { swarm.shape("pocket", Shapes.pocket(faceShape, N)); ready.pocket = true; },
      function () { sim("life"); syncMatrix(); },
      function () { sim("flock"); }
    ];
    (function next() {
      var job = queue.shift();
      if (!job) return;
      setTimeout(function () {
        Promise.resolve(job()).then(function () {
          wake();
          next();
        });
      }, 30);
    })();
  }).catch(function () {
    doc.classList.add("no-gl");
  });
})();
