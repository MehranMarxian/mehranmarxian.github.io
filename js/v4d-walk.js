/* The live walk of v4d-making-of.html. Plain WebGL2, no library.

   One body walks without end. Every particle has a place on its skin and an age;
   the "lens" decides how far back in time the ages reach and how they are drawn:
   one moment, a row of ghosts, a band of light, solid threads, dust on paper.
   Scrolling moves between the shots below.

   Body and walking cycle: Images/V4D/making-of/walker.bin (scripts/make_walker.mjs).
   Without WebGL2, or on a software renderer, the page keeps its still pictures. */
(function () {
  "use strict";

  var root = document.querySelector("[data-walk]");
  if (!root) return;
  var canvas = root.querySelector("canvas");
  var chapters = [].slice.call(root.querySelectorAll("[data-shot]"));
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  var small = window.matchMedia("(max-width: 767.98px), (pointer: coarse)").matches;

  var gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, powerPreference: "high-performance" });
  if (!gl || !gl.getExtension("EXT_color_buffer_float")) return;
  var info = gl.getExtension("WEBGL_debug_renderer_info");
  var renderer = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
  if (/swiftshader|llvmpipe|software|basic render/i.test(renderer)) return;

  // ---- Shots -------------------------------------------------------------
  // at: the point looked at (x 0 is the walker now, minus is where it has been);
  // yaw, pitch, dist: the camera; ox, oy: where that point sits on screen (-1..1).
  // span: seconds kept; ghost: 1 = a moment every half second; still: 1 = standing;
  // solid: 1 = threads instead of light; dust: how far the past drifts; paper: 1 = ink on white.
  // tall: changes for a portrait screen.
  var EMBER = [[1.0, 0.8, 0.52], [1.0, 0.17, 0.035], [0.6, 0.015, 0.012]];
  var KILN = [[1.0, 0.86, 0.66], [1.0, 0.2, 0.06], [0.4, 0.015, 0.025]];
  var DUSK = [[1.0, 0.36, 0.2], [0.2, 0.2, 1.0], [0.05, 0.08, 0.6]];
  var INK = [[0.75, 0.95, 1.1], [1.0, 1.02, 0.98], [0.95, 0.9, 0.78]];
  var BONE = [[1.0, 0.95, 0.88], [0.95, 0.86, 0.75], [0.8, 0.62, 0.48]];
  var BASE = { at: [0, 0.9, 0], yaw: 0, pitch: 0.02, dist: 6, ox: 0, oy: 0, span: 8, ghost: 0, still: 0, solid: 0, dust: 0, paper: 0, gain: 1, size: 1, pal: EMBER };
  var SHOTS = {
    title: { at: [-2.5, 0.9, 0], dist: 6.9, oy: 0.4, ghost: 1, gain: 1.15, tall: { at: [-0.9, 0.95, 0], yaw: 0.98, dist: 6.4, oy: 0.24 } },
    one: { at: [0, 0.94, 0], yaw: 0.55, dist: 4.4, ox: 0.4, span: 0, gain: 0.5, pal: BONE, tall: { ox: 0, oy: 0.2, dist: 5.2 } },
    ghosts: { at: [-0.7, 0.98, 0], yaw: 1.05, pitch: 0.05, dist: 4.3, ox: 0.32, oy: 0.06, span: 8, ghost: 1, gain: 1.1, tall: { at: [-0.9, 0.95, 0], yaw: 1.12, dist: 6, ox: 0, oy: 0.2 } },
    light: { at: [-2.75, 0.86, 0], yaw: 0, dist: 5.2, oy: 0.2, span: 8, gain: 0.8, size: 2.1, tall: { at: [-1.2, 0.9, 0], yaw: 0.62, dist: 6.4, oy: 0.2 } },
    solid: { at: [-3.1, 0.8, 0], yaw: 0.72, pitch: 0.24, dist: 9.8, ox: 0.11, oy: 0.2, span: 7, solid: 1, pal: KILN, tall: { at: [-1.7, 0.8, 0], yaw: 1.0, pitch: 0.26, dist: 12.5, ox: 0, oy: 0.2 } },
    dive: { at: [-1.75, 1.2, 0.1], yaw: 0.42, pitch: 0.16, dist: 1.75, span: 7, solid: 1, pal: DUSK, tall: { dist: 2.3 } },
    dust: { at: [-0.1, 1.0, 0], yaw: 0.3, pitch: 0.02, dist: 3.7, ox: -0.22, oy: 0, span: 3, dust: 1, paper: 1, gain: 1, size: 1, pal: INK, tall: { ox: 0.2, oy: 0.2, dist: 5, at: [-0.15, 0.95, 0] } },
    still: { at: [0, 1.28, 0], yaw: 0.72, pitch: 0.0, dist: 2.5, ox: -0.42, span: 20, still: 1, gain: 0.55, size: 0.8, pal: BONE, tall: { ox: 0, oy: 0.27, dist: 5.7, at: [0, 0.92, 0] } }
  };

  // ---- Shaders -----------------------------------------------------------
  var BODY = [
    "#version 300 es",
    "precision highp float; precision highp sampler2D;",
    "uniform sampler2D uPose; uniform mat4 uVP; uniform vec3 uEye; uniform vec2 uPx;",
    "uniform float uNow, uSpan, uStill, uSpeed, uStride; uniform vec3 uA, uM, uB;",
    "const float BONES = 13.0;",
    "vec4 row(float b, float r, float s){ return texture(uPose, vec2(s, (b*3.0 + r + 0.5)/(BONES*3.0))); }",
    "vec3 bone(float b, vec4 p, float s){ return vec3(dot(row(b,0.0,s),p), dot(row(b,1.0,s),p), dot(row(b,2.0,s),p)); }",
    "vec3 skin(vec4 p, vec3 b, float s){ return b.z > 0.995 ? bone(b.x,p,s) : mix(bone(b.y,p,s), bone(b.x,p,s), b.z); }",
    "float phase(float t){ return t*uSpeed/uStride + 0.5/64.0; }",
    // Standing: weight shifting over the feet, and breath.
    "vec3 stand(vec3 p, vec3 n, float t){",
    "  float h = p.y*p.y*0.55;",
    "  p.x += h*(0.011*sin(t*0.83) + 0.004*sin(t*2.1+1.3)); p.z += h*(0.013*sin(t*0.61+0.7) + 0.004*sin(t*1.7));",
    "  return p + n*0.006*sin(t*1.5)*smoothstep(1.0,1.3,p.y)*smoothstep(1.55,1.4,p.y);",
    "}",
    "vec3 place(vec3 p, vec3 n, vec3 b, float t, float now){",
    "  vec3 q = vec3(0.0);",
    "  if (uStill < 1.0) q += (skin(vec4(p,1.0), b, phase(t)) + vec3(uSpeed*(t-now),0.0,0.0))*(1.0-uStill);",
    "  if (uStill > 0.0) q += stand(p, n, t)*uStill;",
    "  return q;",
    "}",
    "vec3 turn(vec3 n, vec3 b, float t){ return normalize(mix(skin(vec4(n,0.0), b, phase(t)), n, uStill)); }",
    "vec3 ramp(float g){ return g < 0.5 ? mix(uA,uM,g*2.0) : mix(uM,uB,g*2.0-1.0); }",
    ""
  ].join("\n");

  var LIGHT_VS = BODY + [
    "layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aB;",
    "uniform float uSlices, uGhost, uDust, uGain, uSize, uPaper; out vec3 vC;",
    "float hash(float n){ return fract(sin(n)*43758.5453); }",
    "vec3 flow(vec3 p){ return vec3(sin(p.y*3.1+p.z*2.3)+sin(p.z*7.3-p.y*5.1)*0.5, sin(p.z*2.9+p.x*3.7)+sin(p.x*6.1+p.z*4.7)*0.5, sin(p.x*3.3+p.y*2.7)+sin(p.y*6.7-p.x*5.3)*0.5); }",
    "void main(){",
    "  float id = float(gl_VertexID), sl = float(gl_InstanceID);",
    "  float r1 = hash(id*0.731 + sl*17.13), r2 = hash(id*1.37 + sl*3.71), r3 = hash(id*0.317 + sl*9.17);",
    "  float u = (sl + r1)/uSlices;",
    "  float keep = step(u, 0.07);", // a few slices always stay with the present
    "  float age = keep > 0.5 ? 0.0 : uSpan*pow((u - 0.07)/0.93, 1.0 + uDust);",
    "  float t = uNow - age;",
    "  float g = min(floor(t/0.5 + 0.5)*0.5, uNow);",
    "  t = mix(t, g, uGhost); age = uNow - t;",
    "  vec3 n = turn(aN, aB, t), p = place(aP, aN, aB, t, uNow);",
    "  float k = uSpan > 0.001 ? clamp(age/uSpan, 0.0, 1.0) : 0.0;",
    "  if (uDust > 0.0) {",
    "    float d = pow(age, 1.35)*uDust; vec3 j = vec3(r1,r2,r3)*2.0-1.0;",
    "    p += (flow(p*1.6 + uNow*0.12)*0.085 + j*(0.05 + 0.13*r2*r3) + n*0.05)*d + vec3(-0.26*r3*d, 0.03*d, 0.0);",
    "  }",
    "  vec3 e = uEye - p; float z = length(e); float f = dot(n, e/z);",
    "  gl_Position = uVP*vec4(p, 1.0);",
    "  float s = 0.0085*uSize*(0.65 + 0.7*r2)*uPx.y/gl_Position.w; float ps = max(s, 1.25);",
    "  gl_PointSize = min(ps, 24.0);",
    "  float lit = 0.22 + 0.55*max(dot(n, normalize(vec3(0.55,0.7,0.5))), 0.0) + 0.5*pow(1.0 - abs(f), 3.0);",
    "  float face = mix(smoothstep(-0.05, 0.35, f), 1.0, 0.12);",
    "  float fade = uSpan > 0.001 ? 1.0 - smoothstep(0.55, 1.0, k)*mix(0.95, 0.8, uStill) : 1.0;",
    "  float share = min(1.0, (s*s)/(ps*ps));",
    "  float e0 = keep > 0.5 ? mix(1.5, 1.0, uGhost) : mix(1.0, 0.3, uPaper);",
    "  vC = ramp(pow(k, 0.55))*mix(lit, 0.62, uPaper)*face*fade*share*e0*uGain*(44.0/uSlices);",
    "}"
  ].join("\n");
  var LIGHT_FS = "#version 300 es\nprecision highp float; in vec3 vC; out vec4 o; void main(){ vec2 q = gl_PointCoord*2.0-1.0; float d = dot(q,q); if (d > 1.0) discard; o = vec4(vC*(1.0-d*0.75), 1.0); }";

  // Threads: each point of the body drawn as one ribbon, from now back through the span.
  var SOLID_VS = BODY + [
    "layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aB;",
    "uniform float uSteps, uWidth; centroid out vec3 vC; centroid out vec3 vN; centroid out vec3 vP; centroid out float vE;",
    "void main(){",
    "  float j = floor(float(gl_VertexID)*0.5), e = float(gl_VertexID & 1)*2.0-1.0, k = j/(uSteps-1.0);",
    "  float r = fract(sin(float(gl_InstanceID)*12.9898)*43758.5453);",
    "  float t = uNow - k*uSpan*(1.0 - 0.05*r);",
    "  vec3 n = turn(aN, aB, t), p = place(aP, aN, aB, t, uNow), q = place(aP, aN, aB, t - 0.03, uNow);",
    "  vec3 side = cross(p - q + vec3(1e-5,0.0,0.0), n); side /= max(length(side), 1e-5);",
    "  p += side*e*uWidth;",
    "  vC = ramp(pow(k, 0.62))*(0.72 + 0.4*r); vec3 along = p - side*e*uWidth - q; vec3 c = cross(side, along); float cl = length(c); c = cl > 1e-6 ? c/cl : n; if (dot(c, n) < 0.0) c = -c; vN = normalize(c*0.65 + n*0.45); vP = p; vE = e;",
    "  gl_Position = uVP*vec4(p, 1.0);",
    "}"
  ].join("\n");
  var SOLID_FS = [
    "#version 300 es",
    "precision highp float; uniform vec3 uEye; centroid in vec3 vC; centroid in vec3 vN; centroid in vec3 vP; centroid in float vE; out vec4 o;",
    "void main(){",
    "  vec3 v = normalize(uEye - vP), n = vN/max(length(vN), 1e-4); if (dot(n, v) < 0.0) n = -n;",
    "  float key = max(dot(n, normalize(vec3(0.35,0.8,0.45))), 0.0), fill = max(dot(n, normalize(vec3(0.9,-0.1,0.4))), 0.0);",
    "  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);",
    "  float groove = 1.0 - 0.55*pow(min(abs(vE), 1.0), 4.0);",
    "  float under = 0.35 + 0.65*smoothstep(-0.1, 1.35, vP.y);",
    "  vec3 c = vC*(0.04 + 0.95*key*key + 0.42*fill*fill + 0.2*rim)*groove*under;",
    "  o = vec4(clamp(c, 0.0, 2.0), 1.0);",
    "}"
  ].join("\n");

  var QUAD = "#version 300 es\nout vec2 v; void main(){ vec2 p = vec2(float((gl_VertexID<<1)&2), float(gl_VertexID&2)); v = p; gl_Position = vec4(p*2.0-1.0, 0.0, 1.0); }";
  var DOWN = "#version 300 es\nprecision highp float; uniform sampler2D a, b; uniform float uMix, uFirst; uniform vec2 uT; in vec2 v; out vec4 o;\n" +
    "vec3 s(vec2 p){ vec3 c = texture(a, p).rgb; if (uFirst > 0.5) c = mix(c, texture(b, p).rgb, uMix); return min(c, vec3(12.0)); }\n" +
    "void main(){ o = vec4((s(v+uT*vec2(-1,-1)) + s(v+uT*vec2(1,-1)) + s(v+uT*vec2(-1,1)) + s(v+uT))*0.25, 1.0); }";
  var BLUR = "#version 300 es\nprecision highp float; uniform sampler2D a; uniform vec2 uT; in vec2 v; out vec4 o; void main(){ vec3 c = texture(a,v).rgb*0.227; c += (texture(a,v+uT*1.385).rgb+texture(a,v-uT*1.385).rgb)*0.316; c += (texture(a,v+uT*3.231).rgb+texture(a,v-uT*3.231).rgb)*0.0703; o = vec4(c,1.0); }";
  var OUT = [
    "#version 300 es",
    "precision highp float; uniform sampler2D uLight, uSolidTex, uG1, uG2; uniform float uSolid, uPaper, uTime; uniform vec2 uRes; in vec2 v; out vec4 o;",
    "vec3 film(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }",
    "void main(){",
    "  vec3 c = mix(texture(uLight,v).rgb, texture(uSolidTex,v).rgb, uSolid);",
    "  vec3 g = texture(uG1,v).rgb*0.10 + texture(uG2,v).rgb*0.12;",
    "  vec3 lit = pow(film(c + g*(1.0 - 0.6*uSolid)), vec3(1.0/2.2));",
    "  vec3 ink = vec3(0.945,0.937,0.915)*exp(-c*1.5 - g*0.25);",
    "  vec3 r = mix(lit, ink, uPaper);",
    "  float n = fract(sin(dot(gl_FragCoord.xy + mod(uTime,7.0)*61.0, vec2(12.9898,78.233)))*43758.5453) - 0.5;",
    "  o = vec4(r + n*mix(0.022, 0.03, uPaper), 1.0);",
    "}"
  ].join("\n");

  function program(vs, fs) {
    var p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (s) {
      var o = gl.createShader(s[0]); gl.shaderSource(o, s[1]); gl.compileShader(o); gl.attachShader(p, o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));
    });
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < n; i++) { var a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
    return { p: p, u: u };
  }

  // ---- Targets -----------------------------------------------------------
  var W = 0, H = 0, light, solid, half1, half2, quarter1, quarter2;
  function texture(w, h) {
    var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
    [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, k[0], k[1]); });
    var f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t: t, f: f, w: w, h: h };
  }
  function multisampled(w, h) {
    var o = texture(w, h), most = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES), n = Math.min(4, most && most.length ? most[0] : 0);
    o.ms = gl.createFramebuffer(); o.c = gl.createRenderbuffer(); o.d = gl.createRenderbuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, o.ms);
    gl.bindRenderbuffer(gl.RENDERBUFFER, o.c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.RGBA16F, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, o.c);
    gl.bindRenderbuffer(gl.RENDERBUFFER, o.d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, o.d);
    return o;
  }
  function drop(o) {
    if (!o) return;
    gl.deleteTexture(o.t); gl.deleteFramebuffer(o.f);
    if (o.ms) { gl.deleteFramebuffer(o.ms); gl.deleteRenderbuffer(o.c); gl.deleteRenderbuffer(o.d); }
  }
  var scale = 1;
  function resize() {
    var r = canvas.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, small ? 2 : 1.5);
    var most = small ? 1.6e6 : 3.2e6, w = r.width * d, h = r.height * d, k = Math.min(1, Math.sqrt(most / (w * h))) * scale;
    w = Math.max(2, Math.round(w * k)); h = Math.max(2, Math.round(h * k));
    if (w === W && h === H) return;
    W = canvas.width = w; H = canvas.height = h;
    [light, solid, half1, half2, quarter1, quarter2].forEach(drop);
    light = texture(w, h); solid = multisampled(w, h);
    var a = [w >> 2 || 1, h >> 2 || 1], b = [w >> 4 || 1, h >> 4 || 1];
    half1 = texture(a[0], a[1]); half2 = texture(a[0], a[1]); quarter1 = texture(b[0], b[1]); quarter2 = texture(b[0], b[1]);
  }

  // ---- Camera ------------------------------------------------------------
  function camera(s, aspect) {
    var cp = Math.cos(s.pitch), z = [Math.sin(s.yaw) * cp, Math.sin(s.pitch), Math.cos(s.yaw) * cp];
    var eye = [s.at[0] + z[0] * s.dist, s.at[1] + z[1] * s.dist, s.at[2] + z[2] * s.dist];
    var x = [z[2], 0, -z[0]], l = Math.hypot(x[0], x[2]); x = [x[0] / l, 0, x[2] / l];
    var y = [z[1] * x[2], z[2] * x[0] - z[0] * x[2], -z[1] * x[0]];
    var f = 1 / Math.tan(0.24), n = 0.05, r = 60, dot = function (a) { return -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]); };
    var A = (r + n) / (n - r), B = (2 * r * n) / (n - r), fx = f / aspect, m = new Float32Array(16), t = [dot(x), dot(y), dot(z)];
    for (var i = 0; i < 4; i++) {
      var X = i < 3 ? x[i] : t[0], Y = i < 3 ? y[i] : t[1], Z = i < 3 ? z[i] : t[2], w = -Z;
      m[i * 4] = fx * X + s.ox * w; m[i * 4 + 1] = f * Y + s.oy * w; m[i * 4 + 2] = A * Z + (i === 3 ? B : 0); m[i * 4 + 3] = w;
    }
    return { m: m, eye: eye, f: f };
  }

  // ---- From scroll to shot -------------------------------------------------
  function shot(name) {
    var s = SHOTS[name], o = {}, k, tall = window.innerHeight > window.innerWidth * 1.1 && s.tall;
    for (k in BASE) o[k] = tall && tall[k] !== undefined ? tall[k] : s[k] !== undefined ? s[k] : BASE[k];
    return o;
  }
  var mix = function (a, b, t) { return a + (b - a) * t; };
  var ease = function (t) { return t * t * t * (t * (t * 6 - 15) + 10); };
  function blend(a, b, t) {
    if (t <= 0) return a; if (t >= 1) return b;
    var o = {}, k; for (k in a) o[k] = typeof a[k] === "number" ? mix(a[k], b[k], t) : 0;
    o.dist = Math.exp(mix(Math.log(a.dist), Math.log(b.dist), t));
    o.at = a.at.map(function (v, i) { return mix(v, b.at[i], t); });
    o.pal = a.pal.map(function (c, i) { return c.map(function (v, j) { return mix(v, b.pal[i][j], t); }); });
    // Black to paper happens quickly, in the middle, so neither looks washed out for long.
    o.paper = mix(a.paper, b.paper, ease(Math.min(1, Math.max(0, (t - 0.35) / 0.3))));
    if (a.solid !== b.solid) o.solid = mix(a.solid, b.solid, ease(Math.min(1, Math.max(0, (t - 0.2) / 0.5))));
    return o;
  }
  function copy(s) { var o = {}, k; for (k in s) o[k] = s[k]; return o; }
  function where() {
    var y = window.innerHeight / 2, best = 0;
    for (var i = 0; i < chapters.length; i++) {
      var r = chapters[i].getBoundingClientRect();
      if (r.top <= y) best = i + Math.min(1, (y - r.top) / r.height);
    }
    return best; // chapter index plus how far through it the middle of the screen is
  }
  // Each chapter holds around its middle and moves on between.
  function position(p) {
    if (reduced.matches) return Math.floor(p);
    var q = Math.max(0, p - 0.5), i = Math.floor(q);
    return i + ease(Math.max(0, Math.min(1, (q - i - 0.2) / 0.6)));
  }

  // ---- Start ---------------------------------------------------------------
  fetch(root.getAttribute("data-walk")).then(function (r) {
    if (!r.ok) throw new Error("walker " + r.status);
    return r.arrayBuffer();
  }).then(begin).catch(function (e) { if (window.console) console.warn("The live walk did not start; the stills stay.", e); });

  function begin(buf) {
    var head = new DataView(buf), count = head.getUint32(0, true), bones = head.getUint32(4, true), samples = head.getUint32(8, true), stride = head.getFloat32(12, true);
    var P = { light: program(LIGHT_VS, LIGHT_FS), solid: program(SOLID_VS, SOLID_FS), down: program(QUAD, DOWN), blur: program(QUAD, BLUR), out: program(QUAD, OUT) };

    var vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    // Positions and weights as floats keep the shader simple: 9 floats a point.
    var src = new DataView(buf, 16, count * 12), data = new Float32Array(count * 9), i, k, o;
    for (i = 0; i < count; i++) {
      o = i * 12;
      for (k = 0; k < 3; k++) { data[i * 9 + k] = src.getInt16(o + k * 2, true) / 16000; data[i * 9 + 3 + k] = src.getInt8(o + 6 + k) / 127; }
      data[i * 9 + 6] = src.getUint8(o + 9); data[i * 9 + 7] = src.getUint8(o + 10); data[i * 9 + 8] = src.getUint8(o + 11) / 255;
    }
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    function vao(per) {
      var a = gl.createVertexArray(); gl.bindVertexArray(a);
      for (var j = 0; j < 3; j++) { gl.enableVertexAttribArray(j); gl.vertexAttribPointer(j, 3, gl.FLOAT, false, 36, j * 12); gl.vertexAttribDivisor(j, per); }
      return a;
    }
    var perPoint = vao(0), perThread = vao(1), none = gl.createVertexArray();

    // One row of texels per matrix row, one column per moment of the cycle.
    var m = new Float32Array(buf.slice(16 + count * 12)), px = new Float32Array(m.length);
    for (var s = 0; s < samples; s++) for (var b = 0; b < bones; b++) for (var r = 0; r < 3; r++) for (k = 0; k < 4; k++) px[((b * 3 + r) * samples + s) * 4 + k] = m[(s * bones + b) * 12 + r * 4 + k];
    var pose = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, pose);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, samples, bones * 3, 0, gl.RGBA, gl.FLOAT, px);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    var points = small ? 13000 : count, slices = small ? 34 : 44, threads = small ? 5200 : 9000, steps = small ? 150 : 230;
    var now = 40, last = 0, at = where(), seen = true, started = 0, dragX = 0, dragY = 0, slow = 0, ruler = root.querySelector("[data-ruler]");
    var speed = 1.1;
    document.documentElement.classList.add("is-walking");
    resize(); window.addEventListener("resize", resize);

    function tex(unit, t, loc) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, unit); }
    function common(p, s, cam) {
      gl.useProgram(p.p); tex(0, pose, p.u.uPose);
      gl.uniformMatrix4fv(p.u.uVP, false, cam.m); gl.uniform3fv(p.u.uEye, cam.eye); if (p.u.uPx) gl.uniform2f(p.u.uPx, W, H * 0.5 * cam.f);
      gl.uniform1f(p.u.uNow, now); gl.uniform1f(p.u.uSpan, s.span); gl.uniform1f(p.u.uStill, s.still); gl.uniform1f(p.u.uSpeed, speed); gl.uniform1f(p.u.uStride, stride);
      gl.uniform3fv(p.u.uA, s.pal[0]); gl.uniform3fv(p.u.uM, s.pal[1]); gl.uniform3fv(p.u.uB, s.pal[2]);
    }
    function pass(p, to, set) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.f : null); gl.viewport(0, 0, to ? to.w : W, to ? to.h : H);
      gl.useProgram(p.p); set(p.u); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function draw(s) {
      var cam = camera(s, W / H);
      gl.clearColor(0, 0, 0, 1);
      gl.bindFramebuffer(gl.FRAMEBUFFER, light.f); gl.viewport(0, 0, W, H); gl.clear(gl.COLOR_BUFFER_BIT);
      if (s.solid < 0.995) {
        common(P.light, s, cam);
        var u = P.light.u;
        gl.uniform1f(u.uSlices, slices); gl.uniform1f(u.uGhost, s.ghost); gl.uniform1f(u.uDust, s.dust); gl.uniform1f(u.uSize, s.size * (small ? 1.25 : 1)); gl.uniform1f(u.uPaper, s.paper);
        gl.uniform1f(u.uGain, s.gain * exposure(s) * (24000 / points) * (small ? 0.64 : 1));
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.bindVertexArray(perPoint);
        gl.drawArraysInstanced(gl.POINTS, 0, points, slices); gl.disable(gl.BLEND);
      }
      if (s.solid > 0.005) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, solid.ms); gl.viewport(0, 0, W, H); gl.enable(gl.DEPTH_TEST); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        common(P.solid, s, cam); gl.uniform1f(P.solid.u.uSteps, steps); gl.uniform1f(P.solid.u.uWidth, small ? 0.0125 : 0.0092);
        gl.bindVertexArray(perThread); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, steps * 2, threads); gl.disable(gl.DEPTH_TEST);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, solid.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, solid.f);
        gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      }
      gl.bindVertexArray(none);
      pass(P.down, half1, function (u) { tex(0, light.t, u.a); tex(1, solid.t, u.b); gl.uniform1f(u.uMix, s.solid); gl.uniform1f(u.uFirst, 1); gl.uniform2f(u.uT, 1 / W, 1 / H); });
      soften(half1, half2);
      pass(P.down, quarter1, function (u) { tex(0, half1.t, u.a); tex(1, half1.t, u.b); gl.uniform1f(u.uFirst, 0); gl.uniform2f(u.uT, 1 / half1.w, 1 / half1.h); });
      soften(quarter1, quarter2); soften(quarter1, quarter2);
      pass(P.out, null, function (u) { tex(0, light.t, u.uLight); tex(1, solid.t, u.uSolidTex); tex(2, half1.t, u.uG1); tex(3, quarter1.t, u.uG2); gl.uniform1f(u.uSolid, s.solid); gl.uniform1f(u.uPaper, s.paper); gl.uniform1f(u.uTime, reduced.matches ? 0 : now * 24 | 0); });
    }
    function soften(a, b) {
      pass(P.blur, b, function (u) { tex(0, a.t, u.a); gl.uniform2f(u.uT, 1 / a.w, 0); });
      pass(P.blur, a, function (u) { tex(0, b.t, u.a); gl.uniform2f(u.uT, 0, 1 / a.h); });
    }
    // The meter: the more moments pile onto the same pixels, the less light each one gets.
    function exposure(s) {
      var spread = Math.max(s.span * (1 - s.still), 0.25), size = 4.5 / s.dist;
      var e = mix(0.055, 0.24, Math.min(1, spread / 8));
      e = mix(e, 0.17, s.ghost * Math.min(1, s.span / 2)); e = mix(e, 0.05, s.still);
      return mix(e, 0.2, s.dust) / Math.pow(size, 0.35);
    }

    function current() {
      var p = position(at), n = chapters.length - 1, i = Math.max(0, Math.min(n, Math.floor(p))), t = p - i, s;
      if (reduced.matches || t <= 0 || i >= n) s = shot(chapters[i].getAttribute("data-shot"));
      else s = blend(shot(chapters[i].getAttribute("data-shot")), shot(chapters[i + 1].getAttribute("data-shot")), t);
      return s;
    }

    function frame(ms) {
      requestAnimationFrame(frame);
      if (!seen || document.hidden) { last = 0; return; }
      var dt = last ? Math.min(0.05, (ms - last) / 1000) : 0.016, real = last ? ms - last : 16; last = ms;
      if (!started) started = ms;
      if (!reduced.matches) now += dt;
      var goal = where(); at += (goal - at) * (reduced.matches ? 1 : 1 - Math.exp(-dt * 7)); if (Math.abs(goal - at) > 2.5) at = goal;
      var s = current();
      // Arrival: the walker comes in alone and leaves the others behind.
      var intro = reduced.matches ? 1 : Math.min(1, (ms - started) / 4200);
      if (intro < 1) { s = copy(s); s.span *= intro * intro * (3 - 2 * intro); }
      if (dragX || dragY) { s = copy(s); s.yaw += dragX; s.pitch = Math.max(-0.05, Math.min(1.2, s.pitch + dragY)); }
      if (!holding) { dragX *= Math.exp(-dt * 1.2); dragY *= Math.exp(-dt * 1.2); if (Math.abs(dragX) + Math.abs(dragY) < 1e-4) dragX = dragY = 0; }
      draw(s); overlay(s);
      // Too slow for this machine: first fewer pixels, then fewer moments.
      slow = slow * 0.95 + (real > 30 ? 0.05 : 0);
      if (slow > 0.75 && ms - started > 2500) { slow = 0; if (scale > 0.6) { scale *= 0.8; resize(); } else if (slices > 16) { slices = Math.round(slices * 0.75); threads = Math.round(threads * 0.75); } }
    }

    // The ruler under the picture is the lens itself: which seconds are being kept.
    var wasPaper = null, ticks = ruler ? ruler.getContext("2d") : null;
    function overlay(s) {
      var paper = s.paper > 0.5;
      if (paper !== wasPaper) { root.classList.toggle("is-paper", paper); wasPaper = paper; }
      for (var i = 0; i < chapters.length; i++) {
        var d = Math.abs(at - (i + 0.5)), t = chapters[i].firstElementChild, v = reduced.matches ? (Math.floor(at) === i ? 1 : 0) : Math.max(0, Math.min(1, (0.44 - d) / 0.14));
        if (t._v !== v) { t._v = v; t.style.opacity = v; t.style.visibility = v ? "visible" : "hidden"; }
      }
      if (!ticks) return;
      var r = ruler.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
      if (ruler.width !== w || ruler.height !== h) { ruler.width = w; ruler.height = h; }
      ticks.clearRect(0, 0, w, h); ticks.fillStyle = paper ? "#17161a" : "#f1f0ec";
      var sec = 24, x, a, kept, b0 = Math.floor((now - sec) * 6) / 6;
      for (var t0 = b0; t0 <= now; t0 += 1 / 6) {
        a = now - t0; if (a < 0) continue; x = w - (a / sec) * w;
        kept = a <= s.span; var beat = Math.abs(t0 * 2 - Math.round(t0 * 2)) < 0.01;
        var on = kept ? mix(1, beat ? 1 : 0.12, s.ghost) : 0.12;
        ticks.globalAlpha = on; var hh = h * (kept ? mix(0.75, beat ? 0.85 : 0.3, s.ghost) : 0.3); ticks.fillRect(x, h - hh, dpr, hh);
      }
      ticks.globalAlpha = 1; ticks.fillRect(w - 2 * dpr, 0, 2 * dpr, h);
    }

    // Drag sideways to look around; vertical swipes still scroll the page.
    var holding = false, hx = 0, hy = 0;
    root.addEventListener("pointerdown", function (e) { if (e.button || e.target.closest("a,button,summary")) return; holding = true; hx = e.clientX; hy = e.clientY; });
    window.addEventListener("pointermove", function (e) { if (!holding) return; dragX -= (e.clientX - hx) * 0.005; if (e.pointerType === "mouse") dragY += (e.clientY - hy) * 0.003; hx = e.clientX; hy = e.clientY; });
    ["pointerup", "pointercancel", "blur"].forEach(function (n) { window.addEventListener(n, function () { holding = false; }); });

    new IntersectionObserver(function (es) { seen = es[es.length - 1].isIntersecting; }, { rootMargin: "10% 0px" }).observe(root);
    canvas.addEventListener("webglcontextlost", function () { document.documentElement.classList.remove("is-walking"); seen = false; });
    requestAnimationFrame(frame);
  }
})();
