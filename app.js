import * as THREE from './lib/three.module.min.js';
import { OrbitControls } from './lib/OrbitControls.js';
import { LineSegments2 } from './lib/LineSegments2.js';
import { LineSegmentsGeometry } from './lib/LineSegmentsGeometry.js';
import { LineMaterial } from './lib/LineMaterial.js';
import earcut from './lib/earcut.js';

THREE.ColorManagement.enabled = false;
const $ = s => document.querySelector(s);
const D2R = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;

/* ---------------- text ---------------- */
const T = {
  en: { title: 'Flags of the World', hint: coarse ? 'Drag to spin · Pinch to zoom · Tap a country' : 'Drag to spin · Scroll to zoom · Click a country',
    search: 'Search a country…', capital: 'Capital', capitals: 'Capitals', population: 'Population', read: 'Read on Wikipedia',
    zoomTo: 'Zoom to this country', random: 'Surprise me: a random country', reset: 'Show the whole globe', spin: 'Auto-rotate',
    zoomIn: 'Zoom in', zoomOut: 'Zoom out', loading: 'Hoisting flags…', painting: 'Painting the globe…', none: 'No country found', close: 'Close',
    wiki: 'Wikipedia', langGroup: 'Language of names and Wikipedia links', million: 'million', billion: 'billion',
    src: 'Intro from the English Wikipedia', also: 'In Dutch:', credits: 'Flags: flag-icons (MIT) · Borders: Natural Earth · Texts: Wikipedia (CC BY-SA)',
    failed: 'The globe could not load. Please refresh the page.', nogl: 'Your browser cannot show 3D graphics (WebGL is turned off or not supported).' },
  nl: { title: 'Vlaggen van de wereld', hint: coarse ? 'Sleep om te draaien · Knijp om te zoomen · Tik op een land' : 'Sleep om te draaien · Scroll om te zoomen · Klik op een land',
    search: 'Zoek een land…', capital: 'Hoofdstad', capitals: 'Hoofdsteden', population: 'Inwoners', read: 'Lees op Wikipedia',
    zoomTo: 'Zoom in op dit land', random: 'Verras me: een willekeurig land', reset: 'Toon de hele wereldbol', spin: 'Automatisch draaien',
    zoomIn: 'Inzoomen', zoomOut: 'Uitzoomen', loading: 'Vlaggen worden gehesen…', painting: 'De wereldbol wordt beschilderd…', none: 'Geen land gevonden', close: 'Sluiten',
    wiki: 'Wikipedia', langGroup: 'Taal van namen en Wikipedia-links', million: 'miljoen', billion: 'miljard',
    src: 'Intro van de Nederlandstalige Wikipedia', also: 'In het Engels:', credits: 'Vlaggen: flag-icons (MIT) · Grenzen: Natural Earth · Teksten: Wikipedia (CC BY-SA)',
    failed: 'De wereldbol kon niet laden. Ververs de pagina.', nogl: 'Je browser kan geen 3D-beelden tonen (WebGL staat uit of wordt niet ondersteund).' },
};
let lang = 'en';
try { const s = localStorage.getItem('flagglobe.lang'); if (s === 'en' || s === 'nl') lang = s; } catch {}
const L = () => (lang === 'nl' ? 1 : 0);

/* ---------------- loading ---------------- */
const loadBar = $('#loadBar'), loadPct = $('#loadPct'), loadText = $('#loadText');
const SIZES = { world: 727276, flags: 1678510 };
let got = { world: 0, flags: 0 };
function progress(frac) { const p = Math.round(frac * 100); loadBar.style.width = p + '%'; loadPct.textContent = p + '%'; }
async function load(name) {
  const res = await fetch(`data/${name}.json`);
  if (!res.ok) throw new Error(name + ' ' + res.status);
  if (!res.body || !res.body.getReader) { const j = await res.json(); got[name] = SIZES[name]; return j; }
  const reader = res.body.getReader(), chunks = []; let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); n += value.length; got[name] = Math.min(n, SIZES[name]);
    progress(0.85 * (got.world + got.flags) / (SIZES.world + SIZES.flags));
  }
  const buf = new Uint8Array(n); let o = 0;
  for (const c of chunks) { buf.set(c, o); o += c.length; }
  return JSON.parse(new TextDecoder().decode(buf));
}

/* ---------------- renderer & scene ---------------- */
const canvas = $('#globe');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }); }
catch (e) { fail(T[lang].nogl); throw e; }
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
const maxAniso = renderer.capabilities.getMaxAnisotropy();
const scene = new THREE.Scene();
const FOV = 35;
const camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 400);
const controls = new OrbitControls(camera, canvas);
Object.assign(controls, { enableDamping: true, dampingFactor: 0.07, enablePan: false, enableZoom: false, autoRotate: !reduceMotion,
  autoRotateSpeed: -0.55, minPolarAngle: 0.08, maxPolarAngle: Math.PI - 0.08 });
controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };

const shared = { uLight: { value: new THREE.Vector3(0, 0, 1) }, uCam: { value: new THREE.Vector3() }, uTime: { value: 0 }, uDimAll: { value: 0 } };

// ocean
const ocean = new THREE.Mesh(new THREE.SphereGeometry(1, 160, 120), new THREE.ShaderMaterial({
  uniforms: shared,
  vertexShader: `varying vec3 vN; varying vec3 vW; void main(){ vN = normalize(position); vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
  fragmentShader: `uniform vec3 uLight; uniform vec3 uCam; varying vec3 vN; varying vec3 vW;
    void main(){ vec3 N = normalize(vN); vec3 V = normalize(uCam - vW); float d = max(dot(N,uLight),0.);
      vec3 c = mix(vec3(.012,.05,.12), vec3(.05,.22,.40), d);
      float fr = pow(1.-max(dot(N,V),0.), 2.6); c += vec3(.25,.6,1.)*fr*.6;
      vec3 R = reflect(-uLight, N); c += vec3(1.,.93,.85)*pow(max(dot(R,V),0.), 50.)*.28;
      float lat = degrees(asin(clamp(N.y,-1.,1.))); float lon = degrees(atan(N.x, N.z));
      vec2 g = vec2(lon, lat)/15.; vec2 f = abs(fract(g-.5)-.5)/max(fwidth(g), vec2(1e-4));
      float line = 1.-min(min(f.x,f.y),1.); c += vec3(.35,.65,1.)*line*.07;
      gl_FragColor = vec4(c,1.); }`,
}));
scene.add(ocean);

// atmosphere glow
const atmo = new THREE.Mesh(new THREE.SphereGeometry(1.16, 96, 64), new THREE.ShaderMaterial({
  side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `varying vec3 vN; varying vec3 vP; void main(){ vN = normalize(normalMatrix*normal); vec4 p = modelViewMatrix*vec4(position,1.); vP = p.xyz; gl_Position = projectionMatrix*p; }`,
  fragmentShader: `varying vec3 vN; varying vec3 vP; void main(){ float d = dot(normalize(vN), normalize(-vP)); float i = pow(smoothstep(0., .55, -d), 2.2);
      gl_FragColor = vec4(vec3(.3,.62,1.)*i*1.1, i); }`,
}));
scene.add(atmo);

// stars
{
  const N = 2600, pos = new Float32Array(N * 3), size = new Float32Array(N), col = new Float32Array(N * 3), ph = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const u = Math.random() * 2 - 1, t = Math.random() * Math.PI * 2, r = 90 + Math.random() * 60, s = Math.sqrt(1 - u * u);
    pos.set([r * s * Math.cos(t), r * u, r * s * Math.sin(t)], i * 3);
    size[i] = Math.pow(Math.random(), 3) * 3.2 + 0.7;
    const w = Math.random(); col.set(w < .15 ? [1, .85, .7] : w < .35 ? [.75, .85, 1] : [1, 1, 1], i * 3);
    ph[i] = Math.random() * 6.28;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('size', new THREE.BufferAttribute(size, 1));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('phase', new THREE.BufferAttribute(ph, 1));
  scene.add(new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uPR: { value: renderer.getPixelRatio() } }, transparent: true, depthWrite: false,
    vertexShader: `attribute float size; attribute vec3 color; attribute float phase; uniform float uTime; uniform float uPR; varying vec3 vC; varying float vA;
      void main(){ vC = color; vA = .55 + .45*sin(uTime*(.6+fract(phase)*1.4) + phase); gl_PointSize = size*uPR; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec3 vC; varying float vA; void main(){ float d = length(gl_PointCoord-.5); float a = smoothstep(.5,0.,d); gl_FragColor = vec4(vC, a*vA); }`,
  })));
}

/* ---------------- geometry helpers ---------------- */
const R_LAND = 1.0009, R_BORDER = 1.0017, MAXE = 2.5;
function xyz(lon, lat, r, out, o) { const l = lon * D2R, p = lat * D2R, c = Math.cos(p); out[o] = r * c * Math.sin(l); out[o + 1] = r * Math.sin(p); out[o + 2] = r * c * Math.cos(l); }
function vec(lon, lat) { const a = [0, 0, 0]; xyz(lon, lat, 1, a, 0); return new THREE.Vector3(...a); }
function decodeRing(a) { const out = new Float64Array(a.length); let x = 0, y = 0; for (let i = 0; i < a.length; i += 2) { x += a[i]; y += a[i + 1]; out[i] = x / 100; out[i + 1] = y / 100; } return out; }
const isCut = (lon, lat) => lat < -89.98 || Math.abs((((lon + 180) % 360) + 360) % 360) < 1e-6 || Math.abs((((lon + 180) % 360) + 360) % 360 - 360) < 1e-6;
const edgeLen = (ax, ay, bx, by) => Math.hypot((bx - ax) * Math.cos((ay + by) * 0.5 * D2R), by - ay);

function triangulate(rings) {
  const V = [], holes = [];
  rings.forEach((r, i) => { if (i) holes.push(V.length / 2); for (let k = 0; k < r.length; k++) V.push(r[k]); });
  let tris = earcut(V, holes.length ? holes : null, 2);
  for (let iter = 0; iter < 14; iter++) {
    const mids = new Map(), out = []; let changed = false;
    const mid = (a, b) => { const k = a < b ? a * 4194304 + b : b * 4194304 + a; let m = mids.get(k);
      if (m === undefined) { m = V.length / 2; V.push((V[2 * a] + V[2 * b]) / 2, (V[2 * a + 1] + V[2 * b + 1]) / 2); mids.set(k, m); } return m; };
    const long = (a, b) => edgeLen(V[2 * a], V[2 * a + 1], V[2 * b], V[2 * b + 1]) > MAXE;
    for (let t = 0; t < tris.length; t += 3) {
      const a = tris[t], b = tris[t + 1], c = tris[t + 2];
      const lab = long(a, b), lbc = long(b, c), lca = long(c, a), n = lab + lbc + lca;
      if (!n) { out.push(a, b, c); continue; }
      changed = true;
      if (n === 3) { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca); }
      else if (n === 1) {
        if (lab) { const m = mid(a, b); out.push(a, m, c, m, b, c); }
        else if (lbc) { const m = mid(b, c); out.push(a, b, m, a, m, c); }
        else { const m = mid(c, a); out.push(a, b, m, m, b, c); }
      } else {
        const [x, y, z] = !lca ? [a, b, c] : !lab ? [b, c, a] : [c, a, b];
        const m1 = mid(x, y), m2 = mid(y, z); out.push(m1, y, m2, x, m1, m2, x, m2, z);
      }
    }
    tris = out; if (!changed) break;
  }
  return { V, tris };
}

/* Where a flag sits on its country: it keeps its own shape (at most a little stretch) and covers the
   country like a photo with "cover", so the parts that do not fit fall outside. The focal point keeps the
   recognisable part of the flag (a canton, a hoist triangle) on the land when it has to be cropped. */
const FLAG_ASPECT = 4 / 3, MAX_STRETCH = 1.15;
const FOCUS = {};
for (const c of 'AU NZ FJ TV CK NU KY VG BM FK MS TC AI SH GS PN IO HM TW WS'.split(' ')) FOCUS[c] = [0.25, 0.25];
for (const c of 'PR CU PH TL MZ ZW SS DJ BS JO PS SD KM KW BH'.split(' ')) FOCUS[c] = [0.2, 0.5];
for (const c of 'NO SE DK FI IS FO AX'.split(' ')) FOCUS[c] = [0.4, 0.5];
Object.assign(FOCUS, { US: [0.2, 0.27], CL: [0.17, 0.25], MY: [0.25, 0.28], LR: [0.18, 0.24], UY: [0.17, 0.27], TG: [0.2, 0.3],
  GR: [0.19, 0.28], CN: [0.2, 0.25], MH: [0.25, 0.35], CZ: [0.25, 0.5], ER: [0.3, 0.5], AE: [0.25, 0.5], QA: [0.25, 0.5],
  TM: [0.3, 0.35], GY: [0.35, 0.5], VA: [0.75, 0.5], PT: [0.4, 0.5], LK: [0.62, 0.5] });
function flagRect(cl, code) {
  const [b0, b1, b2, b3] = cl.b, W = b2 - b0, H = b3 - b1, A = W / H;
  const R = clamp(A, FLAG_ASPECT / MAX_STRETCH, FLAG_ASPECT * MAX_STRETCH);
  const rw = R >= A ? R * H : W, rh = R >= A ? H : W / R;
  const [fx, fy] = FOCUS[code] || [0.5, 0.5], cx = (b0 + b2) / 2, cy = (b1 + b3) / 2;
  const x0 = clamp(cx - fx * rw, b2 - rw, b0);        // left edge of the flag
  const top = clamp(cy + fy * rh, b3, b1 + rh);        // top edge of the flag (north)
  return { x0, y0: top - rh, rw, rh };
}
function buildMesh(clusters) {
  const P = [], UV = [], I = []; let base = 0;
  for (const cl of clusters) {
    const [lon0, lat0] = cl.c, { x0, y0, rw, rh } = cl.rect, sp0 = Math.sin(lat0 * D2R), cp0 = Math.cos(lat0 * D2R);
    for (const rings of cl.rings) {
      const { V, tris } = triangulate(rings);
      const tmp = [0, 0, 0];
      for (let i = 0; i < V.length; i += 2) {
        const lon = V[i], lat = V[i + 1];
        xyz(lon, lat, R_LAND, tmp, 0); P.push(tmp[0], tmp[1], tmp[2]);
        const l = (lon - lon0) * D2R, p = lat * D2R, cp = Math.cos(p);
        const u = cp * Math.sin(l), v = cp0 * Math.sin(p) - sp0 * cp * Math.cos(l);
        UV.push(clamp((u - x0) / rw, 0, 1), clamp((v - y0) / rh, 0, 1));
      }
      for (const t of tris) I.push(t + base);
      base += V.length / 2;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(I), 1));
  g.computeBoundingSphere();
  return g;
}
// ring edges (lon/lat) without the artificial cuts along the date line and the south pole
function ringEdges(clusters, step, cb) {
  for (const cl of clusters) for (const rings of cl.rings) for (const r of rings) {
    for (let i = 0; i + 3 < r.length; i += 2) {
      const ax = r[i], ay = r[i + 1], bx = r[i + 2], by = r[i + 3];
      if (isCut(ax, ay) && isCut(bx, by) && (Math.abs(ax - bx) < 1e-6 || ay < -89.98)) continue;
      const n = Math.max(1, Math.ceil(edgeLen(ax, ay, bx, by) / step));
      for (let k = 0; k < n; k++) cb(ax + (bx - ax) * k / n, ay + (by - ay) * k / n, ax + (bx - ax) * (k + 1) / n, ay + (by - ay) * (k + 1) / n);
    }
  }
}

const landVS = `varying vec2 vUv; varying vec3 vN; varying vec3 vW;
  void main(){ vUv = uv; vN = normalize(position); vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`;
const landFS = `uniform sampler2D map; uniform vec3 uLight; uniform vec3 uCam; uniform float uHover; uniform float uSel; uniform float uTime; uniform float uDimAll;
  varying vec2 vUv; varying vec3 vN; varying vec3 vW;
  void main(){ vec3 c = texture2D(map, vUv).rgb; vec3 N = normalize(vN); vec3 V = normalize(uCam - vW);
    float d = max(dot(N,uLight),0.); c *= .46 + .66*d;
    float fr = pow(1.-max(dot(N,V),0.), 3.); c = mix(c, vec3(.45,.72,1.), fr*.35);
    c = mix(c, c*1.15 + .07, uHover);
    c = mix(c, c*1.1 + .05*(.5+.5*sin(uTime*3.2)), uSel);
    c *= 1. - .42*uDimAll*(1.-uSel);
    gl_FragColor = vec4(c,1.); }`;

/* ---------------- state ---------------- */
let countries = [], byCode = {};
let hovered = -1, selected = -1;
const animating = new Set();
let selFx = null; // {walls, outline}
const wallMat = new THREE.ShaderMaterial({
  uniforms: { ...shared, uLift: { value: 1 } }, side: THREE.DoubleSide,
  vertexShader: `attribute float aTop; attribute vec3 aNorm; uniform float uLift; varying float vT; varying vec3 vNo;
    void main(){ vT = aTop; vNo = aNorm; vec3 p = position*mix(1.0003, uLift*${R_LAND.toFixed(4)}, aTop); gl_Position = projectionMatrix*viewMatrix*modelMatrix*vec4(p,1.); }`,
  fragmentShader: `uniform vec3 uLight; varying float vT; varying vec3 vNo;
    void main(){ float s = .45 + .65*abs(dot(normalize(vNo), uLight)); vec3 c = mix(vec3(.05,.07,.13), vec3(.55,.62,.78), vT*vT)*s; gl_FragColor = vec4(c,1.); }`,
});
const outlineMat = new LineMaterial({ color: 0xffffff, linewidth: 2.4, transparent: true, opacity: 0.95, worldUnits: false });

/* ---------------- flags → textures ---------------- */
const RES = [128, 256, 512, 1024, 2048];
function makeTexture(c, w) {
  const h = Math.round(w * 0.75), cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(c.img, 0, 0, w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.NoColorSpace; t.anisotropy = maxAniso; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  return t;
}
function setRes(c, w) {
  if (c.res === w) return;
  const old = c.mat.uniforms.map.value;
  c.mat.uniforms.map.value = makeTexture(c, w); c.res = w;
  if (old) old.dispose();
}

/* ---------------- build world ---------------- */
async function build(world, flags) {
  loadText.textContent = T[lang].painting;
  progress(0.88);
  await new Promise(r => setTimeout(r, 30));
  const imgs = await Promise.all(world.countries.map(async c => {
    const url = URL.createObjectURL(new Blob([flags[c.c]], { type: 'image/svg+xml' }));
    const img = new Image(); img.src = url;
    try { await img.decode(); } catch {}
    return { img, url };
  }));
  const borderPts = [];
  const pushBorder = cls => ringEdges(cls, 1.5, (ax, ay, bx, by) => { const a = [0, 0, 0, 0, 0, 0]; xyz(ax, ay, R_BORDER, a, 0); xyz(bx, by, R_BORDER, a, 3); borderPts.push(...a); });
  const prep = (cl, code) => ({ c: cl.c, b: cl.b, rect: flagRect(cl, code), rings: cl.p.map(poly => poly.map(decodeRing)) });

  world.countries.forEach((src, i) => {
    const cl = src.cl.map(k => prep(k, src.c));
    const c = { i, code: src.c, n: src.n, w: src.w, cap: src.cap, pop: src.pop, x: src.x, img: imgs[i].img, url: imgs[i].url, clusters: cl, res: 0, want: 128 };
    // bounding boxes for picking
    c.boxes = cl.map(k => k.rings.map(rings => { const r = rings[0]; let b = [1e9, 1e9, -1e9, -1e9];
      for (let j = 0; j < r.length; j += 2) { b[0] = Math.min(b[0], r[j]); b[2] = Math.max(b[2], r[j]); b[1] = Math.min(b[1], r[j + 1]); b[3] = Math.max(b[3], r[j + 1]); } return b; }));
    // cluster summary for level-of-detail and fly-to
    c.meta = cl.map(k => ({ p: vec(k.c[0], k.c[1]), ext: Math.max(k.b[2] - k.b[0], k.b[3] - k.b[1]), tw: k.rect.rw, c: k.c }));
    c.main = c.meta.reduce((a, m) => (m.ext > a.ext ? m : a), c.meta[0]);
    c.mat = new THREE.ShaderMaterial({ uniforms: { ...shared, map: { value: null }, uHover: { value: 0 }, uSel: { value: 0 } }, vertexShader: landVS, fragmentShader: landFS, side: THREE.DoubleSide });
    c.mesh = new THREE.Mesh(buildMesh(cl), c.mat); c.mesh.userData.i = i; c.lift = 1;
    setRes(c, 128);
    scene.add(c.mesh);
    pushBorder(cl);
    countries.push(c); byCode[c.code] = c;
  });
  // neutral (disputed) land
  for (const nz of world.neutral) {
    const cl = nz.cl.map(k => prep(k, ''));
    const cv = document.createElement('canvas'); cv.width = cv.height = 4; const g = cv.getContext('2d'); g.fillStyle = '#9aa3b2'; g.fillRect(0, 0, 4, 4);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace;
    scene.add(new THREE.Mesh(buildMesh(cl), new THREE.ShaderMaterial({ uniforms: { ...shared, map: { value: t }, uHover: { value: 0 }, uSel: { value: 0 } }, vertexShader: landVS, fragmentShader: landFS })));
    pushBorder(cl);
  }
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(borderPts, 3));
  scene.add(new THREE.LineSegments(bg, new THREE.LineBasicMaterial({ color: 0x0b1020, transparent: true, opacity: 0.55, depthWrite: false })));
  progress(1);
}

/* ---------------- picking ---------------- */
const raycaster = new THREE.Raycaster(), unitSphere = new THREE.Sphere(new THREE.Vector3(), 1), ndc = new THREE.Vector2();
function spherePoint(x, y) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  return raycaster.ray.intersectSphere(unitSphere, new THREE.Vector3());
}
function inRing(r, x, y) {
  let ins = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const xi = r[i], yi = r[i + 1], xj = r[j], yj = r[j + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}
function pickAt(x, y) {
  const p = spherePoint(x, y); if (!p) return -1;
  const lat = Math.asin(clamp(p.y, -1, 1)) / D2R, lon0 = Math.atan2(p.x, p.z) / D2R;
  for (const c of countries) for (let k = 0; k < c.clusters.length; k++) {
    const polys = c.clusters[k].rings, boxes = c.boxes[k];
    for (let j = 0; j < polys.length; j++) {
      const b = boxes[j];
      if (lat < b[1] || lat > b[3]) continue;
      for (const lon of [lon0, lon0 + 360, lon0 - 360]) {
        if (lon < b[0] || lon > b[2]) continue;
        if (inRing(polys[j][0], lon, lat) && !polys[j].slice(1).some(h => inRing(h, lon, lat))) return c.i;
      }
    }
  }
  return -1;
}

/* ---------------- camera: zoom, fly ---------------- */
const MIN_ALT = 0.035;
let homeAlt = 2.8, maxAlt = 6;
const alt = () => camera.position.length() - 1;
let zoomTarget = null, zoomAnchor = null, flight = null;
function fitHomeAlt() {
  const half = Math.min(FOV / 2, Math.atan(Math.tan((FOV / 2) * D2R) * camera.aspect) / D2R) * D2R;
  homeAlt = 1.13 / Math.sin(half) - 1; maxAlt = homeAlt * 2;
}
function zoomBy(f, anchor = null) { stopFlight(); zoomTarget = clamp((zoomTarget ?? alt()) * f, MIN_ALT, maxAlt); zoomAnchor = anchor; userActed(); }
function stepZoom() {
  if (zoomTarget == null) return;
  const a = alt(), na = Math.abs(zoomTarget - a) < zoomTarget * 0.002 ? zoomTarget : a + (zoomTarget - a) * 0.2;
  const before = zoomAnchor && spherePoint(zoomAnchor.x, zoomAnchor.y);
  camera.position.setLength(1 + na); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  if (before) {
    const after = spherePoint(zoomAnchor.x, zoomAnchor.y);
    if (after) { camera.position.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(after.normalize(), before.normalize())); camera.lookAt(0, 0, 0); }
  }
  if (na === zoomTarget) zoomTarget = null;
}
const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
function flyTo(lon, lat, toAlt, dur = 1700) {
  zoomTarget = null;
  const d0 = camera.position.clone().normalize(), d1 = vec(lon, clamp(lat, -78, 78));
  const ang = d0.angleTo(d1), a0 = alt(), a1 = clamp(toAlt, MIN_ALT, maxAlt);
  flight = { t0: performance.now(), dur: reduceMotion ? 1 : dur * (0.55 + 0.45 * ang / Math.PI) + 300, q: new THREE.Quaternion().setFromUnitVectors(d0, d1), d0, a0, a1,
    hop: Math.max(0, Math.min(homeAlt * 0.9, ang * 1.2) - Math.max(a0, a1) * 0.6) };
  controls.enabled = false;
}
function stepFlight(now) {
  if (!flight) return;
  const t = clamp((now - flight.t0) / flight.dur, 0, 1), e = ease(t);
  const q = new THREE.Quaternion().slerp(flight.q, e);
  const a = Math.exp(Math.log(flight.a0) + (Math.log(flight.a1) - Math.log(flight.a0)) * e) + flight.hop * Math.sin(Math.PI * e);
  camera.position.copy(flight.d0).applyQuaternion(q).multiplyScalar(1 + a); camera.lookAt(0, 0, 0);
  if (t >= 1) stopFlight();
}
function stopFlight() { if (!flight) return; flight = null; controls.enabled = true; if (controls._sphericalDelta) controls._sphericalDelta.set(0, 0, 0); }
function fitAlt(c) { const m = c.main; return clamp((m.ext * 1.5) / (2 * Math.tan((FOV / 2) * D2R) * Math.min(1, camera.aspect)), 0.06, homeAlt); }
function flyToCountry(c) { flyTo(c.main.c[0], c.main.c[1], fitAlt(c)); }

/* auto-rotate: stops on interaction, comes back after a quiet minute */
let spinOn = !reduceMotion, idleT = 0;
const spinBtn = $('#spin');
function setSpin(on) { spinOn = on; spinBtn.setAttribute('aria-pressed', String(on)); controls.autoRotate = on; }
function userActed() { controls.autoRotate = false; idleT = performance.now(); }

/* ---------------- level of detail for flag textures ---------------- */
let lodT = 0;
const tmpV = new THREE.Vector3();
function updateLOD(now) {
  if (now - lodT < 220) return; lodT = now;
  const C = camera.position, cl = C.length(), Cn = C.clone().normalize();
  const focal = (renderer.domElement.height / 2) / Math.tan((FOV / 2) * D2R);
  const horizon = Math.acos(clamp(1 / cl, -1, 1));
  const queue = [];
  for (const c of countries) {
    let want = 0;
    for (const m of c.meta) {
      const ang = Math.acos(clamp(m.p.dot(Cn), -1, 1));
      if (ang > horizon + m.ext * 0.6) continue;
      tmpV.copy(m.p).project(camera);
      const px = (m.ext * focal) / Math.max(m.p.distanceTo(C), 1e-3);
      const texPx = (m.tw * focal) / Math.max(m.p.distanceTo(C), 1e-3);
      if (Math.abs(tmpV.x) > 1 + px / renderer.domElement.width * 2 || Math.abs(tmpV.y) > 1 + px / renderer.domElement.height * 2) continue;
      want = Math.max(want, texPx);
    }
    const w = RES.find(r => r >= want * 1.05) || 2048;
    c.want = w;
    if (w > c.res || w * 4 <= c.res) queue.push(c);
  }
  queue.sort((a, b) => b.want - a.want);
  let budget = 3;
  for (const c of queue) { if (budget <= 0) break; setRes(c, Math.max(128, c.want)); budget -= c.want >= 1024 ? 2 : 1; }
  if (queue.length > 3) lodT = now - 160; // keep working soon
}

/* ---------------- selection fx ---------------- */
function liftFor() { return 1 + clamp(alt() * 0.01, 0.00025, 0.025); }
function buildSelFx(c) {
  const P = [], TOP = [], NO = [], seg = [];
  ringEdges(c.clusters, 1, (ax, ay, bx, by) => {
    const a = vec(ax, ay), b = vec(bx, by), n = new THREE.Vector3().subVectors(b, a).cross(a.clone().add(b)).normalize();
    P.push(a.x, a.y, a.z, b.x, b.y, b.z, a.x, a.y, a.z, b.x, b.y, b.z);
    TOP.push(0, 0, 1, 1);
    for (let k = 0; k < 4; k++) NO.push(n.x, n.y, n.z);
    const r = R_LAND + 0.0004; seg.push(a.x * r, a.y * r, a.z * r, b.x * r, b.y * r, b.z * r);
  });
  const idx = [];
  for (let q = 0; q < P.length / 12; q++) { const o = q * 4; idx.push(o, o + 1, o + 3, o, o + 3, o + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('aTop', new THREE.Float32BufferAttribute(TOP, 1));
  g.setAttribute('aNorm', new THREE.Float32BufferAttribute(NO, 3));
  g.setIndex(idx);
  const walls = new THREE.Mesh(g, wallMat);
  const lg = new LineSegmentsGeometry(); lg.setPositions(seg);
  const outline = new LineSegments2(lg, outlineMat);
  scene.add(walls, outline);
  return { walls, outline };
}
function clearSelFx() { if (!selFx) return; scene.remove(selFx.walls, selFx.outline); selFx.walls.geometry.dispose(); selFx.outline.geometry.dispose(); selFx = null; }
function select(i) {
  if (selected === i) return;
  if (selected >= 0) animating.add(countries[selected]);
  clearSelFx();
  selected = i;
  if (i >= 0) { const c = countries[i]; animating.add(c); selFx = buildSelFx(c); }
}

/* ---------------- UI ---------------- */
const card = $('#card'), tip = $('#tip');
card.inert = true;
function fmtPop(n) {
  if (!n) return '';
  const loc = lang === 'nl' ? 'nl-NL' : 'en-GB', t = T[lang];
  if (n >= 1e9) return new Intl.NumberFormat(loc, { maximumFractionDigits: 2 }).format(n / 1e9) + ' ' + t.billion;
  if (n >= 1e6) return new Intl.NumberFormat(loc, { maximumFractionDigits: 1 }).format(n / 1e6) + ' ' + t.million;
  return new Intl.NumberFormat(loc).format(n);
}
const wikiUrl = c => `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(c.w[L()].replace(/ /g, '_'))}`;
function fillCard(c) {
  const t = T[lang], li = L();
  $('#cFlag').src = c.url; $('#cWash').src = c.url;
  $('#cFlag').alt = (lang === 'nl' ? 'Vlag van ' : 'Flag of ') + c.n[li];
  $('#cName').textContent = c.n[li];
  $('#cAlt').textContent = c.n[1 - li] !== c.n[li] ? `${t.also} ${c.n[1 - li]}` : '';
  const facts = $('#cFacts'); facts.textContent = '';
  const caps = (c.cap[li] || '').split('|').filter(Boolean);
  const add = (k, v) => { if (!v) return; const d = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = k; dd.textContent = v; d.append(dt, dd); facts.append(d); };
  add(caps.length > 1 ? t.capitals : t.capital, caps.join(', '));
  add(t.population, fmtPop(c.pop));
  $('#cIntro').textContent = c.x[li] || '';
  $('#cWiki').href = wikiUrl(c);
  $('#cWikiText').textContent = t.read;
  $('#cSrc').textContent = c.x[li] ? t.src : '';
}
function openCard(i) {
  select(i); fillCard(countries[i]);
  card.classList.add('open'); card.setAttribute('aria-hidden', 'false'); document.body.classList.add('card-open');
  card.inert = false; card.querySelector('.body').scrollTop = 0; userActed();
}
function closeCard() {
  select(-1);
  card.classList.remove('open'); card.setAttribute('aria-hidden', 'true'); card.inert = true; document.body.classList.remove('card-open');
}
function applyLang() {
  const t = T[lang];
  document.documentElement.lang = lang;
  $('#title').textContent = t.title; document.title = t.title;
  $('#hint').textContent = t.hint;
  $('#q').placeholder = t.search; $('#q').setAttribute('aria-label', t.search);
  $('#credits').textContent = t.credits;
  $('#langLbl').textContent = t.wiki; $('#seg').setAttribute('aria-label', t.langGroup); $('#seg').dataset.lang = lang;
  document.querySelectorAll('#seg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.l === lang)));
  for (const [id, k] of [['zin', 'zoomIn'], ['zout', 'zoomOut'], ['home', 'reset'], ['spin', 'spin'], ['rand', 'random'], ['cZoom', 'zoomTo'], ['cClose', 'close']]) { const el = $('#' + id); el.title = t[k]; el.setAttribute('aria-label', t[k]); }
  if (selected >= 0) fillCard(countries[selected]);
  if (hovered >= 0) showTip(hovered, lastPointer.x, lastPointer.y);
  if ($('#q').value) renderResults();
}
document.querySelectorAll('#seg button').forEach(b => b.addEventListener('click', () => {
  lang = b.dataset.l; try { localStorage.setItem('flagglobe.lang', lang); } catch {}
  applyLang();
}));

function showTip(i, x, y) {
  const c = countries[i];
  tip.querySelector('img').src = c.url; tip.querySelector('span').textContent = c.n[L()];
  const w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.transform = `translate(${clamp(x + 16, 8, innerWidth - w - 8)}px, ${clamp(y + 18, 8, innerHeight - h - 8)}px)`;
  tip.classList.add('show');
}
const hideTip = () => tip.classList.remove('show');

/* search */
const q = $('#q'), results = $('#results');
const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
let hits = [], active = 0;
function renderResults() {
  const s = norm(q.value.trim());
  if (!s) { results.classList.remove('show'); results.textContent = ''; hits = []; return; }
  const li = L(), scored = [];
  for (const c of countries) {
    const a = norm(c.n[li]), b = norm(c.n[1 - li]);
    const sc = a.startsWith(s) ? 0 : a.includes(' ' + s) ? 1 : b.startsWith(s) ? 2 : a.includes(s) ? 3 : b.includes(s) ? 4 : -1;
    if (sc >= 0) scored.push([sc, c]);
  }
  scored.sort((x, y) => x[0] - y[0] || x[1].n[li].localeCompare(y[1].n[li]));
  hits = scored.slice(0, 8).map(x => x[1]); active = 0;
  results.textContent = '';
  if (!hits.length) { const e = document.createElement('li'); e.className = 'empty'; e.textContent = T[lang].none; results.append(e); }
  hits.forEach((c, k) => {
    const el = document.createElement('li'), im = document.createElement('img'), sp = document.createElement('span');
    el.setAttribute('role', 'option'); el.id = 'opt' + k; el.setAttribute('aria-selected', String(k === active));
    im.src = c.url; im.alt = ''; sp.textContent = c.n[li]; el.append(im, sp);
    el.addEventListener('pointerdown', ev => { ev.preventDefault(); choose(c); });
    results.append(el);
  });
  results.classList.add('show');
}
function choose(c) { q.value = ''; renderResults(); q.blur(); openCard(c.i); flyToCountry(c); }
q.addEventListener('input', renderResults);
q.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault(); if (!hits.length) return;
    active = (active + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length;
    results.querySelectorAll('li').forEach((el, k) => el.setAttribute('aria-selected', String(k === active)));
    q.setAttribute('aria-activedescendant', 'opt' + active);
  } else if (e.key === 'Enter' && hits[active]) choose(hits[active]);
  else if (e.key === 'Escape') { q.value = ''; renderResults(); q.blur(); }
});
q.addEventListener('blur', () => setTimeout(() => results.classList.remove('show'), 120));
q.addEventListener('focus', () => { if (q.value) renderResults(); });

/* buttons */
$('#zin').addEventListener('click', () => zoomBy(1 / 1.8));
$('#zout').addEventListener('click', () => zoomBy(1.8));
$('#home').addEventListener('click', () => { userActed(); flyTo(10, 25, homeAlt, 1400); });
spinBtn.addEventListener('click', () => { setSpin(!spinOn); if (spinOn) idleT = 0; });
$('#rand').addEventListener('click', () => { const c = countries[Math.floor(Math.random() * countries.length)]; openCard(c.i); flyToCountry(c); });
$('#cClose').addEventListener('click', closeCard);
$('#cZoom').addEventListener('click', () => { if (selected >= 0) flyToCountry(countries[selected]); });
addEventListener('keydown', e => {
  if (e.key === 'Escape' && selected >= 0) closeCard();
  else if (e.key === '/' && document.activeElement !== q) { e.preventDefault(); q.focus(); }
});

/* pointer on the globe */
const pointers = new Map();
let down = null, pinch = null, lastPointer = { x: 0, y: 0 }, hoverQueued = false;
canvas.addEventListener('pointerdown', e => {
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  stopFlight(); zoomTarget = null; userActed();
  if (pointers.size === 1) down = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
  if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), alt: alt() }; down = null; }
});
canvas.addEventListener('pointermove', e => {
  lastPointer = { x: e.clientX, y: e.clientY };
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && pointers.size === 2) {
    const [a, b] = [...pointers.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
    zoomTarget = clamp(pinch.alt * pinch.d / Math.max(d, 1), MIN_ALT, maxAlt); zoomAnchor = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    return;
  }
  if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) { down.moved = true; canvas.classList.add('drag'); setHover(-1); }
  if (pointers.size || e.pointerType === 'touch') return;
  if (!hoverQueued) { hoverQueued = true; requestAnimationFrame(() => { hoverQueued = false; const i = pickAt(lastPointer.x, lastPointer.y); setHover(i); if (i >= 0) showTip(i, lastPointer.x, lastPointer.y); else hideTip(); }); }
});
function endPointer(e) {
  pointers.delete(e.pointerId); canvas.classList.remove('drag');
  if (pointers.size < 2) pinch = null;
  if (down && e.type === 'pointerup' && !down.moved && performance.now() - down.t < 700) {
    const i = pickAt(e.clientX, e.clientY);
    if (i >= 0) openCard(i); else closeCard();
  }
  down = null;
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('pointerleave', () => { if (!pointers.size) { setHover(-1); hideTip(); } });
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  const dy = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
  zoomBy(Math.exp(clamp(dy, -300, 300) * 0.0016), { x: e.clientX, y: e.clientY });
}, { passive: false });
function setHover(i) {
  if (hovered === i) return;
  if (hovered >= 0) animating.add(countries[hovered]);
  hovered = i; if (i >= 0) animating.add(countries[i]);
  canvas.classList.toggle('over', i >= 0);
}

/* ---------------- frame loop ---------------- */
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  outlineMat.resolution.set(w * renderer.getPixelRatio(), h * renderer.getPixelRatio());
  fitHomeAlt();
}
addEventListener('resize', resize);

let last = performance.now();
const right = new THREE.Vector3(), up = new THREE.Vector3(), back = new THREE.Vector3();
const viewOff = { x: 0, y: 0 };
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const k = 1 - Math.pow(0.001, dt);
  shared.uTime.value = now / 1000;
  if (flight) stepFlight(now);
  else { stepZoom(); controls.rotateSpeed = clamp(alt() * 0.115, 0.004, 1); controls.update(dt); }
  if (spinOn && !controls.autoRotate && selected < 0 && !flight && now - idleT > 60000) controls.autoRotate = true;
  const a = alt();
  // keep the selected country in the part of the screen the card does not cover
  const narrow = innerWidth <= 640, open = selected >= 0;
  const tx = open && !narrow ? Math.min(card.offsetWidth + 22, innerWidth * 0.4) / 2 : 0, ty = open && narrow ? card.offsetHeight * 0.45 : 0;
  viewOff.x += (tx - viewOff.x) * k * 0.5; viewOff.y += (ty - viewOff.y) * k * 0.5;
  if (Math.abs(viewOff.x) + Math.abs(viewOff.y) > 0.5) camera.setViewOffset(innerWidth, innerHeight, viewOff.x, viewOff.y, innerWidth, innerHeight);
  else if (camera.view && camera.view.enabled) camera.clearViewOffset();
  camera.near = clamp(a * 0.4, 0.002, 1); camera.far = 400; camera.updateProjectionMatrix();
  camera.matrixWorld.extractBasis(right, up, back);
  shared.uLight.value.copy(back).addScaledVector(up, 0.55).addScaledVector(right, -0.45).normalize();
  shared.uCam.value.copy(camera.position);
  // hover / select animations
  shared.uDimAll.value += ((selected >= 0 ? 1 : 0) - shared.uDimAll.value) * k * 0.6;
  const lift = liftFor();
  for (const c of animating) {
    const u = c.mat.uniforms, sel = c.i === selected;
    u.uHover.value += ((c.i === hovered ? 1 : 0) - u.uHover.value) * k;
    u.uSel.value += ((sel ? 1 : 0) - u.uSel.value) * k;
    c.lift += ((sel ? lift : 1) - c.lift) * k * 0.7;
    c.mesh.scale.setScalar(c.lift);
    if (!sel && c.i !== hovered && u.uHover.value < 0.002 && u.uSel.value < 0.002 && c.lift - 1 < 1e-5) { u.uHover.value = u.uSel.value = 0; c.lift = 1; c.mesh.scale.setScalar(1); animating.delete(c); }
  }
  if (selFx && selected >= 0) { const l = countries[selected].lift; wallMat.uniforms.uLift.value = l; selFx.outline.scale.setScalar(l); }
  updateLOD(now);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

function fail(msg) { loadText.textContent = msg; loadPct.textContent = ''; $('.bar').style.display = 'none'; }

/* ---------------- start ---------------- */
(async () => {
  applyLang();
  loadText.textContent = T[lang].loading;
  resize();
  camera.position.copy(vec(-20, 22)).multiplyScalar(1 + homeAlt * 2.2); camera.lookAt(0, 0, 0);
  let world, flags;
  try {
    const [rows, flagRows] = await Promise.all([load('world'), load('flags')]);
    world = { countries: rows.filter(r => !r.neutral), neutral: rows.filter(r => r.neutral) };
    flags = Object.fromEntries(flagRows.map(r => [r.c, r.svg]));
    await build(world, flags);
  }
  catch (e) { console.error(e); fail(T[lang].failed); return; }
  requestAnimationFrame(frame);
  document.body.classList.add('ready');
  flyTo(10, 25, homeAlt, 2600);
  setSpin(spinOn); controls.autoRotate = false; idleT = performance.now() - 57000;
})();
