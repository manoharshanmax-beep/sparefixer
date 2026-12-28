// The parts of the car, the see-through car and the see-through bike on the homepage, grouped for the list beside them.
// Each word is a picture name in /images/parts and an object name in concept-car.glb or see-through-*.glb in /images/models.
import { applies, PART_TYPES } from './partTypes.js';

const GROUPS = {
  body: [
    ['Body and glass', 'bonnet car-door grille mirrors windshield window-glass wiper-blades'],
    ['Lights', 'headlight tail-light indicators'],
    ['Wheels and brakes', 'tyre alloy-wheel brake-disc brake-caliper'],
    ['Cabin', 'seat-covers steering-wheel instrument-cluster floor-mats'],
  ],
  car: [
    ['Engine', 'cylinder-block cylinder-head manifold air-filter oil-filter drive-belt fuel-pump exhaust gearbox drive-shaft'],
    ['Cooling and electrics', 'radiator condenser cooling-fan coolant-reservoir ac-compressor blower-motor car-battery alternator starter-motor fuses ecu'],
    ['Wheels and brakes', 'tyre alloy-wheel wheel-hub brake-disc brake-caliper brake-drum brake-booster parking-brake'],
    ['Steering and suspension', 'steering-wheel steering-column steering-rack tie-rod strut coil-spring shock-absorber control-arm stabiliser-link'],
    ['Body and cabin', 'headlight tail-light fog-lamp mirrors window-glass wiper-blades horn instrument-cluster seat-covers'],
  ],
  bike: [
    ['Engine', 'cylinder-block cylinder-head carburettor spark-plug air-filter clutch-plate kick-start exhaust'],
    ['Chain, wheels and brakes', 'drive-chain chain-sprocket tyre alloy-wheel brake-disc brake-caliper brake-drum shock-absorber'],
    ['Controls and electrics', 'handlebar grips-levers instrument-cluster mirrors headlight indicators tail-light bike-battery ignition-coil'],
    ['Body', 'fuel-tank bike-seat mudguard footrests stands'],
  ],
};
// { car: [['Engine', [['cylinder-block', part type], …]], …], bike: … }
export const SEE_THROUGH = Object.fromEntries(Object.entries(GROUPS).map(([kind, groups]) => [kind, groups.map(([title, pics]) => [title, pics.split(' ').map((pic) => [pic, PART_TYPES.find((t) => t.pic === pic && applies(t, kind === 'bike' ? 'bike' : 'car'))])])]));
