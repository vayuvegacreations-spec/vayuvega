import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/RoomEnvironment.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js';
import { Sound } from './sound.js?v=13';

const params = new URLSearchParams(location.search);
const STILL = params.has('still');                       // test mode: no loop, frames rendered on request
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = matchMedia('(max-width: 860px)').matches;
const CH = 6;                                            // chapters 1..6, plus the opening at 0

/* ---------- renderer ---------- */
const canvas = document.querySelector('.world');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: STILL });
} catch (e) {
  document.querySelector('.nogl').hidden = false;
  document.querySelector('.gate').classList.add('is-gone');
  document.body.classList.remove('is-gated');
  throw e;
}
let dpr = Math.min(devicePixelRatio, small ? 1.5 : 1.75);
renderer.setPixelRatio(dpr);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
const VOID = new THREE.Color('#060505');
scene.background = VOID;
scene.fog = new THREE.FogExp2(VOID, 0.028);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.5;

const camera = new THREE.PerspectiveCamera(small ? 62 : 50, 1, 0.1, 400);

/* ---------- the flight path ---------- */
// One long glide down -Z with a slow sway; chapters sit at equal steps along it.
const path = new THREE.CatmullRomCurve3([
  new THREE.Vector3(0, 0.2, 14),
  new THREE.Vector3(1.2, 0.4, -6),
  new THREE.Vector3(5.5, 2.2, -30),
  new THREE.Vector3(-4.5, 3.4, -56),
  new THREE.Vector3(-6, -1.8, -84),
  new THREE.Vector3(4.2, -2.6, -112),
  new THREE.Vector3(6.5, 1.8, -140),
  new THREE.Vector3(-3.6, 3.2, -168),
  new THREE.Vector3(-5.2, -0.8, -196),
  new THREE.Vector3(2.8, -1.6, -224),
  new THREE.Vector3(1.2, 0.6, -246),
  new THREE.Vector3(0, 0.6, -262)
], false, 'centripetal');
const at = (t) => path.getPointAt(THREE.MathUtils.clamp(t, 0, 1));
const ss = (a, b, x) => { const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const stop = (c) => c / CH;                              // progress where chapter c is in front of the camera
// a point d units in front of the camera at chapter c, along the way it is looking
const ahead = (c, d) => { const cs = at(stop(c)); const dir = c === CH ? cs.clone().sub(at(stop(c) - 0.018)).normalize() : at(stop(c) + 0.018).sub(cs).normalize(); return cs.clone().addScaledVector(dir, d); };

/* ---------- materials ---------- */
const RED = new THREE.Color('#FF3B2F');
const CREAM = new THREE.Color('#EDE6DA');
const glow = (c, k) => new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(k), toneMapped: false, fog: true });

/* ---------- dissolve: noise eats the surface, with a burning edge ---------- */
const NOISE = `
  float vh(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
  float vnoise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
    return mix(mix(mix(vh(i), vh(i+vec3(1,0,0)), f.x), mix(vh(i+vec3(0,1,0)), vh(i+vec3(1,1,0)), f.x), f.y),
               mix(mix(vh(i+vec3(0,0,1)), vh(i+vec3(1,0,1)), f.x), mix(vh(i+vec3(0,1,1)), vh(i+vec3(1,1,1)), f.x), f.y), f.z); }`;
function dissolvable(mat, uni, edge) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uDissolve = uni; sh.uniforms.uEdge = { value: edge.clone().multiplyScalar(4) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj; uniform float uDissolve; uniform vec3 uEdge;' + NOISE)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nfloat dn = vnoise(vObj*2.6)*.62 + vnoise(vObj*8.)*.38; if (dn < uDissolve) discard;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uEdge * (1. - smoothstep(0., .07, dn - uDissolve)) * step(.001, uDissolve);');
  };
}

/* ---------- the Double V (same numbers as the logo) ---------- */
function makeV(scale) {
  const SLOPE = 1.6, GAP = 6 * Math.hypot(1, 1 / SLOPE), SK = Math.tan(12 * Math.PI / 180);
  const v = (o, i) => [[o, 0], [i, 0], [50, (50 - i) * SLOPE], [100 - i, 0], [100 - o, 0], [50, (50 - o) * SLOPE]];
  const shape = (pts) => {
    const s = new THREE.Shape();
    pts.forEach(([x, y], k) => { const X = (x + (80 - y) * SK - 58) / 25, Y = (40 - y) / 25; k ? s.lineTo(X, Y) : s.moveTo(X, Y); });
    s.closePath(); return s;
  };
  const ext = (d) => ({ depth: d, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.085, bevelSegments: 10, curveSegments: 4 });
  const outerGeo = new THREE.ExtrudeGeometry(shape(v(0, 22)), ext(0.55));
  const innerGeo = new THREE.ExtrudeGeometry(shape(v(22 + GAP, 34 + GAP)), ext(0.4));
  outerGeo.computeBoundingBox(); const c = new THREE.Vector3(); outerGeo.boundingBox.getCenter(c);
  outerGeo.translate(-c.x, -c.y, -c.z); innerGeo.translate(-c.x, -c.y, -c.z + 0.28);
  const outer = new THREE.Mesh(outerGeo, new THREE.MeshPhysicalMaterial({ color: '#FF3B2F', roughness: 0.55, metalness: 0, clearcoat: 0.2, clearcoatRoughness: 0.6, sheen: 0.4, sheenRoughness: 0.8, sheenColor: new THREE.Color('#ff8a70'), emissive: '#2a0603', emissiveIntensity: 0.5 }));
  const inner = new THREE.Mesh(innerGeo, new THREE.MeshPhysicalMaterial({ color: '#D9D0C2', roughness: 0.78, sheen: 0.3, sheenRoughness: 0.9, sheenColor: new THREE.Color('#ffffff') }));
  const dis = { value: 0 };
  dissolvable(outer.material, dis, RED); dissolvable(inner.material, dis, new THREE.Color('#FFB59E'));
  const g = new THREE.Group(); g.add(outer, inner); g.scale.setScalar(scale);
  g.userData.dissolve = dis; g.userData.meshes = [outer, inner];
  return g;
}

/* ---------- the V as particles: they gather into the mark or blow away from it ---------- */
const PX = Math.min(devicePixelRatio, 2);
function particleV(group, count, mode) {
  const [outer, inner] = group.userData.meshes;
  const so = new MeshSurfaceSampler(outer).build(), si = new MeshSurfaceSampler(inner).build();
  const pos = new Float32Array(count * 3), sc = new Float32Array(count * 3), seed = new Float32Array(count), red = new Float32Array(count);
  const p = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const isRed = Math.random() < 0.72;
    (isRed ? so : si).sample(p);
    pos.set([p.x, p.y, p.z], i * 3); red[i] = isRed ? 1 : 0; seed[i] = Math.random();
    if (mode === 'blow') {            // thrown back and outward, as if hit by wind from the front
      const o = p.clone().normalize().multiplyScalar(1 + Math.random() * 3.2);
      sc.set([p.x + o.x + (Math.random() - 0.5) * 1.5, p.y + o.y + (Math.random() - 0.5) * 1.5, p.z + 3 + Math.random() * 7], i * 3);
    } else {                          // scattered in a loose sphere around the mark
      const r = 2.5 + Math.pow(Math.random(), 0.6) * 4.5, th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
      sc.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph) * 0.7, r * Math.sin(ph) * Math.sin(th)], i * 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aScatter', new THREE.BufferAttribute(sc, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  geo.setAttribute('aRed', new THREE.BufferAttribute(red, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uMorph: { value: 1 }, uVis: { value: 1 }, uTime: { value: 0 }, uPx: { value: PX }, uSize: { value: mode === 'blow' ? 1.6 : 1.9 } },
    vertexShader: `attribute vec3 aScatter; attribute float aSeed; attribute float aRed;
      uniform float uMorph; uniform float uTime; uniform float uPx; uniform float uSize; varying float vA; varying float vRed; varying float vM;
      void main(){
        float m = smoothstep(aSeed*.45, aSeed*.45 + .55, uMorph);
        vec3 s = aScatter; float an = uTime*.22*(.5 + aSeed);
        s.xz = mat2(cos(an), -sin(an), sin(an), cos(an)) * s.xz;
        vec3 p = mix(s, position, m);
        p += (1. - m) * vec3(sin(uTime*.9 + aSeed*50.), cos(uTime*.7 + aSeed*31.), sin(uTime*.6 + aSeed*17.)) * .18;
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
        float d = -mv.z;
        gl_PointSize = uSize * (.55 + aSeed) * uPx * (16. / max(d, .5)) * (.8 + (1. - m) * .9);
        vA = (.28 + .72 * m) * smoothstep(90., 6., d) * smoothstep(.3, 2., d); vRed = aRed; vM = m; }`,
    fragmentShader: `uniform float uVis; varying float vA; varying float vRed; varying float vM;
      void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard;
        vec3 c = mix(vec3(1., .82, .72) * 1.1, vec3(1., .2, .14) * (1.6 + (1. - vM) * 2.4), vRed);
        gl_FragColor = vec4(c, vA * uVis * pow(1. - r * 2., 1.6)); }`
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false;
  group.add(pts);
  return mat;
}

/* ---------- light shafts: soft cones of light falling on the marks ---------- */
function shaft(color, strength, radius, height) {
  const geo = new THREE.ConeGeometry(radius, height, 48, 1, true);
  geo.translate(0, -height / 2, 0);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uColor: { value: color.clone().multiplyScalar(strength) }, uH: { value: height }, uTime: { value: 0 } },
    vertexShader: `uniform float uH; varying float vT; varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){ vT = -position.y / uH; vP = position; vec4 mv = modelViewMatrix * vec4(position, 1.);
        vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uTime; varying float vT; varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){ float edge = pow(abs(dot(vN, vV)), 2.2);
        float dust = .75 + .25 * sin(vP.y * 3. + uTime * .8) * sin(vP.x * 4. - uTime * .5);
        float a = edge * smoothstep(0., .25, vT) * (1. - smoothstep(.55, 1., vT)) * dust;
        gl_FragColor = vec4(uColor * a, a); }`
  });
  const m = new THREE.Mesh(geo, mat); m.renderOrder = 2;
  return m;
}
const shaftMats = [];

/* ---------- 0: the opening V and the brand redline ---------- */
const OX = 0, OY = small ? -0.2 : -0.7;                     // objects sit centred, under the words in the sky
const v0 = makeV(small ? 1.35 : 1.6);
v0.position.copy(ahead(0, 13)); v0.position.x += OX; v0.position.y += OY + (small ? 0.4 : 0.25);
scene.add(v0);
const v0Dust = particleV(v0, small ? 7000 : 14000, 'blow');
{
  const s1 = shaft(RED, 0.55, 3.2, 16), s2 = shaft(new THREE.Color('#EDE6DA'), 0.22, 2.2, 15);
  s1.position.set(v0.position.x - 1.5, v0.position.y + 9, v0.position.z - 3); s1.rotation.z = -0.22;
  s2.position.set(v0.position.x + 2.2, v0.position.y + 9, v0.position.z - 2); s2.rotation.z = 0.28;
  scene.add(s1, s2); shaftMats.push(s1.material, s2.material);
}

// the redline: a grey track with a hot red end, cutting across the opening
function redline(len, thick) {
  const g = new THREE.Group();
  const track = new THREE.Mesh(new THREE.CylinderGeometry(thick * 0.6, thick * 0.6, len * 0.8, 6), glow(new THREE.Color('#4A403A'), 1.2));
  const hot = new THREE.Mesh(new THREE.CylinderGeometry(thick, thick, len * 0.2, 8), glow(RED, 6));
  track.rotation.z = hot.rotation.z = Math.PI / 2;
  track.position.x = -len * 0.1; hot.position.x = len * 0.4;
  g.add(track, hot); return g;
}
const streak0 = redline(60, 0.035);
streak0.position.copy(ahead(0, 15.5)); streak0.position.y += OY - 1.75; streak0.rotation.z = 0.06;
scene.add(streak0);

/* ---------- 1: a slash of redline cutting across the wind ---------- */
const slash = redline(46, 0.05);
const SX = -13.5, SY = OY - 5.6;
slash.position.copy(ahead(1, 16)); slash.position.x += SX; slash.position.y += SY; slash.rotation.z = 0.42;
scene.add(slash);
const slash2 = redline(30, 0.022);
slash2.position.copy(ahead(1, 22)); slash2.position.x += SX - 1; slash2.position.y += SY + 3.4; slash2.rotation.z = 0.42;
scene.add(slash2);

/* ---------- the wind: shards spiralling round the path ---------- */
const SHARDS = small ? 420 : 900;
const shardGeo = new THREE.SphereGeometry(1, 9, 7);
{ // squash and dent each stone so it reads as worn rock, not a crystal
  const p = shardGeo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = 1 + 0.3 * Math.sin(v.x * 3.1 + v.y * 1.7) * Math.cos(v.z * 2.3 - v.y * 1.3) + 0.14 * Math.sin(v.y * 7 + v.x * 5) + 0.06 * Math.sin(v.z * 11);
    p.setXYZ(i, v.x * 0.7 * n, v.y * 1.05 * n, v.z * 0.38 * n);
  }
  shardGeo.computeVertexNormals();
}
const shardMat = new THREE.MeshStandardMaterial({ color: '#191412', roughness: 0.86, metalness: 0.15, envMapIntensity: 0.6 });
shardMat.onBeforeCompile = (sh) => {
  sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>',
    '#include <emissivemap_fragment>\nfloat rim = pow(1. - abs(dot(normal, normalize(vViewPosition))), 3.);\ntotalEmissiveRadiance += vec3(1., .23, .18) * rim * .32;');
};
const shards = new THREE.InstancedMesh(shardGeo, shardMat, SHARDS);
const shardData = [];
for (let i = 0; i < SHARDS; i++) {
  const z = THREE.MathUtils.lerp(4, -250, Math.random());
  shardData.push({
    z, r: 4.2 + Math.pow(Math.random(), 0.8) * 10, a: Math.random() * Math.PI * 2,
    w: (0.06 + Math.random() * 0.14) * (Math.random() < 0.5 ? 1 : 0.8),
    s: 0.12 + Math.pow(Math.random(), 2.4) * 0.75, spin: new THREE.Vector3(Math.random(), Math.random(), Math.random()).multiplyScalar(0.6),
    e: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6)
  });
}
shards.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
scene.add(shards);
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), vS = new THREE.Vector3(), vP = new THREE.Vector3();
function updateShards(time, speed) {
  for (let i = 0; i < SHARDS; i++) {
    const d = shardData[i];
    const c = at((14 - d.z) / 276);   // the stone circles the path wherever it bends
    const a = d.a + time * d.w * (1 + speed * 3);
    vP.set(c.x + Math.cos(a) * d.r, c.y + Math.sin(a) * d.r * 0.82, d.z);
    d.e.x += d.spin.x * 0.004; d.e.y += d.spin.y * 0.004;
    q.setFromEuler(d.e); vS.setScalar(d.s);
    m4.compose(vP, q, vS); shards.setMatrixAt(i, m4);
  }
  shards.instanceMatrix.needsUpdate = true;
}

/* ---------- dust and speed streaks ---------- */
const DUST = small ? 2200 : 5000;
const dustGeo = new THREE.BufferGeometry();
{
  const pos = new Float32Array(DUST * 3), seed = new Float32Array(DUST);
  for (let i = 0; i < DUST; i++) {
    const r = Math.sqrt(Math.random()) * 18, a = Math.random() * Math.PI * 2;
    const z = THREE.MathUtils.lerp(20, -280, Math.random()), c = at((14 - z) / 276);
    pos[i * 3] = c.x + Math.cos(a) * r; pos[i * 3 + 1] = c.y + Math.sin(a) * r * 0.8; pos[i * 3 + 2] = z;
    seed[i] = Math.random();
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  dustGeo.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
}
const dustMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uTime: { value: 0 }, uPx: { value: dpr }, uCam: { value: new THREE.Vector3() } },
  vertexShader: `attribute float seed; uniform float uTime; uniform float uPx; varying float vA; varying float vRed;
    void main(){ vec3 p = position; p.x += sin(uTime*.3 + seed*40.)*.4; p.y += cos(uTime*.25 + seed*30.)*.3;
      vec4 mv = modelViewMatrix * vec4(p,1.); gl_Position = projectionMatrix * mv;
      float d = -mv.z; vA = smoothstep(60.,8.,d) * smoothstep(.2,2.5,d) * (.35 + seed*.65);
      vRed = step(.9, seed); gl_PointSize = (1.2 + seed*2.2) * uPx * (22. / max(d,1.)); }`,
  fragmentShader: `varying float vA; varying float vRed; void main(){ float r = length(gl_PointCoord-.5); if(r>.5) discard;
      vec3 c = mix(vec3(.93,.9,.85), vec3(1.,.23,.18)*1.6, vRed); gl_FragColor = vec4(c, vA*(1.-r*2.)); }`
});
scene.add(new THREE.Points(dustGeo, dustMat));

const STREAKS = small ? 260 : 600;
const streakGeo = new THREE.BufferGeometry();
{
  const pos = new Float32Array(STREAKS * 6), end = new Float32Array(STREAKS * 2), hue = new Float32Array(STREAKS * 2);
  for (let i = 0; i < STREAKS; i++) {
    const r = 2.5 + Math.sqrt(Math.random()) * 15, a = Math.random() * Math.PI * 2, z = THREE.MathUtils.lerp(20, -280, Math.random());
    const cc = at((14 - z) / 276), x = cc.x + Math.cos(a) * r, y = cc.y + Math.sin(a) * r * 0.8, red = Math.random() < 0.12 ? 1 : 0;
    pos.set([x, y, z, x, y, z], i * 6); end.set([0, 1], i * 2); hue.set([red, red], i * 2);
  }
  streakGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  streakGeo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
  streakGeo.setAttribute('aRed', new THREE.BufferAttribute(hue, 1));
}
const streakMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uStretch: { value: 0 } },
  vertexShader: `attribute float aEnd; attribute float aRed; uniform float uStretch; varying float vA; varying float vRed;
    void main(){ vec3 p = position; p.z += aEnd * uStretch; vec4 mv = modelViewMatrix*vec4(p,1.); gl_Position = projectionMatrix*mv;
      vA = smoothstep(70.,6.,-mv.z) * mix(1., .15, aEnd) * clamp(uStretch*.25, 0., 1.); vRed = aRed; }`,
  fragmentShader: `varying float vA; varying float vRed; void main(){ vec3 c = mix(vec3(.93,.9,.85), vec3(1.,.23,.18)*2., vRed); gl_FragColor = vec4(c, vA*.7); }`
});
scene.add(new THREE.LineSegments(streakGeo, streakMat));

/* ---------- foreground bokeh: soft out-of-focus discs drifting close to the lens ---------- */
scene.add(camera);
const BOKEH = small ? 9 : 16;
const bokehGeo = new THREE.BufferGeometry();
{
  const pos = new Float32Array(BOKEH * 3), seed = new Float32Array(BOKEH);
  for (let i = 0; i < BOKEH; i++) { pos.set([(Math.random() - 0.5) * 7, (Math.random() - 0.5) * 4.5, -1.6 - Math.random() * 2.6], i * 3); seed[i] = Math.random(); }
  bokehGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); bokehGeo.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
}
const bokehMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
  uniforms: { uTime: { value: 0 }, uPx: { value: Math.min(devicePixelRatio, 2) }, uH: { value: innerHeight }, uBoost: { value: 0 } },
  vertexShader: `attribute float seed; uniform float uTime; uniform float uPx; uniform float uH; varying float vS; varying float vA;
    void main(){ vec3 p = position; p.x += sin(uTime * (.08 + seed * .1) + seed * 30.) * .5; p.y += cos(uTime * (.06 + seed * .08) + seed * 20.) * .35;
      vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; vS = seed;
      vA = .5 + .5 * sin(uTime * (.3 + seed) + seed * 9.);
      gl_PointSize = (90. + seed * 180.) * uPx * (uH / 900.); }`,
  fragmentShader: `uniform float uBoost; varying float vS; varying float vA;
    void main(){ float r = length(gl_PointCoord - .5) * 2.; if (r > 1.) discard;
      float disc = smoothstep(1., .7, r) * (.6 + .4 * smoothstep(.4, .9, r));          // a soft lens disc, a little brighter at the rim
      vec3 c = mix(vec3(1., .3, .16), vec3(1., .62, .38), step(.75, vS));
      gl_FragColor = vec4(c * disc * (.018 + .02 * vA + uBoost * .12), 1.); }`
});
const bokeh = new THREE.Points(bokehGeo, bokehMat); bokeh.frustumCulled = false; bokeh.renderOrder = 10;
camera.add(bokeh);

/* ---------- embers rising through the whole flight ---------- */
const EMBERS = small ? 900 : 2200;
const emberGeo = new THREE.BufferGeometry();
{
  const pos = new Float32Array(EMBERS * 3), seed = new Float32Array(EMBERS);
  for (let i = 0; i < EMBERS; i++) {
    const z = THREE.MathUtils.lerp(16, -275, Math.random()), c = at((14 - z) / 276), r = 1.5 + Math.random() * 11, a = Math.random() * 6.283;
    pos.set([c.x + Math.cos(a) * r, c.y + Math.sin(a) * r * 0.7, z], i * 3); seed[i] = Math.random();
  }
  emberGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); emberGeo.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
}
const emberMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uTime: { value: 0 }, uPx: { value: Math.min(devicePixelRatio, 2) }, uBoost: { value: 0 } },
  vertexShader: `attribute float seed; uniform float uTime; uniform float uPx; uniform float uBoost; varying float vA;
    void main(){ vec3 p = position; float t = uTime * (.25 + seed * .35) + seed * 40.;
      p.y += mod(t, 8.) - 4.; p.x += sin(t * 1.7 + seed * 12.) * .35; p.z += cos(t * 1.3) * .3;
      vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; float d = -mv.z;
      float life = 1. - abs(mod(t, 8.) / 4. - 1.);
      vA = life * smoothstep(55., 6., d) * (.6 + .4 * sin(uTime * 9. + seed * 50.)) * (1. + uBoost * 2.);
      gl_PointSize = (1. + seed * 2.4) * uPx * (26. / max(d, 1.)); }`,
  fragmentShader: `varying float vA; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard;
      gl_FragColor = vec4(vec3(1., .45, .22) * 2.2, vA * (1. - r * 2.)); }`
});
scene.add(new THREE.Points(emberGeo, emberMat));

/* ---------- the long redline rail that leads the way, bending with the flight ---------- */
const RAIL_OFF = new THREE.Vector3(3.2, -2.5, 0);
const railCurve = new THREE.CatmullRomCurve3(path.getSpacedPoints(120).map((p) => p.clone().add(RAIL_OFF)), false, 'centripetal');
scene.add(new THREE.Mesh(new THREE.TubeGeometry(railCurve, 600, 0.018, 5, false), glow(new THREE.Color('#4A403A'), 1.1)));
const railHot = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 10, 8), glow(RED, 4));
railHot.geometry.rotateX(Math.PI / 2);
scene.add(railHot);

/* ---------- 2: ten frames, the ten best sites, in a ring you fly through ---------- */
const ring = new THREE.Group();
ring.position.copy(ahead(2, 17)); ring.position.x += OX * 0.5; ring.position.y += OY;
{
  const frame = (w, h, r) => {
    const s = new THREE.Shape();
    s.moveTo(-w / 2 + r, -h / 2); s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
    s.lineTo(w / 2, h / 2 - r); s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2); s.lineTo(-w / 2 + r, h / 2);
    s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    return new THREE.BufferGeometry().setFromPoints(s.getPoints(6));
  };
  const geo = frame(2.0, 1.3, 0.12);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const f = new THREE.Group();
    const line = new THREE.LineLoop(geo, new THREE.LineBasicMaterial({ color: i === 0 ? RED.clone().multiplyScalar(3) : CREAM, transparent: true, opacity: i === 0 ? 1 : 0.55, toneMapped: false }));
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.17), new THREE.MeshBasicMaterial({ color: i === 0 ? RED : CREAM, transparent: true, opacity: i === 0 ? 0.5 : 0.12, toneMapped: false, side: THREE.DoubleSide }));
    bar.position.y = 0.565;
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.3), new THREE.MeshBasicMaterial({ color: '#120f0e', transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
    pane.position.z = -0.01;
    f.add(pane, line, bar);
    f.position.set(Math.cos(a) * 4.6, Math.sin(a) * 3.4, 0);
    f.lookAt(0, 0, 8); f.rotateZ(0);
    ring.add(f);
  }
}
scene.add(ring);

/* ---------- 3: construction drawing of the mark ---------- */
const build = new THREE.Group();
build.position.copy(ahead(3, 13)); build.position.x += OX * 0.6; build.position.y += OY;
{
  const pts = [];
  const add = (a, b) => pts.push(a[0], a[1], 0, b[0], b[1], 0);
  const circle = (r, n) => { for (let i = 0; i < n; i++) { const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2; add([Math.cos(a0) * r, Math.sin(a0) * r], [Math.cos(a1) * r, Math.sin(a1) * r]); } };
  circle(5.2, 96); circle(3.4, 72);
  for (let i = -6; i <= 6; i++) { add([i, -5.6], [i, 5.6]); add([-5.6, i], [5.6, i]); }
  const grid = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)),
    new THREE.LineBasicMaterial({ color: CREAM, transparent: true, opacity: 0.12 }));
  const guide = [];
  // the 1.6 slope guides of the V, running long past its arms
  const g2 = (x0, y0, x1, y1) => guide.push(x0, y0, 0.05, x1, y1, 0.05);
  g2(-6.4, 4.8, 1.3, -7.5); g2(6.4, 4.8, -1.3, -7.5); g2(-7, 3.1, 7, 3.1);
  const guides = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(guide, 3)),
    new THREE.LineBasicMaterial({ color: RED.clone().multiplyScalar(2.5), toneMapped: false }));
  const v3 = makeV(1.25); v3.position.z = 0.4;
  build.add(grid, guides, v3);
  build.userData.v = v3;
}
scene.add(build);

/* ---------- 4: brief to brand: scattered particles gather into the mark ---------- */
const v4 = makeV(small ? 1.5 : 2.1);
v4.userData.meshes.forEach((m) => { m.visible = false; });
v4.position.copy(ahead(4, 13)); v4.position.x += OX; v4.position.y += OY + 0.2;
scene.add(v4);
const v4Dust = particleV(v4, small ? 10000 : 22000, 'gather');
{
  const s3 = shaft(RED, 0.4, 4, 18);
  s3.position.set(v4.position.x, v4.position.y + 10, v4.position.z - 4);
  scene.add(s3); shaftMats.push(s3.material);
}

/* ---------- 5: walls of pixels that light up in a wave ---------- */
const PX_W = small ? 16 : 26, PX_H = 14;
const pixGeo = new THREE.BoxGeometry(0.34, 0.34, 0.06);
const pixMat = new THREE.MeshBasicMaterial({ toneMapped: false });
const pixels = new THREE.InstancedMesh(pixGeo, pixMat, PX_W * PX_H * 2);
const pixGroup = new THREE.Group();       // the corridor is built facing the camera, wherever the path has turned
pixGroup.position.copy(ahead(5, 6)); pixGroup.lookAt(at(stop(5)));
{
  let k = 0;
  for (const side of [-1, 1]) for (let i = 0; i < PX_W; i++) for (let j = 0; j < PX_H; j++) {
    m4.makeRotationY(side * Math.PI / 2);
    m4.setPosition(side * (small ? 4.4 : 6.6), -3.6 + j * 0.46, 2 - i * 0.46);
    pixels.setMatrixAt(k, m4); pixels.setColorAt(k, new THREE.Color('#151110')); k++;
  }
}
pixGroup.add(pixels); scene.add(pixGroup);
const pixColor = new THREE.Color();
const wallBoost = [0, 0, 0, 0], wallWant = [0, 0, 0, 0];
function updatePixels(time, near, dt) {
  for (let w = 0; w < 4; w++) wallBoost[w] += (wallWant[w] - wallBoost[w]) * Math.min(1, dt * 6);
  let k = 0;
  for (let s = 0; s < 2; s++) for (let i = 0; i < PX_W; i++) for (let j = 0; j < PX_H; j++) {
    const wave = Math.sin(i * 0.45 - time * 2.4 + j * 0.2 + s * 1.7) * 0.5 + 0.5;
    const on = Math.pow(wave, 6) * near + wallBoost[s * 2 + (i < PX_W / 2 ? 0 : 1)] * (0.35 + 0.65 * Math.pow(wave, 2));
    if ((i * 7 + j * 13 + s) % 23 === 0) pixColor.setRGB(1, 0.23, 0.18).multiplyScalar(0.25 + on * 2.5);
    else pixColor.setRGB(0.93, 0.9, 0.85).multiplyScalar(0.03 + on * 0.5);
    pixels.setColorAt(k++, pixColor);
  }
  pixels.instanceColor.needsUpdate = true;
}

/* ---------- 6: the V at the end, with light pulled in from all round ---------- */
const v6 = makeV(small ? 1.15 : 2.0);
v6.position.copy(ahead(6, 0)); v6.position.z -= 15; v6.position.x += small ? 0 : -6.6; v6.position.y += OY + (small ? -1.2 : -0.4);
scene.add(v6);
const v6Dust = particleV(v6, small ? 8000 : 16000, 'blow');
const beams = new THREE.Group();
beams.position.copy(v6.position); beams.position.z -= 1.5;
for (let i = 0; i < 18; i++) {
  const a = i / 18 * Math.PI * 2 + 0.1, len = 30 + (i % 3) * 8;
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.035, len, 5), glow(i % 4 === 0 ? RED : new THREE.Color('#6B5F57'), i % 4 === 0 ? 5 : 1.4));
  b.position.set(Math.cos(a) * len / 2, Math.sin(a) * len / 2, -4 - (i % 5));
  b.rotation.z = a - Math.PI / 2;
  beams.add(b);
}
scene.add(beams);

/* ---------- words in the world: each chapter's title stands in the sky ahead ---------- */
const TITLES = [['VAYUVEGA'], ['BUILT FAST'], ['STUDY', 'THE BEST'], ['DRAWN EXACT'], ['HOW WE', 'WORK'], ['WHAT WE', 'MAKE'], ['TAKE THE', 'LEAP']];
const titles = [];
const TITLE_D = 26;
function titleTexture(lines, wide) {
  // draw, then measure the ink actually on the canvas, and shrink until it fits with a margin
  const rows = wide ? [lines.join(' ')] : lines;
  const W = 2048, c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
  let fs = 300, ink = null;
  for (let tries = 0; tries < 8; tries++) {
    const lh = fs * 0.88;
    c.width = W; c.height = Math.ceil(lh * rows.length + 80);
    x.clearRect(0, 0, W, c.height);
    x.font = '800 ' + fs + 'px "Big Shoulders Display"';
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff';
    rows.forEach((r, i) => x.fillText(r, W / 2, 40 + lh * (i + 0.5)));
    const d = x.getImageData(0, 0, W, c.height).data;
    let minX = W, maxX = 0;
    for (let px = 0; px < W; px += 2) for (let py = 0; py < c.height; py += 4) if (d[(py * W + px) * 4 + 3] > 40) { if (px < minX) minX = px; if (px > maxX) maxX = px; break; }
    ink = { minX, maxX };
    if (maxX - minX < W - 80) break;
    fs *= (W - 120) / (maxX - minX);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return { tex: t, aspect: c.width / c.height, fill: Math.max(0.1, (ink.maxX - ink.minX) / W), rows: rows.length, h: c.height };
}
function makeTitles() {
  TITLES.forEach((lines, i) => {
    const wide = !small || lines.length === 1;
    const { tex, aspect, fill, rows, h } = titleTexture(i === 0 ? ['VAYUVEGA'] : lines, wide);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false,          // the words are never hidden behind an object
      uniforms: { map: { value: tex }, uDis: { value: 0 }, uFade: { value: 1 }, uTime: { value: 0 }, uTexel: { value: 1 / h } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform sampler2D map; uniform float uDis; uniform float uFade; uniform float uTime; uniform float uTexel; varying vec2 vUv;` + NOISE + `
        void main(){ float a = texture2D(map, vUv).a; if (a < .02) discard;
          float n = vnoise(vec3(vUv * vec2(26., 7.), uTime * .15)) * .7 + vnoise(vec3(vUv * vec2(90., 24.), 1.)) * .3;
          if (n < uDis) discard;
          float edge = (1. - smoothstep(0., .08, n - uDis)) * step(.001, uDis);
          float top = texture2D(map, vUv + vec2(0., uTexel * 3.)).a;           // the upper edge of each letter catches the light
          vec3 c = mix(vec3(.78, .74, .69), vec3(1., .26, .16) * 3.2, edge);
          c *= .8 + .2 * vUv.y;
          c = mix(c, vec3(1., .96, .9), (1. - top) * .55 * (1. - edge));
          gl_FragColor = vec4(c, a * uFade); }`
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1 / aspect), mat);
    // stand the word on the camera's line of sight at this chapter, so it reads centred
    const cs = at(stop(i)), dir = i === CH ? cs.clone().sub(at(stop(i) - 0.018)).normalize() : at(stop(i) + 0.018).sub(cs).normalize();
    const p = cs.clone().addScaledVector(dir, TITLE_D);
    m.position.set(p.x, p.y + (i === 0 ? (small ? 5.2 : 3.9) : (small ? 4.6 : 4.4)), p.z);
    if (i === 6) m.position.y += small ? 2.6 : 1.2;
    m.renderOrder = 6;
    // depth: the word's side wall, lit warm near the face and falling into the dark, then a soft shadow under it
    const u = mat.uniforms, deep = 0.03 / rows;
    const side = new THREE.Mesh(m.geometry, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false,
      uniforms: { map: u.map, uDis: u.uDis, uFade: u.uFade, uTime: u.uTime, uDir: { value: new THREE.Vector2(deep * 0.14 / aspect * 4, deep) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform sampler2D map; uniform float uDis; uniform float uFade; uniform float uTime; uniform vec2 uDir; varying vec2 vUv;` + NOISE + `
        void main(){
          if (texture2D(map, vUv).a > .5) discard;                            // the face is drawn by the word itself
          float hit = 0.;
          for (int k = 1; k <= 20; k++) { if (hit == 0. && texture2D(map, vUv + uDir * float(k) / 20.).a > .5) hit = float(k) / 20.; }
          float sh = 0.;
          for (int k = 0; k < 6; k++) { float o = 1.25 + float(k) * .22; sh += texture2D(map, vUv + uDir * o + vec2(uDir.x * (float(k) - 2.5) * .9, 0.)).a; }
          sh = sh / 6. * .55 * (1. - step(.001, hit));
          if (hit == 0. && sh < .01) discard;
          float n = vnoise(vec3(vUv * vec2(26., 7.), uTime * .15)) * .7 + vnoise(vec3(vUv * vec2(90., 24.), 1.)) * .3;
          if (n < uDis) discard;
          vec3 wall = mix(vec3(.5, .37, .33), vec3(.11, .06, .06), pow(hit, .7));
          float a = hit > 0. ? 1. : sh;
          gl_FragColor = vec4(hit > 0. ? wall : vec3(0.), a * uFade); }`
    }));
    side.position.z = -0.0012;
    side.renderOrder = 5.9;
    m.add(side);
    m.userData = { fill, i, base: m.position.clone() };
    scene.add(m); titles.push(m);
  });
  layoutTitles();
}
function layoutTitles() {
  // size each word to the width of the view at its distance, so it spans the screen like a wordmark
  const vh = 2 * TITLE_D * Math.tan(THREE.MathUtils.degToRad((small ? 62 : 50) / 2));
  const vw = vh * camera.aspect;
  titles.forEach((m) => {
    const want = (m.userData.i === 0 ? (small ? 0.92 : 0.8) : (small ? 0.86 : 0.66)) * vw;
    m.scale.setScalar(Math.min(want, m.userData.i === 0 ? 56 : 34) / m.userData.fill);
  });
}
let endFade = 1;
function updateTitles() {
  titles.forEach((m) => {
    const dz = camPos.z - m.position.z;
    m.material.uniforms.uDis.value = ss(19, 5, dz) * 1.05;
    m.material.uniforms.uFade.value = ss(60, 44, dz) * (dz > 0 ? 1 : 0) * (m.userData.i === CH ? endFade : 1);
    m.material.uniforms.uTime.value = time;
    m.visible = m.material.uniforms.uFade.value > 0.004;
    m.lookAt(camPos.x, m.position.y, camPos.z);
  });
}

/* ---------- shockwave: a thin ring of light at each new chapter ---------- */
const rings = [];
for (let i = 0; i < 4; i++) {
  const r = new THREE.Mesh(new THREE.TorusGeometry(1, 0.012, 6, 160), new THREE.MeshBasicMaterial({ color: RED.clone().multiplyScalar(5), transparent: true, opacity: 0, toneMapped: false, blending: THREE.AdditiveBlending, depthWrite: false }));
  r.visible = false; r.userData.t = 1; scene.add(r); rings.push(r);
}
let ringNext = 0;
function shock(at3, big) {
  const r = rings[ringNext++ % rings.length];
  r.position.copy(at3 || at(prog + 0.04)); r.lookAt(camera.position); r.userData.t = 0; r.userData.big = big ? 1.8 : 1; r.visible = true;
}
function updateRings(dt) {
  rings.forEach((r) => {
    if (!r.visible) return;
    r.userData.t += dt / 1.6; const t = r.userData.t;
    r.scale.setScalar((0.5 + Math.pow(t, 0.5) * 14) * (r.userData.big || 1)); r.material.opacity = (1 - t) * (1 - t);
    if (t >= 1) r.visible = false;
  });
}

/* ---------- light ---------- */
scene.add(new THREE.HemisphereLight('#4a3630', '#0a0707', 0.8));
const key = new THREE.DirectionalLight('#F3E6D6', 0.9); key.position.set(-6, 10, 6); scene.add(key);
const rim = new THREE.DirectionalLight('#FFD2B8', 2.4); scene.add(rim); scene.add(rim.target);   // back light that outlines every object
const under = new THREE.DirectionalLight('#FF3B2F', 0.5); under.position.set(4, -8, 2); scene.add(under);    // warm bounce from below
const redLight = new THREE.PointLight('#FF3B2F', 34, 34, 1.6); scene.add(redLight);
const fill = new THREE.PointLight('#EDE6DA', 14, 26, 1.8); scene.add(fill);
const sweep = new THREE.PointLight('#FF5A3C', 45, 30, 1.7); scene.add(sweep);       // a red light that circles the path ahead
const back = new THREE.PointLight('#9FB4FF', 18, 30, 1.8); scene.add(back);         // a faint cold back light for edge contrast

/* ---------- post ---------- */
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.85, 0.55, 0.92);
composer.addPass(bloom);
// motion blur: the frame smears toward its centre as speed rises, with a slight colour split at the edges
const blurPass = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uAmt: { value: 0 }, uCenter: { value: new THREE.Vector2(0.5, 0.5) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uAmt; uniform vec2 uCenter; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec2 dir = vUv - uCenter; float edge = smoothstep(.05, .7, length(dir));
      float amt = uAmt * edge; float ca = (.0025 + uAmt * .05) * edge;
      vec3 acc = vec3(0.); float tot = 0.; float j = h(vUv * 917.) / 16.;
      for (int i = 0; i < 16; i++) {
        float t = float(i) / 16. + j; float w = 1. - t * .7;
        vec2 uv = vUv - dir * amt * t;
        acc.r += texture2D(tDiffuse, uv - dir * ca).r * w;
        acc.g += texture2D(tDiffuse, uv).g * w;
        acc.b += texture2D(tDiffuse, uv + dir * ca).b * w;
        tot += w;
      }
      gl_FragColor = vec4(acc / tot, 1.);
    }`
});
composer.addPass(blurPass);
composer.addPass(new OutputPass());
const grainPass = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uGrain: { value: 0.06 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; uniform float uGrain; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){ vec4 c = texture2D(tDiffuse, vUv);
      float n = h(vUv * vec2(1920., 1080.) + fract(uTime * 7.3) * 100.) - .5;
      float v = smoothstep(1.15, .35, length(vUv - .5) * 1.35);
      gl_FragColor = vec4(c.rgb * v + n * uGrain, 1.); }`
});
composer.addPass(grainPass);

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); composer.setSize(w, h);
  bloom.resolution.set(w / 2, h / 2);
  if (typeof bokehMat !== 'undefined') bokehMat.uniforms.uH.value = h;
  camera.aspect = w / h;
  if (small) camera.setViewOffset(w, h, 0, h * 0.065, w, h);   // lifts the scene clear of the words and buttons
  camera.updateProjectionMatrix();
  layoutTitles();
}
addEventListener('resize', resize); resize();

/* ---------- scroll, chapters and the HUD ---------- */
const chapters = [...document.querySelectorAll('.chapter')];
const navLinks = [...document.querySelectorAll('.chapters a')];
const hudNow = document.querySelector('.hud-now');
const railFill = document.querySelector('.rail-fill');
const sound = new Sound();
if (STILL) window.__sound = sound;
let target = 0, prog = 0, vel = 0, active = -1;
const lenis = null;
function setChapter(c) {
  if (c === active) return;
  const first = active === -1;
  active = c;
  chapters.forEach((el, i) => { el.classList.toggle('is-active', i === c); el.setAttribute('aria-hidden', String(i !== c)); });
  navLinks.forEach((a, i) => { a.classList.toggle('is-active', i + 1 === c); if (i + 1 === c) a.setAttribute('aria-current', 'step'); else a.removeAttribute('aria-current'); });
  hudNow.textContent = String(c).padStart(2, '0');
  backBtn.disabled = c === 0; nextBtn.disabled = c === CH;
  sound.section(c);
  chapters[c].querySelectorAll('.decode').forEach((el) => decode(el));
  if (c === 4) decode(document.querySelector('.steps-panels p:not([hidden])'));
  if (!first) { sound.whoosh(c === CH ? 1 : 0.7); if (!reduce) shock(); }
  if (c === CH) sound.hit();
}
/* ---------- paging: one scroll, one swipe or one key press moves exactly one chapter ---------- */
const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
let page = 0, tween = null, leaping = false;
function goTo(c, dur, dashFrom) {
  c = Math.max(0, Math.min(CH, c));
  page = c;
  if (reduce) { prog = target = c / CH; tween = null; return; }
  const span = Math.abs(c / CH - prog) * CH;
  tween = { from: prog, to: c / CH, start: performance.now(), dur: (dur || Math.min(2.8, 1.25 + span * 0.3)) * 1000, dashFrom: dashFrom || 0 };
}
const busy = () => sheetOpen || holding || leaping || document.body.classList.contains('is-gated') || (tween && performance.now() - tween.start < tween.dur * 0.8);
function stepPage(dir) { if (!busy() && !tween) goTo(page + dir); }
let lastWheel = 0, gestureUsed = false, avgDt = 1 / 60;
addEventListener('wheel', (e) => {
  if (sheetOpen) return;                                   // the form panel scrolls normally
  e.preventDefault();
  const now = performance.now();
  // a pause starts a new gesture; on a slow device events arrive further apart, so the pause scales with the frame time
  const pause = Math.max(260, avgDt * 1000 * 3.5);
  if (now - lastWheel > pause && !tween && !leaping) gestureUsed = false;
  lastWheel = now;
  if (gestureUsed || Math.abs(e.deltaY) < 3) return;
  gestureUsed = true;                                      // the rest of this gesture, trackpad glide included, is ignored
  stepPage(e.deltaY > 0 ? 1 : -1);
}, { passive: false });
let touchY = null;
addEventListener('touchstart', (e) => { if (!sheetOpen) touchY = e.touches[0].clientY; }, { passive: true });
addEventListener('touchmove', (e) => { if (!sheetOpen && e.cancelable) e.preventDefault(); }, { passive: false });
addEventListener('touchend', (e) => {
  if (touchY === null || sheetOpen) return;
  const dy = touchY - e.changedTouches[0].clientY; touchY = null;
  if (Math.abs(dy) > 44) stepPage(dy > 0 ? 1 : -1);
});
addEventListener('keydown', (e) => {
  if (sheetOpen || e.target.closest('input,textarea,select')) return;
  const onControl = e.target.closest('button,a,[role=tab],[tabindex="0"]');
  if (e.key === 'ArrowDown' || e.key === 'PageDown' || (e.key === ' ' && !onControl)) { e.preventDefault(); stepPage(1); }
  else if (e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); stepPage(-1); }
  else if (e.key === 'Home') { e.preventDefault(); if (!busy()) goTo(0); }
  else if (e.key === 'End') { e.preventDefault(); if (!busy()) goTo(CH); }
});
document.querySelectorAll('[data-goto]').forEach((a) => a.addEventListener('click', (e) => {
  e.preventDefault();
  if (sheetOpen || leaping) return;
  goTo(Number(a.dataset.goto));
}));
document.querySelectorAll('.chapters a').forEach((a) => a.addEventListener('pointerenter', () => sound.tick()));

/* ---------- back and next, and the tour that explains the site by using it ---------- */
const backBtn = document.getElementById('back'), nextBtn = document.getElementById('next');
backBtn.addEventListener('click', () => { if (!busy()) goTo(page - 1); });
nextBtn.addEventListener('click', () => { if (!busy()) { goTo(page + 1); tourDid('next'); } });
const tourEl = document.getElementById('tour'), tourH = tourEl.querySelector('.tour-h'), tourP = tourEl.querySelector('.tour-p'), tourN = tourEl.querySelector('.tour-n'), tourOk = tourEl.querySelector('.tour-ok');
const TOUR = [
  { at: 0, lit: '#next', on: 'next', h: 'Press Next', p: small ? 'Each press flies you one stop further. Swiping up does the same.' : 'Each press flies you one stop further. Scrolling and the arrow keys do the same.' },
  ...(small ? [] : [{ at: 1, lit: '.chapters', h: 'Six stops in all', p: 'This list shows where you are. Press any line to go straight there.' }]),
  { at: 4, lit: '.steps-tabs', on: 'tab', h: 'How we work with you', p: 'Four steps: brief, direction, design, build. You approve each one before the next starts. Press a step to read it.' },
  { at: 5, lit: '#work', h: 'See what we have made', p: 'Our work opens the portfolio in a new tab.' },
  { at: 6, lit: '.cta-leap', h: 'Ready to start?', p: 'Take the leap opens a short form. Tell us what you need and we write back.' }
];
let tourAt = -1, tourWait = 0;
function tourLight(sel) { document.querySelectorAll('.is-lit').forEach((e) => e.classList.remove('is-lit')); if (sel) document.querySelector(sel).classList.add('is-lit'); }
function tourShow(i) {
  clearTimeout(tourWait); tourWait = 0; tourAt = i;
  const s = TOUR[i]; document.body.classList.add('is-touring'); tourEl.hidden = false;
  tourN.textContent = (i + 1) + ' of ' + TOUR.length; tourH.textContent = s.h; tourP.textContent = s.p; tourOk.textContent = i === TOUR.length - 1 ? 'Finish' : 'Got it';
  tourLight(s.lit); if (page !== s.at) goTo(s.at);
}
function tourClose() { clearTimeout(tourWait); tourWait = 0; tourAt = -1; tourEl.hidden = true; tourLight(); document.body.classList.remove('is-touring'); }
function tourDid(what) { if (tourAt >= 0 && !tourWait && TOUR[tourAt].on === what) tourWait = setTimeout(() => tourShow(tourAt + 1), what === 'tab' ? 5200 : 300); }
tourOk.addEventListener('click', () => { if (tourAt + 1 < TOUR.length) tourShow(tourAt + 1); else tourClose(); });
tourEl.querySelector('.tour-x').addEventListener('click', tourClose);
document.querySelectorAll('[data-tour]').forEach((b) => b.addEventListener('click', () => { if (leaping || sheetOpen) return; tourShow(0); tourH.focus({ preventScroll: true }); }));
addEventListener('keydown', (e) => { if (e.key === 'Escape' && tourAt >= 0 && !sheetOpen) tourClose(); });

/* ---------- the leap: crouch back, launch through the mark, land somewhere new ---------- */
const dashDir = new THREE.Vector3(), dashLook = new THREE.Vector3();
let dashD = 0, launch = 0, seq = null, burn0 = 0, burn6 = 0;
const easeOutC = (t) => 1 - Math.pow(1 - t, 3), easeInC = (t) => t * t * t;
const CROUCH = 0, LAUNCH = 1.0;
function startSeq(kind, power) {
  const obj = kind === 'hero' ? v0 : v6, base = at(kind === 'hero' ? 0 : 1);
  dashDir.copy(obj.position).sub(base).normalize();
  seq = { kind, t: 0, far: obj.position.distanceTo(base) + (kind === 'hero' ? 4 : 2.5), power: power || 1, boomed: false };
  leaping = true;
}
function updateSeq(dt) {
  if (!seq) { launch = Math.max(0, launch - dt * 3); return; }
  seq.t += dt;
  const e = seq.t, far = seq.far;
  if (e < LAUNCH) {                                         // one continuous launch: it starts moving the moment you press
    const k = e / LAUNCH;
    dashD = far * Math.pow(k, 2.1);                          // gathers speed from rest, no pause and no pull-back
    launch = Math.pow(Math.sin(k * Math.PI * 0.5), 1.4);
    const burn = THREE.MathUtils.smoothstep(dashD, far - 9, far - 3.5);
    if (!seq.boomed) { charge = Math.min(1, k * 1.4); sound.charge(Math.min(1, k * 1.3)); }
    if (!seq.boomed && burn > 0.02) { seq.boomed = true; charge = 0; sound.charge(0); sound.leap(seq.power); kick = 1; }
    if (seq.kind === 'hero') { if (burn > 0.05 && leapT < 0) { leapT = 0; shock(v0.position.clone(), true); } burn0 = burn; }
    else { if (burn > 0.05 && burn6 < 0.05) shock(v6.position.clone(), true); burn6 = burn; }
  } else {                                                  // the landing
    if (seq.kind === 'hero') {
      leaping = false; seq = null; burn0 = 0;
      goTo(1, 1.5, dashD);                                  // the rush carries on into chapter 1
    } else {
      seq = null; leaping = false;
      sheet.hidden = false;
      requestAnimationFrame(() => sheet.classList.add('is-line'));
      setTimeout(() => { sheet.classList.add('is-open'); sheetOpenedAt = performance.now(); document.getElementById('f-name').focus({ preventScroll: true }); }, 380);
    }
  }
}

/* ---------- hold to leap ---------- */
const leapBtn = document.querySelector('.leap');
let holding = false, charge = 0, leapT = -1, kick = 0, spinV = 0;
function press() {
  if (prog > 0.05 || leaping || tween || page !== 0) return;
  if (reduce) { goTo(1); return; }
  startSeq('hero', 1);                                       // the leap begins on the press itself
}
function release() { holding = false; }
leapBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); leapBtn.setPointerCapture(e.pointerId); press(); });
leapBtn.addEventListener('pointerup', release);
leapBtn.addEventListener('pointercancel', release);
leapBtn.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); press(); } });
leapBtn.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); release(); } });
// anywhere on the open hero counts too
addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || e.target.closest('a,button,input,select,textarea,label,nav,.tour,[tabindex],.chapter.is-active > *')) return;
  if (prog < 0.05) press();
});
addEventListener('pointerup', release);
addEventListener('blur', release);

/* ---------- how we work: tabs, and the particle mark turns with them ---------- */
let tabIdx = 0, tabTurn = 0;
const tabs = [...document.querySelectorAll('.steps-tabs [role=tab]')];
function selectTab(i, focus) {
  tabIdx = i;
  tabs.forEach((t, k) => {
    const on = k === i;
    t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1;
    document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
  });
  if (focus) tabs[i].focus();
  decode(document.getElementById(tabs[i].getAttribute('aria-controls')));
  sound.tick();
}
tabs.forEach((t, i) => {
  t.addEventListener('click', () => { selectTab(i); tourDid('tab'); });
  t.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); selectTab((i + 1) % tabs.length, true); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); selectTab((i + tabs.length - 1) % tabs.length, true); }
  });
});

/* ---------- what we make: each service lights a quarter of the pixel walls ---------- */
document.querySelectorAll('.services li').forEach((li) => {
  const w = Number(li.dataset.wall);
  const on = () => { wallWant.fill(0); wallWant[w] = 1; sound.tick(); };
  const off = () => { wallWant[w] = 0; };
  li.addEventListener('pointerenter', on); li.addEventListener('pointerleave', off);
  li.addEventListener('focus', on); li.addEventListener('blur', off);
});

/* ---------- text that decodes into place ---------- */
const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/+*#';
function decode(el) {
  if (!el || reduce) return;
  const text = el.dataset.text || (el.dataset.text = el.textContent);
  const start = performance.now(), dur = Math.min(900, 250 + text.length * 9);
  cancelAnimationFrame(el._dec);
  const step = (now) => {
    const t = Math.min(1, (now - start) / dur), shown = Math.floor(t * text.length);
    let out = text.slice(0, shown);
    for (let i = shown; i < Math.min(text.length, shown + 6); i++) out += text[i] === ' ' ? ' ' : GLYPHS[(Math.random() * GLYPHS.length) | 0];
    el.textContent = out + (t < 1 ? '' : text.slice(out.length));
    if (t < 1) el._dec = requestAnimationFrame(step); else el.textContent = text;
  };
  el._dec = requestAnimationFrame(step);
}
document.querySelectorAll('.chapters a').forEach((a) => a.addEventListener('pointerenter', () => decode(a.querySelector('.decode'))));

/* ---------- cursor: a ring that follows the pointer and a trail of embers ---------- */
const cursorEl = document.querySelector('.cursor');
const cursorLabel = cursorEl.querySelector('.cursor-label');
const trail = document.querySelector('.trail'), tctx = trail.getContext('2d');
const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
const embers = [];
let cx = innerWidth / 2, cy = innerHeight / 2, rx = cx, ry = cy, lx = cx, ly = cy;
function sizeTrail() { const r = Math.min(devicePixelRatio, 2); trail.width = innerWidth * r; trail.height = innerHeight * r; tctx.setTransform(r, 0, 0, r, 0, 0); }
sizeTrail(); addEventListener('resize', sizeTrail);
if (fine) {
  addEventListener('pointermove', (e) => {
    cx = e.clientX; cy = e.clientY; cursorEl.classList.add('is-on');
    const dx = cx - lx, dy = cy - ly, sp = Math.hypot(dx, dy);
    const n = Math.min(5, Math.floor(sp / 7));
    for (let i = 0; i < n && !reduce; i++) {
      const k = i / Math.max(1, n);
      embers.push({ x: lx + dx * k, y: ly + dy * k, vx: -dx * 0.03 + (Math.random() - 0.5) * 0.8, vy: -dy * 0.03 + (Math.random() - 0.5) * 0.8 - 0.25,
        life: 1, s: 0.8 + Math.random() * 1.8, red: Math.random() < 0.75 });
    }
    lx = cx; ly = cy;
    const t = e.target.closest ? e.target.closest('a,button,input,select,textarea,[tabindex="0"]') : null;
    cursorEl.classList.toggle('is-big', !!t);
    const heroSpace = !t && prog < 0.05 && !e.target.closest('.hud,.chapters,.tour');
    cursorLabel.textContent = t ? (t.dataset.cursor || '') : heroSpace ? 'Leap' : '';
    if (heroSpace) cursorEl.classList.add('is-big');
  });
  document.addEventListener('pointerleave', () => cursorEl.classList.remove('is-on'));
}
function drawTrail(dt) {
  if (!fine) return;
  rx += (cx - rx) * Math.min(1, dt * 18); ry += (cy - ry) * Math.min(1, dt * 18);
  cursorEl.style.transform = 'translate3d(' + rx.toFixed(1) + 'px,' + ry.toFixed(1) + 'px,0)';
  tctx.clearRect(0, 0, innerWidth, innerHeight);
  tctx.globalCompositeOperation = 'lighter';
  for (let i = embers.length - 1; i >= 0; i--) {
    const p = embers[i];
    p.life -= dt * 1.5; if (p.life <= 0) { embers.splice(i, 1); continue; }
    p.x += p.vx; p.y += p.vy; p.vx *= 0.96; p.vy = p.vy * 0.96 - 0.02;
    const a = p.life * p.life;
    tctx.fillStyle = p.red ? 'rgba(255,80,50,' + (a * 0.9).toFixed(3) + ')' : 'rgba(237,230,218,' + (a * 0.6).toFixed(3) + ')';
    tctx.beginPath(); tctx.arc(p.x, p.y, p.s * (0.5 + p.life * 0.6), 0, 6.283); tctx.fill();
  }
  if (embers.length > 400) embers.splice(0, embers.length - 400);
}

/* ---------- buttons lean a little toward the pointer ---------- */
if (fine && !reduce) document.querySelectorAll('.btn').forEach((b) => {
  b.addEventListener('pointermove', (e) => {
    const r = b.getBoundingClientRect();
    const mx = (e.clientX - r.left - r.width / 2) / r.width, my = (e.clientY - r.top - r.height / 2) / r.height;
    b.style.transform = 'translate(' + (mx * 8).toFixed(1) + 'px,' + (my * 6).toFixed(1) + 'px)';
  });
  b.addEventListener('pointerleave', () => { b.style.transform = ''; });
});

/* ---------- keys ---------- */
addEventListener('keydown', (e) => {
  if (e.target.closest('input,textarea,select')) return;
  if ((e.key === 'm' || e.key === 'M') && !document.body.classList.contains('is-gated')) sound.toggle();
});

/* ---------- the form: sends for real, and says so only when it has ---------- */
const form = document.querySelector('.form');
const formStatus = form.querySelector('.form-status');
const submitBtn = form.querySelector('.submit');
const submitLabel = form.querySelector('.submit-label');
const TO = 'vayuvegacreations@gmail.com';
let sheetOpenedAt = 0, lastSent = -1e9;
function withTimeout(p, ms) { return Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error('timeout')), ms))]); }
const W3F_KEY = (document.querySelector('meta[name="vv-form-key"]') || {}).content || '';
async function sendViaWeb3Forms(d) {
  if (!W3F_KEY) throw new Error('no key');
  const res = await withTimeout(fetch('https://api.web3forms.com/submit', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ access_key: W3F_KEY, subject: 'New project: ' + d.need + ' from ' + d.name, from_name: 'Vayuvega website', replyto: d.email, name: d.name, email: d.email, need: d.need, when: d.when, message: d.message, botcheck: '' })
  }), 9000);
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.success !== true) throw new Error(j.message || 'not sent');
}
async function sendViaFormSubmit(d) {
  const res = await withTimeout(fetch('https://formsubmit.co/ajax/' + TO, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ name: d.name, email: d.email, need: d.need, when: d.when, message: d.message, _subject: 'New project: ' + d.need + ' from ' + d.name, _template: 'table', _captcha: 'false', _replyto: d.email })
  }), 9000);
  const j = await res.json().catch(() => ({}));
  if (!res.ok || String(j.success) !== 'true') throw new Error(j.message || 'not sent');
}
async function sendViaDb(d) {
  if (!window.claude || !window.claude.use) throw new Error('no db');
  const db = await withTimeout(window.claude.use('db'), 6000);
  if (!db) throw new Error('no db');
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  await withTimeout(db.doc('enquiries/' + id).set({ ...d, sentAt: new Date().toISOString() }), 8000);
}
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (form.elements._honey && form.elements._honey.value) return;
  if (performance.now() - (sheetOpenedAt || 0) < 2500) return;                // filled faster than a person can type
  if (performance.now() - lastSent < 30000) { formStatus.className = 'form-status'; formStatus.textContent = 'Already sent. Give it a moment before sending again.'; return; }
  let first = null;
  [['f-name', 'e-name'], ['f-email', 'e-email'], ['f-msg', 'e-msg']].forEach(([f, er]) => {
    const el = document.getElementById(f), bad = !el.checkValidity() || !el.value.trim();
    el.setAttribute('aria-invalid', String(bad));
    if (bad) el.setAttribute('aria-describedby', er); else el.removeAttribute('aria-describedby');
    if (bad && !first) first = el;
  });
  if (first) { formStatus.className = 'form-status'; formStatus.textContent = 'A few details are missing.'; first.focus(); return; }
  const d = Object.fromEntries(new FormData(form)); delete d._honey;
  const LIM = { name: 80, email: 120, need: 40, when: 40, message: 2000 };
  Object.keys(d).forEach((k) => { d[k] = String(d[k]).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, LIM[k] || 200); });
  submitBtn.setAttribute('aria-busy', 'true'); submitBtn.disabled = true; submitLabel.textContent = 'Sending';
  formStatus.className = 'form-status'; formStatus.textContent = '';
  let sent = false;
  try { await sendViaWeb3Forms(d); sent = true; } catch (err) { /* try the next way */ }
  if (!sent) { try { await sendViaFormSubmit(d); sent = true; } catch (err) { /* try the next way */ } }
  if (!sent) { try { await sendViaDb(d); sent = true; } catch (err) { /* fall back to email */ } }
  submitBtn.removeAttribute('aria-busy'); submitBtn.disabled = false; submitLabel.textContent = 'Send to Vayuvega';
  if (sent) {
    lastSent = performance.now();
    form.reset();
    formStatus.className = 'form-status is-ok';
    formStatus.textContent = 'Sent. We will reply to ' + d.email + ' from ' + TO + '.';
    sound.hit();
  } else {
    formStatus.className = 'form-status';
    formStatus.textContent = 'It did not send from here. Your email app is opening with the message filled in, or write to ' + TO + '.';
    const body = 'Name: ' + d.name + '\nEmail: ' + d.email + '\nNeed: ' + d.need + '\nWhen: ' + d.when + '\n\n' + d.message;
    location.href = 'mailto:' + TO + '?subject=' + encodeURIComponent('New project: ' + d.need) + '&body=' + encodeURIComponent(body);
  }
});
form.querySelectorAll('[required]').forEach((el) => el.addEventListener('input', () => { if (el.getAttribute('aria-invalid') === 'true' && el.value.trim() && el.checkValidity()) { el.setAttribute('aria-invalid', 'false'); el.removeAttribute('aria-describedby'); } }));

/* ---------- take the leap: the last V bursts and the project sheet opens from a red line ---------- */
const sheet = document.getElementById('project');
const ctaLeap = document.querySelector('.cta-leap');
const sheetClose = sheet.querySelector('.sheet-close');
let sheetOpen = false, endT = -1, endDir = 1, endBoost = 0, burn6Back = false;
function openSheet() {
  if (sheetOpen || leaping || page !== CH) return;
  tourClose();
  sheetOpen = true; document.body.classList.add('is-sheet');
  if (reduce) { sheet.hidden = false; sheet.classList.add('is-line', 'is-open'); sheetOpenedAt = performance.now(); document.getElementById('f-name').focus({ preventScroll: true }); return; }
  startSeq('end', 1);
}
function closeSheet() {
  if (!sheetOpen) return;
  sheet.classList.remove('is-open');
  setTimeout(() => sheet.classList.remove('is-line'), 300);
  setTimeout(() => {
    sheet.hidden = true; sheetOpen = false; document.body.classList.remove('is-sheet');
    tween = { from: prog, to: prog, start: performance.now(), dur: 1100, dashFrom: dashD };   // glide back out through where the mark was
    burn6Back = true; ctaLeap.focus({ preventScroll: true });
  }, 560);
  sound.whoosh(0.8);
}
ctaLeap.addEventListener('click', openSheet);
sheetClose.addEventListener('click', closeSheet);
sheet.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { e.preventDefault(); closeSheet(); }
  if (e.key === 'Tab') {                                   // keep focus inside the sheet while it is open
    const f = [...sheet.querySelectorAll('button,input,select,textarea,a[href]')].filter((el) => !el.disabled && el.offsetParent !== null && el.tabIndex >= 0);
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
});

/* ---------- HUD callout: a line from the words up to the thing they are about ---------- */
const callout = document.querySelector('.callout');
const cLine = callout.querySelector('.callout-line'), cMark = callout.querySelector('.callout-mark'), cCode = callout.querySelector('.callout-code');
const CODES = ['', 'Redline', 'Ref 01 / 10', 'Slope 1.6', 'Mark assembly', 'Pixel grid', 'Launch'];
const anchorV = new THREE.Vector3(), proj = new THREE.Vector3();
function anchorFor(c) {
  if (c === 1) return slash.children[1].getWorldPosition(anchorV);
  if (c === 2) return ring.children[0].getWorldPosition(anchorV);
  if (c === 3) return build.userData.v.getWorldPosition(anchorV);
  if (c === 4) return v4.getWorldPosition(anchorV);
  if (c === 5) return pixGroup.localToWorld(anchorV.set(-6.6, -0.6, -3));
  if (c === 6) return v6.getWorldPosition(anchorV);
  return null;
}
function updateCallout() {
  const c = active, el = chapters[c] && chapters[c].firstElementChild.nextElementSibling;
  const a = c > 0 && !sheetOpen ? anchorFor(c) : null;
  if (!a || !el || small) { callout.classList.remove('is-on'); return; }
  proj.copy(a).project(camera);
  const x = (proj.x * 0.5 + 0.5) * innerWidth, y = (-proj.y * 0.5 + 0.5) * innerHeight;
  const r = chapters[c].getBoundingClientRect();
  const sx = r.left + r.width / 2, sy = r.top - 14;
  const visible = proj.z < 1 && x > 30 && x < innerWidth - 30 && y > 60 && y < sy - 40;
  callout.classList.toggle('is-on', visible);
  if (!visible) return;
  const ey = sy - 34;
  cLine.setAttribute('points', sx + ',' + sy + ' ' + sx + ',' + ey + ' ' + x + ',' + (y + 22));
  cMark.setAttribute('transform', 'translate(' + x.toFixed(1) + ',' + y.toFixed(1) + ') rotate(' + (time * 20 % 360).toFixed(1) + ')');
  cCode.setAttribute('x', (x + 30).toFixed(1)); cCode.setAttribute('y', (y - 26).toFixed(1));
  if (cCode.textContent !== CODES[c]) cCode.textContent = CODES[c];
}

/* ---------- the frame ---------- */
let bank = 0;
const look = new THREE.Vector3(), camPos = new THREE.Vector3(), mouse = new THREE.Vector2(), mouseS = new THREE.Vector2();
addEventListener('pointermove', (e) => { if (small || e.pointerType !== 'mouse') return; mouse.set(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1); });
const clock = new THREE.Timer(); let time = 0;

function frame(dt) {
  const last = prog;
  if (STILL) prog = target;
  else if (tween) {
    const t = Math.min(1, (performance.now() - tween.start) / tween.dur), k = easeIO(t);
    prog = tween.from + (tween.to - tween.from) * k;
    if (tween.dashFrom) dashD = tween.dashFrom * (1 - k);    // a leap hands its forward rush into the flight
    if (t >= 1) { tween = null; if (!seq && !sheetOpen) dashD = 0; }
  }
  updateSeq(dt);
  const d = (prog - last) / Math.max(dt, 1e-3);
  if (!STILL) vel += (d - vel) * Math.min(1, dt * 4);
  const speed = Math.min(1, Math.abs(vel) * 3.2);
  if (!reduce) time += dt;

  // camera on the path, looking a little ahead, with a hand-held lean from the pointer
  camPos.copy(at(prog));
  // look a little ahead; past the end of the path, keep looking the way it was heading
  if (prog + 0.018 <= 1) look.copy(at(prog + 0.018)); else look.copy(at(1)).add(at(1).sub(at(0.982)));
  mouseS.lerp(mouse, Math.min(1, dt * 2.5));
  camPos.x += mouseS.x * 0.3; camPos.y -= mouseS.y * 0.2;
  look.x += mouseS.x * 0.6; look.y -= mouseS.y * 0.4;
  if (dashD !== 0) {
    camPos.addScaledVector(dashDir, dashD);
    dashLook.copy(camPos).addScaledVector(dashDir, 12);
    look.lerp(dashLook, Math.min(1, Math.abs(dashD) / 4));
  }
  camera.position.copy(camPos); camera.lookAt(look);
  { const t0 = at(Math.max(0, prog - 0.012)), t1 = at(prog), t2 = at(Math.min(1, prog + 0.012));
    const turn = (t2.x - t1.x) - (t1.x - t0.x);
    const want = THREE.MathUtils.clamp(-turn * 0.9, -0.16, 0.16) * Math.min(1, speed * 2.5);   // lean into turns while moving, level when settled
    bank += (want - bank) * Math.min(1, dt * 2.2); camera.rotateZ(bank); }
  camera.rotation.z += Math.sin(time * 0.4) * 0.01 - vel * 0.12;
  camera.fov = (small ? 62 : 50) + speed * 14 + kick * 8 + launch * 30; camera.updateProjectionMatrix();

  // lights ride with the camera
  redLight.position.set(camPos.x + 3, camPos.y - 1.5, camPos.z - 9);
  fill.position.set(camPos.x - 4, camPos.y + 3, camPos.z - 5);
  sweep.position.set(camPos.x + Math.cos(time * 0.5) * 7, camPos.y + Math.sin(time * 0.5) * 5, camPos.z - 16);
  back.position.set(camPos.x - 2, camPos.y + 4, camPos.z - 26);
  rim.position.set(camPos.x + 3, camPos.y + 6, camPos.z - 42); rim.target.position.set(camPos.x, camPos.y - 1, camPos.z - 12);

  // the opening V turns slowly and tips with the pointer
  spinV += dt * charge * charge * 14;
  v0.rotation.set(-0.12 + mouseS.y * 0.12, -0.5 + Math.sin(time * 0.35) * 0.2 + mouseS.x * 0.25 + prog * 6 + spinV, 0.05);
  v6.rotation.set(-0.08 + mouseS.y * 0.1, -0.35 + Math.sin(time * 0.3) * 0.12 + mouseS.x * 0.2, 0.04);
  build.userData.v.rotation.y = Math.sin(time * 0.5) * 0.45;
  build.rotation.z = time * 0.03;
  ring.rotation.z = time * 0.05 + prog * 2;
  beams.rotation.z = -time * 0.04;
  slash.position.x = ahead(1, 16).x + SX + Math.sin(time * 0.6) * 0.3;
  beams.children.forEach((b, i) => { b.scale.y = 0.6 + Math.max(0, (prog - 0.86) / 0.14) * 0.4 + Math.sin(time * 2 + i) * 0.04; });

  // the hot tip of the rail runs just ahead of the camera
  { const tp = THREE.MathUtils.clamp(prog + 0.075, 0, 0.995); railHot.position.copy(railCurve.getPointAt(tp)); railHot.lookAt(railCurve.getPointAt(Math.min(1, tp + 0.01))); }

  // hold to leap: charge while held, burst on release, then the V rebuilds itself
  if (!seq) charge = Math.max(0, charge - dt * 2.5);
  let leapD = 0;
  if (leapT >= 0) {
    leapT += dt;
    leapD = leapT < 0.3 ? leapT / 0.3 : leapT < 1.0 ? 1 : Math.max(0, 1 - (leapT - 1.0) / 1.3);
    if (leapT > 2.4) leapT = -1;
  }
  kick = Math.max(0, kick - dt * 1.6);
  leapBtn.style.setProperty('--charge', charge.toFixed(3));

  // the opening V burns away into particles as you leave it
  const d0 = Math.max(THREE.MathUtils.smoothstep(prog, 0.006, 0.042), leapD, burn0);
  v0.userData.dissolve.value = d0 * 1.05;
  v0.scale.setScalar((small ? 1.35 : 1.6) * (1 + charge * 0.06));
  v0.userData.meshes[0].material.emissiveIntensity = 0.5 + charge * 3;
  v0Dust.uniforms.uMorph.value = 1 - d0; v0Dust.uniforms.uVis.value = THREE.MathUtils.smoothstep(d0, 0.0, 0.08) * (leapT >= 0 ? 1 : 1 - THREE.MathUtils.smoothstep(prog, 0.05, 0.09));
  v0Dust.uniforms.uTime.value = time;
  // chapter 4: the pieces gather into the mark, hold, then blow on
  const g4 = THREE.MathUtils.smoothstep(prog, stop(4) - 0.11, stop(4) - 0.01) * (1 - THREE.MathUtils.smoothstep(prog, stop(4) + 0.05, stop(4) + 0.12));
  v4Dust.uniforms.uMorph.value = g4; v4Dust.uniforms.uTime.value = time;
  tabTurn += (tabIdx * 0.55 - tabTurn) * Math.min(1, dt * 3);
  v4.rotation.set(-0.1 + mouseS.y * 0.1, -0.4 + Math.sin(time * 0.3) * 0.2 + mouseS.x * 0.25 + (1 - g4) * 1.2 + tabTurn, 0.04);
  // the last V builds itself out of the burn, and bursts when you take the leap
  if (endT >= 0) { endT = THREE.MathUtils.clamp(endT + dt * endDir / 0.6, 0, 1); if (endDir < 0 && endT === 0) endT = -1; }
  if (burn6Back && !sheetOpen) { burn6 = Math.max(0, burn6 - dt * 1.2); if (burn6 === 0) burn6Back = false; }
  const e6 = burn6;
  endBoost += ((sheetOpen ? 0.6 : 0) - endBoost) * Math.min(1, dt * 3);
  v6.userData.dissolve.value = Math.max(1 - THREE.MathUtils.smoothstep(prog, 0.86, 0.97), e6 * 1.05);
  v6Dust.uniforms.uMorph.value = 1 - e6; v6Dust.uniforms.uVis.value = THREE.MathUtils.smoothstep(e6, 0, 0.1); v6Dust.uniforms.uTime.value = time;
  endFade = 1 - e6;
  shaftMats.forEach((m) => { m.uniforms.uTime.value = time; });
  updateRings(dt);
  updateShards(time, speed);
  const n5 = 1 - Math.min(1, Math.abs(prog - stop(5)) * 9);
  updatePixels(time, Math.max(0.12, n5), dt);

  dustMat.uniforms.uTime.value = time;
  bokehMat.uniforms.uTime.value = time; bokehMat.uniforms.uBoost.value = charge + kick + endBoost;
  emberMat.uniforms.uTime.value = time; emberMat.uniforms.uBoost.value = charge + kick + endBoost;
  streakMat.uniforms.uStretch.value = speed * 22;
  bloom.strength = 0.75 + speed * 0.5 + charge * 0.7 + kick * 1.2;
  blurPass.uniforms.uAmt.value = reduce ? 0 : 0.012 + speed * 0.32 + charge * 0.12 + kick * 0.35 + launch * 0.5;
  cursorEl.style.setProperty('--charge', charge.toFixed(3));
  updateTitles();
  updateCallout();
  grainPass.uniforms.uTime.value = time;

  // chapter text: switch when the camera reaches each stop
  const c = Math.min(CH, Math.max(0, Math.round(prog * CH - 0.12)));
  setChapter(c);
  railFill.style.transform = 'scaleY(' + prog.toFixed(4) + ')';
  sound.update(prog, speed);

  composer.render(dt);
  drawTrail(dt);
}

/* adaptive quality: drop resolution if frames are slow */
let slow = 0;
function loop(ts) {
  clock.update(ts);
  const raw = clock.getDelta(); avgDt += (Math.min(0.5, raw) - avgDt) * 0.1;
  const dt = Math.min(0.05, raw);
  if (dt > 0.034) slow++; else slow = Math.max(0, slow - 1);
  if (slow > 40 && dpr > 1) { dpr = Math.max(1, dpr - 0.25); renderer.setPixelRatio(dpr); resize(); slow = 0; }
  if (lenis) lenis.raf(ts);
  frame(dt);
  requestAnimationFrame(loop);
}

/* ---------- gate ---------- */
const gate = document.querySelector('.gate');
const gateNum = document.querySelector('.gate-num');
const gateFill = document.querySelector('.gate-mark-fill');
const gateBtns = [...document.querySelectorAll('.gate-actions .btn')];
gateFill.setAttribute('pathLength', '1');
const t0 = performance.now();
let shown = 0;
const fonts = document.fonts ? document.fonts.ready : Promise.resolve();
let fontsDone = false;
Promise.all([fonts, document.fonts ? document.fonts.load('800 300px "Big Shoulders Display"', 'VAYUGESTDR') : null]).then(() => { makeTitles(); fontsDone = true; });
function loading() {
  const real = fontsDone ? 1 : 0.6;
  const timed = Math.min(1, (performance.now() - t0) / 1400);
  const want = Math.min(real, timed);
  const now = performance.now(), dtl = Math.min(0.1, (now - (loading.last || now)) / 1000); loading.last = now;
  shown += (want - shown) * Math.min(1, dtl * 7);
  if (want >= 1 && shown > 0.985) shown = 1;
  gateNum.textContent = String(Math.round(shown * 100)).padStart(3, '0');
  gateFill.style.strokeDashoffset = String(1 - shown);
  if (shown < 1) requestAnimationFrame(loading);
  else { gateBtns.forEach((b) => { b.disabled = false; }); gateBtns[0].focus({ preventScroll: true }); }
}

function enter(withSound) {
  sound.start(withSound);
  if (withSound) sound.conch(0.2);
  gate.classList.add('is-gone');
  document.body.classList.remove('is-gated');
  if (lenis) lenis.start();
  setTimeout(() => { gate.hidden = true; }, 1000);
}
gateBtns.forEach((b) => b.addEventListener('click', () => enter(b.dataset.sound === 'on')));

const toggle = document.querySelector('.sound');
const toggleLabel = toggle.querySelector('.sound-label');
sound.onchange = (on) => { toggle.setAttribute('aria-pressed', String(on)); toggleLabel.textContent = on ? 'Sound on' : 'Sound off'; };
toggle.addEventListener('click', () => sound.toggle());
document.addEventListener('visibilitychange', () => sound.pause(document.hidden));

if (STILL) {
  // test hooks: render a chosen moment without the loop
  gate.hidden = true; document.body.classList.remove('is-gated');
  window.__shot = (p, t = 3, v = 0) => { target = prog = p; time = t; vel = v; active = -1; frame(1 / 60); return true; };
  window.__ready = () => fontsDone;
} else {
  requestAnimationFrame(loading);
  requestAnimationFrame(loop);
}
