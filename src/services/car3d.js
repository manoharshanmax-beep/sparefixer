// The whole car, and the see-through car and bike. Point at a part and it lights up; inside a see-through one the rest turns to glass.
import { AdditiveBlending, Box3, DirectionalLight, DoubleSide, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Raycaster, Scene, ShaderMaterial, Vector2, Vector3 } from 'three';
import { model, render3d, studio } from './stage3d.js';

const glassShell = () => new ShaderMaterial({
  transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, premultipliedAlpha: true,
  vertexShader: 'varying vec3 n; varying vec3 v; void main() { vec4 p = modelViewMatrix * vec4(position, 1.); n = normalMatrix * normal; v = -p.xyz; gl_Position = projectionMatrix * p; }',
  fragmentShader: 'varying vec3 n; varying vec3 v; void main() { float edge = pow(1. - abs(dot(normalize(n), normalize(v))), 2.4); vec3 c = vec3(.42, .62, .85) * (edge * .62 + .018); gl_FragColor = vec4(c, c.b * .5); }',
});

// onPick(name, x, y) runs when the lit part or its place on screen changes. x and y are percent of the box.
export async function createCar(box, kind, onPick) {
  const solid = kind === 'body', file = await model(solid ? 'concept-car' : `see-through-${kind}`), canvas = document.createElement('canvas'), r = render3d(canvas), scene = new Scene(), camera = new PerspectiveCamera(24, 1, .1, 60);
  const car = file.clone(), parts = new Map(), ray = new Raycaster(), sun = new DirectionalLight('#fff', 1.2);
  const lit = new MeshStandardMaterial({ color: '#ff4400', emissive: '#ff3a00', emissiveIntensity: .3, roughness: .5, metalness: 0, envMapIntensity: .5, toneMapped: false }), ghost = new MeshStandardMaterial({ color: '#8fa3b2', roughness: .6, transparent: true, opacity: .1, depthWrite: false });
  lit.transparent = true;
  r.shadowMap.enabled = solid; scene.environment = studio(r); sun.position.set(-3, 6, 4); scene.add(car, sun);
  if (solid) { const { showroom } = await import('./showroom.js'); await showroom(r, scene, sun); }
  car.traverse((m) => {
    if (!m.isMesh) return;
    if (solid) m.castShadow = m.receiveShadow = !m.material.transparent;
    if (m.name.startsWith('shell') || m.parent.name === 'shell') { m.material = glassShell(); m.renderOrder = 3; return; }
    if (m.name.startsWith('lines') || m.parent.name === 'lines') { m.material = new MeshBasicMaterial({ color: '#cfe6ff', transparent: true, opacity: .75 }); m.renderOrder = 2; return; }
    // A part of several materials arrives as a named group, a part of one material as a named mesh.
    const name = m.parent === car ? m.name : m.parent.name;
    if (!parts.has(name)) parts.set(name, []);
    parts.get(name).push(m); m.userData.name = name; m.userData.own = m.material;
  });
  const all = [...parts.values()].flat(), size = new Box3().setFromObject(car), mid = size.getCenter(new Vector3()); mid.y = { car: .54, bike: .5, body: .5 }[kind];
  const now = { yaw: -.62, tilt: .24 }, to = { ...now }; let raf = 0, last = 0, on = null, at = null, dist = 9, base = -.62, turned = 0;

  const say = () => {
    if (!on) return;
    const p = at.clone().applyMatrix4(car.matrixWorld).project(camera); onPick(on, (p.x + 1) * 50, (1 - p.y) * 50);
  };
  const draw = (t) => {
    const k = 1 - Math.exp(-Math.min(50, t - (last || t - 16)) / 150); last = t; let moving = false;
    for (const a in now) { const gap = to[a] - now[a]; if (Math.abs(gap) > .0006) { now[a] += gap * k; moving = true; } else now[a] = to[a]; }
    const c = Math.cos(now.tilt) * dist;
    camera.position.set(mid.x + Math.sin(now.yaw) * c, mid.y + Math.sin(now.tilt) * dist, mid.z + Math.cos(now.yaw) * c); camera.lookAt(mid); camera.updateMatrixWorld();
    r.render(scene, camera); say();
    raf = moving ? requestAnimationFrame(draw) : (last = 0);
  };
  const wake = () => { raf ||= requestAnimationFrame(draw); };
  const light = (name, point) => {
    if (!parts.has(name) || name === 'body') name = null;
    if (name && (name !== on || point)) {
      // Label the copy nearest the camera, or the one under the pointer.
      const spots = parts.get(name).map((m) => new Box3().setFromObject(m)); at = point || spots.reduce((b, x) => b.union(x), new Box3()).getCenter(new Vector3());
    }
    if (name === on) return wake();
    on = name; for (const m of all) { m.material = !on ? m.userData.own : m.userData.name === on ? lit : solid ? m.userData.own : ghost; m.renderOrder = m.material === lit ? 1 : 0; }
    if (!on) onPick(null); wake();
  };
  const fit = () => { const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return; r.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); const half = Math.tan(camera.fov * Math.PI / 360); const wide = { car: [2.4, 1.2], bike: [1.36, .82], body: [2.5, 1.2] }[kind]; dist = Math.max(wide[0] / (half * camera.aspect), wide[1] / half) + wide[0] * .3; wake(); };
  const watch = new ResizeObserver(fit); watch.observe(box); box.append(canvas); fit();
  const v = new Vector2();
  return {
    names: [...parts.keys()].filter((n) => n !== 'body'), light,
    // Which part is under this point of the screen? Lights it, and returns its name. A finger is wide, so `slack` also looks that many pixels around it.
    pick(x, y, slack = 0) {
      const b = canvas.getBoundingClientRect(); let hit;
      for (const [dx, dy] of slack ? [[0, 0], [0, -1], [1, 0], [0, 1], [-1, 0], [.7, -.7], [.7, .7], [-.7, .7], [-.7, -.7]] : [[0, 0]]) {
        v.set((x + dx * slack - b.left) / b.width * 2 - 1, 1 - (y + dy * slack - b.top) / b.height * 2); ray.setFromCamera(v, camera);
        const hits = ray.intersectObjects(all, false); hit = solid ? hits[0] : hits.find((h) => h.object.userData.name !== 'body'); // paint hides what is behind it
        if (hit?.object.userData.name === 'body') hit = null; if (hit) break;
      }
      light(hit?.object.userData.name || null, hit?.point); return on;
    },
    drag(dx, dy) { turned += dx; to.yaw = base + turned; to.tilt = Math.max(-.02, Math.min(1.2, to.tilt + dy)); wake(); },
    scroll(share) { base = -1.05 + share * .95; to.yaw = base + turned; wake(); },
    dispose() { cancelAnimationFrame(raf); watch.disconnect(); scene.environment.dispose(); r.dispose(); r.forceContextLoss(); canvas.remove(); },
  };
}
