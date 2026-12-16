import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const $ = s => document.querySelector(s);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const QUAL = (() => { let q = null; try { q = localStorage.getItem("bd_quality"); } catch (e) { } if (q !== "low" && q !== "mid" && q !== "high") { const mob = matchMedia("(pointer:coarse)").matches, weak = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 3; q = mob ? (weak ? "low" : "mid") : "high"; } return q; })();
const QF = { low: { sh: 0, bloom: 0, pr: .75, crowd: .25, fauna: .5, scatter: .4, seg: 160, dust: 200 }, mid: { sh: 1024, bloom: 0, pr: 1, crowd: .5, fauna: .7, scatter: .7, seg: 220, dust: 400 }, high: { sh: 2048, bloom: 1, pr: 1.5, crowd: 1, fauna: 1, scatter: 1, seg: 256, dust: 600 } }[QUAL];
const HALF = 200, SEG = QF.seg;
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// ================= noise + procedural PBR textures =================
const hash = (x, y, s = 0) => { const n = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return n - Math.floor(n); };
const wrap = (i, p) => ((i % p) + p) % p;
function vnoise(x, y, p, s) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(wrap(xi, p), wrap(yi, p), s), b = hash(wrap(xi + 1, p), wrap(yi, p), s), c = hash(wrap(xi, p), wrap(yi + 1, p), s), d = hash(wrap(xi + 1, p), wrap(yi + 1, p), s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(u, v, p, oct, s = 0) { let a = .5, t = 0, f = 1, n = 0; for (let i = 0; i < oct; i++) { t += a * vnoise(u * p * f, v * p * f, p * f, s + i); n += a; a *= .5; f *= 2; } return t / n; }
function genTex(size, fn) {
  const cc = document.createElement('canvas'), hc = document.createElement('canvas'); cc.width = cc.height = hc.width = hc.height = size;
  const cx = cc.getContext('2d'), hx = hc.getContext('2d'), ci = cx.createImageData(size, size), hi = hx.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const r = fn(x / size, y / size), k = (y * size + x) * 4, hv = clamp(r.h, 0, 1) * 255;
    ci.data[k] = clamp(r.c[0], 0, 255); ci.data[k + 1] = clamp(r.c[1], 0, 255); ci.data[k + 2] = clamp(r.c[2], 0, 255); ci.data[k + 3] = 255;
    hi.data[k] = hi.data[k + 1] = hi.data[k + 2] = hv; hi.data[k + 3] = 255;
  }
  cx.putImageData(ci, 0, 0); hx.putImageData(hi, 0, 0);
  const map = new THREE.CanvasTexture(cc), bump = new THREE.CanvasTexture(hc);
  for (const t of [map, bump]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
  map.colorSpace = THREE.SRGBColorSpace; return { map, bump };
}
const T = {};
T.sand = genTex(512, (u, v) => { const n = fbm(u, v, 6, 5, 1), rip = Math.sin((u * 10 + fbm(u, v, 4, 3, 2) * 2.4) * 6.283) * .5 + .5, g = fbm(u, v, 48, 2, 3); const h = .5 * n + .35 * rip + .15 * g; return { h, c: [226 + 18 * g - 20 * rip * .5, 212 + 16 * g - 22 * rip * .5, 188 + 14 * g - 24 * rip * .5] }; });
T.mud = genTex(512, (u, v) => {
  const rows = 8, row = Math.floor(v * rows), fv = v * rows - row, bu = u * 4 + (row % 2) * .5, bi = Math.floor(bu), fu = bu - bi, n = fbm(u, v, 8, 4, 1);
  if (fv < .09 || fv > .93 || fu < .035 || fu > .965) return { h: .12 + n * .1, c: [134 + n * 22, 106 + n * 18, 78 + n * 14] };
  const id = hash(wrap(bi, 4), row, 3), g = fbm(u, v, 28, 3, 5), tone = .8 + .32 * id; return { h: .55 + .3 * n + .12 * g, c: [(178 + 34 * g) * tone, (134 + 28 * g) * tone, (92 + 22 * g) * tone] };
});
T.plaster = genTex(512, (u, v) => { const n = fbm(u, v, 6, 5, 2), c = fbm(u, v, 3, 3, 9), cr = Math.abs(fbm(u, v, 5, 4, 4) - .5) < .012 ? 1 : 0, st = Math.max(0, fbm(u, v, 2, 2, 8) - .55) * 2; return { h: .45 + .4 * n - .25 * cr, c: [(214 + 26 * c - 38 * cr) - 34 * st, (186 + 26 * c - 36 * cr) - 36 * st, (144 + 24 * c - 34 * cr) - 34 * st] }; });
T.stone = genTex(512, (u, v) => {
  const N = 5, x = u * N, y = v * N, ix = Math.floor(x), iy = Math.floor(y); let f1 = 9, f2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const cx = ix + i, cy = iy + j, wx = wrap(cx, N), wy = wrap(cy, N), d = Math.hypot(cx + hash(wx, wy, 1) - x, cy + hash(wx, wy, 2) - y); if (d < f1) { f2 = f1; f1 = d; id = hash(wx, wy, 3); } else if (d < f2) f2 = d; }
  const e = f2 - f1, n = fbm(u, v, 18, 3, 3), m = e < .07;
  return m ? { h: .08, c: [88, 82, 72] } : { h: .45 + Math.min(e, .5) * .6 + .25 * n, c: [(142 + 54 * id) * (.8 + .4 * n), (134 + 48 * id) * (.8 + .4 * n), (114 + 38 * id) * (.8 + .4 * n)] };
});
T.wood = genTex(256, (u, v) => { const n = fbm(u, v, 3, 4, 7), pl = Math.sin(u * 6.283 * 12 + n * 6) * .5 + .5, gap = (u * 4) % 1 < .03; return { h: gap ? .05 : .4 + .4 * pl, c: gap ? [30, 20, 12] : [96 + 40 * pl + 20 * n, 66 + 30 * pl + 14 * n, 38 + 20 * pl + 8 * n] }; });
T.bark = genTex(256, (u, v) => { const n = fbm(u, v, 4, 3, 6), r = Math.sin(v * 6.283 * 16 + n * 5) * .5 + .5, f = fbm(u, v, 10, 3, 2); return { h: .3 + .5 * r * (.5 + f), c: [(108 + 30 * f) * (.7 + .5 * r), (88 + 26 * f) * (.7 + .5 * r), (64 + 20 * f) * (.7 + .5 * r)] }; });
T.thatch = genTex(256, (u, v) => { const n = fbm(u, v, 4, 3, 5), s = Math.sin(u * 6.283 * 28 + n * 3) * .5 + .5, f = fbm(u, v, 20, 2, 1); return { h: .3 + .6 * s * (.6 + f * .4), c: [(150 + 40 * s) * (.7 + .5 * f), (122 + 34 * s) * (.7 + .5 * f), (68 + 24 * s) * (.7 + .5 * f)] }; });
T.cloth = genTex(256, (u, v) => { const w = Math.sin(u * 6.283 * 64) * Math.sin(v * 6.283 * 64), n = fbm(u, v, 8, 3, 1), st = Math.sin(v * 6.283 * 6) > .75 ? 1 : 0; return { h: .5 + .3 * w, c: [(48 + 20 * n + 26 * w) + 90 * st, (40 + 16 * n + 22 * w) + 70 * st, (36 + 14 * n + 18 * w) + 50 * st] }; });
T.rock = genTex(256, (u, v) => { const n = Math.abs(fbm(u, v, 5, 5, 4) - .5) * 2, g = fbm(u, v, 20, 3, 2); return { h: .3 + .7 * (1 - n), c: [(130 + 50 * g) * (.7 + .5 * n), (112 + 44 * g) * (.7 + .5 * n), (92 + 36 * g) * (.7 + .5 * n)] }; });
const leafTex = (() => {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256; const x = c.getContext('2d');
  x.strokeStyle = '#4f6a2a'; x.lineWidth = 3.4; x.beginPath(); x.moveTo(64, 256); x.lineTo(64, 0); x.stroke();
  for (let i = 0; i < 52; i++) { const y = 250 - i * 4.7, l = 60 * (1 - i / 70) + 4, g = 90 + (i % 3) * 14; x.strokeStyle = `rgb(${58 + i % 4 * 6},${g + 20},${40})`; x.lineWidth = 2.3; for (const s of [-1, 1]) { x.beginPath(); x.moveTo(64, y); x.lineTo(64 + s * l, y - l * .55); x.stroke(); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
})();
function std(tex, o = {}) {
  const t = tex ? { map: tex.map, bumpMap: tex.bump } : {};
  return new THREE.MeshStandardMaterial(Object.assign({ roughness: .95, metalness: 0, bumpScale: 2.2 }, t, o));
}
const mudMat = std(T.mud), dirtMat = std(T.mud, { color: 0x8a7458 }), plasterMat = std(T.plaster), stoneMat = std(T.stone), stone2Mat = std(T.stone, { color: 0xb8aea0 }), woodMat = std(T.wood), barkMat = std(T.bark, { bumpScale: 3 }), thatchMat = std(T.thatch),
  clothLight = std(T.cloth, { color: 0xe8e0d0, side: THREE.DoubleSide }), clothDark = std(T.cloth, { side: THREE.DoubleSide }), rockMat = std(T.rock, { bumpScale: 3 }), clayMat = new THREE.MeshStandardMaterial({ color: 0xa85f36, roughness: .85 }),
  darkMat = new THREE.MeshStandardMaterial({ color: 0x1d130c, roughness: 1 }), waterMat = new THREE.MeshStandardMaterial({ color: 0x143e48, roughness: .05, metalness: .55 }),
  leafMat = new THREE.MeshStandardMaterial({ map: leafTex, side: THREE.DoubleSide, alphaTest: .4, roughness: .75 }), acaciaMat = new THREE.MeshStandardMaterial({ color: 0x66703a, roughness: .9 });

// photographic CC0 textures (Poly Haven) replace the procedural ones once loaded; the procedural set is the fallback
const TL = new THREE.TextureLoader();
function photo(mat, id, rep) {
  const L = (n, cb, srgb) => TL.load(`tex/${id}_${n}.jpg`, t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (rep) t.repeat.set(rep, rep); if (srgb) t.colorSpace = THREE.SRGBColorSpace; cb(t); mat.needsUpdate = true; }, undefined, () => { });
  L('diff', t => { mat.map = t; }, 1); L('nor', t => { mat.normalMap = t; mat.bumpMap = null; mat.normalScale = new THREE.Vector2(1.3, 1.3); }); L('rough', t => { mat.roughnessMap = t; mat.roughness = 1; });
}
photo(mudMat, 'clay_block_wall'); photo(dirtMat, 'clay_block_wall'); photo(plasterMat, 'clay_plaster'); photo(stoneMat, 'rustic_stone_wall'); photo(stone2Mat, 'rustic_stone_wall');
photo(woodMat, 'brown_planks_03'); photo(barkMat, 'palm_tree_bark'); photo(thatchMat, 'thatch_roof_angled'); photo(rockMat, 'cliff_side'); photo(clothDark, 'wool_boucle'); photo(clothLight, 'wool_boucle');
clothDark.color.set(0x4a423c); barkMat.color.set(0x8a7658); thatchMat.color.set(0xa68f5e); woodMat.color.set(0xb09070);

const AWN = [0xd2802e, 0xe8dcc0, 0xa8402e, 0x3a5a7a, 0xc9a24a].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: .9, side: THREE.DoubleSide }));
const OBST = [], MOUNTS_EARLY = [];
// ================= terrain height =================
const POI = {
  field: { x: 0, z: 0, r: 50, n: 'ميدان الصفوف' }, mosque: { x: -75, z: 75, r: 26, n: 'مسجد الجماعة' }, wells: { x: 85, z: 45, r: 20, n: 'آبار الماء' },
  oasis: { x: 70, z: 110, r: 28, n: 'واحة النخيل' }, foe: { x: 25, z: -135, r: 34, n: 'معسكر الخصم' }, high: { x: -88, z: -15, r: 24, n: 'المرتفع' }, stable: { x: -62, z: 55, r: 14, n: 'إسطبل الخيل' }, makkah: { x: 150, z: -125, r: 55, n: 'مكة: ساحة الكعبة' }, post1: { x: 135, z: -35, r: 12, n: 'نقطة مراقبة ١' }, post2: { x: -145, z: -105, r: 12, n: 'نقطة مراقبة ٢' }, post3: { x: 140, z: 150, r: 12, n: 'نقطة مراقبة ٣' }
};
function baseH(x, z) {
  let h = 2.6 * Math.sin(x * .031) * Math.cos(z * .027) + 1.4 * Math.sin(x * .07 + z * .05) + .7 * Math.sin(x * .13 - z * .11) + 3.2 * Math.sin(x * .012 + 1) * Math.sin(z * .015);
  const wx = 30 + 14 * Math.sin(z * .03);
  h -= 5.5 * Math.exp(-Math.pow((x - wx) / 9, 2)) * sm(-170, -90, z) * (1 - sm(60, 150, z));
  h += 16 * Math.exp(-(Math.pow((x + 92) / 20, 2) + Math.pow((z + 15) / 48, 2)));
  h += 7 * Math.exp(-(Math.pow((x - 130) / 25, 2) + Math.pow((z + 30) / 40, 2)));
  return h;
}
const flats = [[150, -125, 32, 52, .6], [0, 0, 42, 62, .6], [-75, 75, 24, 36, .6], [85, 45, 14, 26, -1.4], [70, 110, 20, 34, .4], [25, -135, 28, 44, .6]];
function getH(x, z) { let h = baseH(x, z); for (const [cx, cz, r0, r1, lv] of flats) { const t = 1 - sm(r0, r1, Math.hypot(x - cx, z - cz)); if (t > 0) h = h * (1 - t) + lv * t; } return h; }

// ================= renderer / scene / sky =================
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
let baseExp = .52, rampT = 1; const isMobile = matchMedia('(pointer:coarse)').matches; const maxPr = Math.min(devicePixelRatio, QF.pr); let pr = maxPr; renderer.setPixelRatio(pr);
renderer.shadowMap.enabled = QF.sh > 0; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .52;
$('#view').appendChild(renderer.domElement);
const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(70, 1, .1, 3000); scene.add(cam);
const sky = new Sky(); sky.scale.setScalar(2500); scene.add(sky);
const SU = sky.material.uniforms; SU.turbidity.value = 6; SU.rayleigh.value = 1.5; SU.mieCoefficient.value = .006; SU.mieDirectionalG.value = .82;
const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 32), THREE.MathUtils.degToRad(215)); SU.sunPosition.value.copy(sunDir);
{ const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(scene, 0, .1, 3000).texture; scene.environmentIntensity = .75; }
scene.fog = new THREE.FogExp2(0xcdb98f, .0024);
const sun = new THREE.DirectionalLight(0xfff0d6, 3.4); sun.castShadow = QF.sh > 0; sun.shadow.mapSize.set(QF.sh || 512, QF.sh || 512);
const sc = sun.shadow.camera; sc.left = -60; sc.right = 60; sc.top = 60; sc.bottom = -60; sc.near = 10; sc.far = 400; sun.shadow.bias = -.0003; sun.shadow.normalBias = .4;
scene.add(sun, sun.target);

// photographic HDRI sky (falls back to the physical Sky if the file cannot load)
new RGBELoader().load('tex/sky.hdr', tex => {
  tex.mapping = THREE.EquirectangularReflectionMapping;
  const d = tex.image.data, W = tex.image.width, H = tex.image.height, f16 = d instanceof Uint16Array, rd = i => f16 ? THREE.DataUtils.fromHalfFloat(d[i]) : d[i];
  let best = 0, bi = 0; for (let i = 0; i < W * H; i++) { const l = rd(i * 4) + rd(i * 4 + 1) + rd(i * 4 + 2); if (l > best) { best = l; bi = i; } }
  const r = Math.floor(bi / W), c = bi % W, el = (.5 - r / H) * Math.PI, ph = (c / W - .5) * Math.PI * 2;
  sunDir.set(Math.cos(el) * Math.cos(ph), Math.sin(el), Math.cos(el) * Math.sin(ph));
  const hr = Math.floor((.5 - 4 / 180) * H); let fr = 0, fg2 = 0, fb = 0; for (let x = 0; x < W; x++) { const k = (hr * W + x) * 4; fr += rd(k); fg2 += rd(k + 1); fb += rd(k + 2); }
  scene.fog.color.setRGB(fr / W, fg2 / W, fb / W); scene.fog.density = .0016;
  scene.remove(sky); scene.background = tex; scene.environment = new THREE.PMREMGenerator(renderer).fromEquirectangular(tex).texture; scene.environmentIntensity = 1.25; baseExp = .8; renderer.toneMappingExposure = baseExp * (rampT < 1 ? .4 : 1); sun.intensity = 3.2;
}, undefined, () => { });

// cinematic post: bloom, warm/teal grade, vignette, chromatic fringe, film grain
const composer = new EffectComposer(renderer); composer.addPass(new RenderPass(scene, cam));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), .2, .7, .93); composer.addPass(bloom);
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, time: { value: 0 } },
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `varying vec2 vUv;uniform sampler2D tDiffuse;uniform float time;
  float rnd(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
  void main(){vec2 c=vUv-.5;float d=dot(c,c);
   vec3 col=vec3(texture2D(tDiffuse,vUv+c*d*.006).r,texture2D(tDiffuse,vUv).g,texture2D(tDiffuse,vUv-c*d*.006).b);
   float l=dot(col,vec3(.2126,.7152,.0722));
   col=mix(col,col*vec3(.93,1.0,1.06),(1.-smoothstep(0.,.35,l))*.5);
   col*=mix(vec3(1.),vec3(1.07,1.0,.9),smoothstep(.5,1.6,l));
   col=(col-.18)*1.07+.18;
   col*=1.-smoothstep(.12,.62,d)*.5;
   col+=(rnd(vUv*vec2(1920.,1080.)+time)-.5)*.03;
   gl_FragColor=vec4(max(col,0.),1.);}`
});
composer.addPass(grade); composer.addPass(new OutputPass()); bloom.enabled = QF.bloom > 0;

// ================= terrain mesh =================
{
  const g = new THREE.PlaneGeometry(HALF * 2, HALF * 2, SEG, SEG); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, cols = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) p.setY(i, getH(p.getX(i), p.getZ(i)));
  g.computeVertexNormals(); const nr = g.attributes.normal;
  const sandA = new THREE.Color(0xe0c488), sandB = new THREE.Color(0xc79f5e), rock = new THREE.Color(0x8d7152), grass = new THREE.Color(0x818f4d), hard = new THREE.Color(0xc2ab84), dark = new THREE.Color(0x7a6040);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), h = p.getY(i), slope = 1 - nr.getY(i);
    const c = sandA.clone().lerp(sandB, .5 + .5 * Math.sin(x * .09 + z * .06) * Math.sin(z * .11));
    c.lerp(rock, clamp(sm(8, 18, h) * .8 + sm(.06, .25, slope) * .8, 0, 1)); c.lerp(dark, sm(-2, -5, h) * .5);
    if (Math.hypot(x, z) < 58) c.lerp(hard, .75 * (1 - sm(40, 58, Math.hypot(x, z))));
    c.lerp(grass, (1 - sm(14, 34, Math.hypot(x - POI.oasis.x, z - POI.oasis.z))) * .8);
    c.lerp(hard, (1 - sm(8, 18, Math.hypot(x - POI.wells.x, z - POI.wells.z))) * .6);
    c.lerp(new THREE.Color(0xffffff), .12); cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  T.sand.map.repeat.set(100, 100); T.sand.bump.repeat.set(100, 100);
  const terrMat = new THREE.MeshStandardMaterial({ map: T.sand.map, bumpMap: T.sand.bump, bumpScale: 4, vertexColors: true, roughness: 1 });
  photo(terrMat, 'aerial_sand', 110);
  const m = new THREE.Mesh(g, terrMat);
  m.receiveShadow = true; scene.add(m);
}
// distant mountains ring
{
  const N = 240, K = 6, pos = [], col = [], idx = [], rk = new THREE.Color(0x8a6c4e), sk = new THREE.Color(0xc9a672), hi = new THREE.Color(0x6f5640);
  for (let k = 0; k <= K; k++) for (let i = 0; i <= N; i++) {
    const a = i / N * Math.PI * 2, r = 205 + k * 52, t = k / K;
    const ridge = (14 + 70 * fbm(i / N, k * .13, 12, 4, 3)) * Math.pow(t, 1.25) + 18 * Math.abs(vnoise(i / N * 40, k, 40, 9) - .5) * t;
    pos.push(Math.cos(a) * r, -2 + ridge, Math.sin(a) * r);
    const c = sk.clone().lerp(rk, clamp(ridge / 30, 0, 1)).lerp(hi, clamp((ridge - 40) / 40, 0, 1)); col.push(c.r, c.g, c.b);
  }
  for (let k = 0; k < K; k++) for (let i = 0; i < N; i++) { const a = k * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  scene.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide })));
}

// ================= batching (static geometry merged per material) =================
const batch = new Map();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
function put(geo, mat, m4) { const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.applyMatrix4(m4); if (!batch.has(mat)) batch.set(mat, []); batch.get(mat).push(g); }
function root(x, y, z, ry) { return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(1, 1, 1)); }
function loc(P, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) { _e.set(rx, ry, rz); _q.setFromEuler(_e); _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz)); return new THREE.Matrix4().multiplyMatrices(P, _m); }
function finishBatches() { for (const [mat, arr] of batch) { const mesh = new THREE.Mesh(mergeGeometries(arr), mat); mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh); } batch.clear(); }
function boxG(w, h, d, t = 2) { const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, sc = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * sc[f][0] / t, uv.getY(k) * sc[f][1] / t); } return g; }
function cylG(rt, rb, h, seg = 8, t = 2) { const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1), uv = g.attributes.uv, su = Math.PI * 2 * Math.max(rt, rb) / t, sv = h / t; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv); return g; }
const jarG = new THREE.LatheGeometry([[0, 0], [.22, 0], [.38, .22], [.44, .5], [.34, .8], [.2, .93], [.27, 1.02], [.2, 1.04]].map(p => new THREE.Vector2(...p)), 14);
const stoneG = new THREE.IcosahedronGeometry(.5, 1); { const p = stoneG.attributes.position; for (let i = 0; i < p.count; i++) { const k = .8 + .35 * hash(p.getX(i) * 9, p.getY(i) * 9 + p.getZ(i) * 5); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); } stoneG.computeVertexNormals(); }

// ---------- palms (instanced, alpha-leaf fronds) ----------
const palmSpots = [], palmBase = [];
function palm(x, z, s = 1) { const ob = { x, z, hw: .5 * s, hd: .5 * s, rot: 0 }; OBST.push(ob); palmSpots.push([x, z, s, ob]); }
function finishPalms() {
  const tg = new THREE.CylinderGeometry(.24, .4, 8, 10, 12, true); tg.translate(0, 4, 0); { const p = tg.attributes.position, uv = tg.attributes.uv; for (let i = 0; i < p.count; i++) { const t = p.getY(i) / 8; p.setX(i, p.getX(i) + t * t * 1.1); uv.setXY(i, uv.getX(i) * 2.2, uv.getY(i) * 6); } tg.computeVertexNormals(); }
  const fr = [];
  for (let i = 0; i < 16; i++) {
    const g = new THREE.PlaneGeometry(1.5, 1, 3, 10), p = g.attributes.position;
    for (let j = 0; j < p.count; j++) { const s = p.getY(j) + .5, x = p.getX(j); p.setXYZ(j, x * (1 - .45 * s) + Math.sin(s * 5 + i) * .08, 2.9 * s - 2.7 * s * s + 8, 5.2 * s); }
    g.computeVertexNormals(); const e = i % 2 ? .35 : 0; g.rotateX(0); const m = new THREE.Matrix4().makeRotationY(i * 2.4 + rnd() * .4 + e); g.applyMatrix4(m); fr.push(g);
  }
  const cg = mergeGeometries(fr), N = palmSpots.length;
  const trunk = new THREE.InstancedMesh(tg, barkMat, N), crown = new THREE.InstancedMesh(cg, leafMat, N);
  crown.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafTex, alphaTest: .4 });
  const m = new THREE.Matrix4();
  palmSpots.forEach(([x, z, s], i) => { const ry = rnd() * 6.28; m.compose(new THREE.Vector3(x, getH(x, z), z), new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - .5) * .06, ry, (rnd() - .5) * .06)), new THREE.Vector3(s, s, s)); trunk.setMatrixAt(i, m); crown.setMatrixAt(i, m); palmBase[i] = m.clone(); });
  trunk.castShadow = crown.castShadow = true; trunk.receiveShadow = true; scene.add(trunk, crown); window.__palms = { trunk, crown };
}

// ---------- structures ----------
function tent(x, z, cloth, rot = 0, s = 1) { OBST.push({ x, z, hw: 2.1 * s, hd: 3 * s, rot });
  const sh = new THREE.Shape(); sh.moveTo(-2.1, 0); sh.lineTo(2.1, 0); sh.lineTo(.25, 1.9); sh.lineTo(-.25, 1.9); sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: 6, bevelEnabled: false }); g.translate(0, 0, -3);
  const P = root(x, getH(x, z), z, rot);
  put(g, cloth, loc(P, 0, .02, 0, 0, 0, 0, s));
  for (const sz of [-1, 1]) { put(cylG(.07, .07, 2.5, 6), woodMat, loc(P, 0, 1.15 * s, sz * 3 * s, 0, 0, 0, s)); put(cylG(.025, .025, 3.1, 4), barkMat, loc(P, 0, 1, sz * 4.4 * s, sz * 2.15, 0, 0, s)); }
  put(boxG(.6, .5, .5), clayMat, loc(P, 1.5 * s, .25, 3.4 * s));
}
function banner(x, z, color) {
  const y = getH(x, z), P = root(x, y, z, 0); put(cylG(.07, .09, 6.4, 6), woodMat, loc(P, 0, 3.2, 0));
  const g = new THREE.PlaneGeometry(2.4, 1.3, 10, 4); g.translate(1.2, 0, 0); const f = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: .8 }));
  f.position.set(x, y + 5.6, z); f.castShadow = true; scene.add(f); (banner.list ||= []).push({ f, base: Float32Array.from(g.attributes.position.array) });
}
function house(x, z, rot, kind, forceFl) {
  const w = 5 + rnd() * 4, d = 5 + rnd() * 4, fl = forceFl || (rnd() < .3 ? 2 : 1), h = 3.1 + (fl - 1) * 2.9, y0 = getH(x, z), P = root(x, y0, z, rot), stone = kind === 'stone';
  OBST.push({ x, z, hw: w / 2 + .15, hd: d / 2 + .15, rot });
  const wm = stone ? (rnd() < .5 ? stoneMat : stone2Mat) : (rnd() < .55 ? mudMat : plasterMat);
  put(boxG(w, h + 2.2, d), wm, loc(P, 0, h / 2 - 1.1, 0));
  put(boxG(w + .14, .7, d + .14), dirtMat, loc(P, 0, .15, 0));
  put(boxG(w - .05, .25, d - .05, 3), plasterMat, loc(P, 0, h + .05, 0));
  put(boxG(w + .3, .55, .35), wm, loc(P, 0, h + .33, d / 2)); put(boxG(w + .3, .55, .35), wm, loc(P, 0, h + .33, -d / 2));
  put(boxG(.35, .55, d + .3), wm, loc(P, w / 2, h + .33, 0)); put(boxG(.35, .55, d + .3), wm, loc(P, -w / 2, h + .33, 0));
  for (let i = 0; i < 3; i++) put(boxG(.4, .3, .4), wm, loc(P, -w / 2 + (i + .5) * w / 3, h + .75, d / 2));
  const nb = Math.max(3, Math.floor(d / 1.1)); for (let i = 0; i < nb; i++) put(cylG(.11, .11, w + .9, 7), barkMat, loc(P, 0, h - .4, -d / 2 + .6 + i * (d - 1.2) / (nb - 1), 0, 0, Math.PI / 2));
  const dx = -w * .15;
  put(boxG(1.1, 2.1, .12, 1.2), woodMat, loc(P, dx, 1.05, d / 2 + .02)); put(boxG(1.55, .26, .3, 1.2), woodMat, loc(P, dx, 2.25, d / 2 + .05));
  put(boxG(.2, 2.3, .3, 1.2), woodMat, loc(P, dx - .66, 1.15, d / 2 + .05)); put(boxG(.2, 2.3, .3, 1.2), woodMat, loc(P, dx + .66, 1.15, d / 2 + .05));
  put(boxG(.5, .5, .5), woodMat, loc(P, dx + .85, .25, d / 2 + .5));
  if (rnd() < .6) put(boxG(2.8, .07, 1.8, 1.2), AWN[Math.floor(rnd() * AWN.length)], loc(P, dx, 2.7, d / 2 + .9, .3));
  if (fl >= 2) { put(boxG(w * .7, .1, 1.1), woodMat, loc(P, 0, 3.1, d / 2 + .55)); put(boxG(w * .7, .06, .06), woodMat, loc(P, 0, 3.75, d / 2 + 1.05)); for (let k = 0; k < 6; k++) put(boxG(.05, .65, .05), woodMat, loc(P, -w * .33 + k * w * .132, 3.42, d / 2 + 1.05)); }
  const wins = Array.from({ length: fl }, (_, i) => 1.9 + i * 2.7); wins.forEach((wy, i) => { for (const wx of (i ? [w * .25] : [w * .27, -w * .35])) { put(boxG(.8, .9, .16), darkMat, loc(P, wx, wy, d / 2 + .02)); for (let k = -1; k <= 1; k++) put(boxG(.05, .9, .05), woodMat, loc(P, wx + k * .22, wy, d / 2 + .12)); put(boxG(.9, .06, .06), woodMat, loc(P, wx, wy, d / 2 + .12)); } });
  put(jarG, clayMat, loc(P, w * .3, 0, d / 2 + .7, 0, 0, 0, .9)); if (rnd() < .5) put(jarG, clayMat, loc(P, w * .3 + .8, 0, d / 2 + .9, 0, 0, 0, .65));
  if (fl >= 2) for (let i = 0; i < 6; i++) put(boxG(.9, (i + 1) * .5 + .3, .8), wm, loc(P, w / 2 + .6, ((i + 1) * .5 + .3) / 2 - .1, -d / 2 + .7 + i * .8));
  if (stone) for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let k = 0; k < 3 * fl + 2; k++) put(boxG(k % 2 ? .62 : .46, .6, k % 2 ? .46 : .62), stone2Mat, loc(P, sx * (w / 2), .3 + k * .98, sz * (d / 2)));
  if (rnd() < .35) for (let i = 0; i < 4; i++) put(cylG(.12, .12, 2.2, 6), barkMat, loc(P, w * .2, h + .35 + i * .22, -d * .25, 0, 0, Math.PI / 2));
}
function wallRun(x, z, len, rot, stone) { OBST.push({ x, z, hw: len / 2, hd: .35, rot }); const P = root(x, getH(x, z), z, rot); put(boxG(len, 1.9, .55), stone ? stoneMat : mudMat, loc(P, 0, .6, 0)); for (let i = 0; i < len / 1.4; i++) put(boxG(.5, .35, .6), stone ? stone2Mat : dirtMat, loc(P, -len / 2 + .7 + i * 1.4, 1.7, 0)); }
function village(cx, cz, r0, r1, n, avoid, sr) {
  let placed = 0, tries = 0; const spots = [];
  while (placed < n && tries++ < n * 50) {
    const a = rnd() * 6.283, r = r0 + rnd() * (r1 - r0), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    if (Math.abs(x) > 185 || Math.abs(z) > 185 || Math.hypot(x, z) < 62 || avoid(x, z) || spots.some(s => Math.hypot(s[0] - x, s[1] - z) < 12)) continue;
    spots.push([x, z]); const rot = Math.round(rnd() * 4) * Math.PI / 2 + (rnd() - .5) * .25; house(x, z, rot, rnd() < sr ? 'stone' : 'mud'); placed++;
    if (rnd() < .45) wallRun(x + Math.cos(rot) * 7, z + Math.sin(rot) * 7, 6 + rnd() * 5, rot, rnd() < sr);
    if (rnd() < .3) palm(x + 6, z - 6, .8);
  }
}
// mosque (mud-brick walls, palm-trunk colonnade, palm-thatch roof)
{
  const { x, z } = POI.mosque, P = root(x, getH(x, z), z, 0), H = 2.9;
  OBST.push({ x, z: z - 11, hw: 11.5, hd: .5, rot: 0 }, { x: x - 11, z, hw: .5, hd: 11.5, rot: 0 }, { x: x + 11, z, hw: .5, hd: 11.5, rot: 0 }, { x: x - 6.6, z: z + 11, hw: 4.9, hd: .5, rot: 0 }, { x: x + 6.6, z: z + 11, hw: 4.9, hd: .5, rot: 0 });
  put(boxG(22.8, H, .8), mudMat, loc(P, 0, H / 2, -11)); put(boxG(22.8, H, .8), mudMat, loc(P, 0, H / 2, 11));
  put(boxG(.8, H, 22.8), mudMat, loc(P, -11, H / 2, 0)); put(boxG(.8, H, 22.8), mudMat, loc(P, 11, H / 2, 0));
  put(boxG(9, H + .5, .8), mudMat, loc(P, -6.5, (H + .5) / 2, 11.01));
  for (const s of [[0, -11, 1], [0, 11, 1], [-11, 0, 0], [11, 0, 0]]) for (let i = 0; i < 16; i++) { const t = -10.5 + i * 1.4; put(boxG(.5, .5, .5), dirtMat, loc(P, s[2] ? t : s[0], H + .25, s[2] ? s[1] : t)); }
  for (let i = -4; i <= 4; i++) for (const rz of [-6.2, -2.4]) put(cylG(.22, .27, 3.7, 10), barkMat, loc(P, i * 2.4, 1.85, rz));
  for (let i = 0; i < 14; i++) put(cylG(.12, .12, 22.4, 8), barkMat, loc(P, 0, 3.78, -10.6 + i * .6 + 0, 0, 0, Math.PI / 2));
  put(boxG(22.4, .3, 8.8, 3), thatchMat, loc(P, 0, 4.05, -6.6)); put(boxG(22.8, .25, 1, 3), dirtMat, loc(P, 0, 4.2, -11));
  put(boxG(2.6, 2.4, .2, 1.2), woodMat, loc(P, 0, 1.2, 11)); put(boxG(3.1, .3, .4), woodMat, loc(P, 0, 2.55, 11)); put(boxG(.3, 2.6, .4), woodMat, loc(P, -1.5, 1.3, 11)); put(boxG(.3, 2.6, .4), woodMat, loc(P, 1.5, 1.3, 11));
  put(boxG(22, .08, 22, 4), plasterMat, loc(P, 0, .04, 0));
  for (let i = 0; i < 5; i++) put(boxG(1.4, .45, .45), mudMat, loc(P, -9 + i * 1.5, .22, 9.7)); // seating bench
  put(jarG, clayMat, loc(P, 7, 0, 7, 0, 0, 0, 1.2)); put(jarG, clayMat, loc(P, 8.2, 0, 7.4, 0, 0, 0, 1)); put(boxG(1.4, .45, 1.2), stone2Mat, loc(P, 6, .22, 4));
  banner(x + 14, z + 14, 0x2f8f5a);
  for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; tent(x + Math.cos(a) * 22, z + 25 + Math.sin(a) * 6, clothLight, a, .9); }
  palm(x - 17, z + 4, 1.1); palm(x + 17, z - 6, 1);
}
// wells
{
  const { x, z } = POI.wells;
  for (const [dx, dz] of [[0, 0], [12, 5], [-10, 9]]) {
    OBST.push({ x: x + dx, z: z + dz, hw: 2.1, hd: 2.1, rot: 0 }); const P = root(x + dx, getH(x + dx, z + dz), z + dz, 0);
    for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283; put(stoneG, stoneMat, loc(P, Math.cos(a) * 1.65, .38, Math.sin(a) * 1.65, 0, -a, 0, 1.25, .85, 1)); }
    for (let i = 0; i < 12; i++) { const a = (i + .5) / 12 * 6.283; put(stoneG, stone2Mat, loc(P, Math.cos(a) * 1.55, .95, Math.sin(a) * 1.55, 0, -a, 0, 1.0, .7, .9)); }
    const wg = new THREE.CircleGeometry(1.35, 18); wg.rotateX(-Math.PI / 2); put(wg, waterMat, loc(P, 0, .45, 0));
    for (const sx of [-1, 1]) put(cylG(.1, .12, 3.3, 7), barkMat, loc(P, sx * 2.1, 1.6, 0));
    put(cylG(.09, .09, 4.4, 7), barkMat, loc(P, 0, 3.25, 0, 0, 0, Math.PI / 2)); put(new THREE.TorusGeometry(.28, .06, 6, 14), woodMat, loc(P, 0, 3.0, 0));
    put(cylG(.02, .02, 2.2, 4), barkMat, loc(P, 0, 1.9, .05)); put(new THREE.CylinderGeometry(.24, .19, .38, 10, 1, true), woodMat, loc(P, 0, .95, .05));
  }
  const P = root(x + 6, getH(x + 6, z - 3), z - 3, .3); put(boxG(5, .45, 1.6), stoneMat, loc(P, 0, .22, 0)); put(boxG(5, .1, 1.2), waterMat, loc(P, 0, .5, 0));
}
for (let i = 0; i < 46; i++) { const a = rnd() * 6.28, r = 6 + rnd() * 24; palm(POI.oasis.x + Math.cos(a) * r, POI.oasis.z + Math.sin(a) * r, .8 + rnd() * .6); }
// enemy camp (abstract, no people)
for (let i = 0; i < 16; i++) tent(POI.foe.x + (i % 6 - 2.5) * 9, POI.foe.z + (Math.floor(i / 6) - 1) * 10 + rnd() * 3, clothDark, rnd() * 3, 1);
banner(POI.foe.x - 16, POI.foe.z + 14, 0x6a1f1f); banner(POI.foe.x + 14, POI.foe.z + 14, 0x6a1f1f);
// villages
village(POI.mosque.x, POI.mosque.z, 34, 80, 38, () => false, .35);
village(POI.oasis.x, POI.oasis.z, 36, 62, 16, () => false, .25);
village(POI.wells.x, POI.wells.z, 22, 42, 8, (x, z) => Math.hypot(x - POI.oasis.x, z - POI.oasis.z) < 36, .6);
village(-120, -90, 0, 30, 9, () => false, .9);
// acacia trees
for (let i = 0; i < 26; i++) {
  const x = (rnd() - .5) * 370, z = (rnd() - .5) * 370; if (Math.hypot(x, z) < 62) continue; const P = root(x, getH(x, z), z, rnd() * 6.28), s = .9 + rnd() * .8;
  put(cylG(.16 * s, .28 * s, 3.2 * s, 7), barkMat, loc(P, 0, 1.5 * s, 0, 0, 0, (rnd() - .5) * .25));
  for (let k = 0; k < 4; k++) { const sp = new THREE.SphereGeometry(2.1 * s, 10, 7); put(sp, acaciaMat, loc(P, (rnd() - .5) * 2.6 * s, 3.3 * s + rnd() * .5, (rnd() - .5) * 2.6 * s, 0, 0, 0, 1, .32, 1)); }
}
finishPalms();
// camels & horses
function limb(g, m, a, b, rt, rb) { const c = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, 1, 8), m); const d = new THREE.Vector3().subVectors(b, a), len = d.length(); c.scale.y = len; c.position.copy(a).addScaledVector(d, .5); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); g.add(c); }
function horse(x, z, rot = 0, col = 0x6b4630, sc = 1, blanket = 0x2f6f9a) {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: col, roughness: .65 }), dk = new THREE.MeshStandardMaterial({ color: 0x1a1008, roughness: .7 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(.42, 1.15, 6, 14), m); body.rotation.z = Math.PI / 2; body.position.y = 1.5; g.add(body);
  const neck = new THREE.Mesh(new THREE.CapsuleGeometry(.2, .75, 5, 10), m); neck.position.set(1.15, 2.05, 0); neck.rotation.z = -.7; g.add(neck);
  const head = new THREE.Mesh(new THREE.CapsuleGeometry(.14, .5, 5, 10), m); head.position.set(1.62, 2.42, 0); head.rotation.z = -1.15; g.add(head);
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.ConeGeometry(.05, .18, 5), m); e.position.set(1.42, 2.78, s * .09); g.add(e); }
  for (const [lx, lz] of [[.85, .2], [.85, -.2], [-.85, .2], [-.85, -.2]]) { limb(g, m, new THREE.Vector3(lx, 1.3, lz), new THREE.Vector3(lx + (lx < 0 ? -.05 : .05), .62, lz), .13, .09); limb(g, m, new THREE.Vector3(lx, .62, lz), new THREE.Vector3(lx, .08, lz), .07, .055); const hf = new THREE.Mesh(new THREE.CylinderGeometry(.075, .09, .1, 8), dk); hf.position.set(lx, .05, lz); g.add(hf); }
  const tail = new THREE.Mesh(new THREE.ConeGeometry(.12, .9, 6), dk); tail.position.set(-1.45, 1.3, 0); tail.rotation.z = .5; g.add(tail);
  const mane = new THREE.Mesh(new THREE.BoxGeometry(.06, .7, .1), dk); mane.position.set(1.0, 2.2, 0); mane.rotation.z = -.6; g.add(mane);
  const bl = new THREE.Mesh(new THREE.BoxGeometry(.8, .08, .95), new THREE.MeshStandardMaterial({ color: blanket, roughness: .9 })); bl.position.set(.1, 1.96, 0); g.add(bl);
  g.scale.setScalar(sc); g.rotation.y = rot; g.position.set(x, getH(x, z), z); g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); scene.add(g); return g;
}
function camel(x, z, rot) { OBST.push({ x, z, hw: 1.5, hd: 1.0, rot });
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0xb48c58, roughness: .9 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(.55, 1.6, 6, 14), m); body.rotation.z = Math.PI / 2; body.position.y = 1.7; g.add(body);
  const hump = new THREE.Mesh(new THREE.SphereGeometry(.55, 12, 10), m); hump.position.set(-.2, 2.4, 0); hump.scale.y = 1.1; g.add(hump);
  limb(g, m, new THREE.Vector3(1.3, 1.9, 0), new THREE.Vector3(1.75, 2.7, 0), .22, .16); limb(g, m, new THREE.Vector3(1.75, 2.7, 0), new THREE.Vector3(2.15, 3.15, 0), .17, .13);
  const head = new THREE.Mesh(new THREE.CapsuleGeometry(.14, .45, 5, 10), m); head.position.set(2.45, 3.1, 0); head.rotation.z = -1.3; g.add(head);
  for (const [lx, lz] of [[1, .35], [1, -.35], [-1, .35], [-1, -.35]]) { limb(g, m, new THREE.Vector3(lx, 1.5, lz), new THREE.Vector3(lx, .6, lz), .14, .1); limb(g, m, new THREE.Vector3(lx, .6, lz), new THREE.Vector3(lx, .06, lz), .09, .13); }
  g.rotation.y = rot; g.position.set(x, getH(x, z), z); g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); scene.add(g); MOUNTS_EARLY.push({ g, base: rot, kind: "camel" });
}
const horses = [horse(-64, 56, .6), horse(-60, 53, 2.3, 0x3a2a1c, 1, 0x8a2f2f)];
for (let i = 0; i < 6; i++) camel(-48 + i * 5.5, 93 + (i % 2) * 5, 1.2 + i * .3);
finishBatches();

// ---------- scattered ground detail (instanced) ----------
function scatter(geo, mat, n, filter, scMin, scMax, yOff = 0, shadow = false) {
  const im = new THREE.InstancedMesh(geo, mat, n), m = new THREE.Matrix4(); let i = 0, tries = 0;
  while (i < n && tries++ < n * 30) { const x = (rnd() - .5) * 380, z = (rnd() - .5) * 380; if (!filter(x, z)) continue; const s = scMin + rnd() * (scMax - scMin), sy = s * (.6 + rnd() * .6); m.compose(new THREE.Vector3(x, getH(x, z) + yOff * sy, z), new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - .5) * .4, rnd() * 6.28, (rnd() - .5) * .4)), new THREE.Vector3(s, sy, s)); im.setMatrixAt(i++, m); }
  im.count = i; im.castShadow = shadow; im.receiveShadow = true; scene.add(im); return im;
}
const rockG = new THREE.IcosahedronGeometry(1, 2); { const p = rockG.attributes.position; for (let i = 0; i < p.count; i++) { const k = .75 + .5 * vnoise(p.getX(i) * 2 + 9, p.getY(i) * 2 + p.getZ(i) * 2, 64, 4); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); } rockG.computeVertexNormals(); }
const open = (x, z) => Math.hypot(x, z) > 58 && !Object.values(POI).some(p => p !== POI.field && Math.hypot(x - p.x, z - p.z) < p.r);
scatter(rockG, rockMat, Math.round(120 * QF.scatter), open, .5, 2.6, .3, true);
const tuftG = mergeGeometries(Array.from({ length: 7 }, (_, i) => { const g = new THREE.ConeGeometry(.05, .8, 4); g.translate(0, .4, 0); g.rotateZ((i - 3) * .2); g.rotateY(i * 1.1); return g; }).map(g => g.toNonIndexed()));
scatter(tuftG, new THREE.MeshStandardMaterial({ color: 0x8c8442, roughness: 1, side: THREE.DoubleSide }), Math.round(1400 * QF.scatter), open, .8, 1.8);
scatter(new THREE.IcosahedronGeometry(.7, 1), new THREE.MeshStandardMaterial({ color: 0x6f7541, roughness: 1 }), Math.round(260 * QF.scatter), open, .7, 1.6, .25);

// ================= formation on the field =================
const UCOL = { front: 0x5a8fd6, archer: 0xe6c23e, flank: 0x58c07d, reserve: 0xa874e8, cav: 0xe8834e };
const fg = new THREE.Group(); scene.add(fg);
const shieldShape = (() => { const s = new THREE.Shape(); s.moveTo(-1.1, 1.2); s.lineTo(1.1, 1.2); s.lineTo(1.1, -.2); s.quadraticCurveTo(1.1, -1.2, 0, -1.6); s.quadraticCurveTo(-1.1, -1.2, -1.1, -.2); s.closePath(); return s; })();
const shieldG = new THREE.ExtrudeGeometry(shieldShape, { depth: .16, bevelEnabled: true, bevelSize: .06, bevelThickness: .05, bevelSegments: 2 });
const bowG = new THREE.TorusGeometry(1.1, .07, 8, 22, Math.PI);
const DEFAULT = [[3, 4, 'front'], [3, 5, 'front'], [3, 1, 'front'], [3, 2, 'front'], [3, 8, 'front'], [3, 3, 'front'], [3, 6, 'front'], [4, 4, 'archer'], [4, 1, 'archer'], [4, 8, 'archer'], [3, 0, 'flank'], [3, 9, 'flank'], [6, 4, 'reserve'], [6, 5, 'reserve']];
function unit(t, enemy) {
  const g = new THREE.Group(), col = enemy ? 0x7a2a2a : UCOL[t], pm = new THREE.MeshStandardMaterial({ color: col, roughness: .5, metalness: .25 }), met = new THREE.MeshStandardMaterial({ color: 0xcfc3a0, roughness: .35, metalness: .85 });
  if (t === 'front') { const s = new THREE.Mesh(shieldG, pm); s.scale.setScalar(.85); s.position.y = 1.5; g.add(s); const b = new THREE.Mesh(new THREE.SphereGeometry(.28, 12, 8), met); b.position.set(0, 1.9, .2); g.add(b); const p = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, 4.6, 6), woodMat); p.position.set(0, 2.3, -.3); g.add(p); }
  else if (t === 'archer') { const b = new THREE.Mesh(bowG, pm); b.rotation.z = -Math.PI / 2; b.position.set(0, 1.6, 0); g.add(b); const st = new THREE.Mesh(new THREE.CylinderGeometry(.015, .015, 2.2, 4), met); st.position.set(-.0, 1.6, 0); st.rotation.set(0, 0, 0); g.add(st); const q = new THREE.Mesh(new THREE.CylinderGeometry(.18, .15, .9, 8), pm); q.position.set(.9, .7, -.3); g.add(q); }
  else if (t === 'flank') { const p = new THREE.Mesh(new THREE.CylinderGeometry(.06, .07, 4.4, 6), woodMat); p.position.y = 2.2; g.add(p); const f = new THREE.Mesh(new THREE.ConeGeometry(.7, 2.2, 3), pm); f.rotation.z = -Math.PI / 2; f.position.set(1.1, 3.7, 0); g.add(f); }
  else if (t === 'reserve') { const o = new THREE.Mesh(new THREE.OctahedronGeometry(1.2), pm); o.position.y = 1.6; g.add(o); const r = new THREE.Mesh(new THREE.TorusGeometry(1.6, .06, 6, 24), met); r.rotation.x = Math.PI / 2; r.position.y = .1; g.add(r); }
  else { const h = horse(0, 0, 0, 0x7a4a2a, .85, col); scene.remove(h); h.position.set(0, 0, 0); g.add(h); }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; } }); return g;
}
function buildFormation() {
  fg.clear(); let list = [], from = 'اقتراح افتراضي';
  try { const g = JSON.parse(localStorage.getItem('bd_grid') || 'null'); if (g && Object.keys(g).length) { list = Object.entries(g).map(([k, t]) => { const [r, c] = k.split(',').map(Number); return [r, c, t]; }); from = 'صفوفك من المصمّم'; } } catch (e) { }
  if (!list.length) list = DEFAULT; const mk = $('#fmsrc'); if (mk) mk.textContent = from;
  for (const [r, c, t] of list) { const x = (c - 4.5) * 6.2, z = (r - 3) * 6.5 + 2, u = unit(t, false); u.position.set(x, getH(x, z), z); fg.add(u); }
  for (let c = 0; c < 10; c += 2) { const x = (c - 4.5) * 6.2, z = -26, u = unit('front', true); u.position.set(x, getH(x, z), z); u.rotation.y = Math.PI; fg.add(u); }
}
buildFormation();

// dust
const dustN = QF.dust, dpos = new Float32Array(dustN * 3); for (let i = 0; i < dustN; i++) { dpos[i * 3] = (Math.random() - .5) * 120; dpos[i * 3 + 1] = Math.random() * 18; dpos[i * 3 + 2] = (Math.random() - .5) * 120; }
const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
const dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xe8d4a0, size: .2, transparent: true, opacity: .45, depthWrite: false })); scene.add(dust);

// ================= player =================
const P = { x: -55, z: 62, y: 0, vy: 0, yaw: 2.15, pitch: 0, stam: 100, ground: true };
let started = false; const keys = {};
addEventListener('keydown', e => { keys[e.code] = true; if (e.code === 'KeyM') $('#mm').classList.toggle('big'); if (e.code === 'KeyR') buildFormation(); });
addEventListener('keyup', e => keys[e.code] = false);
document.addEventListener('mousemove', e => { if (document.pointerLockElement) { P.yaw -= e.movementX * .0022; P.pitch = clamp(P.pitch - e.movementY * .0022, -1.4, 1.4); } });
const begin = () => { started = true; rampT = 0; document.body.classList.add("started"); renderer.domElement.requestPointerLock?.()?.catch?.(() => { }); startWind(); };
$('#go').onclick = () => { $('#intro').style.display = 'none'; if (window.playCine) window.playCine('video/dawn.mp4', 'فجر على كثبان شبه الجزيرة', begin); else begin(); };
renderer.domElement.addEventListener('click', () => { if (started && !document.pointerLockElement) renderer.domElement.requestPointerLock?.()?.catch?.(() => { }); });
let AC;
function startWind() { try { AC = new (window.AudioContext || window.webkitAudioContext)(); const b = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(), l = AC.createOscillator(), lg = AC.createGain(); s.buffer = b; s.loop = true; f.type = 'bandpass'; f.frequency.value = 360; f.Q.value = .7; g.gain.value = 0; l.frequency.value = .12; s.connect(f); f.connect(g); g.connect(AC.destination); s.start(); l.start(); const pulse = () => { const t0 = AC.currentTime; g.gain.cancelScheduledValues(t0); g.gain.setValueAtTime(g.gain.value, t0); g.gain.linearRampToValueAtTime(.1, t0 + 2); g.gain.linearRampToValueAtTime(.1, t0 + 6); g.gain.linearRampToValueAtTime(0, t0 + 9); setTimeout(pulse, (9 + 20 + Math.random() * 25) * 1000); }; pulse(); } catch (e) { } }

// ================= HUD =================
const mmc = $('#mmc'), mx = mmc.getContext('2d'), off = document.createElement('canvas'); off.width = off.height = 160;
{ const o = off.getContext('2d'), img = o.createImageData(160, 160); for (let j = 0; j < 160; j++) for (let i = 0; i < 160; i++) { const h = getH((i / 160 - .5) * HALF * 2, (j / 160 - .5) * HALF * 2), v = clamp(150 + h * 6, 90, 255), k = (j * 160 + i) * 4; img.data[k] = v; img.data[k + 1] = v * .86; img.data[k + 2] = v * .6; img.data[k + 3] = 255; } o.putImageData(img, 0, 0); }
function drawMap() {
  const S = mmc.width, w2m = v => (v / (HALF * 2) + .5) * S; mx.clearRect(0, 0, S, S); mx.imageSmoothingEnabled = false; mx.drawImage(off, 0, 0, S, S); mx.font = '14px sans-serif'; mx.textAlign = 'center';
  for (const k in POI) { const p = POI[k]; mx.fillStyle = k === 'foe' ? '#a33' : k === 'mosque' ? '#1d8a4f' : k === 'wells' ? '#1b6a8a' : '#fff'; mx.beginPath(); mx.arc(w2m(p.x), w2m(p.z), 5, 0, 7); mx.fill(); if ($('#mm').classList.contains('big')) { mx.fillStyle = '#000'; mx.fillText(p.n, w2m(p.x), w2m(p.z) - 9); } }
  for (const v of ents.vols) { mx.fillStyle = "#fff"; mx.beginPath(); mx.arc(w2m(v.x), w2m(v.z), 4, 0, 7); mx.fill(); }
  for (const e of ents.enemies) { mx.fillStyle = "#d33"; mx.beginPath(); mx.arc(w2m(e.g.position.x), w2m(e.g.position.z), 4, 0, 7); mx.fill(); }
  { let nb = null, nd2 = 1e9; for (const e of ents.enemies) { if (e.st === "flee") continue; const d = Math.hypot(e.g.position.x - P.x, e.g.position.z - P.z); if (d < nd2) { nd2 = d; nb = e; } } if (nb) { mx.strokeStyle = "#ff6a5a"; mx.lineWidth = 2; mx.setLineDash([6, 5]); mx.beginPath(); mx.moveTo(w2m(P.x), w2m(P.z)); mx.lineTo(w2m(nb.g.position.x), w2m(nb.g.position.z)); mx.stroke(); mx.setLineDash([]); } }
  for (const s of ents.slots) if (!s.built) { mx.fillStyle = "#ffd24a"; mx.beginPath(); mx.arc(w2m(s.x), w2m(s.z), 5, 0, 7); mx.fill(); }
  for (const tg of targets) { mx.fillStyle = "#ffd24a"; mx.beginPath(); mx.arc(w2m(tg.x), w2m(tg.z), tg.kind === "visit" ? 7 : 4, 0, 7); mx.fill(); }
  mx.save(); mx.translate(w2m(P.x), w2m(P.z)); mx.rotate(-P.yaw + Math.PI); mx.fillStyle = '#ffd24a'; mx.beginPath(); mx.moveTo(0, -10); mx.lineTo(6, 8); mx.lineTo(-6, 8); mx.closePath(); mx.fill(); mx.restore();
}
function hud(fps) {
  const deg = ((-P.yaw * 180 / Math.PI) % 360 + 360) % 360, names = ['شمال', 'شمال شرق', 'شرق', 'جنوب شرق', 'جنوب', 'جنوب غرب', 'غرب', 'شمال غرب'];
  $('#comp').textContent = names[Math.round(deg / 45) % 8] + ' ' + Math.round(deg) + '°'; $('#fps').textContent = fps + ' إطار/ث'; $('#stam').style.width = P.stam + '%';
  let near = 'صحراء مفتوحة', nd = 1e9; for (const k in POI) { const p = POI[k], d = Math.hypot(P.x - p.x, P.z - p.z); if (d < p.r && d < nd) { nd = d; near = p.n; } } $('#area').textContent = near;
}

// ================= final scene: the entry into Makkah (no person is depicted; presence is carried by light, banners, sound) =================
const KX = 150, KZ = -125, FZ0 = 72, FZ1 = -96, FV = (FZ0 - FZ1) / 27;
const kaaba = new THREE.Group();
{
  const dark = new THREE.MeshStandardMaterial({ color: 0x0e0e10, roughness: .55 }), gold = new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: .35, metalness: .7 }), stoneF = new THREE.MeshStandardMaterial({ color: 0xa89d86, roughness: .95 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(12, 13, 11), dark); body.position.y = 6.5; kaaba.add(body);
  const cv = document.createElement("canvas"); cv.width = 512; cv.height = 64; { const c = cv.getContext("2d"); c.fillStyle = "#c9a24a"; c.fillRect(0, 0, 512, 64); for (let i = 0; i < 9; i++) { const cx = i * 64 + 32; c.fillStyle = "#2a1c0a"; c.beginPath(); c.moveTo(cx, 6); c.lineTo(cx + 30, 32); c.lineTo(cx, 58); c.lineTo(cx - 30, 32); c.closePath(); c.fill(); c.fillStyle = "#d8b45a"; c.beginPath(); c.moveTo(cx, 16); c.lineTo(cx + 18, 32); c.lineTo(cx, 48); c.lineTo(cx - 18, 32); c.closePath(); c.fill(); } c.fillStyle = "#8a6a22"; c.fillRect(0, 0, 512, 5); c.fillRect(0, 59, 512, 5); }
  const bt = new THREE.CanvasTexture(cv); bt.wrapS = bt.wrapT = THREE.RepeatWrapping; bt.repeat.set(3, 1); bt.colorSpace = THREE.SRGBColorSpace;
  const band = new THREE.Mesh(new THREE.BoxGeometry(12.08, 1.5, 11.08), new THREE.MeshStandardMaterial({ map: bt, roughness: .5, metalness: .3 })); band.position.y = 9.2; kaaba.add(band);
  const band2 = new THREE.Mesh(new THREE.BoxGeometry(12.06, .38, 11.06), gold); band2.position.y = 3.0; kaaba.add(band2);
  const roofK = new THREE.Mesh(new THREE.BoxGeometry(12.1, .3, 11.1), new THREE.MeshStandardMaterial({ color: 0x8a6f4c, roughness: .95 })); roofK.position.y = 13.1; kaaba.add(roofK);
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(13.2, .9, 12.2), stone2Mat); plinth.position.y = .45; kaaba.add(plinth);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 48), stoneF); floor.rotation.x = -Math.PI / 2; floor.position.y = .08; floor.receiveShadow = true; kaaba.add(floor);
  for (let i = 0; i < 28; i++) { const a = i / 28 * 6.283, p = new THREE.Mesh(new THREE.CylinderGeometry(.18, .18, 1.1, 6), gold); p.position.set(Math.cos(a) * 17, .6, Math.sin(a) * 17); kaaba.add(p); }
  kaaba.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); kaaba.position.set(KX, getH(KX, KZ), KZ); scene.add(kaaba); OBST.push({ x: KX, z: KZ, hw: 6.8, hd: 6.3, rot: 0 });
}
// مكة القديمة حول الكعبة: بيوت من اللبن بطابقين وثلاثة، تُوجَّه نحو المطاف، مع ترك طريق الدخول مفتوحاً
for (let i = 0; i < 52; i++) {
  const a = i / 52 * Math.PI * 2 + rnd() * .1, r = 42 + rnd() * 40, x = KX + Math.cos(a) * r, z = KZ + Math.sin(a) * r * .9;
  if (Math.abs(x - KX) < 20 && z > KZ + 8) continue; if (Math.abs(x) > 188 || Math.abs(z) > 188) continue;
  house(x, z, Math.atan2(KX - x, KZ - z), rnd() < .25 ? "stone" : "mud", z < KZ ? 3 : (rnd() < .5 ? 2 : 1));
}
// أسواق وظلال وحشود وحيوانات في ساحة مكة
for (let i = 0; i < 22; i++) {
  const a = i / 22 * Math.PI * 2 + .15, r = 26 + (i % 3) * 5, x = KX + Math.cos(a) * r, z = KZ + Math.sin(a) * r * .9; if (Math.abs(x - KX) < 12 && z > KZ + 6) continue;
  const _o = OBST.push({ x, z, hw: 2.1, hd: 1.4, rot: Math.atan2(KX - x, KZ - z) }), P0 = root(x, getH(x, z), z, Math.atan2(KX - x, KZ - z)), aw = AWN[i % AWN.length];
  for (const [px, pz] of [[-1.8, -1.2], [1.8, -1.2], [-1.8, 1.2], [1.8, 1.2]]) put(cylG(.07, .07, 2.7, 6), woodMat, loc(P0, px, 1.35, pz));
  put(boxG(4, .12, 3.2, 1.5), aw, loc(P0, 0, 2.8, 0, .12)); put(boxG(3, .8, 1.1), woodMat, loc(P0, 0, .4, .4));
  for (let k = 0; k < 4; k++) put(jarG, clayMat, loc(P0, -1.1 + k * .75, .8, .4, 0, 0, 0, .5)); put(boxG(.9, .35, .9), mudMat, loc(P0, 1.2, .18, -.8));
}
finishBatches();
for (let i = 0; i < 5; i++) { const a = i * 1.3 + .4, x = KX + Math.cos(a) * 36, z = KZ + Math.sin(a) * 30; if (z > KZ + 12 && Math.abs(x - KX) < 22) continue; camel(x, z, a + 1.5); }
for (let i = 0; i < 4; i++) { const a = i * 1.7 + 1.0, x = KX + Math.cos(a) * 33, z = KZ + Math.sin(a) * 27, d = buildHorse(i % 2 ? 0x8a8a84 : 0x7a5a3a, 0x2a2a28, false); d.scale.setScalar(.78); d.position.set(x, getH(x, z), z); d.rotation.y = a * 2; scene.add(d); MOUNTS_EARLY.push({ g: d, base: 0, kind: "donkey" }); }
const CROWD_N = Math.max(8, Math.round(90 * QF.crowd)), crowdGeos = [];
{ const cp = (geo, color, x, y, z, rz = 0) => { const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rz)), new THREE.Vector3(1, 1, 1))); const c = new THREE.Color(color), arr = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < arr.length; i += 3) { arr[i] = c.r; arr[i + 1] = c.g; arr[i + 2] = c.b; } g.setAttribute("color", new THREE.BufferAttribute(arr, 3)); crowdGeos.push(g); };
  cp(new THREE.CylinderGeometry(.3, .46, 1.45, 10), 0xffffff, 0, .95, 0); for (const sg of [-1, 1]) cp(new THREE.CapsuleGeometry(.09, .6, 3, 6), 0xffffff, sg * .41, 1.18, 0, sg * .2);
  cp(new THREE.SphereGeometry(.21, 10, 8), 0xc99a6b, 0, 1.95, 0); cp(new THREE.TorusGeometry(.22, .09, 6, 12).rotateX(Math.PI / 2), 0xf0ece0, 0, 2.08, 0); }
const crowd = new THREE.InstancedMesh(mergeGeometries(crowdGeos), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 }), CROWD_N); crowd.castShadow = true; crowd.frustumCulled = false; scene.add(crowd);
const crowdData = [], PAL = [0xf3efe4, 0xf3efe4, 0xf3efe4, 0xe3d6b8, 0xb89a6a, 0x8a8a84, 0x5a3f2a, 0x7a2a22];
for (let i = 0; i < CROWD_N; i++) { const circ = i < CROWD_N * .62; crowdData.push({ circ, r: 17 + rnd() * 12, a: rnd() * 6.283, sp: .05 + rnd() * .06, bx: KX + (rnd() - .5) * 70, bz: KZ + 14 + rnd() * 34, dx: rnd() - .5, dz: rnd() - .5, ph: rnd() * 6.28 }); crowd.setColorAt(i, new THREE.Color(PAL[Math.floor(rnd() * PAL.length)])); }
const _cm = new THREE.Matrix4(), _cq = new THREE.Quaternion(), _ce = new THREE.Euler(), _cp = new THREE.Vector3(), _cs = new THREE.Vector3(1, 1, 1);
function crowdPose(c, x, z, hd, t, dt, inst, i) {
  let rx = 0, lift = Math.abs(Math.sin(t * 3 + c.ph)) * .04;
  if (c.hurt > 0) { c.hurt -= dt; x = c.fx; z = c.fz; rx = -1.45 * Math.max(0, Math.min(1, (3.4 - c.hurt) * 5, c.hurt * 2)); lift = .12 * (rx / -1.45); if (c.hurt <= 0) c.hp = 100; } else { c.x = x; c.z = z; }
  _ce.set(rx, hd, 0, "YXZ"); _cq.setFromEuler(_ce); _cp.set(x, getH(x, z) + lift, z); _cm.compose(_cp, _cq, _cs); inst.setMatrixAt(i, _cm);
}
function townTick(dt, t) {
  if (Math.hypot(P.x - KX, P.z - KZ) > 170) { crowd.visible = false; return; } crowd.visible = true;
  for (let i = 0; i < CROWD_N; i++) { const c = crowdData[i]; let x, z, hd;
    if (c.circ) { const an = c.a + t * c.sp; x = KX + Math.cos(an) * c.r; z = KZ + Math.sin(an) * c.r * .9; hd = Math.atan2(-Math.sin(an), Math.cos(an) * .9) + Math.PI / 2; }
    else { const k = Math.sin(t * .15 + c.ph); x = c.bx + c.dx * 14 * k; z = c.bz + c.dz * 14 * k; hd = Math.atan2(c.dx * Math.cos(t * .15 + c.ph), c.dz * Math.cos(t * .15 + c.ph)); }
    crowdPose(c, x, z, hd, t, dt, crowd, i); }
  crowd.instanceMatrix.needsUpdate = true;
}
window.__townTick = townTick;
// المدينة المنورة بالأجواء نفسها: بيوت أكثف بطوابق، أسواق، حشود، جمال وحمير
const MX = POI.mosque.x, MZ = POI.mosque.z;
for (let i = 0; i < 46; i++) {
  const a = i / 46 * Math.PI * 2 + rnd() * .12, r = 30 + rnd() * 38, x = MX + Math.cos(a) * r, z = MZ + Math.sin(a) * r * .9;
  if (Math.hypot(x, z) < 62 || Math.abs(x) > 188 || Math.abs(z) > 188 || Math.hypot(x - MX, z - MZ) < 28) continue;
  house(x, z, Math.atan2(MX - x, MZ - z), rnd() < .3 ? "stone" : "mud", rnd() < .45 ? 3 : (rnd() < .6 ? 2 : 1));
}
for (let i = 0; i < 20; i++) {
  const a = i / 20 * Math.PI * 2 + .3, r = 34 + (i % 3) * 5, x = MX + Math.cos(a) * r, z = MZ + Math.sin(a) * r * .9; if (Math.hypot(x, z) < 62) continue;
  const _o = OBST.push({ x, z, hw: 2.1, hd: 1.4, rot: Math.atan2(MX - x, MZ - z) }), P0 = root(x, getH(x, z), z, Math.atan2(MX - x, MZ - z)), aw = AWN[(i + 2) % AWN.length];
  for (const [px, pz] of [[-1.8, -1.2], [1.8, -1.2], [-1.8, 1.2], [1.8, 1.2]]) put(cylG(.07, .07, 2.7, 6), woodMat, loc(P0, px, 1.35, pz));
  put(boxG(4, .12, 3.2, 1.5), aw, loc(P0, 0, 2.8, 0, .12)); put(boxG(3, .8, 1.1), woodMat, loc(P0, 0, .4, .4));
  for (let k = 0; k < 4; k++) put(jarG, clayMat, loc(P0, -1.1 + k * .75, .8, .4, 0, 0, 0, .5)); put(boxG(.9, .35, .9), mudMat, loc(P0, 1.2, .18, -.8));
}
finishBatches();
for (let i = 0; i < 4; i++) { const a = i * 1.6 + .7, x = MX + Math.cos(a) * 44, z = MZ + Math.sin(a) * 38; camel(x, z, a + 1.2); }
for (let i = 0; i < 3; i++) { const a = i * 2.1 + .2, x = MX + Math.cos(a) * 40, z = MZ + Math.sin(a) * 34, d = buildHorse(i % 2 ? 0x8a8a84 : 0x7a5a3a, 0x2a2a28, false); d.scale.setScalar(.78); d.position.set(x, getH(x, z), z); d.rotation.y = a * 2; scene.add(d); MOUNTS_EARLY.push({ g: d, base: 0, kind: "donkey" }); }
const C2N = Math.max(8, Math.round(80 * QF.crowd));
const crowd2 = new THREE.InstancedMesh(crowd.geometry, crowd.material, C2N); crowd2.castShadow = true; crowd2.frustumCulled = false; scene.add(crowd2);
const crowd2Data = [];
for (let i = 0; i < C2N; i++) { let bx = MX + (rnd() - .5) * 100, bz = MZ + (rnd() - .5) * 90; if (Math.hypot(bx - MX, bz - MZ) < 20) { bx += 24; bz += 20; } crowd2Data.push({ bx, bz, dx: rnd() - .5, dz: rnd() - .5, ph: rnd() * 6.28 }); crowd2.setColorAt(i, new THREE.Color(PAL[Math.floor(rnd() * PAL.length)])); }
window.__townTick2 = (dt, t) => {
  if (Math.hypot(P.x - MX, P.z - MZ) > 170) { crowd2.visible = false; return; } crowd2.visible = true;
  for (let i = 0; i < C2N; i++) { const c = crowd2Data[i], k = Math.sin(t * .14 + c.ph), x = c.bx + c.dx * 16 * k, z = c.bz + c.dz * 16 * k, hd = Math.atan2(c.dx * Math.cos(t * .14 + c.ph), c.dz * Math.cos(t * .14 + c.ph));
    crowdPose(c, x, z, hd, t, dt, crowd2, i); }
  crowd2.instanceMatrix.needsUpdate = true;
};
const army = new THREE.Group(); scene.add(army); army.visible = false;
const armyUnits = [];
{
  const cols = [[-9, 'front'], [-3, 'flank'], [3, 'archer'], [9, 'front']];
  for (let r = 0; r < 14; r++) for (const [cx, t0] of cols) { const t = (r % 4 === 3 && Math.abs(cx) === 3) ? 'flank' : t0, u = unit(t, false); u.position.set(cx + (rnd() - .5) * .6, 0, r * 7.2 + 8); u.rotation.y = Math.PI; army.add(u); armyUnits.push(u); }
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(.09, .11, 9, 8), woodMat); pole.position.set(0, 4.5, 0); army.add(pole);
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.4, 10, 4), new THREE.MeshStandardMaterial({ color: 0x2f8f5a, side: THREE.DoubleSide, roughness: .8 })); fl.geometry.translate(2.1, 0, 0); fl.position.set(0, 7.6, 0); army.add(fl); army.userData.flag = { fl, base: Float32Array.from(fl.geometry.attributes.position.array) };
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.4, 4, 40, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: .06, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); beam.position.set(0, 20, -4); army.add(beam);
  const lamp = new THREE.PointLight(0xffe0a0, 60, 28); lamp.position.set(0, 4, -3); army.add(lamp);
}
const fath = { active: false, t: 0 }, capEl = document.createElement('div');
capEl.style.cssText = 'position:fixed;left:0;right:0;bottom:11%;text-align:center;color:#f6ead0;font:26px "Segoe UI",Tahoma,sans-serif;text-shadow:0 2px 10px #000;z-index:20;opacity:0;transition:opacity 1s;pointer-events:none'; document.body.appendChild(capEl);
const bars = document.createElement('div'); bars.style.cssText = 'position:fixed;inset:0;z-index:15;pointer-events:none;border-top:9vh solid #000;border-bottom:9vh solid #000;opacity:0;transition:opacity .8s'; document.body.appendChild(bars);
const CAPS = [[1, 'بعد سنين من الصبر والأذى…'], [8, 'تعود الجماعة إلى حيث بدأت'], [15, 'لا تهديد ولا ثأر: ثبات وسكينة'], [22, 'الصف مهيب، والقلوب خاشعة'], [29, 'ودخلوا مكة بالعفو والمرحمة']];
const kf = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
let fathBeat = 0;
function fathAudio(t) { if (!AC) return; const n = Math.floor(t / .95); if (n > fathBeat && n % 10 < 4) { fathBeat = n; const o = AC.createOscillator(), g = AC.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(95, AC.currentTime); o.frequency.exponentialRampToValueAtTime(42, AC.currentTime + .4); g.gain.setValueAtTime(.35 * Math.min(1, t / 8), AC.currentTime); g.gain.exponentialRampToValueAtTime(.001, AC.currentTime + .5); o.connect(g); g.connect(AC.destination); o.start(); o.stop(AC.currentTime + .55); } }
function startFath() {
  $('#intro').style.display = 'none'; try { if (!AC) startWind(); } catch (e) { } document.body.classList.add('cine'); started = false; fath.active = true; fath.t = 0; fathBeat = 0; army.visible = true; bloom.strength = .07; bars.style.opacity = 1; baseExp = .85; renderer.toneMappingExposure = baseExp;
}
function endFath() { bloom.strength = .2; capEl.style.opacity = 0; const f = document.createElement('div'); f.style.cssText = 'position:fixed;inset:0;background:#000;z-index:30;opacity:0;transition:opacity 1.6s;display:flex;align-items:center;justify-content:center;color:#f3e8d0;font:600 34px "Segoe UI",Tahoma,sans-serif'; f.textContent = 'النهاية'; document.body.appendChild(f); requestAnimationFrame(() => f.style.opacity = 1); fath.active = false; setTimeout(() => { army.visible = false; bars.style.opacity = 0; document.body.classList.remove('cine'); location.href = 'index.html'; }, 2600); }
function fathUpdate(dt) {
  fath.t += dt; const t = fath.t, hz = FZ0 - FV * Math.min(t, 27), hx = KX, hy = getH(hx, hz);
  army.position.set(hx, hy, hz - 8); army.children.forEach(u => { if (u.isGroup) { const wz = hz - 8 + u.position.z, wx = hx + u.position.x; u.position.y = getH(wx, wz) - hy; } });
  const fd = army.userData.flag; const a = fd.fl.geometry.attributes.position; for (let k = 0; k < a.count; k++) { const bx = fd.base[k * 3], by = fd.base[k * 3 + 1]; a.setXYZ(k, bx, by, Math.sin(t * 4 + bx * 2) * .22 * (bx / 4.2)); } a.needsUpdate = true;
  let cx, cy, cz, lx, ly, lz;
  if (t < 9) { const k = kf(t, 0, 9); cx = hx - 20 + k * 6; cy = hy + 13 - k * 6; cz = hz + 52 - k * 10; lx = hx; ly = hy + 3; lz = hz - 18; }
  else if (t < 19) { const k = kf(t, 9, 19); cx = hx - 13; cy = hy + 2.3; cz = hz + 26 - k * 42; lx = hx - 1; ly = hy + 3; lz = hz - 4 - k * 6; }
  else if (t < 27) { const k = kf(t, 19, 27), e = k * k * (3 - 2 * k); cx = KX - 7; cy = getH(KX - 7, -86) + 1.5; cz = -86; lx = hx * (1 - e) + KX * e; ly = (hy + 4) * (1 - e) + 9 * e; lz = hz * (1 - e) + KZ * e; }
  else { const k = kf(t, 27, 34); cx = KX - 7 + k * 30; cy = getH(KX, -86) + 1.5 + k * 6; cz = -86 + k * -8; lx = KX; ly = 7; lz = KZ; }
  cam.position.set(cx, cy, cz); cam.lookAt(lx, ly, lz); P.x = cx; P.z = cz; P.y = cy - 1.7; cam.fov = 70 - kf(t, 27, 34) * 14; cam.updateProjectionMatrix();
  let cap = ''; for (const [s, c] of CAPS) if (t >= s) cap = c; capEl.textContent = cap; capEl.style.opacity = (t % 7 < 6 && t > 1 && t < 36) ? 1 : 0.0; if (t > 31) capEl.style.opacity = 1;
  fathAudio(t); if (t > 36) endFath();
}
{ const bfa = $('#btnFath'); if (bfa) bfa.onclick = startFath; } addEventListener('keydown', e => { if (e.code === 'Escape' && fath.active) endFath(); });


// ================= campaign missions (shared with index.html through localStorage) =================
const KC = "bd_camp", KW = "bd_world";
const GICON = { collect: "💧", visit: "📍", build: "🧱", recruit: "🤝", shoot: "🏹", hunt: "🐇", ride: "🐎", chop: "🪓" };
let mission = null, mprog = {}, targets = [];
function loadMission() { try { mission = JSON.parse(localStorage.getItem(KC) || "null"); } catch (e) { mission = null; } try { const w = JSON.parse(localStorage.getItem(KW) || "{}"); mprog = (mission && w.ch === mission.ch) ? (w.prog || {}) : {}; } catch (e) { mprog = {}; } }
function saveProg() { try { localStorage.setItem(KW, JSON.stringify({ ch: mission.ch, prog: mprog })); } catch (e) { } }
const mgroup = new THREE.Group(); scene.add(mgroup);
const beamMat = new THREE.MeshBasicMaterial({ color: 0xffd070, transparent: true, opacity: .2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
const WATER_POS = [[-40, 95], [-10, 100], [20, 108], [48, 96], [58, 72], [-22, 62], [2, 82], [32, 70], [-120, 130], [-150, 40], [-130, -40], [-40, -80], [60, -60], [120, -10], [150, 70], [100, 150]], LOG_POS = [[-14, -8], [10, -14], [18, 6], [-6, 16], [0, -2], [22, -10], [-18, 6], [-30, -20], [34, 14], [-24, 30], [28, -28], [40, 30], [-38, 4], [4, 36]];
function addTarget(x, z, kind, task, r, idx) {
  const g = new THREE.Group(), y = getH(x, z);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(kind === "visit" ? 1.4 : .5, kind === "visit" ? 4 : 1.4, 34, 14, 1, true), beamMat); beam.position.y = 17; g.add(beam);
  if (kind === "water") { const j = new THREE.Mesh(jarG, clayMat); j.scale.setScalar(1.5); g.add(j); }
  if (kind === "log") { const l = new THREE.Mesh(new THREE.CylinderGeometry(.3, .34, 3.2, 8), barkMat); l.rotation.z = Math.PI / 2; l.position.y = .4; g.add(l); }
  g.position.set(x, y, z); mgroup.add(g); targets.push({ x, z, kind, task, r, g, beam });
}
function mkTargets() {
  mgroup.clear(); targets = []; if (!mission) return;
  for (const t of mission.tasks) {
    if (t.w === "visit") { if ((mprog[t.id] || 0) < 1) { const p = POI[t.poi]; addTarget(p.x, p.z, "visit", t, p.r * .7); } }
    else if (t.w === "collect") { const have = mprog[t.id] || 0; for (let i = have; i < t.n; i++) { const pos = t.type === "water" ? WATER_POS[i % WATER_POS.length] : [POI.oasis.x + LOG_POS[i % LOG_POS.length][0], POI.oasis.z + LOG_POS[i % LOG_POS.length][1]]; addTarget(pos[0], pos[1], t.type, t, 3.2, i); } }
  }
}
const objEl = document.createElement("div"); objEl.id = "obj"; objEl.style.cssText = "position:fixed;top:80px;right:12px;z-index:11;max-width:320px;background:#000a;color:#f3e8d0;border-radius:10px;padding:8px 12px;font:15px/1.7 \"Segoe UI\",Tahoma,sans-serif;pointer-events:none"; document.body.appendChild(objEl);
const toast = document.createElement("div"); toast.style.cssText = "position:fixed;top:18%;left:50%;transform:translateX(-50%);z-index:13;background:#000b;color:#ffd98a;padding:8px 18px;border-radius:99px;font:600 17px \"Segoe UI\",Tahoma;opacity:0;transition:opacity .4s;pointer-events:none"; document.body.appendChild(toast);
let toastT = 0; function say(m) { toast.textContent = m; toast.style.opacity = 1; clearTimeout(toastT); toastT = setTimeout(() => toast.style.opacity = 0, 2600); }
function updateObj() {
  if (!mission || !mission.tasks.length) { objEl.innerHTML = "<b>لا مهام ميدانية الآن</b><br>تجوّل بحرية، أو عد إلى اللعبة."; return; }
  let h = "<b>مهام الميدان</b><br>" + (mission.kid ? "<div style=\"font-size:12px;color:#ffd98a;margin:3px 0 5px\">🧒 " + mission.kid + "</div>" : ""), allDone = true;
  for (const t of mission.tasks) { const v = mprog[t.id] || 0, dn = t.w === "visit" ? v >= 1 : v >= t.n; if (!dn) allDone = false; h += (dn ? "✅ " : (GICON[t.w] || "○") + " ") + t.t + (t.n > 1 ? " (" + Math.min(v, t.n) + "/" + t.n + ")" : "") + "<br>"; }
  if (allDone) h += "<b style=\"color:#7fd49a\">اكتملت. عد إلى اللعبة.</b>";
  objEl.innerHTML = h; { const nb = document.getElementById("nextStage"); if (nb) nb.classList.toggle("ready", allDone); }
}
function missionTick(t) {
  let changed = false;
  for (const tg of targets.slice()) {
    tg.beam.scale.x = tg.beam.scale.z = 1 + .15 * Math.sin(t * 3);
    const d = Math.hypot(P.x - tg.x, P.z - tg.z);
    if (d < tg.r) { mprog[tg.task.id] = tg.kind === "visit" ? 1 : (mprog[tg.task.id] || 0) + 1; saveProg(); changed = true; say(tg.kind === "visit" ? "✓ " + tg.task.t : "✓ " + (tg.kind === "water" ? "قربة ماء" : "جذع نخل")); break; }
  }
  if (changed) { mkTargets(); updateObj(); }
}
addEventListener("storage", e => { if (e.key === KC || e.key === KW) { loadMission(); mkTargets(); setupEnts(); updateObj(); } });
loadMission(); mkTargets(); updateObj();
if (mission && mission.ch === 0) { P.x = 150; P.z = -48; P.yaw = 0; }


// ================= interactive missions: build wall / recruit volunteers / archery (faceless stylised figures) =================
const ROBE_W = 0xf3efe4, ROBE_R = 0x9c2b22, ROBE_D = 0x2a2522;
let riding = null; const mounts = [];
const entGroup = new THREE.Group(); scene.add(entGroup);
const hm = document.createElement("div"); hm.innerHTML = "<svg width=\"64\" height=\"64\" viewBox=\"0 0 64 64\"><g stroke=\"#ff3b2b\" stroke-width=\"4\" stroke-linecap=\"round\"><path d=\"M14 14L26 26M50 14L38 26M14 50L26 38M50 50L38 38\"/></g></svg>"; hm.style.cssText = "position:fixed;left:50%;top:50%;margin:-32px;z-index:8;pointer-events:none;opacity:0;transform:scale(1.5);transition:opacity .25s,transform .25s"; document.body.appendChild(hm);
function hitMark(kind) { hm.querySelector("g").setAttribute("stroke", kind === "friend" ? "#ffb02e" : "#ff3b2b"); hm.style.transition = "none"; hm.style.opacity = 1; hm.style.transform = "scale(.8)"; requestAnimationFrame(() => requestAnimationFrame(() => { hm.style.transition = "opacity .45s,transform .45s"; hm.style.opacity = 0; hm.style.transform = "scale(1.4)"; })); try { if (AC) { const o = AC.createOscillator(), g = AC.createGain(); o.type = "square"; o.frequency.value = 1500; g.gain.setValueAtTime(.12, AC.currentTime); g.gain.exponentialRampToValueAtTime(.001, AC.currentTime + .09); o.connect(g); g.connect(AC.destination); o.start(); o.stop(AC.currentTime + .1); } } catch (e) { } }
const ents = { vols: [], followers: [], enemies: [], slots: [], arrows: [] };
const _pm = {};
function pmat(c, r = .9, m = 0) { const k = c + "_" + r + "_" + m; return _pm[k] || (_pm[k] = new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m })); }
function person(robe, turban, prop) {
  if (window.__manReady) return mkMan(robe, turban, prop);
  const muslim = robe === ROBE_W, parts = {}, M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const add = (geo, key, mat, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => { e.set(rx, ry, rz); q.setFromEuler(e); M.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz)); const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.applyMatrix4(M); (parts[key] ||= { mat, list: [] }).list.push(g); };
  const robeM = pmat(robe), skin = pmat(0xc99a6b, .8), acc = pmat(muslim ? 0x2f7a4f : 0x7a1d17), cloth = pmat(turban), leather = pmat(0x3a2a1c), steel = pmat(0x9a9a9a, .4, .8), wood = pmat(0x6b4a2a);
  add(new THREE.CylinderGeometry(.3, .46, 1.45, 14), "robe", robeM, 0, .95, 0);                       // الثوب
  add(new THREE.TorusGeometry(.455, .05, 6, 18), "acc", acc, 0, .27, 0, Math.PI / 2);                  // حاشية الثوب
  add(new THREE.TorusGeometry(.35, .06, 6, 16), "acc", acc, 0, 1.08, 0, Math.PI / 2);                  // الحزام
  add(new THREE.BoxGeometry(.1, .4, .06), "acc", acc, .12, .88, .34, 0, 0, .1);                        // طرف الحزام
  for (const s of [-1, 1]) {
    add(new THREE.CapsuleGeometry(.09, .62, 4, 8), "robe", robeM, s * .41, 1.18, 0, 0, 0, s * .2);       // الكمّ
    add(new THREE.SphereGeometry(.07, 8, 6), "skin", skin, s * .5, .82, 0);                             // اليد
    add(new THREE.BoxGeometry(.2, .08, .34), "leather", leather, s * .17, .04, .08);                    // نعل
  }
  add(new THREE.SphereGeometry(.21, 14, 10), "skin", skin, 0, 1.95, 0);                                 // رأس بلا ملامح
  add(new THREE.CylinderGeometry(.09, .1, .12, 8), "skin", skin, 0, 1.78, 0);                           // الرقبة
  if (muslim) {
    add(new THREE.TorusGeometry(.22, .085, 8, 16), "cloth", cloth, 0, 2.06, 0, Math.PI / 2);            // عمامة
    add(new THREE.TorusGeometry(.19, .07, 8, 16), "cloth", cloth, 0, 2.16, 0, Math.PI / 2);
    add(new THREE.BoxGeometry(.16, .5, .05), "cloth", cloth, -.1, 1.8, -.22, .2, 0, .1);                // ذيل العمامة
    add(new THREE.CylinderGeometry(.46, .5, .06, 14, 1, true), "cloth", cloth, 0, 1.45, 0);             // رداء الكتف
  } else {
    add(new THREE.SphereGeometry(.235, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), "leather", leather, 0, 2.0, 0); // خوذة جلدية
    add(new THREE.TorusGeometry(.235, .04, 6, 16), "acc", acc, 0, 2.02, 0, Math.PI / 2);                  // عصابة حمراء
    add(new THREE.CylinderGeometry(.33, .38, .55, 12), "leather", leather, 0, 1.45, 0);                  // درع صدر جلدي
    for (const s of [-1, 1]) add(new THREE.SphereGeometry(.14, 8, 6), "leather", leather, s * .38, 1.62, 0);// كتفيات
  }
  if (prop === "spear") {
    add(new THREE.CylinderGeometry(.03, .03, 2.7, 6), "wood", wood, .62, 1.35, 0); add(new THREE.ConeGeometry(.07, .28, 6), "steel", steel, .62, 2.8, 0);
    if (!muslim) { add(new THREE.CylinderGeometry(.5, .5, .06, 16), "acc", acc, -.5, 1.3, .15, Math.PI / 2, 0, 0); add(new THREE.SphereGeometry(.12, 8, 6), "steel", steel, -.5, 1.3, .2); } // ترس
  }
  if (prop === "bow") {
    add(new THREE.TorusGeometry(.65, .03, 6, 14, Math.PI), "wood", wood, .55, 1.3, .1, 0, 0, Math.PI / 2);
    add(new THREE.CylinderGeometry(.01, .01, 1.3, 4), "steel", steel, .55, 1.3, .1);                    // الوتر
    add(new THREE.CylinderGeometry(.09, .08, .55, 8), "leather", leather, -.18, 1.35, -.34, .2, 0, .15);  // جعبة السهام
    for (let i = 0; i < 3; i++) add(new THREE.ConeGeometry(.03, .14, 4), "cloth", pmat(0xe8e0cc), -.2 + i * .03, 1.72 + i * .02, -.36, .2, 0, .15);
  }
  if (prop === "staff") add(new THREE.CylinderGeometry(.03, .035, 1.9, 6), "wood", wood, .6, .95, 0);
  if (prop === "jar") add(new THREE.LatheGeometry([[0, 0], [.2, 0], [.32, .2], [.35, .45], [.25, .7], [.17, .8], [.22, .86]].map(p => new THREE.Vector2(...p)), 12), "clay", pmat(0xa85f36), -.05, 1.62, -.05, 0, 0, .15, .8, .8, .8);
  const g = new THREE.Group(); g.userData.cfg = { robe, turban, prop };
  for (const k in parts) { const mesh = new THREE.Mesh(mergeGeometries(parts[k].list), parts[k].mat); mesh.castShadow = true; g.add(mesh); if (k === "robe") g.userData.body = mesh; }
  return g;
}
const VOL_POS = [[-60, 90], [-95, 95], [-100, 60], [-50, 55], [-85, 45], [-110, 80], [-70, 105], [-45, 80], [-120, 100], [-75, 70]];
const ROAD_POS = [[-40, 78], [-5, 95], [30, 100], [55, 85], [40, 60], [-20, 70]];
const ENEMY_POS = [[10, -118], [30, -112], [45, -125], [20, -135], [38, -142], [5, -130], [50, -110], [25, -105]];
const SLOT_POS = [[-75, 40, 0], [-50, 52, .6], [-100, 52, -.6], [-42, 75, Math.PI / 2], [-108, 75, Math.PI / 2], [-75, 112, 0]];
const QS = [
  { q: "شابٌّ قويّ يخاف على أهله. بماذا تقنعه؟", ok: "نحمي أهلك وأهل المدينة معاً بالصف والنظام", bad: ["اذهب فستنال غنائم كثيرة", "إن لم تنضمّ فأنت جبان"] },
  { q: "رجلٌ متردّد يسأل عن مقصد الجماعة. ماذا تفعل؟", ok: "أبيّن له الحقّ والمقصد وأصبر على أسئلته", bad: ["أتجاهله حتى يأتي وحده", "أُرغمه على الخروج"] },
  { q: "صانعٌ يخشى ضياع رزقه. ما الأنسب؟", ok: "أضمن له إمداد أهله بالزاد وهو معنا", bad: ["أقسم له بنصر مضمون", "لا شأن لنا برزقه"] }
];
const promptEl = document.createElement("div"); promptEl.style.cssText = "position:fixed;left:50%;top:62%;transform:translateX(-50%);z-index:12;background:#000b;color:#ffd98a;padding:8px 18px;border-radius:99px;font:600 17px \"Segoe UI\",Tahoma;opacity:0;transition:opacity .2s;pointer-events:none"; document.body.appendChild(promptEl);
const dlg = document.createElement("div"); dlg.style.cssText = "position:fixed;inset:0;z-index:25;background:#000a;display:none;align-items:center;justify-content:center;font-family:\"Segoe UI\",Tahoma,sans-serif;color:#f3e8d0;text-align:center"; document.body.appendChild(dlg);
let dlgOpen = false, qIdx = 0, cool = 0, nearest = null, fireCd = 0;
function addProg(id) { mprog[id] = (mprog[id] || 0) + 1; saveProg(); updateObj(); }
function followerSlot(i) { const sy = Math.sin(P.yaw), cy = Math.cos(P.yaw), back = 3 + (i >> 1) * 2.2, side = (i % 2 ? 1 : -1) * 1.7; return [P.x + sy * back + cy * side, P.z + cy * back - sy * side]; }
function setupEnts() {
  entGroup.clear(); for (const k in ents) ents[k] = [];
  if (!mission) return;
  for (const t of mission.tasks) {
    const have = mprog[t.id] || 0;
    if (t.w === "recruit") {
      for (let i = 0; i < have; i++) { const g = person(ROBE_W, ROBE_W, "bow"); const [x, z] = followerSlot(ents.followers.length); g.position.set(x, getH(x, z), z); entGroup.add(g); ents.followers.push(g); }
      for (let i = have; i < t.n; i++) { const [x, z] = VOL_POS[i % VOL_POS.length], g = person(ROBE_W, ROBE_W); g.position.set(x, getH(x, z), z); entGroup.add(g); ents.vols.push({ g, task: t, x, z }); }
    } else if (t.w === "shoot") {
      for (let i = have; i < t.n; i++) { const PP = t.at === "road" ? ROAD_POS : ENEMY_POS, [x, z] = PP[i % PP.length], g = person(i % 2 ? ROBE_R : ROBE_D, i % 2 ? ROBE_D : ROBE_R, i % 2 ? "bow" : "spear"); g.position.set(x, getH(x, z), z); entGroup.add(g); ents.enemies.push({ g, task: t, hx: x, hz: z, ph: i * 1.7, st: "patrol", fl: 0, archer: i % 2 === 1 }); }
    } else if (t.w === "build") {
      for (let i = 0; i < t.n; i++) { const [x, z, r] = SLOT_POS[i % SLOT_POS.length], built = i < have; const m = new THREE.Mesh(new THREE.BoxGeometry(9, 2.8, .8), mudMat); m.position.set(x, getH(x, z) + 1.4, z); m.rotation.y = r; m.castShadow = m.receiveShadow = true; m.visible = built; entGroup.add(m); const beam = new THREE.Mesh(new THREE.CylinderGeometry(.5, 1.4, 26, 12, 1, true), beamMat); beam.position.set(x, getH(x, z) + 13, z); beam.visible = !built; entGroup.add(beam); ents.slots.push({ m, beam, x, z, task: t, built, grow: built ? 1 : 0 }); }
    }
  }
}
function interact() {
  if (!started || dlgOpen || fath.active) return; if (riding) { dismount(); return; } if (!nearest) return; { const need = { palm: "axe", slot: "hammer", vol: "hand", horse: "hand" }[nearest.type]; if (tool !== need) { toolNeed(need); return; } }
  if (nearest.type === "palm") chopPalm(nearest.i);
  else if (nearest.type === "horse") mount(nearest.h);
  else if (nearest.type === "vol") openDlg(nearest.v);
  else if (nearest.type === "slot") { const s = nearest.s; s.built = true; s.m.visible = true; s.m.scale.y = .05; s.beam.visible = false; addProg(s.task.id); say("✓ بُني مقطع من السور"); }
}
const JOBS = ["تاجر في الأربعين", "راعي غنم", "حدّاد", "نسّاج", "سقّاء", "بنّاء", "حادي إبل", "صانع جِلد", "فلّاح", "صاحب دكّان"];
{ const st = document.createElement("style"); st.textContent = ".ig{width:min(96vw,980px);color:#f3e8d0;font-family:'Segoe UI',Tahoma,sans-serif}.ig .top{font:700 18px sans-serif;letter-spacing:1px;color:#ffd24a;margin-bottom:8px}.ig .row{display:flex;gap:14px;align-items:stretch;justify-content:center}.ig .pp{flex:0 0 auto;width:min(27vw,250px);background:#120d08;border:2px solid #5a4a32;border-radius:6px;overflow:hidden;position:relative}.ig .pp canvas{width:100%;display:block}.ig .pp span{position:absolute;left:0;right:0;bottom:0;background:#000b;padding:4px;font:600 14px sans-serif}.ig .pp.ok{border-color:#5fae7a;box-shadow:0 0 18px #5fae7a}.ig .pp.no{border-color:#d1634f}.ig .mid{flex:1;background:#1d160eee;border:1px solid #4a3d2a;border-radius:10px;padding:12px;text-align:center;display:flex;flex-direction:column;justify-content:center}.ig .q{font-size:18px;margin-bottom:8px}.ig .mid button{display:block;width:100%;margin:5px 0;padding:10px;font:inherit;font-size:15px;background:#31271b;color:#f3e8d0;border:1px solid #4a3d2a;border-radius:8px;cursor:pointer}.ig .bar{height:16px;background:#000;border:1px solid #6a5a3a;margin-top:10px;display:flex;gap:2px;padding:2px}.ig .bar i{flex:1;background:#2a2316}.ig .bar i.on{background:#e6b655}.ig .st{font:600 14px monospace;color:#9ee6b0;margin-top:6px;min-height:20px}.ig .res{font:700 20px sans-serif;margin-top:6px}@media (max-height:420px){.ig .q{font-size:14px}.ig .mid button{padding:6px;font-size:13px}.ig .pp{width:min(24vw,170px)}}"; document.head.appendChild(st); }
function openDlg(v) {
  const Q = QS[(qIdx++) % QS.length], opts = [{ t: Q.ok, ok: true }, ...Q.bad.map(t => ({ t, ok: false }))].sort(() => Math.random() - .5);
  const fv = (v.g.userData && v.g.userData.face) || FACE_V[(qIdx * 3) % FACE_V.length], job = JOBS[(fv.id * 7) % JOBS.length], have = mprog[v.task.id] || 0;
  dlgOpen = true; dlg.style.display = "flex"; dlg.style.background = "#000d";
  dlg.innerHTML = "<div class=\"ig\"><div class=\"top\">▌ إقناع " + (have + 1) + " من " + v.task.n + "</div><div class=\"row\"><div class=\"pp\" id=\"ppA\"><span>أنت</span></div><div class=\"mid\"><div class=\"q\">" + Q.q + "</div><div id=\"opts\">" + opts.map((o, i) => "<button data-i=\"" + i + "\">" + o.t + "</button>").join("") + "<button data-i=\"x\" style=\"background:none;border:0;color:#a79677;font-size:13px\">أنصرف</button></div><div class=\"bar\" id=\"igbar\" style=\"display:none\">" + "<i></i>".repeat(24) + "</div><div class=\"st\" id=\"igst\"></div><div class=\"res\" id=\"igres\"></div></div><div class=\"pp\" id=\"ppB\"><span>" + job + "</span></div></div></div>";
  dlg.querySelector("#ppA").prepend(mkPortrait(PLAYER_FACE)); dlg.querySelector("#ppB").prepend(mkPortrait(fv));
  const close = () => { dlg.style.display = "none"; dlgOpen = false; dlg.innerHTML = ""; };
  dlg.onclick = e => { const b = e.target.closest("button"); if (!b || !b.dataset.i) return; const i = b.dataset.i; if (i === "x") { close(); return; }
    const pick = opts[+i]; dlg.querySelector("#opts").style.display = "none"; const bar = dlg.querySelector("#igbar"), cells = bar.children, st = dlg.querySelector("#igst"), res = dlg.querySelector("#igres"); bar.style.display = "flex";
    const lines = ["يستمع إليك...", "يتأمّل كلامك...", "يسأل عن أهله وبيته...", "يقرّر..."]; let n = 0;
    const iv = setInterval(() => { if (dlg.style.display === "none") { clearInterval(iv); return; } n++; for (let k = 0; k < n && k < cells.length; k++) cells[k].classList.add("on"); st.textContent = "▸ " + lines[Math.min(3, Math.floor(n / 6))];
      if (n >= 24) { clearInterval(iv); const g = v.g;
        if (pick.ok) { dlg.querySelector("#ppB").classList.add("ok"); res.style.color = "#5fae7a"; res.textContent = "✔ اقتنع وسيرافقك إلى المعسكر"; setTimeout(() => { close(); ents.vols = ents.vols.filter(x => x !== v); ents.followers.push(g); addProg(v.task.id); say("✓ انضمّ شخص إلى الجيش (" + Math.min(v.task.n, (mprog[v.task.id] || 0)) + "/" + v.task.n + ")"); }, 1500); }
        else { dlg.querySelector("#ppB").classList.add("no"); res.style.color = "#d1634f"; res.textContent = "✖ لم يقتنع — جرّب كلاماً آخر"; setTimeout(close, 1500); } } }, 100); };
}
let power = 50; try { power = +localStorage.getItem("bd_power") || 50; } catch (e) { }
const pwrEl = document.createElement("div"); pwrEl.style.cssText = "position:fixed;left:50%;bottom:22px;transform:translateX(-50%);width:200px;z-index:11;pointer-events:none;font:600 12px sans-serif;color:#f3e8d0;text-align:center;text-shadow:0 1px 3px #000"; pwrEl.innerHTML = "القوة<div style=\"height:8px;background:#0008;border-radius:9px;overflow:hidden;margin-top:2px\"><i id=\"pwrFill\" style=\"display:block;height:100%;width:50%;background:#e6b655;transition:width .3s\"></i></div>"; document.body.appendChild(pwrEl);
function powerChange(d) { power = clamp(power + d, 0, 100); try { localStorage.setItem("bd_power", String(power)); } catch (e) { } const f = document.getElementById("pwrFill"); if (f) { f.style.width = power + "%"; f.style.background = power < 25 ? "#d1634f" : power > 70 ? "#5fae7a" : "#e6b655"; }
  if (power <= 0) defeat("هُزمتَ لكثرة أخطائك! تعود إلى البداية"); }
setTimeout(() => powerChange(0), 300);
function hitSeg(ar, cx, cy, cz, r) { const a = ar.prev || ar.a.position, b = ar.a.position, dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L2 = dx * dx + dy * dy + dz * dz || 1e-6; let t = ((cx - a.x) * dx + (cy - a.y) * dy + (cz - a.z) * dz) / L2; t = Math.max(0, Math.min(1, t)); return Math.hypot(a.x + dx * t - cx, a.y + dy * t - cy, a.z + dz * t - cz) < r; }
function fire() {
  if (!started || dlgOpen || fath.active) return; if (tool !== "bow") { if (tool === "sword") meleeSwing(); else interact(); return; }
  if (fireCd > 0) return; fireCd = .7; held.userData.swing = .6;
  const dir = new THREE.Vector3(); cam.getWorldDirection(dir);
  const a = new THREE.Group(), shaft = new THREE.Mesh(new THREE.CylinderGeometry(.035, .035, 1.7, 6), new THREE.MeshBasicMaterial({ color: 0xffe9a0 })), tip = new THREE.Mesh(new THREE.ConeGeometry(.09, .28, 6), new THREE.MeshBasicMaterial({ color: 0xffffff })), trail = new THREE.Mesh(new THREE.CylinderGeometry(.01, .09, 3.2, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: .35, blending: THREE.AdditiveBlending, depthWrite: false })); tip.position.y = .95; trail.position.y = -2.2; a.add(shaft, tip, trail);
  a.position.copy(cam.position).addScaledVector(dir, 1.2); a.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()); scene.add(a);
  ents.arrows.push({ a, v: dir.multiplyScalar(64 * (.85 + power / 300)).add(new THREE.Vector3(0, 1.2, 0)), life: 2.5 });
}
function entsTick(dt, t) {
  fireCd = Math.max(0, fireCd - dt); nearest = null; let best = 1e9, label = "";
  for (const v of ents.vols) { v.g.lookAt(P.x, v.g.position.y, P.z); v.g.userData.body.scale.y = 1 + .01 * Math.sin(t * 2 + v.x); const d = Math.hypot(P.x - v.x, P.z - v.z); if (d < 4.8 && d < best) { best = d; nearest = { type: "vol", v }; label = "تفاعل: أقنع المتطوّع"; } }
  for (const s of ents.slots) { if (s.built) { if (s.grow < 1) { s.grow = Math.min(1, s.grow + dt / 1.2); s.m.scale.y = Math.max(.05, s.grow); s.m.position.y = getH(s.x, s.z) + 1.4 * s.m.scale.y; } continue; } s.beam.scale.x = s.beam.scale.z = 1 + .15 * Math.sin(t * 3); const d = Math.hypot(P.x - s.x, P.z - s.z); if (d < 5.5 && d < best) { best = d; nearest = { type: "slot", s }; label = "تفاعل: ابنِ مقطع السور 🔨"; } }
  if (!riding) for (const hm of mounts) { const d = Math.hypot(P.x - hm.g.position.x, P.z - hm.g.position.z); if (d < 4.5 && d < best) { best = d; nearest = { type: "horse", h: hm }; label = "تفاعل: اركب " + (RIDE[hm.kind || "horse"].name); } }
  if (!riding) { const pi = nearestPalm(); if (pi >= 0) { const d = Math.hypot(palmSpots[pi][0] - P.x, palmSpots[pi][1] - P.z) - .5 * palmSpots[pi][2]; if (d < best) { best = d; nearest = { type: "palm", i: pi }; label = "تفاعل: اقطع النخلة 🪓" + (palmHits.get(pi) ? " (" + palmHits.get(pi) + "/3)" : ""); } } }
  if (riding) label = "تفاعل: انزل عن " + (RIDE[riding.kind || "horse"].name);
  ents.followers.forEach((g, i) => { const [tx, tz] = followerSlot(i), dx = tx - g.position.x, dz = tz - g.position.z, d = Math.hypot(dx, dz); if (d > .3) { const sp = Math.min(d, (d > 12 ? 14 : 6) * dt); g.position.x += dx / d * sp; g.position.z += dz / d * sp; g.rotation.y = Math.atan2(dx, dz); } g.position.y = getH(g.position.x, g.position.z) + (d > .6 ? Math.abs(Math.sin(t * 8 + i)) * .08 : 0); });
  for (const e of ents.enemies.slice()) {
    if (e.st === "patrol") { const nx = e.hx + Math.sin(t * .4 + e.ph) * 5, nz = e.hz + Math.cos(t * .35 + e.ph) * 5; e.g.rotation.y = Math.atan2(nx - e.g.position.x, nz - e.g.position.z); e.g.position.set(nx, getH(nx, nz), nz); }
    else if (e.st === "flee") { e.fl += dt; e.g.position.x += e.dx * dt * 5; e.g.position.z += e.dz * dt * 5; e.g.position.y = getH(e.g.position.x, e.g.position.z); e.g.scale.setScalar(Math.max(.01, 1 - e.fl / 1.8)); if (e.fl > 1.8) { entGroup.remove(e.g); ents.enemies = ents.enemies.filter(x => x !== e); } }
  }
  for (const ar of ents.arrows.slice()) {
    ar.prev = ar.a.position.clone(); ar.life -= dt; ar.v.y -= 9 * dt; ar.a.position.addScaledVector(ar.v, dt); ar.a.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), ar.v.clone().normalize());
    let hit = false;
    for (const e of ents.enemies) { if (e.st !== "patrol" && e.st !== "engage") continue; if (hitSeg(ar, e.g.position.x, e.g.position.y + 1.2, e.g.position.z, 1.7) || hitSeg(ar, e.g.position.x, e.g.position.y + .5, e.g.position.z, 1.2)) { hit = true; const left = entHit(e.g, ar.dmg || 34, false); if (!ar.ally) { hitMark(); powerChange(2); } if (left <= 0) { e.st = "flee"; const L = Math.hypot(e.g.position.x - P.x, e.g.position.z - P.z) || 1; e.dx = (e.g.position.x - P.x) / L; e.dz = (e.g.position.z - P.z) / L; addProg(e.task.id); say("✓ انسحب أحد المشركين"); if (!ar.ally) powerChange(4); } break; } }
    if (hit || ar.life <= 0 || ar.a.position.y < getH(ar.a.position.x, ar.a.position.z)) { scene.remove(ar.a); ents.arrows = ents.arrows.filter(x => x !== ar); }
  }
  { const ret = document.getElementById("ret"), ea = document.getElementById("earrow"), pat = ents.enemies.filter(e => e.st !== "flee"); const dir = new THREE.Vector3(); cam.getWorldDirection(dir); let aim = false, near = null, nd = 1e9;
    for (const e of pat) { const c = new THREE.Vector3(e.g.position.x, e.g.position.y + 1.2, e.g.position.z).sub(cam.position), tt = c.dot(dir); if (tt > 0 && tt < 70 && c.clone().addScaledVector(dir, -tt).length() < 1.4) aim = true; const d = Math.hypot(e.g.position.x - P.x, e.g.position.z - P.z); if (d < nd) { nd = d; near = e; } }
    if (ret) ret.classList.toggle("hit", aim);
    if (ea) { if (near && !dlgOpen) { const dx = near.g.position.x - P.x, dz = near.g.position.z - P.z, f = [-Math.sin(P.yaw), -Math.cos(P.yaw)], r = [Math.cos(P.yaw), -Math.sin(P.yaw)], ang = Math.atan2(dx * r[0] + dz * r[1], dx * f[0] + dz * f[1]) * 180 / Math.PI; ea.classList.add("on"); ea.innerHTML = "<i style=\"transform:rotate(" + ang.toFixed(0) + "deg)\">▲</i>المشركون " + Math.round(nd) + " م"; } else ea.classList.remove("on"); } }
  promptEl.textContent = label; promptEl.style.opacity = label && !dlgOpen ? 1 : 0;
}
$("#mm").onclick = () => $("#mm").classList.toggle("big");
// قائمة: انتقال للمرحلة التالية + خروج
const menu = document.createElement("div"); menu.id = "menuBtns";
const mkB = (id, txt) => { const b = document.createElement("button"); b.id = id; b.textContent = txt; menu.appendChild(b); return b; };
const bPrev = mkB("prevStage", "⏮ السابقة"), bNext = mkB("nextStage", "⏭ المرحلة التالية"), bC = mkB("chapBtn", "☰ الفصول"), bQ = mkB("qualBtn", "⚙ " + { low: "جودة: منخفضة", mid: "جودة: متوسطة", high: "جودة: عالية" }[QUAL]), bExit = mkB("exitWorld", "✕ خروج");
bC.onclick = e => { e.stopPropagation(); let list = []; try { list = JSON.parse(localStorage.getItem("bd_chapters") || "[]"); } catch (x) { } if (!list.length) { say("افتح الصفحة الرئيسية أولاً"); return; }
  const cur = mission ? mission.ch : -1; dlgOpen = true; dlg.style.display = "flex";
  dlg.innerHTML = "<div style=\"width:min(92vw,560px);max-height:84vh;overflow:auto;background:#271f16;border:1px solid #4a3d2a;border-radius:14px;padding:16px\"><div style=\"font-size:19px;margin-bottom:10px\">اختر الفصل</div>" + list.map((t, i) => "<button data-c=\"" + i + "\" style=\"display:block;width:100%;text-align:right;margin:5px 0;padding:10px 12px;font:inherit;font-size:15px;background:" + (i === cur ? "#2f8f5a" : "#31271b") + ";color:#f3e8d0;border:1px solid #4a3d2a;border-radius:10px;cursor:pointer\">" + t + (i === cur ? " ◂ الحالي" : "") + "</button>").join("") + "<button data-c=\"x\" style=\"margin-top:8px;padding:8px 14px;font:inherit;background:none;color:#a79677;border:0;cursor:pointer\">إغلاق</button></div>";
  dlg.onclick = ev => { const b = ev.target.closest("button"); if (!b) return; dlg.style.display = "none"; dlgOpen = false; if (b.dataset.c === "x") return; try { localStorage.setItem("bd_cmd", JSON.stringify({ cmd: "goto", ch: +b.dataset.c })); } catch (x) { } location.href = "index.html"; };
};
bQ.onclick = e => { e.stopPropagation(); const nx = { high: "mid", mid: "low", low: "high" }[QUAL]; askConfirm("تغيير جودة الرسوم إلى «" + { low: "منخفضة", mid: "متوسطة", high: "عالية" }[nx] + "»؟ تُعاد تحميل الميدان.", "نعم، غيّر", () => { try { localStorage.setItem("bd_quality", nx); } catch (x) { } location.reload(); }); }; document.body.appendChild(menu);
function askConfirm(msg, yesTxt, yes) {
  dlgOpen = true; dlg.style.display = "flex";
  dlg.innerHTML = "<div style=\"max-width:520px;background:#271f16;border:1px solid #4a3d2a;border-radius:14px;padding:20px\"><div style=\"font-size:19px;margin-bottom:14px\">" + msg + "</div><button data-y=\"1\" style=\"display:block;width:100%;margin:8px 0;padding:12px;font:inherit;font-size:16px;background:#2f8f5a;color:#fff;border:0;border-radius:10px;cursor:pointer\">" + yesTxt + "</button><button data-y=\"0\" style=\"display:block;width:100%;margin:8px 0;padding:12px;font:inherit;font-size:16px;background:#31271b;color:#f3e8d0;border:1px solid #4a3d2a;border-radius:10px;cursor:pointer\">ابقَ هنا</button></div>";
  dlg.onclick = e => { const b = e.target.closest("button"); if (!b) return; dlg.style.display = "none"; dlgOpen = false; if (b.dataset.y === "1") yes(); };
}
bPrev.onclick = e => { e.stopPropagation(); const ch = mission ? mission.ch : 0; if (!(ch > 0)) { say("هذه أول مرحلة"); return; } askConfirm("العودة إلى المرحلة السابقة؟", "نعم، السابقة", () => { try { localStorage.setItem("bd_cmd", JSON.stringify({ cmd: "goto", ch: ch - 1 })); } catch (x) { } location.href = "index.html"; }); };
bExit.onclick = e => { e.stopPropagation(); askConfirm("العودة إلى القائمة الرئيسية؟ تقدّمك محفوظ.", "عودة إلى القائمة", () => { location.href = "index.html"; }); };
bNext.onclick = e => { e.stopPropagation(); const ready = bNext.classList.contains("ready"); askConfirm(ready ? "اكتملت مهام الفصل. تنتقل إلى المرحلة التالية؟" : "لم تكتمل مهام الفصل بعد. تتخطّاها وتنتقل إلى المرحلة التالية؟", "نعم، المرحلة التالية", () => { try { localStorage.setItem("bd_cmd", JSON.stringify({ cmd: "next" })); } catch (x) { } location.href = "index.html"; }); };
addEventListener("keydown", e => { if (e.code === "KeyE") interact(); if (e.code === "KeyF") fire(); });
setupEnts();


// ================= ambient life: huntable animals (gazelle / rabbit / birds), villagers, camp guards =================
const FA = new THREE.Group(); scene.add(FA);
const fauna = [], amb = [];
const ANAME = { gazelle: "غزال", rabbit: "أرنب", bird: "طائر" };
const matC = (c, r = .9) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
function mkGazelle() {
  const g = new THREE.Group(), m = matC(0xc89a5c), w = matC(0xf2e8d4);
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(.28, .9, 4, 10), m); body.rotation.z = Math.PI / 2; body.position.y = .95; g.add(body);
  const belly = new THREE.Mesh(new THREE.CapsuleGeometry(.2, .7, 4, 8), w); belly.rotation.z = Math.PI / 2; belly.position.set(0, .8, 0); g.add(belly);
  const neck = new THREE.Mesh(new THREE.CapsuleGeometry(.1, .55, 4, 8), m); neck.position.set(.62, 1.35, 0); neck.rotation.z = -.5; g.add(neck);
  const head = new THREE.Mesh(new THREE.CapsuleGeometry(.09, .3, 4, 8), m); head.position.set(.85, 1.62, 0); head.rotation.z = -1.1; g.add(head);
  for (const s of [-1, 1]) { const h = new THREE.Mesh(new THREE.ConeGeometry(.03, .5, 5), matC(0x3a2a1c)); h.position.set(.78, 1.9, s * .06); h.rotation.z = .25; g.add(h); }
  for (const [lx, lz] of [[.45, .12], [.45, -.12], [-.45, .12], [-.45, -.12]]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(.04, .03, .85, 6), m); l.position.set(lx, .42, lz); g.add(l); }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; }); return g;
}
function mkRabbit() {
  const g = new THREE.Group(), m = matC(0x8a7a66);
  const body = new THREE.Mesh(new THREE.SphereGeometry(.28, 10, 8), m); body.scale.set(1.3, 1, 1); body.position.y = .3; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.16, 10, 8), m); head.position.set(.32, .42, 0); g.add(head);
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.CapsuleGeometry(.04, .22, 3, 6), m); e.position.set(.3, .68, s * .06); e.rotation.z = -.2; g.add(e); }
  const t = new THREE.Mesh(new THREE.SphereGeometry(.07, 6, 6), matC(0xf4efe4)); t.position.set(-.38, .36, 0); g.add(t);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; }); return g;
}
function mkBird() {
  const g = new THREE.Group(), m = matC(0x2e2a28), wm = new THREE.MeshStandardMaterial({ color: 0x3b3532, roughness: .9, side: THREE.DoubleSide });
  const body = new THREE.Mesh(new THREE.SphereGeometry(.2, 8, 6), m); body.scale.set(1.8, .8, .8); g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.11, 8, 6), m); head.position.set(.4, .05, 0); g.add(head);
  const wl = new THREE.Mesh(new THREE.BoxGeometry(.3, .02, 1.1), wm), wr = wl.clone(); wl.position.z = .6; wr.position.z = -.6; g.add(wl, wr); g.userData.w = [wl, wr];
  const tail = new THREE.Mesh(new THREE.BoxGeometry(.35, .02, .3), wm); tail.position.x = -.45; g.add(tail);
  return g;
}
function randHome() { for (let i = 0; i < 50; i++) { const x = (Math.random() - .5) * 330, z = (Math.random() - .5) * 330; if (Math.hypot(x, z) > 60 && !Object.values(POI).some(p => Math.hypot(x - p.x, z - p.z) < p.r + 8)) return [x, z]; } return [100, 100]; }
function spawnFauna(kind, home) {
  const g = kind === "gazelle" ? mkGazelle() : kind === "rabbit" ? mkRabbit() : mkBird(); const [hx, hz] = home || randHome();
  g.userData.hpMax = g.userData.hp = kind === "gazelle" ? 60 : 30; g.position.set(hx, getH(hx, hz), hz); FA.add(g); fauna.push({ g, kind, hx, hz, ph: Math.random() * 6.28, st: "idle", fl: 0, dead: 0, rs: 0 });
}
for (let i = 0, HN = Math.max(2, Math.round(4 * QF.fauna)); i < HN; i++) { const h = randHome(); for (let k = 0; k < 2; k++) spawnFauna("gazelle", [h[0] + k * 3, h[1] + k * 2]); }
for (let i = 0, N = Math.round(10 * QF.fauna); i < N; i++) spawnFauna("rabbit"); for (let i = 0, N = Math.round(8 * QF.fauna); i < N; i++) spawnFauna("bird");
function spawnAmb(kind, x, z) {
  const arch = kind === "guard" && amb.length % 2 === 1, g = kind === "guard" ? person(Math.random() < .5 ? ROBE_R : ROBE_D, ROBE_D, arch ? "bow" : "spear") : person(ROBE_W, ROBE_W, amb.length % 3 === 0 ? "jar" : "staff");
  g.position.set(x, getH(x, z), z); FA.add(g); amb.push({ g, kind, hx: x, hz: z, ph: Math.random() * 6.28, st: "idle", fl: 0, rs: 0, dx: 0, dz: 0, archer: arch });
}
for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283, c = i < 6 ? POI.mosque : POI.oasis, r = 14 + (i % 3) * 6; spawnAmb("villager", c.x + Math.cos(a) * r, c.z + 34 + Math.sin(a) * r * .6); }
for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283, r = 16 + (i % 2) * 8; spawnAmb("guard", POI.foe.x + Math.cos(a) * r, POI.foe.z + 12 + Math.sin(a) * r * .6); }
function findHunt(kind) { return mission && mission.tasks.find(t => t.w === "hunt" && (t.type === "any" || t.type === kind) && (mprog[t.id] || 0) < t.n); }
function faunaTick(dt, t) {
  for (const a of fauna.slice()) {
    const g = a.g, d = Math.hypot(P.x - g.position.x, P.z - g.position.z); g.visible = d < 150; if (!g.visible && a.st !== "down") continue;
    if (a.st === "down") { a.dead += dt; g.rotation.z += (Math.PI / 2 - g.rotation.z) * Math.min(1, dt * 6); g.position.y = getH(g.position.x, g.position.z) + (a.kind === "bird" ? 0 : .1); if (a.dead > 4) { FA.remove(g); fauna.splice(fauna.indexOf(a), 1); setTimeout(() => spawnFauna(a.kind), 12000); } continue; }
    if (a.kind === "bird") { const an = t * .45 + a.ph, nx = a.hx + Math.cos(an) * 16, nz = a.hz + Math.sin(an) * 16; g.rotation.y = Math.atan2(-Math.sin(an) * 16, Math.cos(an) * 16) * -1 + Math.PI / 2 * 0; g.rotation.y = -an - Math.PI / 2 + Math.PI; g.position.set(nx, getH(nx, nz) + 15 + Math.sin(t + a.ph) * 2, nz); const f = Math.sin(t * 14 + a.ph) * .6; g.userData.w[0].rotation.x = f; g.userData.w[1].rotation.x = -f; continue; }
    const thr = a.kind === "rabbit" ? 10 : 20, sp = a.kind === "rabbit" ? 7 : 9;
    if (a.st === "idle" && started && d < thr) { a.st = "flee"; a.fl = a.kind === "rabbit" ? 2.5 : 3.5; }
    if (a.st === "flee") { const L = d || 1, dx = (g.position.x - P.x) / L, dz = (g.position.z - P.z) / L; g.position.x += dx * sp * dt; g.position.z += dz * sp * dt; g.rotation.y = Math.atan2(dx, dz) + Math.PI / 2 * 0; a.fl -= dt; if (a.fl <= 0) { a.st = "idle"; a.hx = g.position.x; a.hz = g.position.z; } }
    else { const nx = a.hx + Math.sin(t * .2 + a.ph) * 9, nz = a.hz + Math.cos(t * .17 + a.ph) * 9; g.rotation.y = Math.atan2(nx - g.position.x, nz - g.position.z); g.position.x = nx; g.position.z = nz; }
    g.position.y = getH(g.position.x, g.position.z) + (a.kind === "rabbit" ? Math.abs(Math.sin(t * (a.st === "flee" ? 12 : 4) + a.ph)) * .3 : 0);
    g.rotation.y = g.rotation.y; // اتجاه النموذج نحو +x؛ ندوّره ليواجه الحركة
  }
  for (const m of amb.slice()) {
    const g = m.g, d = Math.hypot(P.x - g.position.x, P.z - g.position.z); g.visible = d < 150 && m.st !== "gone"; if (m.st === "gone") { m.rs -= dt; if (m.rs <= 0) { m.st = "idle"; g.scale.setScalar(1); hideHp(g); g.position.set(m.hx, getH(m.hx, m.hz), m.hz); } continue; }
    if (m.st === "engage" || m.st === "scare") continue;
    if (m.st === "flee") { m.fl += dt; g.position.x += m.dx * dt * 5; g.position.z += m.dz * dt * 5; g.position.y = getH(g.position.x, g.position.z); g.scale.setScalar(Math.max(.01, 1 - m.fl / 1.8)); if (m.fl > 1.8) { m.st = "gone"; m.rs = 12; } continue; }
    if (!g.visible) continue; const nx = m.hx + Math.sin(t * .15 + m.ph) * 6, nz = m.hz + Math.cos(t * .12 + m.ph) * 6; g.rotation.y = Math.atan2(nx - g.position.x, nz - g.position.z); g.position.set(nx, getH(nx, nz) + Math.abs(Math.sin(t * 3 + m.ph)) * .03, nz);
  }
  for (const ar of ents.arrows.slice()) {
    if (ar.ally) continue; const ap = ar.a.position; let hit = false;
    for (const a of fauna) { if (a.st === "down") continue; const c = a.g.position, cy = c.y + (a.kind === "gazelle" ? .9 : a.kind === "rabbit" ? .35 : 0), r = a.kind === "gazelle" ? 1.2 : a.kind === "rabbit" ? .75 : 1; if (hitSeg(ar, c.x, cy, c.z, r + .5)) { hit = true; hitMark(); animalHit(a, ar.dmg || 34); break; } }
    if (!hit && !ar.ally) for (const m of amb) { if (m.kind !== "guard" || (m.st !== "idle" && m.st !== "engage")) continue; const c = m.g.position; if (hitSeg(ar, c.x, c.y + 1.2, c.z, 1.7)) { hit = true; hitMark(); if (entHit(m.g, ar.dmg || 34, false) <= 0) { powerChange(4); m.st = "flee"; m.fl = 0; const L = Math.hypot(c.x - P.x, c.z - P.z) || 1; m.dx = (c.x - P.x) / L; m.dz = (c.z - P.z) / L; say("انسحب حارس"); } break; } }
    if (!hit && !ar.ally) { const fr = [...ents.followers, ...ents.vols.map(v => v.g), ...amb.filter(a => a.kind === "villager" && a.st !== "gone").map(a => a.g)]; for (const f of fr) { const c = f.position; if (hitSeg(ar, c.x, c.y + 1, c.z, 1.3)) { hit = true; hitMark("friend"); const left = entHit(f, 25, true); powerChange(-8); say("أصبتَ أحد المسلمين! قوتك تضعف"); f.userData.kneel = 3; if (left <= 0) friendDown(f); break; } } }
    if (!hit && !ar.ally && crowdArrowHit(ar)) hit = true;
    if (hit) { scene.remove(ar.a); ents.arrows = ents.arrows.filter(x => x !== ar); }
  }
}


// ================= clashes: enemies engage the player and the volunteers; volunteers shoot back; villagers run for cover =================
const spears = [];
const hurtEl = document.createElement("div"); hurtEl.style.cssText = "position:fixed;inset:0;z-index:9;pointer-events:none;box-shadow:inset 0 0 140px 30px #c0281a;opacity:0;transition:opacity .35s"; document.body.appendChild(hurtEl);
function throwSpear(from, tx, ty, tz, spread, arrow) {
  const sx = from.x, sy = from.y + 1.7, sz = from.z, dx = tx - sx, dy = ty - sy, dz = tz - sz, L = Math.hypot(dx, dy, dz) || 1, T = Math.max(.4, L / (arrow ? 36 : 24));
  const m = new THREE.Group(), sh = new THREE.Mesh(arrow ? new THREE.CylinderGeometry(.018, .018, 1.2, 5) : new THREE.CylinderGeometry(.03, .03, 1.8, 5), woodMat), tp = new THREE.Mesh(new THREE.ConeGeometry(.06, .22, 5), new THREE.MeshStandardMaterial({ color: 0x999999, metalness: .8 })); tp.position.y = .95; m.add(sh, tp); m.position.set(sx, sy, sz); scene.add(m);
  spears.push({ m, v: new THREE.Vector3((dx + (Math.random() - .5) * spread) / T, (dy + .5 * 9 * T * T) / T, (dz + (Math.random() - .5) * spread) / T), life: T + 1.5, dmg: arrow ? 10 : 15 });
}
function hurtPlayer(fx, fz, dmg = 12) {
  if ((P.invul || 0) > 0) return; setHp(hp - dmg); lastHurt = 0; P.stun = 1.2; P.invul = 2; const L = Math.hypot(P.x - fx, P.z - fz) || 1;
  P.x = clamp(P.x + (P.x - fx) / L * 2.4, -196, 196); P.z = clamp(P.z + (P.z - fz) / L * 2.4, -196, 196); P.stam = Math.max(0, P.stam - 30);
  hurtEl.style.opacity = 1; setTimeout(() => hurtEl.style.opacity = 0, 380); say("أصابتك رمية! تحرّك واحتمِ");
}
function clashTick(dt, t) {
  P.stun = Math.max(0, (P.stun || 0) - dt); P.invul = Math.max(0, (P.invul || 0) - dt); lastHurt += dt; if (lastHurt > 6 && hp < 100) setHp(hp + 4 * dt);
  const threats = [];
  for (const e of ents.enemies) if (e.st !== "flee") threats.push({ g: e.g, o: e, k: "e" });
  for (const m of amb) if (m.kind === "guard" && (m.st === "idle" || m.st === "engage")) threats.push({ g: m.g, o: m, k: "a" });
  for (const th of threats) {
    const o = th.o, g = th.g, d = Math.hypot(P.x - g.position.x, P.z - g.position.z);
    if (o.st === "patrol" || o.st === "idle") { if (started && !fath.active && d < 45) { o.st = "engage"; o.cd = 1 + Math.random() * 2; o.mc = 0; } continue; }
    if (o.st !== "engage") continue;
    let tx = P.x, tz = P.z, ty = P.y + 1.2, td = d, tf = null;
    for (const f of ents.followers) { const fd = Math.hypot(f.position.x - g.position.x, f.position.z - g.position.z); if (fd < td) { td = fd; tx = f.position.x; tz = f.position.z; ty = f.position.y + 1.1; tf = f; } }
    g.rotation.y = Math.atan2(tx - g.position.x, tz - g.position.z);
    const keep = o.archer ? 24 : 15;
    if (td > keep) { const dx = (tx - g.position.x) / td, dz = (tz - g.position.z) / td; g.position.x += dx * 3.2 * dt; g.position.z += dz * 3.2 * dt; g.position.y = getH(g.position.x, g.position.z) + Math.abs(Math.sin(t * 7)) * .05; }
    else { o.cd -= dt; if (o.cd <= 0) { o.cd = o.archer ? 2.2 + Math.random() : 3 + Math.random() * 1.5; throwSpear(g.position, tx, ty, tz, o.archer ? 1.8 : 3, !!o.archer); } }
    o.mc = Math.max(0, (o.mc || 0) - dt);
    if (td < 3.2 && o.mc <= 0) { o.mc = 2.2; if (!tf) hurtPlayer(g.position.x, g.position.z); else { tf.userData.kneel = 3; if (entHit(tf, 20, true) <= 0) friendDown(tf, false); } }
    if (d > 80) { o.st = th.k === "e" ? "patrol" : "idle"; if (th.k === "e") { o.hx = g.position.x; o.hz = g.position.z; } else { o.hx = g.position.x; o.hz = g.position.z; } }
  }
  for (const sp of spears.slice()) {
    sp.life -= dt; sp.v.y -= 9 * dt; sp.m.position.addScaledVector(sp.v, dt); sp.m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), sp.v.clone().normalize());
    const p = sp.m.position; let hit = false;
    if (started && Math.hypot(p.x - P.x, p.y - (P.y + 1.1), p.z - P.z) < 1.1) { hurtPlayer(p.x - sp.v.x, p.z - sp.v.z, sp.dmg); hit = true; }
    if (!hit) for (const f of ents.followers) if (Math.hypot(p.x - f.position.x, p.y - (f.position.y + 1), p.z - f.position.z) < 1) { f.userData.kneel = 3; if (entHit(f, 20, true) <= 0) friendDown(f, false); hit = true; break; }
    if (hit || sp.life <= 0 || p.y < getH(p.x, p.z)) { scene.remove(sp.m); spears.splice(spears.indexOf(sp), 1); }
  }
  for (const f of ents.followers) {
    f.userData.kneel = Math.max(0, (f.userData.kneel || 0) - dt); f.scale.y = f.userData.kneel > 0 ? .65 : 1;
    f.userData.fcd = (f.userData.fcd || 1) - dt; if (f.userData.kneel > 0 || f.userData.fcd > 0) continue;
    let best = null, bd = 30; for (const th of threats) { const d = Math.hypot(th.g.position.x - f.position.x, th.g.position.z - f.position.z); if (d < bd && th.o.st !== "flee") { bd = d; best = th; } }
    if (!best) { f.userData.fcd = .5; continue; }
    f.userData.fcd = 1.8 + Math.random() * .7; f.rotation.y = Math.atan2(best.g.position.x - f.position.x, best.g.position.z - f.position.z);
    const a = new THREE.Group(), sh = new THREE.Mesh(new THREE.CylinderGeometry(.02, .02, 1.2, 5), woodMat), tp = new THREE.Mesh(new THREE.ConeGeometry(.05, .18, 5), new THREE.MeshStandardMaterial({ color: 0xaaaaaa, metalness: .8 })); tp.position.y = .65; a.add(sh, tp);
    const st = new THREE.Vector3(f.position.x, f.position.y + 1.6, f.position.z), tg = new THREE.Vector3(best.g.position.x + (Math.random() - .5) * 1.2, best.g.position.y + 1.2, best.g.position.z + (Math.random() - .5) * 1.2), dir = tg.clone().sub(st).normalize();
    a.position.copy(st); a.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); scene.add(a); ents.arrows.push({ a, v: dir.multiplyScalar(58).add(new THREE.Vector3(0, 1.5, 0)), life: 2.5, ally: true });
  }
  for (const m of amb) {
    if (m.kind !== "villager") continue; let near = 99; for (const th of threats) if (th.o.st === "engage") near = Math.min(near, Math.hypot(th.g.position.x - m.g.position.x, th.g.position.z - m.g.position.z));
    if (near < 14) { m.st = "scare"; const th = threats.find(x => x.o.st === "engage"), L = Math.hypot(m.g.position.x - th.g.position.x, m.g.position.z - th.g.position.z) || 1; m.g.position.x += (m.g.position.x - th.g.position.x) / L * 5 * dt; m.g.position.z += (m.g.position.z - th.g.position.z) / L * 5 * dt; m.g.position.y = getH(m.g.position.x, m.g.position.z); m.g.rotation.y = Math.atan2(m.g.position.x - th.g.position.x, m.g.position.z - th.g.position.z); }
    else if (m.st === "scare") { m.st = "idle"; m.hx = m.g.position.x; m.hz = m.g.position.z; }
  }
}


// ================= detailed horse (procedural, anatomical proportions) + riding =================
let hoofT = 0, rideAcc = 0, lastRX = 0, lastRZ = 0;
function buildHorse(coatHex, maneHex, blaze) {
  const coat = new THREE.MeshStandardMaterial({ color: coatHex, roughness: .55 }), dark = new THREE.MeshStandardMaterial({ color: maneHex, roughness: .8 }), hoof = new THREE.MeshStandardMaterial({ color: 0x1b1410, roughness: .5 }),
    leather = new THREE.MeshStandardMaterial({ color: 0x4a2f1a, roughness: .7 }), blanket = new THREE.MeshStandardMaterial({ color: 0xe8e0cc, roughness: .9 }), trim = new THREE.MeshStandardMaterial({ color: 0x2f7a4f, roughness: .8 }), white = new THREE.MeshStandardMaterial({ color: 0xf1ece0, roughness: .7 });
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body); body.rotation.y = Math.PI / 2; // الأمام = -z
  const mesh = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, p = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; p.add(m); return m; };
  const limb = (a, b, r1, r2, mat, p) => { const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length(), c = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, L, 10), mat); c.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); c.castShadow = true; p.add(c); return c; };
  // الجذع: دوران حول المحور x بمقطع غير متناظر
  const prof = [[.04, -1.0], [.2, -.95], [.34, -.8], [.41, -.5], [.44, -.1], [.45, .25], [.42, .55], [.34, .8], [.18, .95], [.04, 1.02]].map(([r, x]) => new THREE.Vector2(r, x));
  const torso = new THREE.Mesh(new THREE.LatheGeometry(prof, 20), coat); torso.rotation.z = -Math.PI / 2; torso.scale.set(1, 1, .88); torso.position.y = 1.15; torso.castShadow = true; body.add(torso);
  mesh(new THREE.SphereGeometry(.4, 14, 10), coat, -.72, 1.2, 0, 0, 0, 0).scale.set(1.0, .95, .95);                 // الكفل
  mesh(new THREE.SphereGeometry(.36, 14, 10), coat, .62, 1.12, 0).scale.set(.95, 1, .9);                              // الصدر
  // العنق والرأس
  limb([.72, 1.38, 0], [1.08, 1.82, 0], .22, .15, coat, body); limb([1.08, 1.82, 0], [1.3, 2.05, 0], .15, .11, coat, body);
  limb([1.3, 2.05, 0], [1.72, 1.78, 0], .115, .065, coat, body);                                                        // الوجه
  mesh(new THREE.SphereGeometry(.12, 10, 8), coat, 1.3, 2.05, 0).scale.set(1.1, 1, .9);
  mesh(new THREE.SphereGeometry(.075, 10, 8), coat, 1.74, 1.77, 0);                                                    // الخطم
  if (blaze) limb([1.34, 2.04, 0], [1.7, 1.8, 0], .035, .03, white, body);                                              // غُرّة بيضاء
  for (const s of [-1, 1]) { mesh(new THREE.ConeGeometry(.04, .17, 6), coat, 1.22, 2.2, s * .07, 0, 0, s * .12); mesh(new THREE.SphereGeometry(.024, 8, 6), hoof, 1.42, 2.06, s * .095); }
  // السرج واللجام
  mesh(new THREE.BoxGeometry(.8, .045, .66), blanket, .05, 1.57, 0); mesh(new THREE.BoxGeometry(.8, .045, .06), trim, .05, 1.595, .31); mesh(new THREE.BoxGeometry(.8, .045, .06), trim, .05, 1.595, -.31);
  mesh(new THREE.BoxGeometry(.5, .1, .4), leather, .05, 1.64, 0); mesh(new THREE.TorusGeometry(.09, .012, 6, 14), leather, 1.52, 1.93, 0, 0, Math.PI / 2, -.5);
  for (const s of [-1, 1]) limb([1.6, 1.82, s * .06], [.9, 1.6, s * .02], .008, .008, leather, body);                  // الزمام
  // العرف والذيل
  for (let i = 0; i < 9; i++) { const t = i / 8, x = .78 + t * .52, y = 1.55 + t * .55; mesh(new THREE.BoxGeometry(.07, .22, .05), dark, x - .05, y + .06, 0, 0, 0, -.5 - t * .15); }
  mesh(new THREE.BoxGeometry(.1, .2, .05), dark, 1.35, 2.2, 0, 0, 0, -1.0);                                              // الناصية
  limb([-.98, 1.4, 0], [-1.25, 1.05, 0], .08, .05, dark, body); limb([-1.25, 1.05, 0], [-1.42, .55, 0], .05, .03, dark, body); limb([-1.42, .55, 0], [-1.47, .15, 0], .03, .012, dark, body);
  // القوائم قابلة للتحريك
  const legs = [];
  for (const [lx, lz, hind] of [[.55, .17, 0], [.55, -.17, 0], [-.62, .19, 1], [-.62, -.19, 1]]) {
    const lg = new THREE.Group(); lg.position.set(lx, 1.0, lz); body.add(lg);
    const k = hind ? [-.12, -.5, .08] : [.03, -.5, 0], f = hind ? [-.2, -.9, .0] : [.0, -.9, 0];
    limb([0, 0, 0], k, hind ? .17 : .14, .085, coat, lg); mesh(new THREE.SphereGeometry(.085, 8, 6), coat, k[0], k[1], 0, 0, 0, 0, lg);
    limb(k, f, .06, .05, coat, lg); mesh(new THREE.SphereGeometry(.055, 8, 6), coat, f[0], f[1], 0, 0, 0, 0, lg);
    mesh(new THREE.CylinderGeometry(.06, .075, .1, 10), hoof, f[0], f[1] - .08, 0, 0, 0, 0, lg); mesh(new THREE.CylinderGeometry(.062, .062, .04, 10), white, f[0], f[1] - .02, 0, 0, 0, 0, lg);
    legs.push({ lg, ph: (lx > 0 ? 0 : Math.PI) + (lz > 0 ? 0 : Math.PI / 2) });
  }
  g.userData.legs = legs; return g;
}
const COATS = [[0x6b4630, 0x1d140e, true], [0x2f2118, 0x120c08, false], [0x9a6a3a, 0x3a2614, true], [0xb89a6a, 0xe8dcc0, false]];
[[-64, 56, .6], [-59, 52, 2.3], [-80, 92, 1.0], [-72, 62, -.8]].forEach(([x, z, r], i) => { const g = buildHorse(...COATS[i]); g.position.set(x, getH(x, z), z); g.rotation.y = r; scene.add(g); mounts.push({ g, base: r }); });
horses.forEach(h => h.visible = false);
mounts.push(...MOUNTS_EARLY);
const RIDE = { horse: { eye: 2.55, walk: 8.5, run: 15, name: "الفرس" }, donkey: { eye: 2.2, walk: 7, run: 11, name: "الحمار" }, camel: { eye: 3.4, walk: 6.5, run: 11, name: "الجمل" } };
function mount(h) { riding = h; P.stam = 100; lastRX = P.x; lastRZ = P.z; say("✓ امتطيتَ الفرس — Shift للعدو · زر تفاعل للنزول"); }
function dismount() { const h = riding; riding = null; const sy = Math.sin(P.yaw), cy = Math.cos(P.yaw); P.x = h.g.position.x + cy * 2.3; P.z = h.g.position.z - sy * 2.3; say("نزلتَ عن الفرس"); }
function hoofBurst() { if (!AC) return; for (let k = 0; k < 9; k++) { const o = AC.createOscillator(), g = AC.createGain(), t0 = AC.currentTime + k * .22; o.type = "sine"; o.frequency.setValueAtTime(150, t0); o.frequency.exponentialRampToValueAtTime(55, t0 + .08); g.gain.setValueAtTime(.16, t0); g.gain.exponentialRampToValueAtTime(.001, t0 + .1); o.connect(g); g.connect(AC.destination); o.start(t0); o.stop(t0 + .12); } }
function ridingTick(dt, t) {
  for (const m of mounts) { if (!m.mk) { const mk = new THREE.Mesh(new THREE.ConeGeometry(.22, .5, 4), new THREE.MeshBasicMaterial({ color: 0xffd24a })); mk.rotation.x = Math.PI; mk.position.y = (m.kind === "camel" ? 3.9 : 3.1) / (m.g.scale.y || 1); m.g.add(mk); m.mk = mk; m.mk0 = mk.position.y; } m.mk.visible = m !== riding; m.mk.position.y = m.mk0 + Math.sin(t * 3) * .1; if (m !== riding) { m.g.position.y = getH(m.g.position.x, m.g.position.z); for (const L of (m.g.userData.legs || [])) L.lg.rotation.z += (0 - L.lg.rotation.z) * Math.min(1, dt * 6); } }
  if (!riding) return;
  const sy = Math.sin(P.yaw), cy = Math.cos(P.yaw), moved = Math.hypot(P.x - lastRX, P.z - lastRZ); lastRX = P.x; lastRZ = P.z;
  const g = riding.g; g.position.set(P.x + sy * .2, getH(P.x, P.z) + (moved > .01 ? Math.abs(Math.sin(t * 9)) * .05 : 0), P.z + cy * .2); g.rotation.y = P.yaw + (riding.kind === "camel" && !riding.model ? Math.PI / 2 : 0); g.rotation.x = moved > .01 ? Math.sin(t * 9) * .02 : 0;
  rideAcc += moved; for (const L of (g.userData.legs || [])) L.lg.rotation.z = moved > .01 ? Math.sin(t * 11 + L.ph) * (moved / dt > 11 ? .75 : .45) : L.lg.rotation.z * .85;
  if (rideAcc >= 10) { const tk = mission && mission.tasks.find(x => x.w === "ride" && (mprog[x.id] || 0) < x.n); if (tk) { mprog[tk.id] = Math.min(tk.n, (mprog[tk.id] || 0) + Math.floor(rideAcc / 10) * 10); saveProg(); updateObj(); if (mprog[tk.id] >= tk.n) say("✓ " + tk.t); } rideAcc %= 10; }
  if (moved > .05) { hoofT -= dt; if (hoofT <= 0) { hoofBurst(); hoofT = 8 + Math.random() * 4; } }
}



// ================= detailed faces: drawn on canvas, used for the 3D heads and for the IGI-style portraits =================
const FACE_V = [
  { tone: "#c99a6b", beard: 1, eye: "#2b1a10", age: 0, brow: 1.2 }, { tone: "#b98558", beard: 2, eye: "#1c120a", age: 1, brow: 1.6 }, { tone: "#d8b088", beard: 0, eye: "#3a2a1a", age: 0, brow: 1 },
  { tone: "#a8744a", beard: 3, eye: "#2b1a10", age: 2, brow: 1.4 }, { tone: "#8d5e3a", beard: 1, eye: "#120a05", age: 0, brow: 1.8 }, { tone: "#c28d62", beard: 2, eye: "#2e3a2a", age: 1, brow: 1.3 },
  { tone: "#d2a47a", beard: 1, eye: "#3a2412", age: 1, brow: 1.1 }, { tone: "#b07a50", beard: 0, eye: "#1c120a", age: 0, brow: 1.5 }, { tone: "#9a6a44", beard: 2, eye: "#2b1a10", age: 2, brow: 1.7 }, { tone: "#caa078", beard: 3, eye: "#3a2a1a", age: 2, brow: 1.2 }];
FACE_V.forEach((f, i) => f.id = i + 1);
const PLAYER_FACE = { id: 77, tone: "#c8975f", beard: 1, eye: "#241509", age: 0, brow: 1.4 };
function shadeC(hex, k) { const n = parseInt(hex.slice(1), 16); const c = x => Math.max(0, Math.min(255, Math.round(x * k))); return "rgb(" + c(n >> 16) + "," + c((n >> 8) & 255) + "," + c(n & 255) + ")"; }
function seedRnd(s) { let a = s * 9301 + 49297; return () => (a = (a * 9301 + 49297) % 233280) / 233280; }
function drawFace(x, cx, cy, s, v, ears) {
  const w = s * .8, R = seedRnd(v.id), dark = v.age === 2 || v.beard === 3 ? "#8a8680" : "#241810", hair = v.beard === 3 ? "#c9c5bc" : "#1f140c";
  const facePath = () => { x.beginPath(); x.moveTo(cx, cy - s * .5); x.bezierCurveTo(cx + w * .62, cy - s * .5, cx + w * .56, cy + s * .05, cx + w * .34, cy + s * .34); x.bezierCurveTo(cx + w * .2, cy + s * .52, cx - w * .2, cy + s * .52, cx - w * .34, cy + s * .34); x.bezierCurveTo(cx - w * .56, cy + s * .05, cx - w * .62, cy - s * .5, cx, cy - s * .5); x.closePath(); };
  if (ears) for (const sg of [-1, 1]) { x.fillStyle = shadeC(v.tone, .86); x.beginPath(); x.ellipse(cx + sg * w * .52, cy - s * .02, w * .07, s * .11, 0, 0, 7); x.fill(); x.fillStyle = shadeC(v.tone, .7); x.beginPath(); x.ellipse(cx + sg * w * .52, cy - s * .02, w * .035, s * .06, 0, 0, 7); x.fill(); }
  facePath(); let g = x.createRadialGradient(cx - w * .08, cy - s * .12, s * .06, cx, cy, s * .62); g.addColorStop(0, shadeC(v.tone, 1.14)); g.addColorStop(.6, shadeC(v.tone, .98)); g.addColorStop(1, shadeC(v.tone, .7)); x.fillStyle = g; x.fill();
  x.save(); facePath(); x.clip();
  for (const sg of [-1, 1]) { g = x.createRadialGradient(cx + sg * w * .27, cy + s * .14, 1, cx + sg * w * .27, cy + s * .14, s * .17); g.addColorStop(0, "rgba(200,90,70,.26)"); g.addColorStop(1, "rgba(200,90,70,0)"); x.fillStyle = g; x.fillRect(cx - w, cy - s * .2, w * 2, s * .7); }
  for (const sg of [-1, 1]) { g = x.createRadialGradient(cx + sg * w * .21, cy - s * .08, 1, cx + sg * w * .21, cy - s * .08, s * .13); g.addColorStop(0, "rgba(60,30,15,.3)"); g.addColorStop(1, "rgba(60,30,15,0)"); x.fillStyle = g; x.fillRect(cx - w, cy - s * .3, w * 2, s * .4); }
  // beard (under the mouth line, drawn before the lips)
  if (v.beard) { const full = v.beard >= 2, top = cy + s * (full ? .06 : .17); x.globalAlpha = v.beard === 1 ? .5 : .93; x.fillStyle = hair; x.beginPath(); x.moveTo(cx - w * .6, cy - s * .08); x.bezierCurveTo(cx - w * .5, top, cx - w * .3, cy + s * .24, cx, cy + s * .22); x.bezierCurveTo(cx + w * .3, cy + s * .24, cx + w * .5, top, cx + w * .6, cy - s * .08); x.lineTo(cx + w * .7, cy + s * .7); x.lineTo(cx - w * .7, cy + s * .7); x.closePath(); x.fill(); x.globalAlpha = 1;
    x.strokeStyle = v.beard === 3 ? "#efece4" : "#3a281a"; x.lineWidth = Math.max(1, s * .006); x.globalAlpha = .5; for (let i = 0; i < 160; i++) { const px = cx + (R() - .5) * w * 1.1, py = cy + s * .1 + R() * s * .42; x.beginPath(); x.moveTo(px, py); x.lineTo(px + (R() - .5) * s * .03, py + s * .04); x.stroke(); } x.globalAlpha = 1; }
  // mouth
  const my = cy + s * .27, mw = w * .2; x.fillStyle = "#8c4a3b"; x.beginPath(); x.moveTo(cx - mw, my); x.quadraticCurveTo(cx - mw * .4, my - s * .035, cx, my - s * .012); x.quadraticCurveTo(cx + mw * .4, my - s * .035, cx + mw, my); x.quadraticCurveTo(cx, my + s * .012, cx - mw, my); x.fill();
  x.fillStyle = "#a45d4b"; x.beginPath(); x.moveTo(cx - mw, my); x.quadraticCurveTo(cx, my + s * .05, cx + mw, my); x.quadraticCurveTo(cx, my + s * .01, cx - mw, my); x.fill(); x.strokeStyle = "#3a1810"; x.lineWidth = Math.max(1, s * .008); x.beginPath(); x.moveTo(cx - mw, my); x.quadraticCurveTo(cx, my + s * .014, cx + mw, my); x.stroke();
  if (v.beard) { x.fillStyle = hair; x.globalAlpha = v.beard === 1 ? .7 : .95; x.beginPath(); x.moveTo(cx - mw * 1.5, my - s * .02); x.quadraticCurveTo(cx - mw * .5, my - s * .075, cx, my - s * .045); x.quadraticCurveTo(cx + mw * .5, my - s * .075, cx + mw * 1.5, my - s * .02); x.quadraticCurveTo(cx, my - s * .03, cx - mw * 1.5, my - s * .02); x.fill(); x.globalAlpha = 1; }
  // nose
  g = x.createLinearGradient(cx - w * .08, 0, cx + w * .08, 0); g.addColorStop(0, "rgba(70,35,18,.28)"); g.addColorStop(.5, "rgba(255,235,200,.12)"); g.addColorStop(1, "rgba(70,35,18,.2)"); x.fillStyle = g; x.beginPath(); x.moveTo(cx - w * .04, cy - s * .1); x.lineTo(cx + w * .04, cy - s * .1); x.lineTo(cx + w * .09, cy + s * .14); x.lineTo(cx - w * .09, cy + s * .14); x.fill();
  x.fillStyle = "rgba(50,22,10,.55)"; for (const sg of [-1, 1]) { x.beginPath(); x.ellipse(cx + sg * w * .06, cy + s * .155, w * .035, s * .016, sg * .3, 0, 7); x.fill(); }
  g = x.createRadialGradient(cx, cy + s * .12, 1, cx, cy + s * .12, s * .05); g.addColorStop(0, "rgba(255,235,205,.35)"); g.addColorStop(1, "rgba(255,235,205,0)"); x.fillStyle = g; x.fillRect(cx - s * .08, cy + s * .06, s * .16, s * .12);
  x.strokeStyle = "rgba(60,28,12,.4)"; x.lineWidth = Math.max(1, s * .01); x.beginPath(); x.moveTo(cx - w * .1, cy + s * .165); x.quadraticCurveTo(cx, cy + s * .19, cx + w * .1, cy + s * .165); x.stroke();
  // eyes
  const ey = cy - s * .085, ew = w * .13, eh = s * .028;
  for (const sg of [-1, 1]) { const ex = cx + sg * w * .21;
    x.fillStyle = "#efe7da"; x.beginPath(); x.moveTo(ex - ew, ey + eh * .2); x.quadraticCurveTo(ex, ey - eh * 2.1, ex + ew, ey); x.quadraticCurveTo(ex, ey + eh * 1.6, ex - ew, ey + eh * .2); x.fill();
    x.save(); x.beginPath(); x.moveTo(ex - ew, ey + eh * .2); x.quadraticCurveTo(ex, ey - eh * 2.1, ex + ew, ey); x.quadraticCurveTo(ex, ey + eh * 1.6, ex - ew, ey + eh * .2); x.clip();
    g = x.createRadialGradient(ex, ey, 1, ex, ey, eh * 1.9); g.addColorStop(0, "#000"); g.addColorStop(.35, v.eye); g.addColorStop(1, shadeC(v.eye.length === 7 ? v.eye : "#2b1a10", 2.2)); x.fillStyle = g; x.beginPath(); x.arc(ex, ey, eh * 1.75, 0, 7); x.fill();
    x.fillStyle = "#050302"; x.beginPath(); x.arc(ex, ey, eh * .8, 0, 7); x.fill(); x.fillStyle = "rgba(255,255,255,.9)"; x.beginPath(); x.arc(ex - eh * .5, ey - eh * .6, eh * .35, 0, 7); x.fill();
    x.fillStyle = "rgba(40,20,10,.35)"; x.fillRect(ex - ew, ey - eh * 2.3, ew * 2, eh * 1.2); x.restore();
    x.strokeStyle = "#1a0f08"; x.lineWidth = Math.max(1.2, s * .012); x.beginPath(); x.moveTo(ex - ew, ey + eh * .2); x.quadraticCurveTo(ex, ey - eh * 2.1, ex + ew, ey); x.stroke();
    x.strokeStyle = "rgba(60,28,12,.35)"; x.lineWidth = Math.max(1, s * .007); x.beginPath(); x.moveTo(ex - ew * .8, ey + eh * 1.5); x.quadraticCurveTo(ex, ey + eh * 2.3, ex + ew * .8, ey + eh * 1.4); x.stroke();
    // eyebrow: many hair strokes
    x.strokeStyle = dark; x.lineCap = "round"; for (let i = 0; i < 26; i++) { const t = i / 25, bx = ex + (t - .5) * ew * 2.7 * sg * -1 * -1, by = ey - eh * (3.1 + Math.sin(t * 3.1) * 1.1) + (sg > 0 ? 0 : 0); x.lineWidth = Math.max(1, s * .012 * v.brow * (1 - Math.abs(t - .45) * .6)); x.globalAlpha = .75; x.beginPath(); x.moveTo(bx - sg * ew * .05, by + eh * .4); x.lineTo(bx + sg * ew * .05, by - eh * .3); x.stroke(); } x.globalAlpha = 1;
    if (v.age >= 1) { x.strokeStyle = "rgba(60,30,15,.22)"; x.lineWidth = 1; for (let k = 0; k < 3; k++) { x.beginPath(); x.moveTo(ex + sg * ew * 1.05, ey - eh * .4 + k * eh * .8); x.lineTo(ex + sg * ew * 1.5, ey - eh * 1 + k * eh * 1.3); x.stroke(); } } }
  if (v.age >= 1) { x.strokeStyle = "rgba(60,30,15,.16)"; x.lineWidth = Math.max(1, s * .005); for (let k = 0; k < 3; k++) { x.beginPath(); x.moveTo(cx - w * .28, cy - s * (.27 - k * .035)); x.quadraticCurveTo(cx, cy - s * (.285 - k * .035), cx + w * .28, cy - s * (.27 - k * .035)); x.stroke(); } for (const sg of [-1, 1]) { x.beginPath(); x.moveTo(cx + sg * w * .1, cy + s * .14); x.quadraticCurveTo(cx + sg * w * .2, cy + s * .22, cx + sg * w * .19, cy + s * .3); x.stroke(); } }
  x.restore();
}
const _faceTex = {};
function faceTexture(v) {
  if (_faceTex[v.id]) return _faceTex[v.id]; const c = document.createElement("canvas"); c.width = 512; c.height = 256; const x = c.getContext("2d");
  x.fillStyle = v.tone; x.fillRect(0, 0, 512, 256); x.fillStyle = v.beard === 3 ? "#bdb9b0" : "#1f140c"; x.fillRect(0, 0, 512, 60); x.fillRect(256, 60, 256, 70);
  drawFace(x, 128, 142, 156, v, false);
  for (const ex of [0, 256, 512]) { x.fillStyle = shadeC(v.tone, .84); x.beginPath(); x.ellipse(ex, 138, 10, 22, 0, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return _faceTex[v.id] = t;
}
function mkPortrait(v, w = 300, h = 380) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"), cx = w / 2, s = h * .4, cy = h * .46;
  let g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "#5a4630"); g.addColorStop(1, "#1c140c"); x.fillStyle = g; x.fillRect(0, 0, w, h);
  g = x.createRadialGradient(cx, cy, 10, cx, cy, h * .7); g.addColorStop(0, "rgba(255,210,150,.35)"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, w, h);
  // neck
  g = x.createLinearGradient(cx - w * .075, 0, cx + w * .075, 0); g.addColorStop(0, shadeC(v.tone, .7)); g.addColorStop(.5, shadeC(v.tone, .95)); g.addColorStop(1, shadeC(v.tone, .68)); x.fillStyle = g; x.fillRect(cx - w * .075, cy + s * .25, w * .15, h * .3);
  // robe + shoulders
  g = x.createLinearGradient(0, h * .72, 0, h); g.addColorStop(0, "#efe5cf"); g.addColorStop(1, "#b9ab8e"); x.fillStyle = g; x.beginPath(); x.moveTo(-10, h + 5); x.quadraticCurveTo(cx - w * .4, h * .74, cx - w * .13, h * .72); x.lineTo(cx + w * .13, h * .72); x.quadraticCurveTo(cx + w * .4, h * .74, w + 10, h + 5); x.closePath(); x.fill();
  x.strokeStyle = "rgba(90,70,40,.3)"; x.lineWidth = 2; for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo(cx + (i - 2.5) * w * .08, h * .78); x.quadraticCurveTo(cx + (i - 2.5) * w * .11, h * .9, cx + (i - 2.5) * w * .15, h); x.stroke(); }
  x.fillStyle = "rgba(60,35,15,.55)"; x.beginPath(); x.moveTo(cx - w * .09, h * .72); x.lineTo(cx, h * .8); x.lineTo(cx + w * .09, h * .72); x.fill();
  // headcloth behind face
  x.fillStyle = "#f1ece0"; x.beginPath(); x.moveTo(cx - w * .36, cy - s * .35); x.quadraticCurveTo(cx, cy - s * .95, cx + w * .36, cy - s * .35); x.quadraticCurveTo(cx + w * .42, cy + s * .3, cx + w * .3, cy + s * .75); x.lineTo(cx - w * .3, cy + s * .75); x.quadraticCurveTo(cx - w * .42, cy + s * .3, cx - w * .36, cy - s * .35); x.fill();
  drawFace(x, cx, cy, s, v, true);
  // cloth over forehead + agal band
  x.fillStyle = "#f4efe3"; x.beginPath(); x.moveTo(cx - w * .34, cy - s * .2); x.quadraticCurveTo(cx - w * .3, cy - s * .62, cx, cy - s * .64); x.quadraticCurveTo(cx + w * .3, cy - s * .62, cx + w * .34, cy - s * .2); x.quadraticCurveTo(cx + w * .2, cy - s * .33, cx, cy - s * .31); x.quadraticCurveTo(cx - w * .2, cy - s * .33, cx - w * .34, cy - s * .2); x.fill();
  x.strokeStyle = "rgba(120,105,80,.35)"; x.lineWidth = 1.5; for (let i = -3; i <= 3; i++) { x.beginPath(); x.moveTo(cx + i * w * .07, cy - s * .62); x.quadraticCurveTo(cx + i * w * .09, cy - s * .45, cx + i * w * .1, cy - s * .32); x.stroke(); }
  x.strokeStyle = "#1a1410"; x.lineWidth = s * .05; x.beginPath(); x.ellipse(cx, cy - s * .53, w * .33, s * .1, 0, Math.PI * 1.02, Math.PI * 1.98, true); x.stroke();
  g = x.createRadialGradient(cx, cy, h * .3, cx, cy, h * .75); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,.55)"); x.fillStyle = g; x.fillRect(0, 0, w, h);
  return c;
}
// ================= human mannequin (Quaternius UAL, CC0, faceless) — dressed in white (Muslims) or red/dark (enemies) =================
const humans = [];
function findBone(root, name) { let r = null; root.traverse(o => { if (!r && o.name.toLowerCase() === name) r = o; }); return r; }
let faceN = 0;
function mkMan(robe, turban, prop) {
  let faceInfo = null; const gl = MD.Man, root = skClone(gl.scene), muslim = robe === ROBE_W; root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root), sc = 1.84 / ((box.max.y - box.min.y) || 1.83); root.scale.setScalar(sc);
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; o.material = o.material.clone(); const c = new THREE.Color(muslim ? 0xefe3c8 : robe); if (o.material.name === "M_Joints") o.material.color.copy(c).multiplyScalar(muslim ? .82 : 1.5); else o.material.color.copy(c); o.material.roughness = .9; o.material.metalness = 0; } });
  const head = findBone(root, "head"), hand = findBone(root, "hand_r"), hl = findBone(root, "hand_l");
  const skin = new THREE.MeshStandardMaterial({ color: 0xc99a6b, roughness: .8 }), cloth = new THREE.MeshStandardMaterial({ color: turban, roughness: .9 }), leather = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: .8 }), red = new THREE.MeshStandardMaterial({ color: 0x7a1d17, roughness: .9 }), wood = woodMat;
  if (head) {
    const hs = 1 / sc;
    const fv = FACE_V[(faceN++) % FACE_V.length]; faceInfo = fv;
    const sk = new THREE.Mesh(new THREE.SphereGeometry(.112 * hs, 24, 16), new THREE.MeshStandardMaterial({ map: faceTexture(fv), color: 0xcfc6bc, roughness: .8 })); sk.position.set(0, .1 * hs, .015 * hs); head.add(sk);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(.02 * hs, .05 * hs, 6), new THREE.MeshStandardMaterial({ color: new THREE.Color(fv.tone).multiplyScalar(.95), roughness: .8 })); nose.rotation.x = Math.PI / 2 + .25; nose.position.set(0, .095 * hs, .125 * hs); head.add(nose);
    if (muslim) { const t1 = new THREE.Mesh(new THREE.TorusGeometry(.118 * hs, .05 * hs, 8, 16), cloth); t1.rotation.x = Math.PI / 2; t1.position.set(0, .17 * hs, 0); head.add(t1); const t2 = new THREE.Mesh(new THREE.TorusGeometry(.1 * hs, .042 * hs, 8, 16), cloth); t2.rotation.x = Math.PI / 2; t2.position.set(0, .22 * hs, 0); head.add(t2); }
    else { const cap = new THREE.Mesh(new THREE.SphereGeometry(.125 * hs, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), leather); cap.position.set(0, .13 * hs, 0); head.add(cap); const band = new THREE.Mesh(new THREE.TorusGeometry(.125 * hs, .022 * hs, 6, 14), red); band.rotation.x = Math.PI / 2; band.position.set(0, .15 * hs, 0); head.add(band); }
  }
  if (hand) {
    const hs = 1 / sc;
    if (prop === "spear") { const p = new THREE.Mesh(new THREE.CylinderGeometry(.018 * hs, .018 * hs, 2.5 * hs, 6), wood); p.position.set(0, .3 * hs, 0); hand.add(p); const tip = new THREE.Mesh(new THREE.ConeGeometry(.04 * hs, .22 * hs, 6), new THREE.MeshStandardMaterial({ color: 0x9a9a9a, metalness: .8, roughness: .4 })); tip.position.set(0, 1.6 * hs, 0); hand.add(tip); }
    if (prop === "bow") { const b = new THREE.Mesh(new THREE.TorusGeometry(.55 * hs, .018 * hs, 6, 14, Math.PI), wood); b.position.set(0, .1 * hs, 0); b.rotation.set(0, Math.PI / 2, 0); hand.add(b); }
    if (prop === "staff") { const p = new THREE.Mesh(new THREE.CylinderGeometry(.02 * hs, .025 * hs, 1.7 * hs, 6), wood); p.position.set(0, .2 * hs, 0); hand.add(p); }
    if (prop === "jar" && hl) { const j = new THREE.Mesh(new THREE.SphereGeometry(.17 * hs, 10, 8), new THREE.MeshStandardMaterial({ color: 0xa85f36, roughness: .85 })); j.position.set(0, .12 * hs, 0); hl.add(j); }
  }
  const wrap = new THREE.Group(); wrap.add(root); const skirt = new THREE.Mesh(new THREE.CylinderGeometry(.25, .42, 1.15, 14, 1, true), new THREE.MeshStandardMaterial({ color: muslim ? 0xefe3c8 : robe, roughness: .9, side: THREE.DoubleSide })); skirt.position.y = .62; skirt.castShadow = true; wrap.add(skirt); wrap.userData.body = new THREE.Object3D(); wrap.userData.cfg = { robe, turban, prop }; wrap.userData.face = faceInfo;
  const mixer = new THREE.AnimationMixer(root), acts = {}; for (const c of gl.animations) acts[c.name] = mixer.clipAction(c);
  const ent = { mixer, acts, cur: null, wrap, lx: 0, lz: 0, init: false }; animSet(ent, "Idle_Loop", 0); humans.push(ent); wrap.userData.ent = ent; return wrap;
}
function replacePersons() {
  const swap = (old, set) => { if (!old || !old.userData.cfg) return old; const c = old.userData.cfg, ng = mkMan(c.robe, c.turban, c.prop); ng.position.copy(old.position); ng.rotation.copy(old.rotation); ng.scale.copy(old.scale); const p = old.parent; if (p) { p.add(ng); p.remove(old); } set(ng); return ng; };
  for (const v of ents.vols) swap(v.g, ng => v.g = ng);
  ents.followers.forEach((f, i) => swap(f, ng => ents.followers[i] = ng));
  for (const e of ents.enemies) swap(e.g, ng => e.g = ng);
  for (const m of amb) swap(m.g, ng => m.g = ng);
}
const humanTick = (dt, t) => {
  for (let i = humans.length - 1; i >= 0; i--) { const ent = humans[i]; if (!ent.wrap.parent) { humans.splice(i, 1); continue; }
    const p = ent.wrap.position, d = Math.hypot(p.x - P.x, p.z - P.z); if (d > 120) continue;
    const sp = ent.init ? Math.hypot(p.x - ent.lx, p.z - ent.lz) / Math.max(dt, 1e-3) : 0; ent.init = true; ent.lx = p.x; ent.lz = p.z;
    if (sp > 3.2) { animSet(ent, "Jog_Fwd_Loop"); } else if (sp > .35) { animSet(ent, "Walk_Loop"); ent.acts.Walk_Loop && (ent.acts.Walk_Loop.timeScale = Math.max(.6, Math.min(1.6, sp / 1.3))); } else animSet(ent, "Idle_Loop");
    ent.mixer.update(dt); }
};

// ================= real animated animal models (Quaternius, CC0) replace the procedural ones once loaded =================
const mixers = [], MD = {};
function animSet(ent, name, fade = .25) { if (!ent || ent.cur === name || !ent.acts[name]) return; const nx = ent.acts[name]; nx.reset().fadeIn(fade).play(); if (ent.cur && ent.acts[ent.cur]) ent.acts[ent.cur].fadeOut(fade); if (name === "Death") { nx.setLoop(THREE.LoopOnce, 1); nx.clampWhenFinished = true; } ent.cur = name; }
function mkAnimal(key, len, tint) {
  const gl = MD[key], root = skClone(gl.scene); root.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(root); const sc = len / (box.max.z - box.min.z); root.scale.setScalar(sc); root.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(root); root.position.set(0, -box.min.y, -(box.max.z + box.min.z) / 2);
  const inner = new THREE.Group(); inner.add(root); inner.rotation.y = Math.PI; const wrap = new THREE.Group(); wrap.add(inner);
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; o.material = o.material.clone(); if (tint) tint(o.material); } });
  const mixer = new THREE.AnimationMixer(root), acts = {}; for (const c of gl.animations) acts[c.name] = mixer.clipAction(c);
  const ent = { mixer, acts, cur: null, wrap, lx: 0, lz: 0 }; animSet(ent, "Idle", 0); mixers.push(ent); wrap.userData.ent = ent; return wrap;
}
const coatTint = (coat, mane) => m => { const c = new THREE.Color(coat); if (m.name === "Main") m.color.copy(c); else if (m.name === "Main_Light") m.color.copy(c).multiplyScalar(1.6); else if (m.name === "Main_Dark") m.color.copy(c).multiplyScalar(.55); else if (m.name === "Hair" && mane != null) m.color.setHex(mane); };
function swapMount(m, ng) { const o = m.g; ng.position.copy(o.position); ng.rotation.y = o.rotation.y; scene.add(ng); o.visible = false; if (o.parent) o.parent.remove(o); m.g = ng; m.mk = null; m.model = true; }
Promise.all(["Horse", "Donkey", "Deer", "Alpaca", "Man"].map(n => new Promise(res => new GLTFLoader().load("tex/models/" + n + ".glb", g => { MD[n] = g; res(); }, undefined, () => res())))).then(() => {
  mounts.forEach((m, i) => {
    let ng = null;
    if (m.kind === "camel" && MD.Alpaca) { ng = mkAnimal("Alpaca", 2.6, mt => { const c = new THREE.Color(0xb08a58); if (mt.name === "Main") mt.color.copy(c); else if (mt.name === "Main_Light") mt.color.copy(c).multiplyScalar(1.25); else if (mt.name === "Main_Dark") mt.color.setHex(0x2a1c10); }); const hump = new THREE.Mesh(new THREE.SphereGeometry(.42, 12, 10), new THREE.MeshStandardMaterial({ color: 0xb08a58, roughness: .9 })); hump.scale.set(1, 1.15, 1.35); hump.position.set(0, 2.1, .05); hump.castShadow = true; ng.add(hump); }
    else if (m.kind === "donkey" && MD.Donkey) ng = mkAnimal("Donkey", 1.9, null);
    else if (!m.kind && MD.Horse) { const cc = COATS[i] || COATS[0]; ng = mkAnimal("Horse", 2.4, coatTint(cc[0], cc[1])); }
    if (ng) swapMount(m, ng);
  });
  if (MD.Deer) for (const a of fauna) if (a.kind === "gazelle") { const ng = mkAnimal("Deer", 1.5, coatTint(0xc89a5c)); ng.userData.hpMax = ng.userData.hp = 60; ng.position.copy(a.g.position); ng.rotation.y = a.g.rotation.y; scene.add(ng); a.g.visible = false; FA.remove(a.g); a.g = ng; a.model = true; }
  if (MD.Man) { window.__manReady = true; replacePersons(); }
  window.__modelsReady = true;
});
let _mt = 0;
window.__modelTick = (dt, t) => {
  humanTick(dt, t);
  for (const m of mounts) { const ent = m.g.userData.ent; if (!ent) continue; const sp = Math.hypot(m.g.position.x - ent.lx, m.g.position.z - ent.lz) / Math.max(dt, 1e-3); ent.lx = m.g.position.x; ent.lz = m.g.position.z;
    if (sp > 9) { animSet(ent, "Gallop"); ent.acts.Gallop && (ent.acts.Gallop.timeScale = Math.min(1.6, sp / 11)); } else if (sp > .8) { animSet(ent, "Walk"); ent.acts.Walk && (ent.acts.Walk.timeScale = Math.min(1.8, sp / 2.5)); } else animSet(ent, "Idle"); }
  for (const a of fauna) { const ent = a.g.userData && a.g.userData.ent; if (!ent) continue; if (a.st === "down") animSet(ent, "Death"); else if (a.st === "flee") animSet(ent, "Gallop"); else animSet(ent, "Walk"); }
  for (const ent of mixers) { const p = ent.wrap.position; if (Math.hypot(p.x - P.x, p.z - P.z) < 140) ent.mixer.update(dt); }
};


// ================= health, auras, friend casualties =================
const fxSet = new Set();
function topOf(g) { if (g.userData.top == null) { const b = new THREE.Box3().setFromObject(g); g.userData.top = Math.max(.6, b.max.y - b.min.y) + .35; } return g.userData.top; }
function hpSprite(g) { let b = g.userData.hpb; if (b) return b; const c = document.createElement("canvas"); c.width = 64; c.height = 10; const tx = new THREE.CanvasTexture(c), sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, depthTest: false, transparent: true })); sp.scale.set(1.3, .2, 1); sp.position.y = topOf(g) / (g.scale.y || 1); sp.renderOrder = 10; g.add(sp); b = g.userData.hpb = { c, tx, sp }; return b; }
function hideHp(g) { if (g.userData.hpb) g.userData.hpb.sp.visible = false; if (g.userData.aura) { g.remove(g.userData.aura.m); g.userData.aura = null; } g.userData.hp = g.userData.hpMax || 100; }
function entHit(g, dmg, friend) {
  const u = g.userData; if (u.hp == null) u.hp = u.hpMax || 100; u.hp = Math.max(0, u.hp - dmg);
  const b = hpSprite(g), x = b.c.getContext("2d"), r = u.hp / (u.hpMax || 100); x.clearRect(0, 0, 64, 10); x.fillStyle = "#000b"; x.fillRect(0, 0, 64, 10); x.fillStyle = r > .6 ? "#5fae7a" : r > .3 ? "#e6b655" : "#d1634f"; x.fillRect(1, 1, 62 * r, 8); b.tx.needsUpdate = true; b.sp.visible = true; u.hpT = 3;
  if (u.aura) u.aura.life = 1.3; else { const h = topOf(g) / (g.scale.y || 1), m = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: friend ? 0xff2a1a : 0xffb040, transparent: true, opacity: .3, blending: THREE.AdditiveBlending, depthWrite: false })); m.scale.set(.85, h / 2, .85); m.position.y = h / 2; g.add(m); u.aura = { m, life: 1.3 }; }
  fxSet.add(g); return u.hp;
}
function fxTick(dt, t) { for (const g of fxSet) { const u = g.userData; if (u.hpb && u.hpT > 0) { u.hpT -= dt; if (u.hpT <= 0 && u.hp > 0) u.hpb.sp.visible = false; } if (u.aura) { u.aura.life -= dt; u.aura.m.material.opacity = Math.max(0, .2 + .2 * Math.sin(t * 16)) * Math.min(1, u.aura.life * 2); if (u.aura.life <= 0) { g.remove(u.aura.m); u.aura = null; } } if (!u.aura && !(u.hpb && u.hpb.sp.visible)) fxSet.delete(g); } }
function friendDown(g, byPlayer = true) {
  const i = ents.followers.indexOf(g); if (i >= 0) ents.followers.splice(i, 1); ents.vols = ents.vols.filter(v => v.g !== g);
  const m = amb.find(a => a.g === g); if (m) { m.st = "gone"; m.rs = 30; } const ent = g.userData.ent; if (ent) animSet(ent, "Death01", .1);
  setTimeout(() => { if (!m && g.parent) g.parent.remove(g); }, 1600);
  if (byPlayer) { powerChange(-20); say("سقط أحد المسلمين بسببك! الصديق أمانة"); } else say("سقط أحد جيشك");
}
function crowdHurt(c, dmg) {
  c.hp = (c.hp == null ? 100 : c.hp) - dmg; const pg = new THREE.Group(); pg.userData.top = 2.4; pg.userData.hpMax = 100; pg.userData.hp = c.hp + dmg; pg.position.set(c.x, getH(c.x, c.z), c.z); scene.add(pg); entHit(pg, dmg, true); setTimeout(() => scene.remove(pg), 3500);
  c.fx = c.x; c.fz = c.z; c.hurt = 3.4; hitMark("friend"); powerChange(c.hp <= 0 ? -12 : -4); say(c.hp <= 0 ? "سقط مدني بسببك! المدنيون أمانة" : "لا تؤذِ المدنيين! قوتك تضعف");
}
function crowdList() { const L = []; if (typeof crowd !== "undefined" && crowd.visible) for (const c of crowdData) L.push(c); if (typeof crowd2 !== "undefined" && crowd2.visible) for (const c of crowd2Data) L.push(c); return L; }
function crowdArrowHit(ar) { for (const c of crowdList()) { if (!(c.hurt > 0) && c.x != null && hitSeg(ar, c.x, getH(c.x, c.z) + 1.1, c.z, 1.1)) { crowdHurt(c, 34); return true; } } return false; }
function animalHit(a, dmg) { const left = entHit(a.g, dmg, false); if (left <= 0) { a.st = "down"; a.dead = 0; const tk = findHunt(a.kind); if (tk) { addProg(tk.id); say("✓ صيد: " + ANAME[a.kind]); } else say("أصبتَ " + ANAME[a.kind]); } else if (a.st === "idle") { a.st = "flee"; a.fl = 3; } }
let hp = 100, lastHurt = 0;
const hpEl = document.createElement("div"); hpEl.style.cssText = "position:fixed;left:50%;bottom:44px;transform:translateX(-50%);width:200px;z-index:11;pointer-events:none;font:600 12px sans-serif;color:#f3e8d0;text-align:center;text-shadow:0 1px 3px #000"; hpEl.innerHTML = "الحياة<div style=\"height:8px;background:#0008;border-radius:9px;overflow:hidden;margin-top:2px\"><i id=\"hpFill\" style=\"display:block;height:100%;width:100%;background:#d1634f;transition:width .3s\"></i></div>"; document.body.appendChild(hpEl);
function setHp(v) { hp = clamp(v, 0, 100); const f = document.getElementById("hpFill"); if (f) f.style.width = hp + "%"; if (hp <= 0) defeat("هُزمتَ! نفدت حياتك، تعود إلى البداية"); }
function defeat(msg) { power = 40; try { localStorage.setItem("bd_power", "40"); } catch (e) { } hp = 100; const f = document.getElementById("hpFill"); if (f) f.style.width = "100%"; powerChange(0); hurtEl.style.opacity = 1; setTimeout(() => hurtEl.style.opacity = 0, 900); say(msg); P.x = mission && mission.ch === 0 ? 150 : -55; P.z = mission && mission.ch === 0 ? -48 : 62; if (riding) dismount(); }

// ================= tools: hand / axe / hammer / bow / sword =================
const TOOLS = [{ id: "hand", n: "اليد", e: "✋" }, { id: "axe", n: "الفأس", e: "🪓" }, { id: "hammer", n: "المطرقة", e: "🔨" }, { id: "bow", n: "القوس", e: "🏹" }, { id: "sword", n: "السيف", e: "⚔️" }];
let tool = "hand";
const toolBar = document.createElement("div"); toolBar.id = "toolBar"; toolBar.style.cssText = "position:fixed;right:8px;top:56%;transform:translateY(-50%);z-index:14;gap:6px;flex-direction:column";
toolBar.innerHTML = TOOLS.map((t, i) => "<button data-tool=\"" + t.id + "\"><span style=\"font-size:22px\">" + t.e + "</span><small>" + t.n + " <i>" + (i + 1) + "</i></small></button>").join(""); document.body.appendChild(toolBar);
const held = new THREE.Group(); cam.add(held); held.position.set(.42, -.36, -.75);
{ const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2a, roughness: .8 }), steel = new THREE.MeshStandardMaterial({ color: 0xb8b8b8, metalness: .85, roughness: .35 }), parts = {};
  const mk = (id, build) => { const g = new THREE.Group(); build(g); g.visible = false; held.add(g); parts[id] = g; };
  mk("axe", g => { const h = new THREE.Mesh(new THREE.CylinderGeometry(.018, .02, .6, 6), wood); h.rotation.z = -.5; g.add(h); const hd = new THREE.Mesh(new THREE.BoxGeometry(.2, .13, .03), steel); hd.position.set(.14, .27, 0); hd.rotation.z = -.5; g.add(hd); });
  mk("hammer", g => { const h = new THREE.Mesh(new THREE.CylinderGeometry(.018, .02, .55, 6), wood); h.rotation.z = -.5; g.add(h); const hd = new THREE.Mesh(new THREE.BoxGeometry(.17, .11, .11), steel); hd.position.set(.13, .25, 0); hd.rotation.z = -.5; g.add(hd); });
  mk("sword", g => { const b = new THREE.Mesh(new THREE.BoxGeometry(.045, .8, .012), steel); b.position.y = .4; g.add(b); const gd = new THREE.Mesh(new THREE.BoxGeometry(.22, .03, .03), wood); g.add(gd); const gr = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, .16, 6), wood); gr.position.y = -.09; g.add(gr); g.rotation.z = -.35; });
  mk("bow", g => { const b = new THREE.Mesh(new THREE.TorusGeometry(.38, .014, 6, 16, Math.PI), wood); b.rotation.z = Math.PI / 2; b.position.x = -.05; g.add(b); const s = new THREE.Mesh(new THREE.CylinderGeometry(.004, .004, .76, 4), steel); s.position.x = -.05; g.add(s); });
  held.userData.parts = parts; }
function selectTool(id, quiet) { if (!TOOLS.some(t => t.id === id)) return; tool = id; for (const k in held.userData.parts) held.userData.parts[k].visible = k === id; toolBar.querySelectorAll("button").forEach(b => b.classList.toggle("sel", b.dataset.tool === id)); updAct(); if (!quiet) say(TOOLS.find(t => t.id === id).e + " " + TOOLS.find(t => t.id === id).n); }
function cycleTool(d) { const i = TOOLS.findIndex(t => t.id === tool); selectTool(TOOLS[(i + d + TOOLS.length) % TOOLS.length].id); }
toolBar.addEventListener("click", e => { const b = e.target.closest("button"); if (b) { e.stopPropagation(); selectTool(b.dataset.tool); } });
toolBar.addEventListener("touchstart", e => e.stopPropagation(), { passive: true });
addEventListener("keydown", e => { const k = { Digit1: "hand", Digit2: "axe", Digit3: "hammer", Digit4: "bow", Digit5: "sword" }[e.code]; if (k && started) selectTool(k); });
const ACT = { hand: ["✋", "تفاعل"], axe: ["🪓", "اقطع"], hammer: ["🔨", "اضرب"], bow: ["🏹", "ارمِ"], sword: ["⚔️", "اضرب"] };
let setBf = () => { };
const actEl = document.createElement("div"); actEl.style.cssText = "position:fixed;left:50%;bottom:92px;transform:translateX(-50%);z-index:13;pointer-events:none;background:#000a;color:#ffd98a;border-radius:99px;padding:3px 16px;font:700 16px 'Segoe UI',Tahoma,sans-serif"; document.body.appendChild(actEl);
function updAct() { const a = ACT[tool]; actEl.textContent = a[0] + " " + a[1] + (document.body.classList.contains("mobile") ? "" : "  (انقر / E)"); actEl.style.display = started && !fath.active ? "" : "none"; setBf(a); }
setInterval(updAct, 400);
selectTool("hand", true); updAct();
function toolNeed(id) { const t = TOOLS.find(x => x.id === id); say("اختر " + t.n + " " + t.e + " من شريط الأدوات"); const b = toolBar.querySelector("[data-tool=\"" + id + "\"]"); if (b) { b.classList.add("need"); setTimeout(() => b.classList.remove("need"), 2500); } }
function meleeSwing() {
  if (!started || dlgOpen || fath.active || fireCd > 0) return; fireCd = .55; held.userData.swing = 1;
  const f = new THREE.Vector3(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)), inArc = (pos, r) => { const dx = pos.x - P.x, dz = pos.z - P.z, d = Math.hypot(dx, dz); return d < r && (dx * f.x + dz * f.z) / (d || 1) > .35; };
  for (const e of ents.enemies) if (e.st !== "flee" && inArc(e.g.position, 3.2)) { hitMark(); powerChange(2); if (entHit(e.g, 50, false) <= 0) { e.st = "flee"; const L = Math.hypot(e.g.position.x - P.x, e.g.position.z - P.z) || 1; e.dx = (e.g.position.x - P.x) / L; e.dz = (e.g.position.z - P.z) / L; addProg(e.task.id); say("✓ انسحب أحد المشركين"); powerChange(4); } }
  for (const m of amb) if (m.kind === "guard" && (m.st === "idle" || m.st === "engage") && inArc(m.g.position, 3.2)) { hitMark(); if (entHit(m.g, 50, false) <= 0) { powerChange(4); m.st = "flee"; m.fl = 0; const L = Math.hypot(m.g.position.x - P.x, m.g.position.z - P.z) || 1; m.dx = (m.g.position.x - P.x) / L; m.dz = (m.g.position.z - P.z) / L; say("انسحب حارس"); } }
  for (const a of fauna) if (a.st !== "down" && a.kind !== "bird" && inArc(a.g.position, 2.6)) { hitMark(); animalHit(a, 50); }
  const fr = [...ents.followers, ...ents.vols.map(v => v.g), ...amb.filter(a => a.kind === "villager" && a.st !== "gone").map(a => a.g)];
  for (const g of fr) if (inArc(g.position, 2.4)) { hitMark("friend"); powerChange(-10); say("ضربتَ أحد المسلمين! قوتك تضعف"); if (entHit(g, 30, true) <= 0) friendDown(g); }
  for (const c of crowdList()) if (!(c.hurt > 0) && c.x != null && inArc({ x: c.x, z: c.z }, 2.4)) crowdHurt(c, 40);
}
// ================= palm trees can be chopped (axe) =================
const palmDown = new Map(), palmHits = new Map(), felled = [];
function nearestPalm() { let b = -1, bd = 3.4; for (let i = 0; i < palmSpots.length; i++) { if (palmDown.has(i)) continue; const s = palmSpots[i], d = Math.hypot(s[0] - P.x, s[1] - P.z) - .5 * s[2]; if (d < bd) { bd = d; b = i; } } return b; }
function chopPalm(i) {
  const n = (palmHits.get(i) || 0) + 1; palmHits.set(i, n); held.userData.swing = 1; hitMark();
  if (n < 3) { say("🪓 ضربة " + n + " من 3"); return; }
  palmHits.delete(i); palmDown.set(i, performance.now()); const s = palmSpots[i], z = new THREE.Matrix4().makeScale(0, 0, 0);
  if (window.__palms) { window.__palms.trunk.setMatrixAt(i, z); window.__palms.crown.setMatrixAt(i, z); window.__palms.trunk.instanceMatrix.needsUpdate = window.__palms.crown.instanceMatrix.needsUpdate = true; }
  if (s[3]) { s[3].hw = s[3].hd = 0; }
  const fall = new THREE.Group(), tr = new THREE.Mesh(window.__palms.trunk.geometry, window.__palms.trunk.material), cr = new THREE.Mesh(window.__palms.crown.geometry, window.__palms.crown.material); fall.add(tr, cr); fall.scale.setScalar(s[2]); fall.position.set(s[0], getH(s[0], s[1]), s[1]); fall.rotation.y = Math.atan2(s[0] - P.x, s[1] - P.z); scene.add(fall); felled.push({ g: fall, t: 0, i });
  const tk = mission && mission.tasks.find(x => x.w === "chop" && (mprog[x.id] || 0) < x.n); if (tk) { addProg(tk.id); say("✓ جذع نخل (" + Math.min(tk.n, mprog[tk.id] || 0) + "/" + tk.n + ")"); } else say("🪵 قطعتَ نخلة وحصلتَ على جذعها");
}
function palmTick(dt, t) {
  for (const f of felled.slice()) { f.t += dt; const k = Math.min(1, f.t / 1.1); f.g.rotation.x = -(k * k) * 1.45; if (f.t > 6) { scene.remove(f.g); felled.splice(felled.indexOf(f), 1); } }
  const now = performance.now(); for (const [i, at] of palmDown) if (now - at > 90000) { palmDown.delete(i); const s = palmSpots[i]; if (window.__palms && palmBase[i]) { window.__palms.trunk.setMatrixAt(i, palmBase[i]); window.__palms.crown.setMatrixAt(i, palmBase[i]); window.__palms.trunk.instanceMatrix.needsUpdate = window.__palms.crown.instanceMatrix.needsUpdate = true; } if (s[3]) { s[3].hw = s[3].hd = .5 * s[2]; } }
}
// ================= clear goals: icon, text, distance and arrow to the current task =================
const goalEl = document.createElement("div"); goalEl.id = "goal"; goalEl.style.cssText = "position:fixed;top:74px;left:50%;transform:translateX(-50%);z-index:9;text-align:center;pointer-events:none;color:#fff;font:700 16px 'Segoe UI',Tahoma,sans-serif;text-shadow:0 2px 6px #000;background:#000a;border-radius:14px;padding:6px 16px;max-width:min(92vw,560px)"; document.body.appendChild(goalEl);
const TOOL_FOR = { chop: "axe", build: "hammer", recruit: "hand", ride: "hand", shoot: "bow", hunt: "bow" };
function firstPending() { if (!mission) return null; for (const t of mission.tasks) { const v = mprog[t.id] || 0; if (!(t.w === "visit" ? v >= 1 : v >= t.n)) return t; } return null; }
function nearestOf(list, xf, zf) { let b = null, bd = 1e9; for (const o of list) { const d = Math.hypot(xf(o) - P.x, zf(o) - P.z); if (d < bd) { bd = d; b = o; } } return b ? { x: xf(b), z: zf(b), d: bd } : null; }
function guideTarget(t) {
  if (t.w === "visit") { const p = POI[t.poi]; return { x: p.x, z: p.z, d: Math.hypot(p.x - P.x, p.z - P.z) }; }
  if (t.w === "collect") return nearestOf(targets.filter(g => g.task === t), o => o.x, o => o.z);
  if (t.w === "shoot") return nearestOf(ents.enemies.filter(e => e.st !== "flee" && e.task === t), o => o.g.position.x, o => o.g.position.z);
  if (t.w === "recruit") return nearestOf(ents.vols.filter(v => v.task === t), o => o.x, o => o.z);
  if (t.w === "build") return nearestOf(ents.slots.filter(s => !s.built && s.task === t), o => o.x, o => o.z);
  if (t.w === "hunt") return nearestOf(fauna.filter(a => a.st !== "down" && (t.type === "any" || a.kind === t.type)), o => o.g.position.x, o => o.g.position.z);
  if (t.w === "chop") return nearestOf(palmSpots.map((s, i) => ({ s, i })).filter(o => !palmDown.has(o.i)), o => o.s[0], o => o.s[1]);
  if (t.w === "ride") return riding ? null : nearestOf(mounts, o => o.g.position.x, o => o.g.position.z);
  return null;
}
// --- contextual tips (shown once each) + help panel ---
let tipsSeen = {}; try { tipsSeen = JSON.parse(localStorage.getItem("bd_tips") || "{}"); } catch (e) { }
const tipEl = document.createElement("div"); tipEl.style.cssText = "position:fixed;left:50%;top:26%;transform:translateX(-50%);z-index:16;max-width:min(88vw,520px);text-align:center;background:#1d160ef0;color:#f3e8d0;border:1px solid #e6b655;border-radius:12px;padding:10px 18px;font:600 16px/1.6 'Segoe UI',Tahoma,sans-serif;opacity:0;transition:opacity .4s;pointer-events:none"; document.body.appendChild(tipEl);
let tipUntil = 0;
function tip(id, txt, ms = 7000) { if (tipsSeen[id] || performance.now() < tipUntil) return; tipsSeen[id] = 1; try { localStorage.setItem("bd_tips", JSON.stringify(tipsSeen)); } catch (e) { } tipEl.textContent = "💡 " + txt; tipEl.style.opacity = 1; tipUntil = performance.now() + ms + 800; setTimeout(() => { tipEl.style.opacity = 0; }, ms); }
let _tt = 0;
function tipTick(dt) {
  _tt -= dt; if (_tt > 0) return; _tt = .7; if (!started || fath.active || dlgOpen) return;
  tip("start", isMobile ? "العصا اليسرى للمشي، واسحب بإصبعك الأيمن للنظر (يميناً/يساراً وأعلى/أسفل). اتبع المؤشر الأصفر نحو الهدف 🎯" : "WASD للمشي، الفأرة للنظر (أعلى/أسفل أيضاً)، واتبع المؤشر الأصفر نحو الهدف 🎯");
  const n = typeof nearest !== "undefined" ? nearest : null;
  if (n) { if (n.type === "palm" && tool !== "axe") tip("palm", "للنخلة: اختر الفأس 🪓 من شريط الأدوات الجانبي ثم اضغط «اقطع» ثلاث مرات"); if (n.type === "vol" && tool !== "hand") tip("vol", "لإقناع شخص: اختر اليد ✋ ثم اضغط «تفاعل» وتحدّث معه"); if (n.type === "slot" && tool !== "hammer") tip("slot", "للبناء: اختر المطرقة 🔨 ثم اضغط «اضرب» عند العمود الذهبي"); if (n.type === "horse") tip("horse", "اضغط «تفاعل» لتركب الدابة، وللنزول اضغطه مرة أخرى"); }
  if (ents.enemies.some(e => e.st !== "flee" && Math.hypot(e.g.position.x - P.x, e.g.position.z - P.z) < 50) && tool !== "bow" && tool !== "sword") tip("enemy", "عدوّ قريب! اختر القوس 🏹 وارمِه، أو السيف ⚔️ إن اقترب");
  if (hp < 35) tip("lowhp", "حياتك قليلة! ابتعد عن الأعداء وانتظر لتتجدد");
  if (power < 25) tip("lowpwr", "قوتك ضعيفة بسبب الأخطاء. لا تُصب المدنيين ولا الإخوة، وأنجز المهام لتتعافى");
}
{ const hb = document.createElement("button"); hb.id = "helpBtn"; hb.textContent = "؟ مساعدة"; hb.style.cssText = "position:fixed;top:44px;right:150px;z-index:13;background:#000a;color:#f3e8d0;border:1px solid #fff5;border-radius:10px;padding:4px 12px;font:600 14px 'Segoe UI',Tahoma,sans-serif;cursor:pointer;display:none"; document.body.appendChild(hb);
  setInterval(() => { hb.style.display = started && !fath.active ? "" : "none"; }, 400);
  hb.onclick = e => { e.stopPropagation(); dlgOpen = true; dlg.style.display = "flex"; dlg.style.background = "#000d";
    dlg.innerHTML = "<div style=\"max-width:560px;background:#271f16;border:1px solid #4a3d2a;border-radius:14px;padding:18px;text-align:right;line-height:1.9;font-size:16px\"><b style=\"color:#ffd24a\">كيف تلعب</b><br>🎯 المؤشر الأصفر ولافتة الهدف يدلّانك على المهمة التالية.<br>🛠 الأدوات (على الجانب): ✋ اليد للكلام والركوب · 🪓 الفأس لقطع النخل · 🔨 المطرقة للبناء · 🏹 القوس للرمي · ⚔️ السيف للدفاع القريب.<br>🔘 زر الفعل يتغيّر مع الأداة: «اقطع / اضرب / ارمِ / تفاعل».<br>🤝 لإقناع شخص: اليد ثم تفاعل، فتظهر صورتان وشريط إقناع؛ إن اقتنع رافقك إلى المعسكر.<br>⚠️ لا تؤذِ المدنيين ولا إخوتك: تضعف قوتك وتسقط حياتهم.<br>📋 زر «إخفاء المهام» يفرغ الشاشة، و«☰ الفصول» و«⏮ السابقة» و«⏭ التالية» للتنقل بين المراحل.<div style=\"text-align:center;margin-top:10px\"><button data-h=\"r\" style=\"padding:8px 14px;font:inherit;background:#31271b;color:#f3e8d0;border:1px solid #4a3d2a;border-radius:8px;cursor:pointer\">إعادة الإرشادات</button> <button data-h=\"x\" style=\"padding:8px 22px;font:inherit;background:#e6b655;color:#251a08;border:0;border-radius:8px;cursor:pointer\">فهمت</button></div></div>";
    dlg.onclick = ev => { const b = ev.target.closest("button"); if (!b) return; if (b.dataset.h === "r") { tipsSeen = {}; try { localStorage.removeItem("bd_tips"); } catch (x) { } say("ستظهر الإرشادات من جديد"); } dlg.style.display = "none"; dlgOpen = false; dlg.innerHTML = ""; }; }; }
// --- mission panel show/hide + on-screen direction marker ---
let objHidden = localStorage.getItem("bd_objhide") === "1";
const objBtn = document.createElement("button"); objBtn.id = "objBtn"; objBtn.style.cssText = "position:fixed;top:44px;right:12px;z-index:13;background:#000a;color:#f3e8d0;border:1px solid #fff5;border-radius:10px;padding:4px 12px;font:600 14px 'Segoe UI',Tahoma,sans-serif;cursor:pointer"; document.body.appendChild(objBtn);
function applyObj() { objBtn.textContent = objHidden ? "📋 إظهار المهام" : "📋 إخفاء المهام"; objEl.style.display = objHidden ? "none" : ""; objEl.dataset.hide = objHidden ? "1" : ""; }
objBtn.onclick = e => { e.stopPropagation(); objHidden = !objHidden; localStorage.setItem("bd_objhide", objHidden ? "1" : "0"); applyObj(); }; objBtn.ontouchstart = e => e.stopPropagation(); applyObj();
setInterval(() => { if (objHidden && objEl.style.display !== "none") objEl.style.display = "none"; objBtn.style.display = started && !fath.active ? "" : "none"; }, 250);
const gMark = document.createElement("div"); gMark.id = "goalMark"; gMark.style.cssText = "position:fixed;left:0;top:0;z-index:8;pointer-events:none;display:none;text-align:center;color:#ffd24a;font:700 15px 'Segoe UI',Tahoma,sans-serif;text-shadow:0 2px 6px #000;will-change:transform"; gMark.innerHTML = "<div id=gmA style='font-size:34px;line-height:1;filter:drop-shadow(0 2px 4px #000)'>▼</div><div id=gmD style='background:#000a;border-radius:8px;padding:0 8px'></div>"; document.body.appendChild(gMark);
const gmA = gMark.querySelector("#gmA"), gmD = gMark.querySelector("#gmD"), _v = new THREE.Vector3(); let curGoal = null;
function markTick() {
  const g = curGoal; if (!g || !started || fath.active) { gMark.style.display = "none"; return; }
  _v.set(g.x, getH(g.x, g.z) + 3, g.z).project(cam); const W = innerWidth, H = innerHeight, behind = _v.z > 1;
  let x = (_v.x * .5 + .5) * W, y = (-_v.y * .5 + .5) * H, ang = 0; const m = 46, top = 120, bot = H - 110;
  if (behind) { x = W - x; y = bot; }
  const on = !behind && x > m && x < W - m && y > top && y < bot;
  if (!on) { const cx = W / 2, cy = (top + bot) / 2; let dx = x - cx, dy = y - cy; if (behind) { dx = -dx || 1; } const k = Math.min((W / 2 - m) / (Math.abs(dx) || 1e-3), ((bot - top) / 2) / (Math.abs(dy) || 1e-3)); x = cx + dx * k; y = cy + dy * k; ang = Math.atan2(dy, dx) * 180 / Math.PI - 90; }
  gmA.style.transform = on ? "none" : "rotate(" + (ang + 180).toFixed(0) + "deg)"; gmA.textContent = on ? "▼" : "▲";
  gmD.textContent = Math.round(g.d) + " م"; gMark.style.display = "block"; gMark.style.transform = "translate(" + (x - 30).toFixed(0) + "px," + (y - 30).toFixed(0) + "px)";
}
let _gt = 0;
function goalTick(dt, t) {
  markTick(); tipTick(dt);
  _gt -= dt; if (_gt > 0) return; _gt = .15; if (!started || fath.active) { goalEl.style.display = "none"; curGoal = null; return; } const tk = firstPending();
  if (!mission || !mission.tasks.length) { goalEl.style.display = "none"; curGoal = null; return; }
  if (!tk) { curGoal = null; goalEl.style.display = "block"; goalEl.innerHTML = "✅ أكملتَ مهام الميدان<br><small>اضغط «⏭ المرحلة التالية» أو عد إلى اللعبة</small>"; return; }
  const g = guideTarget(tk); curGoal = g; goalEl.style.display = "block";
  let arrow = ""; if (g) { const dx = g.x - P.x, dz = g.z - P.z, f = [-Math.sin(P.yaw), -Math.cos(P.yaw)], r = [Math.cos(P.yaw), -Math.sin(P.yaw)], ang = Math.atan2(dx * r[0] + dz * r[1], dx * f[0] + dz * f[1]) * 180 / Math.PI; arrow = "<span style=\"display:inline-block;transform:rotate(" + ang.toFixed(0) + "deg);color:#ffd24a;font-size:22px\">▲</span> <b>" + Math.round(g.d) + " م</b>"; }
  const need = TOOL_FOR[tk.w]; goalEl.innerHTML = "🎯 " + (GICON[tk.w] || "") + " " + tk.t + "<br>" + arrow + (need && tool !== need ? " &nbsp; <small style=\"color:#9ee6b0\">الأداة: " + TOOLS.find(x => x.id === need).e + " " + TOOLS.find(x => x.id === need).n + "</small>" : "");
  toolBar.querySelectorAll("button").forEach(b => b.classList.toggle("need", !!need && tool !== need && b.dataset.tool === need));
}
function toolTick(dt, t) { const sw = held.userData.swing || 0; if (sw > 0) { held.userData.swing = Math.max(0, sw - dt * 3.2); const k = Math.sin((1 - held.userData.swing) * Math.PI); held.rotation.x = -k * 1.1; held.rotation.z = -k * .5; } else { held.rotation.x = held.rotation.z = 0; } held.position.y = -.36 + (moving() ? Math.sin(t * 9) * .012 : 0); held.visible = started && !fath.active; }
function moving() { return Math.hypot(P.x - (moving.lx || 0), P.z - (moving.lz || 0)) > .01 && ((moving.lx = P.x), (moving.lz = P.z), true) || ((moving.lx = P.x), (moving.lz = P.z), false); }

// ================= touch controls (Android) =================
const TC = { jx: 0, jy: 0, jump: false, run: false, jid: null, lid: null, jox: 0, joy: 0, lx: 0, ly: 0 };
if (isMobile) {
  const mk = (css, txt) => { const d = document.createElement("div"); d.className = "tc"; d.style.cssText = "position:fixed;z-index:12;user-select:none;touch-action:none;" + css; d.textContent = txt || ""; document.body.appendChild(d); return d; };
  const base = mk("left:5vw;bottom:7vh;width:26vmin;height:26vmin;border-radius:50%;background:#0004;border:2px solid #fff5"), knob = mk("left:calc(5vw + 8vmin);bottom:calc(7vh + 8vmin);width:10vmin;height:10vmin;border-radius:50%;background:#e6b655cc");
  const bj = mk("right:6vw;bottom:22vh;width:15vmin;height:15vmin;border-radius:50%;background:#0006;border:2px solid #fff6;color:#fff;font:600 3.4vmin sans-serif;display:flex;align-items:center;justify-content:center", "قفز");
  const br = mk("right:6vw;bottom:5vh;width:15vmin;height:15vmin;border-radius:50%;background:#0006;border:2px solid #fff6;color:#fff;font:600 3.4vmin sans-serif;display:flex;align-items:center;justify-content:center", "ركض");
  const bi = mk("right:24vw;bottom:22vh;width:15vmin;height:15vmin;border-radius:50%;background:#2f8f5acc;border:2px solid #fff6;color:#fff;font:600 3.2vmin sans-serif;display:flex;align-items:center;justify-content:center", "✋ تفاعل"), bf = mk("right:24vw;bottom:5vh;width:15vmin;height:15vmin;border-radius:50%;background:#9c2b22cc;border:2px solid #fff6;color:#fff;font:600 3.4vmin sans-serif;display:flex;align-items:center;justify-content:center", "رمي");
  setBf = a => { bf.textContent = a[0] + " " + a[1]; }; setBf(ACT[tool]);
  bi.ontouchstart = e => { e.stopPropagation(); interact(); }; bf.ontouchstart = e => { e.stopPropagation(); fire(); };
  bj.ontouchstart = e => { e.stopPropagation(); TC.jump = true; }; bj.ontouchend = () => TC.jump = false;
  br.ontouchstart = e => { e.stopPropagation(); TC.run = !TC.run; br.style.background = TC.run ? "#e6b655aa" : "#0006"; };
  const R = () => base.getBoundingClientRect();
  base.style.pointerEvents = "none"; knob.style.pointerEvents = "none";
  const pad = mk("inset:0;z-index:5;background:transparent;display:block", ""), RJ = 70;
  const turnBtn = (css, txt) => mk(css + ";width:13vmin;height:13vmin;border-radius:50%;background:#0006;border:2px solid #fff6;color:#fff;font:600 5.5vmin sans-serif;display:flex;align-items:center;justify-content:center", txt);
  const tl = turnBtn("left:37vw;bottom:5vh", "⟲"), tr = turnBtn("left:48vw;bottom:5vh", "⟳");
  for (const [b, k] of [[tl, "tl"], [tr, "tr"]]) { b.ontouchstart = e => { e.stopPropagation(); TC[k] = true; }; b.ontouchend = b.ontouchcancel = () => TC[k] = false; }
  pad.onpointerdown = e => { if (!started) return; try { pad.setPointerCapture(e.pointerId); } catch (x) { } if (e.clientX < innerWidth * .4 && TC.jid === null) { TC.jid = e.pointerId; TC.jox = e.clientX; TC.joy = e.clientY; } else if (e.clientX >= innerWidth * .4 && TC.lid === null) { TC.lid = e.pointerId; TC.lx = e.clientX; TC.ly = e.clientY; } };
  pad.onpointermove = e => {
    if (e.pointerId === TC.jid) { let dx = e.clientX - TC.jox, dy = e.clientY - TC.joy; const l = Math.hypot(dx, dy) || 1, k = Math.min(1, l / RJ); dx = dx / l * k; dy = dy / l * k; TC.jx = dx; TC.jy = dy; knob.style.transform = "translate(" + dx * 45 + "px," + dy * 45 + "px)"; }
    else if (e.pointerId === TC.lid) { P.yaw -= (e.clientX - TC.lx) * .007; P.pitch = clamp(P.pitch - (e.clientY - TC.ly) * .011, -1.45, 1.45); TC.lx = e.clientX; TC.ly = e.clientY; }
  };
  pad.onpointerup = pad.onpointercancel = e => { if (e.pointerId === TC.jid) { TC.jid = null; TC.jx = TC.jy = 0; knob.style.transform = ""; } if (e.pointerId === TC.lid) TC.lid = null; };
  document.body.classList.add("mobile");
}

function collide() {
  const r = riding ? 1.1 : .5;
  for (let it = 0; it < 2; it++) {
    for (const o of OBST) {
      const dx = P.x - o.x, dz = P.z - o.z, m = Math.max(o.hw, o.hd) + r + 1; if (dx * dx + dz * dz > m * m * 2) continue;
      const c = Math.cos(o.rot), sn = Math.sin(o.rot), lx = dx * c - dz * sn, lz = dx * sn + dz * c, cx = Math.max(-o.hw, Math.min(o.hw, lx)), cz = Math.max(-o.hd, Math.min(o.hd, lz)), ex = lx - cx, ez = lz - cz, d2 = ex * ex + ez * ez;
      if (d2 >= r * r) continue; let nx, nz, push;
      if (d2 > 1e-6) { const d = Math.sqrt(d2); nx = ex / d; nz = ez / d; push = r - d; } else { const px = o.hw - Math.abs(lx), pz = o.hd - Math.abs(lz); if (px < pz) { nx = Math.sign(lx) || 1; nz = 0; push = px + r; } else { nx = 0; nz = Math.sign(lz) || 1; push = pz + r; } }
      P.x += (nx * c + nz * sn) * push; P.z += (-nx * sn + nz * c) * push;
    }
  }
  const pts = []; for (const m of mounts) if (m !== riding) pts.push(m.g.position); for (const v of ents.vols) pts.push(v.g.position); for (const a of amb) if (a.st === "idle" || a.st === "engage") pts.push(a.g.position);
  for (const q of pts) { const dx = P.x - q.x, dz = P.z - q.z, d = Math.hypot(dx, dz), rr = r + .5; if (d < rr && d > 1e-4) { P.x += dx / d * (rr - d); P.z += dz / d * (rr - d); } }
}
// ================= loop =================
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h); composer.setPixelRatio(pr); composer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
let last = performance.now(), fAcc = 0, fN = 0, fps = 0, t = 0;
function frame(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now; t += dt;
  if (rampT < 1 && !fath.active) { rampT = Math.min(1, rampT + dt / 3); const e = rampT * rampT * (3 - 2 * rampT); renderer.toneMappingExposure = baseExp * (.35 + .65 * e); P.pitch += (0 - P.pitch) * Math.min(1, dt * 1.2); } fAcc += dt; fN++;
  if (fAcc >= .5) { fps = Math.round(fN / fAcc); fAcc = 0; fN = 0; if (fps < 56 && pr > .55) { pr = Math.max(.55, pr - .15); renderer.setPixelRatio(pr); resize(); } else if (fps >= 59 && pr < maxPr) { pr = Math.min(maxPr, pr + .1); renderer.setPixelRatio(pr); resize(); } }
  const gp = [...(navigator.getGamepads ? navigator.getGamepads() : [])].find(g => g);
  let mf = 0, ms = 0, run = false, jump = false;
  if (started) {
    if (keys.KeyW || keys.ArrowUp) mf += 1; if (keys.KeyS || keys.ArrowDown) mf -= 1; if (keys.KeyD) P.yaw -= 2.1 * dt; if (keys.KeyA) P.yaw += 2.1 * dt; run = !!(keys.ShiftLeft || keys.ShiftRight) || TC.run; if (keys.PageUp) P.pitch = clamp(P.pitch + 1.3 * dt, -1.45, 1.45); if (keys.PageDown) P.pitch = clamp(P.pitch - 1.3 * dt, -1.45, 1.45); if (TC.tl) P.yaw += 1.9 * dt; if (TC.tr) P.yaw -= 1.9 * dt; jump = !!keys.Space || TC.jump; mf -= TC.jy; P.yaw -= TC.jx * 2.3 * dt;
    if (gp) { const dz = v => Math.abs(v) > .15 ? v : 0; mf -= dz(gp.axes[1] || 0); P.yaw -= dz(gp.axes[0] || 0) * 2.3 * dt; P.yaw -= dz(gp.axes[2] || 0) * 2.4 * dt; P.pitch = clamp(P.pitch - dz(gp.axes[3] || 0) * 1.8 * dt, -1.4, 1.4); if (gp.buttons[0]?.pressed) jump = true; if (gp.buttons[2]?.pressed && !window.__gx) { window.__gx = 1; interact(); } if (!gp.buttons[2]?.pressed) window.__gx = 0; if (gp.buttons[5]?.pressed && !window.__g5) { window.__g5 = 1; cycleTool(1); } if (!gp.buttons[5]?.pressed) window.__g5 = 0; if (gp.buttons[4]?.pressed && !window.__g4) { window.__g4 = 1; cycleTool(-1); } if (!gp.buttons[4]?.pressed) window.__g4 = 0; if (gp.buttons[7]?.pressed) fire(); if (gp.buttons[10]?.pressed || gp.buttons[1]?.pressed) run = true; }
    if (dlgOpen) { mf = 0; ms = 0; jump = false; }
    const len = Math.hypot(mf, ms) || 1; mf /= Math.max(1, len); ms /= Math.max(1, len);
    const canRun = run && P.stam > 3 && (mf || ms), sp = (riding ? (canRun ? RIDE[riding.kind || "horse"].run : RIDE[riding.kind || "horse"].walk) : (canRun ? 9 : 4.6)) * ((P.stun || 0) > 0 ? .35 : 1); P.stam = clamp(P.stam + (canRun ? (riding ? -9 : -22) : 14) * dt, 0, 100);
    const sy = Math.sin(P.yaw), cy = Math.cos(P.yaw);
    P.x = clamp(P.x + (-sy * mf + cy * ms) * sp * dt, -HALF + 4, HALF - 4); P.z = clamp(P.z + (-cy * mf - sy * ms) * sp * dt, -HALF + 4, HALF - 4);
    collide(); const gh = getH(P.x, P.z); if (P.ground && jump) { P.vy = 6.5; P.ground = false; } P.vy -= 18 * dt; P.y += P.vy * dt;
    if (P.y <= gh) { P.y = gh; P.vy = 0; P.ground = true; } else if (P.ground && P.y - gh < .5) P.y = gh; else if (P.ground) P.ground = false; if (P.ground) P.y = gh;
  } else { P.y = getH(P.x, P.z); P.yaw += dt * .08; }
  const bob = (P.ground && started && (Math.abs(mf) + Math.abs(ms)) > .1) ? Math.sin(t * 9) * .05 : 0;
  if (fath.active) fathUpdate(dt); else { cam.position.set(P.x, P.y + (riding ? RIDE[riding.kind || "horse"].eye : 1.7) + bob * (riding ? 2 : 1), P.z); cam.rotation.set(P.pitch, P.yaw, 0, 'YXZ'); if (cam.fov !== 70) { cam.fov = 70; cam.updateProjectionMatrix(); } }
  if (started && !fath.active) { missionTick(t); entsTick(dt, t); faunaTick(dt, t); clashTick(dt, t); ridingTick(dt, t); }
  if (window.__modelTick) window.__modelTick(dt, t);
  goalTick(dt, t); fxTick(dt, t); toolTick(dt, t); palmTick(dt, t);
  if (window.__townTick) window.__townTick(dt, t); if (window.__townTick2) window.__townTick2(dt, t);
  sun.position.set(P.x + sunDir.x * 180, sunDir.y * 180, P.z + sunDir.z * 180); sun.target.position.set(P.x, 0, P.z); sky.position.copy(cam.position);
  dust.position.set(P.x, P.y - 2, P.z); const dp = dg.attributes.position; for (let i = 0; i < dustN; i++) { let x = dp.getX(i) + dt * 3; if (x > 60) x -= 120; dp.setX(i, x); } dp.needsUpdate = true;
  if (banner.list) banner.list.forEach((b, i) => { const a = b.f.geometry.attributes.position; for (let k = 0; k < a.count; k++) { const bx = b.base[k * 3], by = b.base[k * 3 + 1]; a.setXYZ(k, bx, by, Math.sin(t * 4 + bx * 2.2 + i) * .14 * (bx / 2.4)); } a.needsUpdate = true; });
  horses.forEach((h, i) => { h.rotation.z = Math.sin(t * 1.5 + i) * .015; });
  if (QUAL === "low") renderer.render(scene, cam); else { grade.uniforms.time.value = t % 100; composer.render(); } hud(fps); drawMap(); requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
if (/fath/.test(location.search)) setTimeout(startFath, 400);
window.__world = { P, buildFormation, getH, renderer, fath, startFath, interact, fire, ents, fauna, amb, mounts, mount, dismount, OBST, palmSpots, palmDown, setHp, entHit, friendDown, selectTool, getTool: () => tool, getHp: () => hp };
