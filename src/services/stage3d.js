// Live 3D parts. The light and the camera match the part pictures, so a picture can turn into its model without a jump.
// This file and three.js are only downloaded when a part is about to be shown in 3D.
import { Box3, DirectionalLight, Group, Mesh, MeshBasicMaterial, NeutralToneMapping, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, ShadowMaterial, Vector3, VSMShadowMap, WebGLRenderer, Color, DoubleSide } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { asset } from './catalogue.js';
import { MODELS } from '../data/models.js';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), files = new Map();
// progress(share) runs while it downloads, with 0 to 1.
export function model(name, progress) {
  if (!files.has(name)) files.set(name, loader.loadAsync(asset(MODELS[name].file), (e) => e.total && progress?.(e.loaded / e.total)).then(({ scene }) => scene).catch((e) => { files.delete(name); throw e; }));
  return files.get(name);
}

// The studio: four soft panels around the part, as in the pictures. [x, y, z, width, height, brightness]
const PANELS = [[-2.6, 6.2, 2.2, 5.5, 5.5, 13], [4.8, 2.6, -1.5, 1.6, 5, 20], [.5, 4.5, -4.5, 5, 1.6, 16], [1.2, 3.2, 6, 5, 1.8, 7], [-5.2, 1.6, 2.4, 1.1, 5, 6], [5.6, .2, 2.4, 2.6, 2.8, 6], [-5.4, .1, 2.6, 2, 2.4, 3.4]];
export function studio(renderer, walls = new Color(.1, .108, .12), panels = PANELS) {
  const room = new Scene(), made = []; room.background = walls;
  for (const [x, y, z, w, h, power] of panels) { const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(power, power, power), side: DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); made.push(m); }
  const pm = new PMREMGenerator(renderer), map = pm.fromScene(room, .02).texture;
  pm.dispose(); made.forEach((m) => { m.geometry.dispose(); m.material.dispose(); });
  return map;
}
// Brake linings, foam and castings are gritty. The pictures have it in the material, so it is added back here.
function grain(m) {
  if (m.userData.grain || !/^(friction|foam|fabric|cast|alud?|leather)$/.test(m.name)) return;
  m.userData.grain = true; const strong = m.name === 'friction' ? '.6' : '.12';
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGrain;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrain = position * length(modelMatrix[0].xyz) * 300.;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vGrain;
float h3(vec3 p) { p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + 1.), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.rgb *= 1. + ${strong} * (n3(vGrain) - .5) * 2.;`);
  };
  m.customProgramCacheKey = () => 'grain' + strong;
}
export function render3d(canvas) {
  const r = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  r.toneMapping = NeutralToneMapping; r.toneMappingExposure = 1; r.shadowMap.enabled = true; r.shadowMap.type = VSMShadowMap; r.setPixelRatio(Math.min(2, devicePixelRatio));
  return r;
}

const rad = Math.PI / 180;
const ROOM = 1.6; // the canvas is this much larger than its box, so a part can swing out past the edge
// One turntable. turn() leans it, drag() spins it, zoom() moves closer. It only draws while something moves.
export function createStage() {
  const canvas = document.createElement('canvas'), r = render3d(canvas), scene = new Scene(), table = new Group(), camera = new PerspectiveCamera(21.5, 1, .1, 100);
  const sun = new DirectionalLight('#fff', 1.1), rim = new DirectionalLight('#ff5a1f', .1), floor = new Mesh(new PlaneGeometry(2.9, 2.9), new ShadowMaterial({ opacity: .5 }));
  scene.environment = studio(r); sun.position.set(-1.1, 4.8, 1.1); sun.castShadow = true; sun.shadow.mapSize.set(768, 768); sun.shadow.radius = 14; sun.shadow.blurSamples = 20; sun.shadow.bias = -.0004;
  Object.assign(sun.shadow.camera, { left: -1.9, right: 1.9, top: 1.9, bottom: -1.9, near: .5, far: 10 });
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; rim.position.set(3, 1.6, -3); scene.add(table, sun, rim, floor);
  let part = null, el = 24 * rad, dist = 5, aim = new Vector3(), raf = 0, last = 0;
  const now = { yaw: 0, tilt: 0, near: 1 }, to = { ...now };

  const place = () => {
    table.rotation.y = now.yaw;
    const e = Math.max(-.05, Math.min(1.45, el + now.tilt)), d = dist * now.near;
    camera.position.set(aim.x, aim.y + Math.sin(e) * d, aim.z + Math.cos(e) * d); camera.lookAt(aim); camera.updateMatrixWorld();
  };
  const draw = (t) => {
    const k = 1 - Math.exp(-Math.min(50, t - (last || t - 16)) / 110); last = t; let moving = false;
    for (const a in now) { const gap = to[a] - now[a]; if (Math.abs(gap) > .0008) { now[a] += gap * k; moving = true; } else now[a] = to[a]; }
    place(); r.render(scene, camera);
    raf = moving ? requestAnimationFrame(draw) : (last = 0);
  };
  const wake = () => { if (part) raf ||= requestAnimationFrame(draw); };
  // The same framing as the pictures: the part fills this share of the square, whatever its shape.
  const frame = (fill) => {
    const pts = [], v = new Vector3(); part.updateWorldMatrix(true, true);
    part.traverse((m) => { if (!m.isMesh) return; const p = m.geometry.attributes.position, step = Math.max(1, Math.floor(p.count / 900)); for (let i = 0; i < p.count; i += step) pts.push(new Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld)); });
    const half = Math.tan(camera.fov * rad / 2), right = new Vector3(), up = new Vector3(); aim.set(0, .4, 0); dist = 6; camera.aspect = 1; camera.updateProjectionMatrix();
    for (let i = 0; i < 6; i++) {
      place(); let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (const p of pts) { v.copy(p).project(camera); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
      right.setFromMatrixColumn(camera.matrixWorld, 0); up.setFromMatrixColumn(camera.matrixWorld, 1);
      aim.addScaledVector(right, (x0 + x1) / 2 * half * dist).addScaledVector(up, (y0 + y1) / 2 * half * dist); dist *= Math.max(x1 - x0, y1 - y0) / 2 / fill;
    }
  };
  return {
    canvas,
    async show(name, progress) {
      const file = await model(name, progress);
      if (part) table.remove(part);
      Object.assign(now, { yaw: 0, tilt: 0, near: 1 }); Object.assign(to, now); table.rotation.y = 0;
      const { az = -38, el: e = 24, lens = 95, fill = .86 } = file.userData, inner = file.clone(), box = new Box3().setFromObject(inner), c = box.getCenter(new Vector3());
      part = new Group(); inner.position.set(-c.x, -box.min.y, -c.z); part.add(inner); part.rotation.y = -az * rad; part.scale.setScalar(1.7 / box.getSize(c).length());
      part.traverse((m) => { if (m.isMesh) { grain(m.material); m.castShadow = !m.material.transparent; m.receiveShadow = true; if (m.material.transparent) m.material.depthWrite = false; } });
      table.add(part); el = e * rad; camera.fov = 2 * Math.atan(18 / lens) / rad; frame(fill);
      camera.fov = 2 * Math.atan(18 / lens * ROOM) / rad; camera.updateProjectionMatrix(); place(); r.render(scene, camera);
    },
    // Put the canvas over the middle of a box, at the size its picture has there.
    into(box) { const px = Math.round(Math.min(box.clientWidth, box.clientHeight) * ROOM); r.setSize(px, px); r.render(scene, camera); box.append(canvas); },
    turn(yaw, tilt) { to.yaw = yaw; to.tilt = tilt; wake(); },
    drag(dx, dy) { to.yaw += dx; to.tilt = Math.max(-.5, Math.min(1.1, to.tilt + dy)); wake(); },
    // 1 is the whole part, smaller is closer. Returns where it stops.
    zoom(near) { to.near = Math.max(.34, Math.min(1, near)); wake(); return to.near; },
    // The short way back to the first view.
    reset() { now.yaw -= Math.round(now.yaw / (2 * Math.PI)) * 2 * Math.PI; to.yaw = to.tilt = 0; to.near = 1; wake(); },
    dispose() { cancelAnimationFrame(raf); part = null; scene.environment.dispose(); r.dispose(); r.forceContextLoss(); canvas.remove(); },
  };
}
