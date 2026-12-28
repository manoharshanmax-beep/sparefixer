// Every 3D model on the site, and where it came from. To put a real model in place of our own drawing: save the GLB in
// public/images/models, its picture in public/images/parts, and add a line to REAL under the part's picture name.
import { PART_TYPES } from './partTypes.js';
import { PHOTOS } from './photos.js';

// Only these licences allow use in a shop. CC BY asks for the maker's name beside the model.
export const LICENCES = { 'CC0 1.0': 'https://creativecommons.org/publicdomain/zero/1.0/', 'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/', Commercial: '' };
const REAL = {
  'piston': { name: 'Piston Head', category: 'engine', by: 'VR DESIGNER', source: 'https://sketchfab.com/3d-models/piston-head-c184d4cb35354964b544dd37096ad3a5', licence: 'CC BY 4.0', changed: 'new finish, made smaller for the web', scale: 'Sized to fit the view', thumbnail: 'images/parts/piston.webp' },
  'connecting-rod': { name: 'Connecting Rod', category: 'engine', by: 'VR DESIGNER', source: 'https://sketchfab.com/3d-models/connecting-rod-b1a527eea8b342b3a9271b727fbcb22b', licence: 'CC BY 4.0', changed: 'new finish, made smaller for the web', scale: 'Sized to fit the view', thumbnail: 'images/parts/connecting-rod.webp' },
  'spark-plug': { name: 'Spark Plug', category: 'engine', by: 'valtabohm', source: 'https://sketchfab.com/3d-models/spark-plug-3f6f16d07a214a32b6316bf9d57ba104', licence: 'CC BY 4.0', changed: 'new finish, made smaller for the web', scale: 'Sized to fit the view', thumbnail: 'images/parts/spark-plug.webp' },
  'shock-absorber': { name: 'Coilover Shock Absorber Damper', category: 'suspension', by: 'Robert Prispilović', source: 'https://sketchfab.com/3d-models/free-coilover-shock-absorber-damper-92e61757780840a683abdd38c4e8a700', licence: 'CC BY 4.0', changed: 'new finish, made smaller for the web', scale: 'Sized to fit the view', thumbnail: 'images/parts/shock-absorber.webp' },
  'alloy-wheel': { name: 'Car Concept (wheel rim)', category: 'wheels', by: 'Eric Chadwick, Darmstadt Graphics Group', source: 'https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept', licence: 'CC BY 4.0', changed: 'new finish, made smaller for the web', scale: 'Sized to fit the view', thumbnail: 'images/parts/alloy-wheel.webp' },
  'concept-car': { name: 'Car Concept', category: 'car', by: 'Eric Chadwick, Darmstadt Graphics Group', source: 'https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept', licence: 'CC BY 4.0', changed: 'logos removed, new paint', scale: '1 unit is 1 metre', thumbnail: 'images/hero/see-body.webp' },
};
// Drawn by us. It shows the kind of part, not one maker's.
const own = (id, name, category, thumbnail = `images/parts/${id}.webp`) => ({ id, name, category, by: 'SpareFixer', source: '', licence: 'Own drawing', scale: 'Sized to fit the view', thumbnail });
const all = [
  ...PART_TYPES.map((t) => own(t.pic, t.name, t.cat)),
  ...['auto', 'bus', 'construction', 'cover', 'pickup', 'tractor', 'truck'].map((t) => own(`vehicle-${t}`, `Typical ${t}`, t)),
  ...['car', 'bike'].map((t) => own(`see-through-${t}`, `See-through ${t}`, t, `images/hero/see-${t}.webp`)),
  ...Object.entries(REAL).map(([id, m]) => ({ id, ...m })),
];
// A part with a real photo shows that photo, so it has no 3D drawing.
export const MODELS = Object.fromEntries(all.filter((m) => !PHOTOS[m.id]).map((m) => [m.id, { fits: 'Generic', ...m, file: `images/models/${m.id}.glb`, real: m.id in REAL }]));
