// Rebuilds data/world.json and data/flags.json. Run from the repository root: npm install && npm run build-data
import fs from 'fs';
import * as topojson from 'topojson-client';
import countries from 'i18n-iso-countries';
import { geoCentroid } from 'd3-geo';
const OUT = 'data/';
const topo = JSON.parse(fs.readFileSync('node_modules/world-atlas/countries-50m.json'));
const fc = topojson.feature(topo, topo.objects.countries);
const meta = JSON.parse(fs.readFileSync('tools/meta.json'));
const special = { 'Somaliland':'SO', 'Kosovo':'XK', 'N. Cyprus':'CY', 'Indian Ocean Ter.':'AU', 'Siachen Glacier':null };
const overrides = { CN:['China','China'], AO:[null,'Angola'], JE:[null,'Jersey'], MF:['Saint Martin',null], GG:['Guernsey',null] };

// --- make every polygon valid in a flat lon/lat plane ---
const jumpsOf = r => { let j = 0; for (let i = 1; i < r.length; i++) if (Math.abs(r[i][0] - r[i-1][0]) > 180) j++; return j; };
function unwrap(r) { const out = [r[0].slice()]; for (let i = 1; i < r.length; i++) { let x = r[i][0]; const px = out[i-1][0]; while (x - px > 180) x -= 360; while (x - px < -180) x += 360; out.push([x, r[i][1]]); } return out; }
function closePole(r) { // ring that circles a pole once: cut at the date line and close it through the pole
  const U = r.slice(0, -1), n = U.length; let i = 0;
  for (; i < n; i++) if (Math.abs(U[(i+1)%n][0] - U[i][0]) > 180) break;
  const p = U[i], q = U[(i+1)%n], s = p[0] > 0 ? 1 : -1; // p on side s*180, q on side -s*180
  const dp = 180 - Math.abs(p[0]), dq = 180 - Math.abs(q[0]), t = dp / (dp + dq || 1), latc = p[1] + (q[1] - p[1]) * t;
  const seq = []; for (let k = 1; k <= n; k++) seq.push(U[(i + k) % n]);
  const pole = seq.reduce((a, c) => a + c[1], 0) < 0 ? -90 : 90;
  const ring = [[-s*180, latc], ...seq, [s*180, latc], [s*180, pole], [-s*180, pole], [-s*180, latc]];
  return ring;
}
function fixPolygon(poly) {
  let outer = null; const rest = [];
  for (const r of poly) {
    if (r.every(([, y]) => Math.abs(y) > 89.9)) continue;          // degenerate ring at the pole
    if (jumpsOf(r) % 2 === 1) { outer = closePole(r); continue; }   // circles the pole
    rest.push(unwrap(r));
  }
  const rings = outer ? [outer, ...rest.slice(1)] : rest;
  if (!rings.length) return null;
  const xs = rings[0].map(c => c[0]), k = Math.round(((Math.min(...xs) + Math.max(...xs)) / 2) / 360);
  return k ? rings.map(r => r.map(([x, y]) => [x - k*360, y])) : rings;
}
const groups = {}; const neutral = [];
for (const f of fc.features) {
  const code = f.id ? countries.numericToAlpha2(f.id) : special[f.properties.name];
  const polys = (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).map(fixPolygon).filter(Boolean);
  if (!code) { neutral.push({ n: f.properties.name, polys }); continue; }
  (groups[code] ??= []).push(...polys);
}
const bbox = rings => { let a=[1e9,1e9,-1e9,-1e9]; for (const [x,y] of rings[0]) { a[0]=Math.min(a[0],x);a[1]=Math.min(a[1],y);a[2]=Math.max(a[2],x);a[3]=Math.max(a[3],y);} return a; };
const area = ring => { let s=0; for(let i=0,j=ring.length-1;i<ring.length;j=i++) s+=(ring[j][0]+ring[i][0])*(ring[j][1]-ring[i][1]); return Math.abs(s/2); };
const shift = (poly, d) => poly.map(r => r.map(([x,y]) => [x+d, y]));

function antimeridian(polys) {
  const east = polys.filter(p => bbox(p)[0] > 150), west = polys.filter(p => bbox(p)[2] < -150);
  if (!east.length || !west.length) return polys;
  const aE = polys.filter(p=>bbox(p)[0]+bbox(p)[2] > 0).reduce((s,p)=>s+area(p[0]),0);
  const aW = polys.filter(p=>bbox(p)[0]+bbox(p)[2] <= 0).reduce((s,p)=>s+area(p[0]),0);
  return polys.map(p => { const b = bbox(p);
    if (aE >= aW && b[2] < -150) return shift(p, 360);
    if (aW > aE && b[0] > 150) return shift(p, -360);
    return p; });
}
function cluster(polys, gap = 4) {
  const bs = polys.map(bbox), parent = polys.map((_, i) => i);
  const find = i => parent[i] === i ? i : (parent[i] = find(parent[i]));
  for (let i = 0; i < polys.length; i++) for (let j = i+1; j < polys.length; j++) {
    const a = bs[i], b = bs[j];
    const dx = Math.max(0, a[0]-b[2], b[0]-a[2]), dy = Math.max(0, a[1]-b[3], b[1]-a[3]);
    if (Math.max(dx, dy) <= gap) parent[find(i)] = find(j);
  }
  const m = {}; polys.forEach((p, i) => (m[find(i)] ??= []).push(p));
  return Object.values(m);
}
const D = Math.PI/180;
function ortho(lon, lat, lon0, lat0) {
  const l = (lon-lon0)*D, p = lat*D, p0 = lat0*D;
  return [Math.cos(p)*Math.sin(l), Math.cos(p0)*Math.sin(p) - Math.sin(p0)*Math.cos(p)*Math.cos(l)];
}
// delta-encode rings as ints of 1/100 degree
function enc(ring) { const out=[]; let px=0, py=0; let last=null;
  for (const [x,y] of ring) { const X=Math.round(x*100), Y=Math.round(y*100); if (last && last[0]===X && last[1]===Y) continue; out.push(X-px, Y-py); px=X; py=Y; last=[X,Y]; }
  return out; }
function clusterOut(polys) {
  const g = { type:'MultiPolygon', coordinates: polys };
  let [lon0, lat0] = geoCentroid(g);
  if (polys.some(p => p[0].some(([,y]) => y < -89.9))) { lon0 = 0; lat0 = -90; } // Antarctica: centre on the pole
  // keep centroid in the same longitude frame as shifted polygons
  const b = polys.map(bbox); const mid = (Math.min(...b.map(x=>x[0])) + Math.max(...b.map(x=>x[2])))/2;
  while (lon0 - mid > 180) lon0 -= 360; while (mid - lon0 > 180) lon0 += 360;
  let bb = [1e9,1e9,-1e9,-1e9];
  for (const p of polys) for (const [x,y] of p[0]) { const [u,v]=ortho(x,y,lon0,lat0); bb[0]=Math.min(bb[0],u);bb[1]=Math.min(bb[1],v);bb[2]=Math.max(bb[2],u);bb[3]=Math.max(bb[3],v); }
  return { c:[+lon0.toFixed(3), +lat0.toFixed(3)], b: bb.map(v=>+v.toFixed(5)), p: polys.map(p => p.map(enc)) };
}
const strip = s => { let t = s||''; for (let k=0;k<4;k++) t = t.replace(/\s*\([^()]*\)/g, ''); return t.replace(/\s+([,.;])/g,'$1').replace(/\s{2,}/g,' ').trim(); };
const clean = t => (t||'').replace(/\s*\((land|eiland|staat|gebiedsdeel|country|Franse Antillen)\)$/,'');
const out = [];
for (const [code, polys0] of Object.entries(groups)) {
  const m = meta[code], o = overrides[code] || [];
  const polys = antimeridian(polys0);
  out.push({
    c: code,
    n: [o[0] || m.enLabel || clean(m.en), o[1] || m.nlLabel || clean(m.nl)],
    w: [m.en, m.nl],
    cap: [m.capEn || '', m.capNl || m.capEn || ''],
    pop: m.pop || null,
    x: [strip(m.exEn), strip(m.exNl)],
    cl: cluster(polys).map(clusterOut),
  });
}
out.sort((a,b)=>a.n[0].localeCompare(b.n[0]));
const neu = neutral.map(n => ({ n: n.n, cl: [clusterOut(n.polys)] }));
fs.writeFileSync(OUT+'world.json', '[\n' + out.map(c => JSON.stringify(c)).concat(neu.map(n => JSON.stringify({ c: '', n: [n.n, n.n], neutral: true, cl: n.cl }))).join(',\n') + '\n]\n');
const flags = {};
for (const c of out) flags[c.c] = fs.readFileSync(`node_modules/flag-icons/flags/4x3/${c.c.toLowerCase()}.svg`, 'utf8').trim()
  .replace(/<svg /, '<svg width="640" height="480" preserveAspectRatio="none" ').replace(/\s*\n\s*/g, ' ');
fs.writeFileSync(OUT+'flags.json', '[\n' + out.map(c => JSON.stringify({ c: c.c, svg: flags[c.c] })).join(',\n') + '\n]\n');
console.log('countries', out.length, 'clusters', out.reduce((s,c)=>s+c.cl.length,0));
console.log(out.filter(c=>c.cl.length>2).map(c=>c.c+':'+c.cl.length).join(' '));
console.log(out.find(c=>c.c==='NL').x, out.find(c=>c.c==='GE').x[1]);
