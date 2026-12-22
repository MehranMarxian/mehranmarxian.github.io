/* Swarm: a small WebGL2 point renderer for the Making VOID post, written for
   this page (none of VOID's code is used here).

   Every particle owns a place in two "shapes" and travels between them on the
   GPU; the page only says how far along it is. A shape can also be "led": a
   small simulation moves a few thousand leaders on the CPU, and the particles
   gather around them as soft clouds, so a flock or an ecosystem can use the
   same swarm that was a face a moment ago. */
(function (root) {
  "use strict";

  var LEAD_W = 1024;
  var LEAD_H = 4;

  var VS = [
    "#version 300 es",
    "precision highp float;",
    "precision highp int;",
    "layout(location=0) in vec3 aPosA;",
    "layout(location=1) in vec4 aColA;",
    "layout(location=2) in vec3 aPosB;",
    "layout(location=3) in vec4 aColB;",
    "layout(location=4) in vec4 aSeed;",
    "uniform float uMix,uTime,uScatter,uDrift,uYaw,uPitch,uDist,uFocal,uAspect,uPointPx,uDof,uFocus,uGain,uSpread,uAlphaA,uAlphaB;",
    "uniform vec2 uShift,uRadA,uRadB;",
    "uniform vec3 uPointer;",
    "uniform highp sampler2D uLeadA,uColA,uLeadB,uColB;",
    "uniform int uNA,uNB;",
    "out vec3 vColor;",
    "out float vSoft;",
    /* a divergence-free flow, two octaves, for the journey between shapes */
    "vec3 flow(vec3 p,float t){",
    "  vec3 a=vec3(sin(p.z*2.1+t*.7)+cos(p.y*1.7-t*.4), sin(p.x*1.9+t*.5)+cos(p.z*2.3+t*.3), sin(p.y*2.2-t*.6)+cos(p.x*1.6+t*.2));",
    "  vec3 b=vec3(sin(p.z*5.3-t)+cos(p.y*4.7+t), sin(p.x*4.9+t)+cos(p.z*5.9-t), sin(p.y*5.5+t)+cos(p.x*4.3-t));",
    "  return a*.5+b*.2;",
    "}",
    /* a led particle: an offset around its leader, stretched along its motion */
    "void lead(highp sampler2D L,highp sampler2D C,int n,vec2 rs,vec3 off,float ink,out vec3 p,out vec4 c){",
    "  int i=gl_VertexID%n;",
    "  ivec2 at=ivec2(i&1023,i>>10);",
    "  vec4 l=texelFetch(L,at,0);",
    "  float s=length(l.zw);",
    "  vec2 d=s>1e-5?l.zw/s:vec2(1.0,0.0);",
    "  float len=rs.x*(1.0+rs.y*min(s,1.0));",
    "  p=vec3(l.xy+d*off.x*len+vec2(-d.y,d.x)*off.y*rs.x,off.z*rs.x);",
    "  vec4 col=texelFetch(C,at,0);",
    "  c=vec4(col.rgb,col.a*ink);",
    "}",
    "void main(){",
    "  vec3 pa=aPosA,pb=aPosB; vec4 ca=aColA,cb=aColB;",
    "  if(uNA>0) lead(uLeadA,uColA,uNA,uRadA,aPosA,aColA.a,pa,ca);",
    "  if(uNB>0) lead(uLeadB,uColB,uNB,uRadB,aPosB,aColB.a,pb,cb);",
    "  ca.a*=uAlphaA; cb.a*=uAlphaB;",
    "  float delay=aSeed.x*uSpread;",
    "  float t=clamp((uMix-delay)/(1.0-uSpread),0.0,1.0);",
    "  t=t*t*(3.0-2.0*t);",
    "  vec3 p=mix(pa,pb,t);",
    "  float bump=sin(t*3.14159265);",
    "  vec3 f=flow(p*1.1+aSeed.yzw*.7,uTime*.35);",
    "  p+=f*(bump*uScatter*(.25+aSeed.y*.75)+uDrift*(.0025+aSeed.z*aSeed.z*aSeed.z*.035));",
    "  float cy=cos(uYaw),sy=sin(uYaw),cp=cos(uPitch),sp=sin(uPitch);",
    "  p=vec3(cy*p.x+sy*p.z,p.y,-sy*p.x+cy*p.z);",
    "  p=vec3(p.x,cp*p.y-sp*p.z,sp*p.y+cp*p.z);",
    "  float w=uDist-p.z;",
    "  vec2 ndc=vec2(p.x*uFocal/uAspect,p.y*uFocal)/max(w,.1)+uShift;",
    "  vec2 d=(ndc-uPointer.xy)*vec2(uAspect,1.0);",
    "  float r=length(d);",
    "  ndc+=(d/(r+1e-4))*exp(-r*r*26.0)*uPointer.z*.12/vec2(uAspect,1.0);",
    "  gl_Position=w<.1?vec4(2.0,2.0,0.0,1.0):vec4(ndc,0.0,1.0);",
    "  float coc=abs(w-uFocus)*uDof;",
    "  float size=uPointPx*(.6+aSeed.w*aSeed.w*.9)*(uDist/max(w,.1));",
    "  if(aSeed.w>.988) size*=2.4;",
    "  gl_PointSize=clamp(size*(1.0+coc*2.6),1.0,64.0);",
    "  vec4 c=mix(ca,cb,t);",
    "  float a=c.a/(1.0+coc*coc*7.0)*min(1.0,size*size);",
    "  vColor=c.rgb*a*uGain;",
    "  vSoft=coc;",
    "}"
  ].join("\n");

  var FS = [
    "#version 300 es",
    "precision mediump float;",
    "in vec3 vColor; in float vSoft; out vec4 o;",
    "void main(){",
    "  vec2 q=gl_PointCoord*2.0-1.0; float r2=dot(q,q);",
    "  float a=mix(smoothstep(1.0,.15,r2),exp(-r2*3.2),clamp(vSoft*1.6,0.0,1.0));",
    "  o=vec4(vColor*a,1.0);",
    "}"
  ].join("\n");

  var QUAD = "#version 300 es\nout vec2 uv;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=p;gl_Position=vec4(p*2.0-1.0,0.0,1.0);}";
  var HEAD = "#version 300 es\nprecision highp float;in vec2 uv;out vec4 o;uniform sampler2D uTex;uniform vec2 uTexel;uniform float uK;";
  var FADE = HEAD + "void main(){o=texture(uTex,uv)*uK;}";
  var DOWN = HEAD + "void main(){vec2 t=uTexel;o=.25*(texture(uTex,uv+vec2(-t.x,-t.y))+texture(uTex,uv+vec2(t.x,-t.y))+texture(uTex,uv+vec2(-t.x,t.y))+texture(uTex,uv+t));}";
  var UP = HEAD + "void main(){vec2 t=uTexel;vec4 s=texture(uTex,uv)*4.0;s+=(texture(uTex,uv+vec2(t.x,0.0))+texture(uTex,uv-vec2(t.x,0.0))+texture(uTex,uv+vec2(0.0,t.y))+texture(uTex,uv-vec2(0.0,t.y)))*2.0;s+=texture(uTex,uv+t)+texture(uTex,uv-t)+texture(uTex,uv+vec2(t.x,-t.y))+texture(uTex,uv+vec2(-t.x,t.y));o=s/16.0*uK;}";
  var COMP =
    "#version 300 es\nprecision highp float;in vec2 uv;out vec4 o;uniform sampler2D uTex,uBloomTex;uniform float uBloom,uExposure;" +
    "float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}" +
    "void main(){vec3 c=texture(uTex,uv).rgb+texture(uBloomTex,uv).rgb*uBloom;c=vec3(1.0)-exp(-c*uExposure);c+=(h(gl_FragCoord.xy)-.5)/255.0;o=vec4(c,1.0);}";

  function program(gl, vs, fs) {
    function shader(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    }
    var p = gl.createProgram();
    gl.attachShader(p, shader(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    var u = {};
    var n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < n; i++) {
      var name = gl.getActiveUniform(p, i).name;
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p: p, u: u };
  }

  function mulberry32(a) {
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function Swarm(canvas, opts) {
    opts = opts || {};
    var gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: !!opts.keep
    });
    if (!gl) throw new Error("webgl2 unavailable");
    this.gl = gl;
    this.canvas = canvas;
    this.count = opts.count || 120000;
    this.dprMax = opts.dprMax || 1.75;
    this.hdr = !!gl.getExtension("EXT_color_buffer_float");
    this.points = program(gl, VS, FS);
    this.fade = program(gl, QUAD, FADE);
    this.down = program(gl, QUAD, DOWN);
    this.up = program(gl, QUAD, UP);
    this.comp = program(gl, QUAD, COMP);
    this.shapes = {};
    this.vaos = {};
    this.leads = {};
    var rand = mulberry32(7);
    var seed = new Float32Array(this.count * 4);
    for (var i = 0; i < seed.length; i++) seed[i] = rand();
    this.seed = this.buffer(seed);
    this.empty = gl.createVertexArray();
    this.dummy = this.leadTexture(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
    this.cur = 0;
    this.w = this.h = 0;
  }

  Swarm.prototype.buffer = function (data) {
    var gl = this.gl;
    var b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return b;
  };

  Swarm.prototype.shape = function (name, s) {
    var gl = this.gl;
    var old = this.shapes[name];
    if (old) {
      gl.deleteBuffer(old.pos);
      gl.deleteBuffer(old.col);
      this.vaos = {};
    }
    this.shapes[name] = { pos: this.buffer(s.pos), col: this.buffer(s.col) };
  };

  Swarm.prototype.leadTexture = function (w, h, internal, format, type) {
    var gl = this.gl;
    var t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return t;
  };

  /* pos: 4 floats a leader (x, y, vx, vy); col: 4 bytes. Both sized 4096 leaders. */
  Swarm.prototype.leaders = function (name, pos, col, n) {
    var gl = this.gl;
    var L = this.leads[name];
    if (!L) {
      L = this.leads[name] = {
        pos: this.leadTexture(LEAD_W, LEAD_H, gl.RGBA32F, gl.RGBA, gl.FLOAT),
        col: this.leadTexture(LEAD_W, LEAD_H, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE),
        n: 0
      };
    }
    L.n = n;
    var rows = Math.max(1, Math.ceil(n / LEAD_W));
    gl.bindTexture(gl.TEXTURE_2D, L.pos);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, LEAD_W, rows, gl.RGBA, gl.FLOAT, pos.subarray(0, rows * LEAD_W * 4));
    gl.bindTexture(gl.TEXTURE_2D, L.col);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, LEAD_W, rows, gl.RGBA, gl.UNSIGNED_BYTE, col.subarray(0, rows * LEAD_W * 4));
  };

  Swarm.prototype.pair = function (a, b) {
    var key = a + ">" + b;
    if (this.vaos[key]) return this.vaos[key];
    var gl = this.gl;
    var A = this.shapes[a];
    var B = this.shapes[b];
    var vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    function attr(loc, buf, size, type, norm) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, type, norm, 0, 0);
    }
    attr(0, A.pos, 3, gl.FLOAT, false);
    attr(1, A.col, 4, gl.UNSIGNED_BYTE, true);
    attr(2, B.pos, 3, gl.FLOAT, false);
    attr(3, B.col, 4, gl.UNSIGNED_BYTE, true);
    attr(4, this.seed, 4, gl.FLOAT, false);
    gl.bindVertexArray(null);
    return (this.vaos[key] = vao);
  };

  Swarm.prototype.target = function (w, h) {
    var gl = this.gl;
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, this.hdr ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, this.hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    var fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return { tex: tex, fbo: fbo, w: w, h: h };
  };

  Swarm.prototype.resize = function () {
    var dpr = Math.min(window.devicePixelRatio || 1, this.dprMax);
    var w = Math.max(2, Math.round(this.canvas.clientWidth * dpr));
    var h = Math.max(2, Math.round(this.canvas.clientHeight * dpr));
    if (w === this.w && h === this.h) return false;
    var gl = this.gl;
    var drop = function (t) {
      gl.deleteTexture(t.tex);
      gl.deleteFramebuffer(t.fbo);
    };
    if (this.acc) {
      this.acc.forEach(drop);
      this.mips.forEach(drop);
    }
    this.w = this.canvas.width = w;
    this.h = this.canvas.height = h;
    this.dpr = dpr;
    this.acc = [this.target(w, h), this.target(w, h)];
    this.mips = [];
    for (var i = 1; i <= 5; i++) this.mips.push(this.target(Math.max(2, w >> i), Math.max(2, h >> i)));
    return true;
  };

  Swarm.prototype.quad = function (prog, src, dst, k) {
    var gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
    gl.viewport(0, 0, dst.w, dst.h);
    gl.useProgram(prog.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, src.tex);
    gl.uniform1i(prog.u.uTex, 0);
    if (prog.u.uTexel) gl.uniform2f(prog.u.uTexel, 1 / src.w, 1 / src.h);
    if (prog.u.uK) gl.uniform1f(prog.u.uK, k === undefined ? 1 : k);
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  /* f: a, b, mix, time, yaw, pitch, dist, focal, sx, sy, scatter, drift, spread,
     size, dof, focus, trail, bloom, exposure, count, pointer [x, y, strength],
     and for led sides: leadA, leadB (names), radA, radB [radius, stretch],
     alphaA, alphaB. */
  Swarm.prototype.render = function (f) {
    this.resize();
    var gl = this.gl;
    var trail = f.trail || 0;
    var next = 1 - this.cur;
    var dst = this.acc[next];
    var prev = this.acc[this.cur];
    gl.disable(gl.BLEND);
    if (trail > 0.001) this.quad(this.fade, prev, dst, trail);
    else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
      gl.viewport(0, 0, dst.w, dst.h);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    var P = this.points;
    var u = P.u;
    gl.useProgram(P.p);
    var A = f.leadA ? this.leads[f.leadA] : null;
    var B = f.leadB ? this.leads[f.leadB] : null;
    var texes = [A ? A.pos : this.dummy, A ? A.col : this.dummy, B ? B.pos : this.dummy, B ? B.col : this.dummy];
    var names = ["uLeadA", "uColA", "uLeadB", "uColB"];
    for (var t = 0; t < 4; t++) {
      gl.activeTexture(gl.TEXTURE1 + t);
      gl.bindTexture(gl.TEXTURE_2D, texes[t]);
      gl.uniform1i(u[names[t]], 1 + t);
    }
    gl.uniform1i(u.uNA, A ? A.n : 0);
    gl.uniform1i(u.uNB, B ? B.n : 0);
    var rA = f.radA || [0.02, 0];
    var rB = f.radB || [0.02, 0];
    gl.uniform2f(u.uRadA, rA[0], rA[1]);
    gl.uniform2f(u.uRadB, rB[0], rB[1]);
    gl.uniform1f(u.uAlphaA, f.alphaA === undefined ? 1 : f.alphaA);
    gl.uniform1f(u.uAlphaB, f.alphaB === undefined ? 1 : f.alphaB);
    gl.uniform1f(u.uMix, f.mix || 0);
    gl.uniform1f(u.uTime, f.time || 0);
    gl.uniform1f(u.uScatter, f.scatter || 0);
    gl.uniform1f(u.uDrift, f.drift === undefined ? 1 : f.drift);
    gl.uniform1f(u.uSpread, f.spread === undefined ? 0.5 : f.spread);
    gl.uniform1f(u.uYaw, f.yaw || 0);
    gl.uniform1f(u.uPitch, f.pitch || 0);
    gl.uniform1f(u.uDist, f.dist || 3.6);
    gl.uniform1f(u.uFocal, f.focal || 3);
    gl.uniform1f(u.uAspect, this.w / this.h);
    gl.uniform2f(u.uShift, f.sx || 0, f.sy || 0);
    var ptr = f.pointer || [0, 0, 0];
    gl.uniform3f(u.uPointer, ptr[0], ptr[1], ptr[2]);
    // never let a grain fall much below a pixel, or small screens go dim
    gl.uniform1f(u.uPointPx, Math.max(1.45, ((f.size || 1.6) * this.h) / 900));
    gl.uniform1f(u.uDof, f.dof === undefined ? 0.45 : f.dof);
    gl.uniform1f(u.uFocus, f.focus || f.dist || 3.6);
    gl.uniform1f(u.uGain, 1 - trail);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.bindVertexArray(this.pair(f.a, f.b || f.a));
    gl.drawArrays(gl.POINTS, 0, Math.max(1, Math.min(this.count, Math.round(f.count || this.count))));

    var i;
    var bloom = f.bloom === undefined ? 0.18 : f.bloom;
    gl.disable(gl.BLEND);
    if (bloom > 0.001) {
      this.quad(this.down, dst, this.mips[0]);
      for (i = 1; i < this.mips.length; i++) this.quad(this.down, this.mips[i - 1], this.mips[i]);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      for (i = this.mips.length - 1; i > 0; i--) this.quad(this.up, this.mips[i], this.mips[i - 1], 0.85);
      gl.disable(gl.BLEND);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.w, this.h);
    gl.useProgram(this.comp.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, dst.tex);
    gl.uniform1i(this.comp.u.uTex, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.mips[0].tex);
    gl.uniform1i(this.comp.u.uBloomTex, 1);
    gl.uniform1f(this.comp.u.uBloom, bloom);
    gl.uniform1f(this.comp.u.uExposure, f.exposure || 1.25);
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.cur = next;
  };

  /* ------------------------------------------------------------- shapes -- */

  var TAU = Math.PI * 2;
  var BONE = [255, 238, 214];
  var EMBER = [255, 126, 60];
  var ICE = [112, 200, 255];
  var PALE = [233, 222, 190];

  function make(n) {
    return { pos: new Float32Array(n * 3), col: new Uint8Array(n * 4) };
  }

  function put(s, i, x, y, z, c, a) {
    s.pos[i * 3] = x;
    s.pos[i * 3 + 1] = y;
    s.pos[i * 3 + 2] = z;
    s.col[i * 4] = c[0];
    s.col[i * 4 + 1] = c[1];
    s.col[i * 4 + 2] = c[2];
    s.col[i * 4 + 3] = Math.max(0, Math.min(255, Math.round(a * 255)));
  }

  function gauss(r) {
    return Math.sqrt(-2 * Math.log(r() || 1e-6)) * Math.cos(TAU * r());
  }

  function smooth(a, b, v) {
    var t = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }

  /* A photograph read as light and depth. Without a depth map the depth is a
     soft dome pushed by the picture's own light, so any portrait turns. */
  function photo(url, opt) {
    opt = opt || {};
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.decoding = "async";
      img.onload = function () {
        var n = 512;
        var side = Math.min(img.naturalWidth, img.naturalHeight);
        var c = document.createElement("canvas");
        c.width = c.height = n;
        var x = c.getContext("2d", { willReadFrequently: true });
        var sx = (img.naturalWidth - side) / 2;
        var sy = (img.naturalHeight - side) * (opt.cy === undefined ? 0.35 : opt.cy);
        x.drawImage(img, sx, sy, side, side, 0, 0, n, n);
        var d = x.getImageData(0, 0, n, n).data;
        var lum = new Float32Array(n * n);
        var dep = new Float32Array(n * n);
        var edge = new Float32Array(n * n);
        var max = 0;
        var emax = 0;
        var i;
        for (i = 0; i < n * n; i++) {
          var v = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) / 255;
          lum[i] = v;
          if (v > max) max = v;
        }
        var black = opt.black || 0.04;
        for (i = 0; i < n * n; i++) lum[i] = Math.max(0, (lum[i] / (max || 1) - black) / (1 - black));
        for (var py = 0; py < n; py++) {
          for (var px = 0; px < n; px++) {
            var p = py * n + px;
            var u = (px / n) * 2 - 1;
            var w = (py / n) * 2 - 1;
            var dome = Math.sqrt(Math.max(0, 1 - (u * u) / 0.72 - w * w));
            dep[p] = 0.3 + dome * 0.42 + lum[p] * 0.16;
            if (px > 0 && py > 0 && px < n - 1 && py < n - 1) {
              var gx = lum[p + 1] - lum[p - 1];
              var gy = lum[p + n] - lum[p - n];
              edge[p] = Math.sqrt(gx * gx + gy * gy);
              if (edge[p] > emax) emax = edge[p];
            }
          }
        }
        for (i = 0; i < n * n; i++) edge[i] /= emax || 1;
        resolve({ n: n, lum: lum, dep: dep, edge: edge, img: img });
      };
      img.onerror = reject;
      img.src = url;
    });
  }

  /* Each particle draws its own place from the picture, brighter and edgier
     pixels holding more tickets. The draws are read in one seeded order, so the
     first few thousand particles are the same few thousand at any count. */
  function face(f, n, opt) {
    opt = opt || {};
    var r = mulberry32(opt.seed || 2026);
    var N = f.n;
    var cdf = new Float32Array(N * N);
    var total = 0;
    var i;
    for (i = 0; i < N * N; i++) {
      var l = f.lum[i];
      var ux = ((i % N) / N) * 2 - 1;
      var uy = (((i / N) | 0) / N) * 2 - 1;
      var frame = smooth(1.0, 0.68, Math.abs(ux)) * smooth(1.0, 0.7, Math.abs(uy));
      var w = opt.line
        ? (f.edge[i] > 0.16 ? f.edge[i] * f.edge[i] : 0)
        : Math.pow(l, 1.75) + (f.edge[i] > 0.12 ? f.edge[i] * 0.55 : 0) + (l > 0.035 ? 0.006 : 0);
      total += w * frame;
      cdf[i] = total;
    }
    // where each equal slice of the total begins, so a draw starts next to its pixel
    var guide = new Int32Array(N * N);
    for (var g = 0, at = 0; g < N * N; g++) {
      while (cdf[at] < (g / (N * N)) * total) at++;
      guide[g] = at;
    }
    var s = make(n);
    for (var k = 0; k < n; k++) {
      var u = r() * total;
      var lo = guide[Math.min(N * N - 1, ((u / total) * N * N) | 0)];
      while (lo < N * N - 1 && cdf[lo] < u) lo++;
      var px = (lo % N) + r();
      var py = ((lo / N) | 0) + r();
      var L = f.lum[lo];
      var x = (px / N) * 2 - 1;
      var y = 1 - (py / N) * 2;
      var z = (f.dep[lo] - 0.55) * 1.05 + gauss(r) * 0.006;
      var a = opt.line ? 0.12 + f.edge[lo] * 0.4 : 0.055 + 0.45 * Math.pow(L, 1.15) + f.edge[lo] * 0.09;
      if (r() < 0.02) {
        x += gauss(r) * 0.14;
        y += gauss(r) * 0.14;
        z += gauss(r) * 0.2;
        a *= 0.45;
      }
      if (r() < 0.006) a = Math.min(1, a * 3);
      put(s, k, x, y, z, BONE, a);
    }
    return s;
  }

  // Forgotten: a wide, slow cloud with a little structure left in it.
  function dust(n) {
    var r = mulberry32(11);
    var s = make(n);
    var tilt = 1.05;
    var ct = Math.cos(tilt);
    var st = Math.sin(tilt);
    for (var i = 0; i < n; i++) {
      var x, y, z, a;
      if (r() < 0.16) {
        // a thin halo of strays
        x = (r() * 2 - 1) * 2.4;
        y = (r() * 2 - 1) * 1.5;
        z = (r() * 2 - 1) * 1.2;
        a = 0.08 + r() * 0.2;
      } else {
        var u = Math.pow(r(), 0.75);
        var rad = u * 1.7;
        var th = (((r() * 3) | 0) * TAU) / 3 + rad * 2.6 + gauss(r) * (0.16 + 0.22 * u);
        var px = Math.cos(th) * rad * 1.2 + gauss(r) * 0.04;
        var pz = Math.sin(th) * rad * 1.2 + gauss(r) * 0.04;
        var py = gauss(r) * 0.07 * (1.6 - u) + Math.sin(th * 2 + rad * 4) * 0.05;
        x = px;
        y = py * ct + pz * st * 0.55;
        z = -py * st + pz * ct;
        a = 0.09 + r() * 0.3 + (u < 0.2 ? 0.2 : 0);
      }
      put(s, i, x, y, z, r() < 0.05 ? EMBER : BONE, a);
    }
    return s;
  }

  // Sixteen small spheres in four rows: the sixteen numbers of one particle.
  // at: { x0, dx, y0, dy, r } in world units
  function orbs(n, special, at) {
    var r = mulberry32(64);
    var s = make(n);
    for (var i = 0; i < n; i++) {
      var k = (r() * 16) | 0;
      var col = k % 4;
      var row = (k / 4) | 0;
      var th = r() * TAU;
      var v = r() * 2 - 1;
      var q = Math.sqrt(1 - v * v);
      var shell = r() < 0.7;
      var rad = shell ? at.r * (0.97 + gauss(r) * 0.02) : at.r * Math.pow(r(), 0.6);
      var hot = special.indexOf(k) !== -1;
      var stray = r() < 0.03;
      var x = at.x0 + col * at.dx + Math.cos(th) * q * rad;
      var y = at.y0 - row * at.dy + v * rad;
      if (stray) {
        x += gauss(r) * 0.3;
        y += gauss(r) * 0.2;
      }
      put(s, i, x, y, Math.sin(th) * q * rad, hot ? EMBER : BONE, stray ? 0.08 : 0.14 + r() * 0.3);
    }
    return s;
  }

  // A word written in particles.
  function word(text, n, opt) {
    opt = opt || {};
    var r = mulberry32(9);
    var c = document.createElement("canvas");
    c.width = 1600;
    c.height = 500;
    var x = c.getContext("2d", { willReadFrequently: true });
    x.fillStyle = "#fff";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.font = (opt.px || 340) + "px 'PTSans Regular', 'PT Sans', sans-serif";
    x.fillText(text, 800, 260);
    var d = x.getImageData(0, 0, 1600, 500).data;
    var on = [];
    for (var i = 0; i < 1600 * 500; i++) if (d[i * 4 + 3] > 128) on.push(i);
    var s = make(n);
    var half = (opt.width || 2.6) / 2;
    for (var k = 0; k < n; k++) {
      var p = on[(r() * on.length) | 0] || 0;
      var px = (p % 1600) + r();
      var py = ((p / 1600) | 0) + r();
      var stray = r() < 0.04;
      var jx = gauss(r) * (stray ? 0.14 : 0.003);
      var jy = gauss(r) * (stray ? 0.14 : 0.003);
      put(s, k, ((px - 800) / 800) * half + jx, (-(py - 260) / 800) * half + jy, gauss(r) * 0.03, BONE, stray ? 0.14 : 0.2 + r() * 0.34);
    }
    return s;
  }

  // A phone drawn in light, holding a small copy of the face.
  function pocket(faceShape, n) {
    var r = mulberry32(5);
    var s = make(n);
    var W = 0.56;
    var H = 1.05;
    var R = 0.14;
    var sx = W - R;
    var sy = H - R;
    var segs = [2 * sx, 2 * sy, 2 * sx, 2 * sy, (TAU * R) / 4, (TAU * R) / 4, (TAU * R) / 4, (TAU * R) / 4];
    var total = segs.reduce(function (t, v) { return t + v; }, 0);
    function rim() {
      var u = r() * total;
      var k = 0;
      while (u > segs[k] && k < 7) u -= segs[k++];
      var f = u / segs[k];
      if (k === 0) return [-sx + f * 2 * sx, H];
      if (k === 1) return [W, sy - f * 2 * sy];
      if (k === 2) return [sx - f * 2 * sx, -H];
      if (k === 3) return [-W, -sy + f * 2 * sy];
      var corner = [[sx, sy, 0], [-sx, sy, 0.25], [-sx, -sy, 0.5], [sx, -sy, 0.75]][k - 4];
      var th = (corner[2] + f * 0.25) * TAU;
      return [corner[0] + Math.cos(th) * R, corner[1] + Math.sin(th) * R];
    }
    var fp = faceShape.pos;
    var fc = faceShape.col;
    for (var i = 0; i < n; i++) {
      if (r() < 0.2) {
        var p = rim();
        put(s, i, p[0] + gauss(r) * 0.006, p[1] + gauss(r) * 0.006, gauss(r) * 0.01, BONE, 0.12 + r() * 0.24);
      } else {
        var j = ((r() * (fp.length / 3)) | 0) * 1;
        var x = fp[j * 3] * 0.56;
        var y = fp[j * 3 + 1] * 0.56 + 0.06;
        if (Math.abs(x) > W - 0.03 || Math.abs(y) > H - 0.1) {
          x *= 0.8;
          y *= 0.8;
        }
        put(s, i, x, y, fp[j * 3 + 2] * 0.5, BONE, (fc[j * 4 + 3] / 255) * 0.85);
      }
    }
    return s;
  }

  // Offsets around a leader: a soft gaussian grain.
  function cloud(n) {
    var r = mulberry32(31);
    var s = make(n);
    for (var i = 0; i < n; i++) {
      put(s, i, gauss(r) * 0.5, gauss(r) * 0.5, gauss(r) * 0.3, [255, 255, 255], 0.25 + r() * 0.75);
    }
    return s;
  }

  Swarm.random = mulberry32;
  root.Swarm = Swarm;
  root.Shapes = {
    photo: photo,
    face: face,
    dust: dust,
    orbs: orbs,
    word: word,
    pocket: pocket,
    cloud: cloud,
    BONE: BONE,
    EMBER: EMBER,
    ICE: ICE,
    PALE: PALE
  };
})(window);
