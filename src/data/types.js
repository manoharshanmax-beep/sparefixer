// Vehicle types. `plate` picks the number plate colour used in India:
// white for private vehicles, yellow for commercial ones. Electric vehicles are always green.
// `photo` is a real model; `pic` is a typical one, from data/photos.js.
export const TYPES = [
  { id: 'car', label: 'Car', many: 'Cars', plate: 'white', photo: 'car/maruti-suzuki/2022-baleno-2022-2026-car1633.webp' },
  { id: 'suv', label: 'SUV or MUV', many: 'SUVs and MUVs', plate: 'white', photo: 'suv/tata/2023-nexon-car2333.webp' },
  { id: 'bike', label: 'Motorcycle', many: 'Motorcycles', plate: 'white', photo: 'bike/royal-enfield/2026-classic-350-bike3918.webp' },
  { id: 'scooter', label: 'Scooter', many: 'Scooters', plate: 'white', photo: 'scooter/suzuki/2025-access-125-bike3021.webp' },
  { id: 'auto', label: 'Auto rickshaw', many: 'Auto rickshaws', plate: 'yellow', pic: 'vehicle-auto' },
  { id: 'pickup', label: 'Van or pickup', many: 'Vans and pickups', plate: 'yellow', pic: 'vehicle-pickup' },
  { id: 'truck', label: 'Truck or lorry', many: 'Trucks and lorries', plate: 'yellow', pic: 'vehicle-truck' },
  { id: 'bus', label: 'Bus', many: 'Buses', plate: 'yellow', pic: 'vehicle-bus' },
  { id: 'tractor', label: 'Tractor', many: 'Tractors', plate: 'white', pic: 'vehicle-tractor' },
  { id: 'construction', label: 'Construction', many: 'Construction vehicles', plate: 'white', pic: 'vehicle-construction' },
];
export const typeOf = (id) => TYPES.find((t) => t.id === id);

const MOTO_LOGOS = ['aprilia', 'benelli', 'ducati', 'harley-davidson', 'honda', 'husqvarna', 'indian', 'kawasaki', 'moto-guzzi', 'mv-agusta', 'suzuki', 'triumph', 'yamaha'];
const LOGOS = 'ampere ashok-leyland aston-martin ather audi avore bajaj bentley bgauss bharatbenz bmw bounce brixton-motorcycles bsa byd case cfmoto citroen datsun denza e3-electric eicher evolet farmtrac ferrari ferrato force-motors ford gemopai hero honda hop-electric hyundai isuzu italjet ivoomi jaguar jawa jcb jeep john-deere joy-e-bike jsw keeway kia kinetic kinetic-green ktm kubota lamborghini land-rover lectrix lexus lotus mahindra maserati massey-ferguson matter mclaren mercedes-benz mg mini mitsubishi moto-morini new-holland nissan norton numeros oben odysse okinawa ola opg-mobility piaggio porsche powertrac pure-ev qj-motor quantum-energy raptee-hv renault revolt river rolls-royce royal-enfield scania simple skoda sml-isuzu sonalika suzuki swaraj tata tata-hitachi tesla toyota tvs ultraviolette um vida vinfast vlf volkswagen volvo yezdi yo zontes'.split(' ');
export const slug = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Returns the logo file for a manufacturer, or '' when we do not hold one.
export function logoFile(make, type) {
  const s = slug(make);
  if (s === 'maruti-suzuki') return 'suzuki.png';
  if (s === 'vespa') return 'vespa.svg';
  if ((type === 'bike' || type === 'scooter') && MOTO_LOGOS.includes(s)) return `moto-${s}.png`;
  if (LOGOS.includes(s)) return `${s}.png`;
  return MOTO_LOGOS.includes(s) ? `moto-${s}.png` : '';
}
// "Vans and pickups" inside a sentence is "vans and pickups", but "SUVs" stays as it is.
export const inSentence = (s) => s.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
