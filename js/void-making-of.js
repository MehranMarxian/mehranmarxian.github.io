/* Making VOID: the live figures of the making-of post.

   Small, dependency-free sketches of the ideas VOID is built on, written for
   this page (none of VOID's own code is used here):

     hero      a face remembered by a swarm, cycling through VOID's five
               memory states with the blend and strength values VOID itself uses
     emitter   a ring of fire with lifetimes, after Reeves' Genesis Effect
     boids     Reynolds' three rules, each one switchable
     life      particle life: three species and an editable 3x3 matrix
     grid      why a spatial grid makes neighbour search affordable
     sample    a photograph sampled into targets, with stable seeds

   Every figure runs only while it is on screen and the tab is visible, has
   its own pause button, and under prefers-reduced-motion shows a still with
   a play button instead of starting by itself. */
(function () {
  "use strict";

  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var TAU = Math.PI * 2;
  var INK = "241,240,236";
  var SPECIES = ["255,138,76", "127,209,255", "233,222,190"]; // ember, ice, bone

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function smoothstep(x) {
    x = x < 0 ? 0 : x > 1 ? 1 : x;
    return x * x * (3 - 2 * x);
  }

  // Particle life's force kernel: repel when too close, then a tent of
  // attraction (or repulsion) scaled by the matrix entry. r is distance/reach.
  function lifeKernel(r, a) {
    var beta = 0.3;
    if (r < beta) return r / beta - 1;
    if (r < 1) return a * (1 - Math.abs(2 * r - 1 - beta) / (1 - beta));
    return 0;
  }

  /* ---------------------------------------------------------- the loop -- */

  var demos = [];
  var raf = 0;
  var last = 0;

  function tick(now) {
    raf = 0;
    var dt = Math.min(0.034, Math.max(0.001, (now - last) / 1000));
    last = now;
    var running = false;
    for (var i = 0; i < demos.length; i++) {
      var d = demos[i];
      if (d.visible && d.playing && !document.hidden && d.ready) {
        d.step(dt);
        d.draw();
        running = true;
      }
    }
    if (running) raf = requestAnimationFrame(tick);
  }

  function wake() {
    if (!raf && !document.hidden) {
      last = performance.now();
      raf = requestAnimationFrame(tick);
    }
  }

  document.addEventListener("visibilitychange", wake);

  var io =
    "IntersectionObserver" in window
      ? new IntersectionObserver(
          function (entries) {
            entries.forEach(function (e) {
              var d = e.target.__vmDemo;
              if (d) d.visible = e.isIntersecting;
            });
            wake();
          },
          { rootMargin: "120px 0px" }
        )
      : null;

  var ro =
    "ResizeObserver" in window
      ? new ResizeObserver(function (entries) {
          entries.forEach(function (e) {
            var d = e.target.__vmDemo;
            if (d && d.resize()) {
              if (d.ready) d.draw();
            }
          });
        })
      : null;

  // Wire a figure: canvas sizing, visibility, the play/pause button.
  function register(d, fig, dprCap) {
    var canvas = fig.querySelector("canvas");
    d.fig = fig;
    d.canvas = canvas;
    d.ctx = canvas.getContext("2d", { alpha: false });
    d.visible = !io;
    d.playing = !reduce;
    d.w = d.h = 0;
    d.dpr = 1;
    d.resize = function () {
      var w = canvas.clientWidth;
      var h = canvas.clientHeight;
      var dpr = Math.min(window.devicePixelRatio || 1, dprCap || 1.5);
      if (!w || !h || (w === d.w && h === d.h && dpr === d.dpr)) return false;
      d.w = w;
      d.h = h;
      d.dpr = dpr;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      if (d.onResize) d.onResize();
      return true;
    };
    canvas.__vmDemo = d;
    if (io) io.observe(canvas);
    if (ro) ro.observe(canvas);
    else window.addEventListener("resize", function () { if (d.resize() && d.ready) d.draw(); });
    d.resize();

    var btn = fig.querySelector(".vm-play");
    if (btn) {
      var sync = function () {
        btn.textContent = d.playing ? "Pause" : "Play";
        btn.setAttribute("aria-pressed", d.playing ? "false" : "true");
        fig.classList.toggle("is-paused", !d.playing);
      };
      btn.addEventListener("click", function () {
        d.playing = !d.playing;
        sync();
        wake();
      });
      sync();
    }
    demos.push(d);
    return d;
  }

  // Every figure clears to black and leaves a short afterimage while moving.
  function fade(d, amount) {
    var c = d.ctx;
    c.globalCompositeOperation = "source-over";
    c.fillStyle = amount >= 1 ? "#000" : "rgba(0,0,0," + amount + ")";
    c.fillRect(0, 0, d.canvas.width, d.canvas.height);
  }

  // Draw many small squares in a handful of fills: points are bucketed by
  // colour and brightness level, and each bucket is one path.
  var LEVELS = [0.16, 0.28, 0.42, 0.6, 0.8, 1];
  function Points(capacity, colours) {
    var nb = colours.length * LEVELS.length;
    this.colours = colours;
    this.x = new Float32Array(capacity);
    this.y = new Float32Array(capacity);
    this.s = new Float32Array(capacity);
    this.b = new Uint8Array(capacity);
    this.n = 0;
    this.lists = [];
    this.counts = new Int32Array(nb);
    for (var i = 0; i < nb; i++) this.lists.push(new Int32Array(capacity));
  }
  Points.prototype.clear = function () {
    this.n = 0;
    this.counts.fill(0);
  };
  Points.prototype.add = function (x, y, size, brightness, colour) {
    var lv = (brightness * LEVELS.length) | 0;
    if (lv < 0) return;
    if (lv >= LEVELS.length) lv = LEVELS.length - 1;
    var i = this.n++;
    this.x[i] = x;
    this.y[i] = y;
    this.s[i] = size;
    var bucket = colour * LEVELS.length + lv;
    this.lists[bucket][this.counts[bucket]++] = i;
  };
  Points.prototype.flush = function (c) {
    c.globalCompositeOperation = "lighter";
    for (var bucket = 0; bucket < this.counts.length; bucket++) {
      var count = this.counts[bucket];
      if (!count) continue;
      var list = this.lists[bucket];
      var col = this.colours[(bucket / LEVELS.length) | 0];
      c.fillStyle = "rgba(" + col + "," + LEVELS[bucket % LEVELS.length] + ")";
      c.beginPath();
      for (var k = 0; k < count; k++) {
        var i = list[k];
        var s = this.s[i];
        c.rect(this.x[i] - s * 0.5, this.y[i] - s * 0.5, s, s);
      }
      c.fill();
    }
    c.globalCompositeOperation = "source-over";
  };

  /* ------------------------------------------------- source and targets -- */

  // Read a picture into luminance and Sobel edge strength.
  function readSource(img, size) {
    var c = document.createElement("canvas");
    c.width = c.height = size;
    var x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(img, 0, 0, size, size);
    var data = x.getImageData(0, 0, size, size).data;
    var lum = new Float32Array(size * size);
    var edge = new Float32Array(size * size);
    for (var i = 0; i < lum.length; i++) {
      lum[i] = (data[i * 4] * 0.299 + data[i * 4 + 1] * 0.587 + data[i * 4 + 2] * 0.114) / 255;
    }
    var max = 0;
    for (var yy = 1; yy < size - 1; yy++) {
      for (var xx = 1; xx < size - 1; xx++) {
        var p = yy * size + xx;
        var gx = lum[p - size + 1] + 2 * lum[p + 1] + lum[p + size + 1] - lum[p - size - 1] - 2 * lum[p - 1] - lum[p + size - 1];
        var gy = lum[p + size - 1] + 2 * lum[p + size] + lum[p + size + 1] - lum[p - size - 1] - 2 * lum[p - size] - lum[p - size + 1];
        var g = Math.sqrt(gx * gx + gy * gy);
        edge[p] = g;
        if (g > max) max = g;
      }
    }
    if (max > 0) for (var j = 0; j < edge.length; j++) edge[j] /= max;
    return { lum: lum, edge: edge, size: size };
  }

  // A weight per pixel, then a running sum to sample from: brighter and edgier
  // pixels draw more particles. TONE weighs light and edges; LINE keeps only
  // strong edges. One seeded random sequence, read in order, means the first
  // n targets are the same for any larger n: density thickens the same memory.
  function makeSampler(src, form) {
    var n = src.lum.length;
    var cdf = new Float32Array(n);
    var total = 0;
    for (var i = 0; i < n; i++) {
      var l = src.lum[i];
      var e = src.edge[i];
      var w = form === "line" ? (e > 0.22 ? e * e : 0) : Math.pow(l, 2.4) * 1.4 + (e > 0.18 ? e * 0.3 : 0) + (l > 0.05 ? 0.006 : 0);
      total += w;
      cdf[i] = total;
    }
    return function (count, seed, out) {
      var r = mulberry32(seed);
      var size = src.size;
      for (var k = 0; k < count; k++) {
        var u = r() * total;
        var lo = 0;
        var hi = n - 1;
        while (lo < hi) {
          var mid = (lo + hi) >> 1;
          if (cdf[mid] < u) lo = mid + 1;
          else hi = mid;
        }
        var px = (lo % size) + r();
        var py = ((lo / size) | 0) + r();
        out.x[k] = (px / size) * 2 - 1;
        out.y[k] = (py / size) * 2 - 1;
        out.l[k] = src.lum[lo];
      }
    };
  }

  var sourceCache = {};
  function loadSource(url, cb) {
    if (sourceCache[url]) {
      if (sourceCache[url].src) cb(sourceCache[url].src);
      else sourceCache[url].wait.push(cb);
      return;
    }
    var entry = (sourceCache[url] = { src: null, wait: [cb] });
    var img = new Image();
    img.decoding = "async";
    img.onload = function () {
      entry.src = readSource(img, 180);
      entry.wait.forEach(function (f) { f(entry.src); });
      entry.wait = [];
    };
    img.src = url;
  }

  /* ---------------------------------------------------------- the hero -- */

  // VOID's five states with the blend and memory strength the piece uses.
  // Durations are shortened for a page; transitions ease with smoothstep.
  var STATES = [
    { name: "RECONSTRUCT", blend: 0.05, strength: 8, decay: 0, chaos: 0.05, regain: 1.5, time: 7 },
    { name: "ALIVE", blend: 0.5, strength: 2.2, decay: 0, chaos: 0.12, regain: 0.5, time: 7 },
    { name: "DRIFT", blend: 0.78, strength: 0.5, decay: 0.22, chaos: 0.2, regain: 0, time: 6 },
    { name: "VOID", blend: 1, strength: 0, decay: 0.04, chaos: 0.25, regain: 0, time: 7 },
    { name: "REMEMBER", blend: 0.12, strength: 5.5, decay: 0, chaos: 0.08, regain: 1.2, time: 6 }
  ];
  var HERO_MATRIX = [0.55, -0.35, 0.25, 0.15, 0.5, -0.4, -0.3, 0.3, 0.45];

  function Hero(fig) {
    var d = register(this, fig, 1.5);
    var small = Math.min(window.innerWidth, window.innerHeight) < 700;
    var cap = small ? 6000 : 14000;
    d.n = cap;
    d.px = new Float32Array(cap); d.py = new Float32Array(cap); d.pz = new Float32Array(cap);
    d.vx = new Float32Array(cap); d.vy = new Float32Array(cap); d.vz = new Float32Array(cap);
    d.tx = new Float32Array(cap); d.ty = new Float32Array(cap); d.tz = new Float32Array(cap);
    d.lum = new Float32Array(cap);
    d.mem = new Float32Array(cap);
    d.sp = new Uint8Array(cap);
    d.points = new Points(cap, ["241,232,216"]);
    d.rand = mulberry32(7);
    d.t = 0;
    d.state = 0;
    d.stateTime = 0;
    d.from = STATES[0];
    d.params = Object.assign({}, STATES[0]);
    d.mix = 1;
    d.frameCost = 0;
    d.pointer = { x: 0, y: 0, on: false, held: false };
    d.label = fig.querySelector("[data-vm-state]");

    // A grid over the face for the life forces: cells of the reach.
    d.reach = 0.075;
    d.gridN = Math.ceil(3.2 / d.reach);
    d.cellStart = new Int32Array(d.gridN * d.gridN + 1);
    d.cellItems = new Int32Array(cap);
    d.cellOf = new Int32Array(cap);

    loadSource(fig.getAttribute("data-source"), function (src) {
      var out = { x: d.tx, y: d.ty, l: d.lum };
      makeSampler(src, "tone")(cap, 2026, out);
      for (var i = 0; i < cap; i++) {
        d.tz[i] = -(d.lum[i] - 0.45) * 0.42; // brightness as depth: light comes forward
        d.px[i] = d.tx[i];
        d.py[i] = d.ty[i];
        d.pz[i] = d.tz[i];
        d.mem[i] = 1;
        d.sp[i] = (d.rand() * 3) | 0;
      }
      d.ready = true;
      fig.classList.add("is-live");
      d.draw();
      wake();
    });

    var canvas = d.canvas;
    function locate(e) {
      var r = canvas.getBoundingClientRect();
      d.pointer.sx = e.clientX - r.left;
      d.pointer.sy = e.clientY - r.top;
      d.pointer.on = true;
      d.pointer.last = d.t;
    }
    canvas.addEventListener("pointermove", locate);
    canvas.addEventListener("pointerdown", function (e) { locate(e); d.pointer.held = true; });
    canvas.addEventListener("pointerup", function () { d.pointer.held = false; });
    canvas.addEventListener("pointercancel", function () { d.pointer.held = false; d.pointer.on = false; });
    canvas.addEventListener("pointerleave", function () { d.pointer.on = false; d.pointer.held = false; });

    fig.querySelectorAll("[data-vm-go]").forEach(function (b) {
      b.addEventListener("click", function () {
        d.go(b.getAttribute("data-vm-go") === "void" ? 3 : 4);
        if (!d.playing) {
          d.playing = true;
          var pb = fig.querySelector(".vm-play");
          if (pb) { pb.textContent = "Pause"; pb.setAttribute("aria-pressed", "false"); }
          fig.classList.remove("is-paused");
        }
        wake();
      });
    });
  }

  Hero.prototype.go = function (index) {
    this.from = Object.assign({}, this.params);
    this.state = index;
    this.stateTime = 0;
    this.mix = 0;
    if (this.label) this.label.textContent = STATES[index].name;
  };

  Hero.prototype.onResize = function () {
    var wide = this.w > this.h * 1.15;
    this.cx = this.w * (wide ? 0.68 : 0.5) * this.dpr;
    this.cy = this.h * (wide ? 0.5 : 0.33) * this.dpr;
    this.scale = Math.min(this.h * (wide ? 0.4 : 0.3), this.w * (wide ? 0.26 : 0.48)) * this.dpr;
  };

  Hero.prototype.step = function (dt) {
    var t0 = performance.now();
    this.t += dt;
    this.stateTime += dt;
    var target = STATES[this.state];
    if (this.stateTime > target.time) this.go((this.state + 1) % STATES.length);
    this.mix = Math.min(1, this.mix + dt / 1.6);
    var m = smoothstep(this.mix);
    var P = this.params;
    for (var key in target) {
      if (typeof target[key] === "number") P[key] = this.from[key] + (target[key] - this.from[key]) * m;
    }

    var n = this.n;
    var px = this.px, py = this.py, pz = this.pz, vx = this.vx, vy = this.vy, vz = this.vz;
    var tx = this.tx, ty = this.ty, tz = this.tz, mem = this.mem, sp = this.sp;
    var rand = this.rand;

    // Memory: a stochastic shave while forgetting, a steady regain while remembering.
    var decayChance = P.decay * dt * 6;
    for (var i = 0; i < n; i++) {
      if (decayChance > 0 && rand() < decayChance) mem[i] *= 0.85;
      if (P.regain > 0) mem[i] += P.regain * dt * (1 - mem[i]);
    }

    // Counting sort into the grid (positions mapped from [-1.6, 1.6]).
    var G = this.gridN, reach = this.reach, inv = 1 / reach;
    var start = this.cellStart, items = this.cellItems, cellOf = this.cellOf;
    start.fill(0);
    for (i = 0; i < n; i++) {
      var gx = ((px[i] + 1.6) * inv) | 0, gy = ((py[i] + 1.6) * inv) | 0;
      if (gx < 0) gx = 0; else if (gx >= G) gx = G - 1;
      if (gy < 0) gy = 0; else if (gy >= G) gy = G - 1;
      var c = gy * G + gx;
      cellOf[i] = c;
      start[c + 1]++;
    }
    for (c = 0; c < G * G; c++) start[c + 1] += start[c];
    var fill = this.fillCursor || (this.fillCursor = new Int32Array(G * G));
    fill.set(start.subarray(0, G * G));
    for (i = 0; i < n; i++) items[fill[cellOf[i]]++] = i;

    var life = P.blend * 1.6;
    var spring = P.strength * 2.6;
    var chaos = P.chaos;
    var damp = Math.pow(0.9, dt * 60);
    var t = this.t;
    var reach2 = reach * reach;

    // The pointer, through the same projection the drawing uses.
    var pointer = this.pointer;
    var pull = 0, pX = 0, pY = 0;
    if (pointer.on && t - pointer.last < 2.5) {
      pull = (pointer.held ? 1.6 : 0.8) * (1 - (t - pointer.last) / 2.5);
      pX = (pointer.sx * this.dpr - this.cx) / this.scale;
      pY = (pointer.sy * this.dpr - this.cy) / this.scale;
    }

    for (i = 0; i < n; i++) {
      var x = px[i], y = py[i];
      var ax = 0, ay = 0;
      if (life > 0.01) {
        var cx = ((x + 1.6) * inv) | 0, cy = ((y + 1.6) * inv) | 0;
        var s = sp[i] * 3, fx = 0, fy = 0, count = 0;
        for (var oy = -1; oy <= 1; oy++) {
          var yy = cy + oy;
          if (yy < 0 || yy >= G) continue;
          for (var ox = -1; ox <= 1; ox++) {
            var xx = cx + ox;
            if (xx < 0 || xx >= G) continue;
            var cell = yy * G + xx;
            for (var k = start[cell], end = start[cell + 1]; k < end; k++) {
              var j = items[k];
              if (j === i) continue;
              var dx = px[j] - x, dy = py[j] - y;
              var d2 = dx * dx + dy * dy;
              if (d2 >= reach2 || d2 < 1e-10) continue;
              var dist = Math.sqrt(d2);
              var f = lifeKernel(dist / reach, HERO_MATRIX[s + sp[j]]);
              fx += (dx / dist) * f;
              fy += (dy / dist) * f;
              count++;
            }
          }
        }
        var norm = life / (1 + count * 0.12);
        ax += fx * norm;
        ay += fy * norm;
      }
      var k2 = spring * mem[i];
      ax += (tx[i] - x) * k2;
      ay += (ty[i] - y) * k2;
      var az = (tz[i] - pz[i]) * k2;
      // A slow flow field: the drift that takes over as the memory goes.
      ax += chaos * Math.sin(y * 2.3 + t * 0.41 + i * 0.0007) * 1.4;
      ay += chaos * Math.cos(x * 2.1 - t * 0.33) * 1.4;
      az += chaos * Math.sin(x * 1.7 + y * 1.3 + t * 0.5) * 0.6;
      // Keep the swarm in the frame when nothing else holds it.
      var r2 = x * x + y * y;
      if (r2 > 1.3) { ax -= x * (r2 - 1.3) * 0.8; ay -= y * (r2 - 1.3) * 0.8; }
      if (pull > 0) {
        var qx = pX - x, qy = pY - y, q2 = qx * qx + qy * qy;
        if (q2 < 0.25) {
          var w = pull * (1 - q2 / 0.25);
          ax += qx * w * 3 - qy * w * 1.2;
          ay += qy * w * 3 + qx * w * 1.2;
        }
      }
      vx[i] = (vx[i] + ax * dt) * damp;
      vy[i] = (vy[i] + ay * dt) * damp;
      vz[i] = (vz[i] + az * dt) * damp;
    }
    for (i = 0; i < n; i++) {
      px[i] += vx[i] * dt;
      py[i] += vy[i] * dt;
      pz[i] += vz[i] * dt;
    }

    // A small quality governor: if the frame stays expensive, carry fewer.
    var cost = performance.now() - t0;
    this.frameCost = this.frameCost * 0.95 + cost * 0.05;
    if (this.frameCost > 14 && this.n > 2500 && this.t > 3) {
      this.n = Math.round(this.n * 0.8);
      this.frameCost = 8;
    }
  };

  Hero.prototype.draw = function () {
    fade(this, this.playing ? 0.34 : 1);
    var pts = this.points;
    pts.clear();
    var yaw = Math.sin(this.t * 0.11) * 0.38;
    var cy = Math.cos(yaw), sy = Math.sin(yaw);
    var F = 3.2;
    var base = Math.max(1, 1.05 * this.dpr);
    for (var i = 0; i < this.n; i++) {
      var x = this.px[i], z = this.pz[i];
      var X = x * cy + z * sy;
      var Z = -x * sy + z * cy;
      var persp = F / (F + Z);
      var speed = Math.abs(this.vx[i]) + Math.abs(this.vy[i]);
      var l = this.lum[i];
      var b = (0.1 + 0.9 * l * l) * (0.6 + 0.4 * this.mem[i]) + Math.min(0.3, speed * 0.5);
      pts.add(this.cx + X * persp * this.scale, this.cy + this.py[i] * persp * this.scale, base * persp, b, 0);
    }
    pts.flush(this.ctx);
  };

  /* ------------------------------------------------- emitter (Genesis) -- */

  function Emitter(fig) {
    var d = register(this, fig, 1.5);
    var cap = 3200;
    d.cap = cap;
    d.x = new Float32Array(cap); d.y = new Float32Array(cap);
    d.vx = new Float32Array(cap); d.vy = new Float32Array(cap);
    d.age = new Float32Array(cap); d.life = new Float32Array(cap);
    d.life.fill(0);
    d.head = 0;
    d.t = 0;
    d.rand = mulberry32(1982);
    d.points = new Points(cap, ["255,244,214", "255,170,84", "236,86,44"]);
    d.ready = true;
    if (reduce) { for (var i = 0; i < 160; i++) d.step(1 / 60); }
    d.draw();
  }

  Emitter.prototype.step = function (dt) {
    this.t += dt;
    var period = 6;
    var phase = (this.t % period) / period;
    var maxR = Math.min(this.w, this.h * 1.6) * 0.46;
    var ringR = smoothstep(phase / 0.75) * maxR;
    var cx = this.w / 2, cy = this.h * 0.58;
    // Emitters along the ring: the more ring, the more fire.
    var spawn = phase < 0.8 ? Math.round(10 + ringR * 0.18) : 0;
    for (var k = 0; k < spawn; k++) {
      var i = this.head;
      this.head = (this.head + 1) % this.cap;
      var a = this.rand() * TAU;
      var rr = ringR * (0.96 + this.rand() * 0.08);
      this.x[i] = cx + Math.cos(a) * rr;
      this.y[i] = cy + Math.sin(a) * rr * 0.34; // the ring seen across a surface
      this.vx[i] = Math.cos(a) * (8 + this.rand() * 18);
      this.vy[i] = -(28 + this.rand() * 60);
      this.age[i] = 0;
      this.life[i] = 0.9 + this.rand() * 1.6;
    }
    for (var j = 0; j < this.cap; j++) {
      if (this.age[j] >= this.life[j]) continue;
      this.age[j] += dt;
      this.vy[j] += 14 * dt; // fire rises, then slows
      this.vx[j] *= 0.985;
      this.x[j] += this.vx[j] * dt;
      this.y[j] += this.vy[j] * dt;
    }
  };

  Emitter.prototype.draw = function () {
    fade(this, this.playing ? 0.22 : 1);
    var pts = this.points;
    pts.clear();
    var dpr = this.dpr;
    for (var j = 0; j < this.cap; j++) {
      if (this.age[j] >= this.life[j]) continue;
      var a = this.age[j] / this.life[j];
      var colour = a < 0.25 ? 0 : a < 0.6 ? 1 : 2;
      pts.add(this.x[j] * dpr, this.y[j] * dpr, Math.max(1, 1.6 * dpr * (1 - a * 0.5)), 1 - a * 0.85, colour);
    }
    pts.flush(this.ctx);
  };

  /* -------------------------------------------------------------- boids -- */

  function Boids(fig) {
    var d = register(this, fig, 1.5);
    var n = window.innerWidth < 700 ? 150 : 240;
    d.n = n;
    d.x = new Float32Array(n); d.y = new Float32Array(n);
    d.vx = new Float32Array(n); d.vy = new Float32Array(n);
    d.rules = { separation: true, alignment: true, cohesion: true };
    var r = mulberry32(1987);
    d.seed = function () {
      for (var i = 0; i < n; i++) {
        d.x[i] = r() * (d.w || 600);
        d.y[i] = r() * (d.h || 340);
        var a = r() * TAU;
        d.vx[i] = Math.cos(a) * 1.8;
        d.vy[i] = Math.sin(a) * 1.8;
      }
    };
    d.seed();
    fig.querySelectorAll("[data-vm-rule]").forEach(function (b) {
      b.addEventListener("click", function () {
        var key = b.getAttribute("data-vm-rule");
        d.rules[key] = !d.rules[key];
        b.setAttribute("aria-pressed", d.rules[key] ? "true" : "false");
        if (!d.playing) { for (var i = 0; i < 90; i++) d.step(1 / 60); d.draw(); }
      });
    });
    d.ready = true;
    if (reduce) { for (var i = 0; i < 240; i++) d.step(1 / 60); }
    d.draw();
  }

  Boids.prototype.step = function (dt) {
    var n = this.n, x = this.x, y = this.y, vx = this.vx, vy = this.vy;
    var W = this.w, H = this.h, R = this.rules;
    var view = 46, view2 = view * view, near2 = 14 * 14;
    var k = dt * 60;
    for (var i = 0; i < n; i++) {
      var sx = 0, sy = 0, ax = 0, ay = 0, cx = 0, cy = 0, count = 0;
      for (var j = 0; j < n; j++) {
        if (j === i) continue;
        var dx = x[j] - x[i], dy = y[j] - y[i];
        if (dx > W / 2) dx -= W; else if (dx < -W / 2) dx += W;
        if (dy > H / 2) dy -= H; else if (dy < -H / 2) dy += H;
        var d2 = dx * dx + dy * dy;
        if (d2 > view2) continue;
        if (d2 < near2) { sx -= dx; sy -= dy; }
        ax += vx[j]; ay += vy[j];
        cx += dx; cy += dy;
        count++;
      }
      if (R.separation) { vx[i] += sx * 0.05 * k; vy[i] += sy * 0.05 * k; }
      if (count) {
        if (R.alignment) { vx[i] += (ax / count - vx[i]) * 0.06 * k; vy[i] += (ay / count - vy[i]) * 0.06 * k; }
        if (R.cohesion) { vx[i] += (cx / count) * 0.004 * k; vy[i] += (cy / count) * 0.004 * k; }
      }
      var sp = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]) || 1;
      var lim = sp > 3 ? 3 / sp : sp < 1.4 ? 1.4 / sp : 1;
      vx[i] *= lim; vy[i] *= lim;
    }
    for (i = 0; i < n; i++) {
      x[i] = (x[i] + vx[i] * k + W) % W;
      y[i] = (y[i] + vy[i] * k + H) % H;
    }
  };

  Boids.prototype.draw = function () {
    fade(this, this.playing ? 0.4 : 1);
    var c = this.ctx, dpr = this.dpr;
    c.strokeStyle = "rgba(" + INK + ",0.82)";
    c.lineWidth = Math.max(1, dpr);
    c.lineCap = "round";
    c.beginPath();
    for (var i = 0; i < this.n; i++) {
      var sp = Math.sqrt(this.vx[i] * this.vx[i] + this.vy[i] * this.vy[i]) || 1;
      var ux = this.vx[i] / sp, uy = this.vy[i] / sp;
      c.moveTo((this.x[i] - ux * 4) * dpr, (this.y[i] - uy * 4) * dpr);
      c.lineTo((this.x[i] + ux * 4) * dpr, (this.y[i] + uy * 4) * dpr);
    }
    c.stroke();
  };

  /* ------------------------------------------------------ particle life -- */

  var STEPS = [-1, -0.5, 0, 0.5, 1];
  var LIFE_PRESETS = {
    chase: [0.5, 1, -1, -1, 0.5, 1, 1, -1, 0.5],
    kin: [1, -0.5, -0.5, -0.5, 1, -0.5, -0.5, -0.5, 1],
    cells: [-0.5, 1, 0.5, 0.5, -0.5, 1, 1, 0.5, -0.5]
  };

  function Life(fig) {
    var d = register(this, fig, 1.5);
    var n = window.innerWidth < 700 ? 640 : 1100;
    d.n = n;
    d.x = new Float32Array(n); d.y = new Float32Array(n);
    d.vx = new Float32Array(n); d.vy = new Float32Array(n);
    d.sp = new Uint8Array(n);
    d.matrix = LIFE_PRESETS.chase.slice();
    d.points = new Points(n, SPECIES);
    d.rand = mulberry32(2016);
    var panel = fig.closest(".vm-life") || fig;
    d.cells = panel.querySelectorAll("[data-vm-cell]");
    d.reseed();
    d.cells.forEach(function (b) {
      b.addEventListener("click", function () {
        var idx = +b.getAttribute("data-vm-cell");
        var at = STEPS.indexOf(d.matrix[idx]);
        d.matrix[idx] = STEPS[(at + 1) % STEPS.length];
        d.syncCells();
        d.nudge();
      });
    });
    panel.querySelectorAll("[data-vm-preset]").forEach(function (b) {
      b.addEventListener("click", function () {
        var name = b.getAttribute("data-vm-preset");
        if (name === "random") {
          for (var i = 0; i < 9; i++) d.matrix[i] = STEPS[(d.rand() * STEPS.length) | 0];
        } else {
          d.matrix = LIFE_PRESETS[name].slice();
        }
        d.reseed();
        d.syncCells();
        d.nudge();
      });
    });
    d.syncCells();
    d.ready = true;
    if (reduce) { for (var i = 0; i < 300; i++) d.step(1 / 60); }
    d.draw();
  }

  Life.prototype.reseed = function () {
    for (var i = 0; i < this.n; i++) {
      this.x[i] = this.rand();
      this.y[i] = this.rand();
      this.vx[i] = this.vy[i] = 0;
      this.sp[i] = i % 3;
    }
  };

  // Paused (or reduced motion): show the consequence of a change as a still.
  Life.prototype.nudge = function () {
    if (!this.playing) {
      for (var i = 0; i < 240; i++) this.step(1 / 60);
      this.draw();
    }
  };

  Life.prototype.syncCells = function () {
    var names = ["ember", "ice", "bone"];
    var m = this.matrix;
    this.cells.forEach(function (b) {
      var idx = +b.getAttribute("data-vm-cell");
      var v = m[idx];
      b.style.setProperty("--a", Math.abs(v));
      b.setAttribute("data-sign", v > 0 ? "+" : v < 0 ? "-" : "0");
      b.textContent = (v > 0 ? "+" : v < 0 ? "\u2212" : "") + Math.abs(v).toFixed(1).replace(/\.0$/, "");
      var verb = v > 0 ? "is drawn to" : v < 0 ? "flees" : "ignores";
      b.setAttribute("aria-label", names[(idx / 3) | 0] + " " + verb + " " + names[idx % 3] + " (" + v + "). Press to change.");
    });
  };

  Life.prototype.step = function (dt) {
    dt = Math.min(dt, 0.02);
    var n = this.n, x = this.x, y = this.y, vx = this.vx, vy = this.vy, sp = this.sp, M = this.matrix;
    var aspect = this.w / this.h || 1.6;
    var rMax = 0.11, G = Math.max(1, Math.floor(1 / rMax)), GX = Math.max(1, Math.floor(aspect / rMax));
    var cw = aspect / GX, ch = 1 / G;
    var cells = this.cellsBuf && this.cellsBuf.length === GX * G ? this.cellsBuf : (this.cellsBuf = []);
    if (!cells.length) for (var c = 0; c < GX * G; c++) cells.push([]);
    for (c = 0; c < cells.length; c++) cells[c].length = 0;
    for (var i = 0; i < n; i++) {
      var gx = Math.min(GX - 1, (x[i] * aspect / cw) | 0), gy = Math.min(G - 1, (y[i] / ch) | 0);
      cells[gy * GX + gx].push(i);
    }
    var friction = Math.pow(0.5, dt / 0.04);
    var forceK = 10;
    for (i = 0; i < n; i++) {
      var xi = x[i] * aspect, yi = y[i];
      var cx = Math.min(GX - 1, (xi / cw) | 0), cy = Math.min(G - 1, (yi / ch) | 0);
      var fx = 0, fy = 0, row = sp[i] * 3;
      for (var oy = -1; oy <= 1; oy++) {
        for (var ox = -1; ox <= 1; ox++) {
          var list = cells[((cy + oy + G) % G) * GX + ((cx + ox + GX) % GX)];
          for (var k = 0; k < list.length; k++) {
            var j = list[k];
            if (j === i) continue;
            var dx = x[j] * aspect - xi, dy = y[j] - yi;
            if (dx > aspect / 2) dx -= aspect; else if (dx < -aspect / 2) dx += aspect;
            if (dy > 0.5) dy -= 1; else if (dy < -0.5) dy += 1;
            var r = Math.sqrt(dx * dx + dy * dy);
            if (r > 0 && r < rMax) {
              var f = lifeKernel(r / rMax, M[row + sp[j]]);
              fx += (dx / r) * f;
              fy += (dy / r) * f;
            }
          }
        }
      }
      vx[i] = vx[i] * friction + fx * rMax * forceK * dt;
      vy[i] = vy[i] * friction + fy * rMax * forceK * dt;
    }
    for (i = 0; i < n; i++) {
      x[i] = (x[i] + (vx[i] / aspect) * dt + 1) % 1;
      y[i] = (y[i] + vy[i] * dt + 1) % 1;
    }
  };

  Life.prototype.draw = function () {
    fade(this, this.playing ? 0.45 : 1);
    var pts = this.points, W = this.w * this.dpr, H = this.h * this.dpr, s = Math.max(1.5, 2 * this.dpr);
    pts.clear();
    for (var i = 0; i < this.n; i++) pts.add(this.x[i] * W, this.y[i] * H, s, 0.99, this.sp[i]);
    pts.flush(this.ctx);
  };

  /* --------------------------------------------------------------- grid -- */

  function Grid(fig) {
    var d = register(this, fig, 1.5);
    var n = window.innerWidth < 700 ? 260 : 460;
    d.n = n;
    d.x = new Float32Array(n); d.y = new Float32Array(n);
    d.vx = new Float32Array(n); d.vy = new Float32Array(n);
    d.t = 0;
    d.frame = 0;
    d.probe = { x: 0, y: 0, user: false, last: -9 };
    d.readout = fig.querySelector("[data-vm-readout]");
    var r = mulberry32(64);
    d.seed = function () {
      for (var i = 0; i < n; i++) {
        d.x[i] = r() * (d.w || 600);
        d.y[i] = r() * (d.h || 340);
        d.vx[i] = (r() - 0.5) * 14;
        d.vy[i] = (r() - 0.5) * 14;
      }
    };
    d.seed();
    var canvas = d.canvas;
    function move(e) {
      var b = canvas.getBoundingClientRect();
      d.probe.x = e.clientX - b.left;
      d.probe.y = e.clientY - b.top;
      d.probe.user = true;
      d.probe.last = d.t;
      if (!d.playing) d.draw();
    }
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerdown", move);
    d.ready = true;
    d.draw();
  }

  Grid.prototype.step = function (dt) {
    this.t += dt;
    for (var i = 0; i < this.n; i++) {
      this.x[i] = (this.x[i] + this.vx[i] * dt + this.w) % this.w;
      this.y[i] = (this.y[i] + this.vy[i] * dt + this.h) % this.h;
    }
  };

  Grid.prototype.draw = function () {
    var c = this.ctx, dpr = this.dpr, W = this.w, H = this.h;
    var R = Math.max(40, Math.min(64, W / 11));
    if (!this.probe.user || this.t - this.probe.last > 4) {
      this.probe.x = W / 2 + Math.sin(this.t * 0.31) * W * 0.32;
      this.probe.y = H / 2 + Math.sin(this.t * 0.47 + 1) * H * 0.3;
    }
    var px = this.probe.x, py = this.probe.y;
    var pcx = Math.floor(px / R), pcy = Math.floor(py / R);
    fade(this, 1);
    c.save();
    c.scale(dpr, dpr);
    // the cells around the probe, then the lattice
    c.fillStyle = "rgba(" + INK + ",0.06)";
    c.fillRect((pcx - 1) * R, (pcy - 1) * R, R * 3, R * 3);
    c.strokeStyle = "rgba(" + INK + ",0.1)";
    c.lineWidth = 1 / dpr;
    c.beginPath();
    for (var gx = 0; gx <= W; gx += R) { c.moveTo(gx + 0.5 / dpr, 0); c.lineTo(gx + 0.5 / dpr, H); }
    for (var gy = 0; gy <= H; gy += R) { c.moveTo(0, gy + 0.5 / dpr); c.lineTo(W, gy + 0.5 / dpr); }
    c.stroke();
    c.strokeStyle = "rgba(" + INK + ",0.35)";
    c.beginPath();
    c.arc(px, py, R, 0, TAU);
    c.stroke();

    var checked = 0, near = 0;
    var lines = [];
    for (var i = 0; i < this.n; i++) {
      var x = this.x[i], y = this.y[i];
      var cx = Math.floor(x / R), cy = Math.floor(y / R);
      var cand = Math.abs(cx - pcx) <= 1 && Math.abs(cy - pcy) <= 1;
      var alpha = 0.3;
      if (cand) {
        checked++;
        alpha = 0.75;
        var dx = x - px, dy = y - py;
        if (dx * dx + dy * dy < R * R) { near++; lines.push(x, y); }
      }
      c.fillStyle = "rgba(" + INK + "," + alpha + ")";
      c.fillRect(x - 1.2, y - 1.2, 2.4, 2.4);
    }
    c.strokeStyle = "rgba(" + SPECIES[0] + ",0.55)";
    c.beginPath();
    for (var k = 0; k < lines.length; k += 2) { c.moveTo(px, py); c.lineTo(lines[k], lines[k + 1]); }
    c.stroke();
    c.fillStyle = "rgb(" + SPECIES[0] + ")";
    for (k = 0; k < lines.length; k += 2) c.fillRect(lines[k] - 1.6, lines[k + 1] - 1.6, 3.2, 3.2);
    c.fillStyle = "#fff";
    c.beginPath();
    c.arc(px, py, 3.5, 0, TAU);
    c.fill();
    c.restore();
    if (this.readout && this.frame++ % 6 === 0) {
      this.readout.textContent = checked + " checked \u00b7 " + near + " within reach \u00b7 " + this.n + " without the grid";
    }
  };

  /* ------------------------------------------------------------- sample -- */

  function Sample(fig) {
    var d = this;
    d.fig = fig;
    d.canvas = fig.querySelector("canvas");
    d.ctx = d.canvas.getContext("2d", { alpha: false });
    d.form = "tone";
    d.count = 3000;
    d.out = { x: new Float32Array(12000), y: new Float32Array(12000), l: new Float32Array(12000) };
    d.points = new Points(12000, ["241,232,216"]);
    d.readout = fig.querySelector("[data-vm-count]");
    var range = fig.querySelector("input[type=range]");
    var redraw = function () { if (d.src) d.draw(); };
    if (range) {
      range.addEventListener("input", function () {
        d.count = +range.value;
        redraw();
      });
    }
    fig.querySelectorAll("[data-vm-form]").forEach(function (b) {
      b.addEventListener("click", function () {
        d.form = b.getAttribute("data-vm-form");
        fig.querySelectorAll("[data-vm-form]").forEach(function (o) {
          o.setAttribute("aria-pressed", o === b ? "true" : "false");
        });
        d.sampler = makeSampler(d.src, d.form);
        redraw();
      });
    });
    var size = function () {
      var w = d.canvas.clientWidth, h = d.canvas.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (!w || !h) return;
      d.canvas.width = Math.round(w * dpr);
      d.canvas.height = Math.round(h * dpr);
      d.dpr = dpr;
      redraw();
    };
    if ("ResizeObserver" in window) new ResizeObserver(size).observe(d.canvas);
    else window.addEventListener("resize", size);
    loadSource(fig.getAttribute("data-source"), function (src) {
      d.src = src;
      d.sampler = makeSampler(src, d.form);
      size();
    });
  }

  Sample.prototype.draw = function () {
    var c = this.ctx, W = this.canvas.width, H = this.canvas.height;
    c.fillStyle = "#000";
    c.fillRect(0, 0, W, H);
    this.sampler(this.count, 2026, this.out);
    var pts = this.points;
    pts.clear();
    var S = Math.min(W, H) * 0.46, cx = W / 2, cy = H / 2;
    var s = Math.max(1, (this.count > 6000 ? 1.1 : 1.6) * this.dpr);
    for (var i = 0; i < this.count; i++) {
      pts.add(cx + this.out.x[i] * S, cy + this.out.y[i] * S, s, 0.35 + this.out.l[i] * 0.65, 0);
    }
    pts.flush(c);
    if (this.readout) this.readout.textContent = this.count.toLocaleString("en-US");
  };

  /* ------------------------------------------------------------ mount -- */

  var kinds = { hero: Hero, emitter: Emitter, boids: Boids, life: Life, grid: Grid, sample: Sample };
  document.querySelectorAll("[data-vm]").forEach(function (fig) {
    var Kind = kinds[fig.getAttribute("data-vm")];
    if (!Kind) return;
    try {
      new Kind(fig);
    } catch (err) {
      fig.classList.add("is-failed");
    }
  });
  wake();
})();
