// The room the whole car stands in: light photographed in a real studio, and a polished black floor that mirrors it.
import { DirectionalLight, EquirectangularReflectionMapping, Mesh, PlaneGeometry, ShadowMaterial } from 'three';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { asset } from './catalogue.js';
import { studio } from './stage3d.js';

// The mirror is sharp at the tyres and gets softer and darker further out, as on real polished concrete.
const MIRROR = {
  name: 'Floor', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
  vertexShader: 'uniform mat4 textureMatrix; varying vec4 at; varying vec2 metres; void main() { at = textureMatrix * vec4(position, 1.); metres = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; varying vec4 at; varying vec2 metres;
void main() {
  float far = length(max(abs(metres) - vec2(.85, 1.9), 0.)), soft = .001 + .011 * far, turn = 6.28 * fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453); vec4 c = vec4(0.);
  for (int i = 0; i < 12; i++) { float a = turn + float(i) * 2.4, r = sqrt((float(i) + .5) / 12.); c += min(texture2D(tDiffuse, at.xy / at.w + vec2(cos(a), sin(a) * 1.8) * r * soft), 1.2); }
  gl_FragColor = c / 12. * .5 * exp(-far * 1.5);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
};

// Over the photographed room hang the lamps of a car shoot: one long soft box above, and a strip low at the front and the back.
const LAMPS = [[.4, 4.6, 0, 2.2, 6.4, 5.5], [-4.6, 1.5, 1, 7, .5, 5], [4.6, 1.5, -1, 7, .5, 5], [1, 1.1, 6.5, 4.4, .5, 6]];

export async function showroom(renderer, scene, sun) {
  renderer.setPixelRatio(2); // thin panel gaps sparkle at fewer pixels
  const sky = await new EXRLoader().loadAsync(asset('images/studio.exr')); sky.mapping = EquirectangularReflectionMapping;
  scene.environment.dispose(); scene.environment = studio(renderer, sky, LAMPS); scene.environmentIntensity = 1.35; sky.dispose();
  const lay = (m, y) => { m.rotation.x = -Math.PI / 2; m.position.y = y; scene.add(m); return m; }, rim = new DirectionalLight('#ff5a1f', .1);
  lay(new Mesh(new PlaneGeometry(9, 9), new ShadowMaterial({ opacity: .8 })), 0).receiveShadow = true; rim.position.set(5, .7, -4); scene.add(rim);
  if (innerWidth > 700) { // the mirror draws the car twice, too much work for the little a phone would show of it
    const mirror = lay(new Reflector(new PlaneGeometry(9, 9), { shader: MIRROR, textureWidth: 768, textureHeight: 480, multisample: 0 }), .001);
    Object.assign(mirror.material, { transparent: true, premultipliedAlpha: true, depthWrite: false }); mirror.renderOrder = -1;
  }
  // The car stands still and the camera walks. The sun is only here for the shadow; the lamps do the lighting.
  sun.intensity = .3; sun.position.set(-1, 8, 1.5); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.radius = 12; sun.shadow.blurSamples = 18; sun.shadow.bias = -.0005;
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 12 });
}
