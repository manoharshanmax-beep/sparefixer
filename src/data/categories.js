// `pic` is the picture that stands for the category. Each entry in `subs` is [label, words that identify it in a product name].
const S = (text) => text.split('|').map((x) => { const [label, words] = x.split('='); return [label, words]; });

export const CATEGORIES = [
  { id: 'brakes', pic: 'brake-disc', name: 'Brakes', subs: S('Brake pads=pad|Brake shoes=shoe,lining|Brake discs=disc|Brake drums=drum|Brake calipers=caliper|Master cylinders=master|Wheel cylinders=wheel brake cyl|Brake boosters=booster,servo|Brake hoses=hose|ABS sensors=abs|Brake fluid=fluid|Parking brake=parking') },
  { id: 'filters', pic: 'oil-filter', name: 'Filters', subs: S('Air filters=air filter,air cleaner|Oil filters=oil filter|Fuel filters=fuel,diesel filter|Cabin filters=cabin') },
  { id: 'engine', pic: 'crankshaft', name: 'Engine', subs: S('Pistons=piston|Piston rings=ring|Connecting rods=connecting|Crankshafts=crank|Camshafts=cam|Cylinder heads=cylinder head|Cylinder blocks=block|Engine valves=valve|Timing belts and chains=timing|Drive belts=v belt|Tensioners=tension|Engine mounts=mount|Gaskets=gasket|Oil seals=seal|Oil pumps=oil pump|Water pumps=water pump|Engine bearings=bearing|Spark plugs=spark|Glow plugs=glow|Fuel injectors=injector|Fuel pumps=fuel pump|Turbochargers=turbo|Manifolds=manifold|Silencers=silencer,muffler') },
  { id: 'suspension', pic: 'strut', name: 'Suspension', subs: S('Shock absorbers=shock|Struts=strut|Coil springs=coil|Leaf springs=leaf|Control arms=control arm|Ball joints=ball joint|Bushes=bush|Stabiliser links=stabilizer,stabiliser|Suspension mounts=mount') },
  { id: 'steering', pic: 'steering-wheel', name: 'Steering', subs: S('Steering racks=steering rack|Rack ends=rack end|Steering columns=column|Tie rods=tie rod|Steering pumps=pump|Steering bearings=race,bearing|Steering sensors=sensor|Steering assemblies=assembly') },
  { id: 'clutch', pic: 'clutch-plate', name: 'Clutch', subs: S('Clutch plates=clutch plate|Pressure plates=pressure|Clutch cables=cable|Clutch bearings=bearing|Clutch kits=kit') },
  { id: 'transmission', pic: 'gearbox', name: 'Transmission', subs: S('Gearboxes=gearbox|Transmission mounts=mount|Gear assemblies=gear|Drive shafts=shaft|CV joints=cv joint|Differential parts=differential|Transmission filters=filter|CVT belts=cvt|Bearing kits=transmission bearing') },
  { id: 'electrical', pic: 'alternator', name: 'Electrical', subs: S('Alternators=alternator|Starter motors=starter|Wiring harnesses=wiring|Relays=relay|Fuses=fuse|Ignition coils=coil|Spark plugs=spark|Sensors=sensor|Switches=switch|Horns=horn|ECUs=ecu|Instrument clusters=cluster') },
  { id: 'battery', pic: 'car-battery', name: 'Batteries', subs: S('Car batteries=car|Two-wheeler batteries=bike,wheeler|Commercial batteries=truck,commercial|Chargers=charger') },
  { id: 'cooling', pic: 'radiator', name: 'Cooling', subs: S('Radiators=radiator|Cooling fans=fan|Thermostats=thermostat|Coolant reservoirs=reservoir|Radiator hoses=hose|Water pumps=pump|Coolant=coolant') },
  { id: 'ac', pic: 'ac-vents', name: 'Air conditioning', subs: S('AC compressors=compressor|Condensers=condenser|Evaporators=evaporator|Blower motors=blower|Expansion valves=expansion|AC switches=switch') },
  { id: 'body', pic: 'mirrors', name: 'Body and wipers', subs: S('Wiper blades=wiper|Bumpers=bumper|Bonnets=bonnet|Doors=door|Fenders=fender|Grilles=grille|Mirrors=mirror|Lamp bezels=bezel|Windshields=windshield|Window glass=glass|Mudguards=mudguard|Body panels=panel') },
  { id: 'lighting', pic: 'headlight', name: 'Lighting', subs: S('Headlights=head|Tail lights=rear comb,tail|Fog lamps=fog|Indicators=indicator|DRLs=drl|Interior lights=interior|Number plate lights=plate|Bulbs=bulb') },
  { id: 'wheels', pic: 'tyre', name: 'Wheels and tyres', subs: S('Tyres=tyre|Tubes=tube|Alloy wheels=alloy|Steel wheels=steel|Wheel bearings=bearing|Wheel hubs=hub|Nuts and bolts=nut,bolt|Tyre valves=valve') },
  { id: 'twowheeler', pic: 'chain-sprocket', name: 'Two-wheeler parts', subs: S('Chain and sprocket kits=sprocket|Drive chains=chain|Cables=cable|Carburettors=carb|Footrests=footrest|Handlebars=handle|Grips and levers=grip,lever|Stands=stand|Seats=seat|Fuel tanks=tank|Fairings=fairing|Exhausts=exhaust|Scooter CVT belts=belt|Variators and rollers=variator,roller|Kick-start parts=kick') },
  { id: 'ev', pic: 'charging-port', name: 'Electric vehicle', subs: S('Battery packs=pack|Battery management=bms,management|Motors=motor|Motor controllers=controller|Charging ports=port|Charging cables=cable|Onboard chargers=charger|DC-DC converters=converter|Thermal parts=thermal') },
  { id: 'commercial', pic: 'vehicle-truck', name: 'Truck and bus', subs: S('Air brake parts=air brake|Heavy-duty clutches=clutch|Leaf springs=leaf|Axles=axle|Propeller shafts=propeller|Differentials=differential|Heavy-duty filters=filter|Hydraulics=hydraulic|Cabin parts=cabin|Diesel injection=injection|Trailer parts=trailer') },
  { id: 'lubricants', pic: 'engine-oil', name: 'Oils and fluids', subs: S('Engine oils=engine oil|Gear oils=gear oil|Brake fluids=brake|Coolants=coolant|Greases=grease|Lubricants=lub') },
  { id: 'accessories', pic: 'seat-covers', name: 'Accessories and care', subs: S('Floor mats=mat|Seat covers=seat|Mobile holders=mobile,phone|Dashboard accessories=dash|Vehicle covers=cover|Cleaning products=clean|Car care=care,polish|Maintenance kits=kit') },
];
export const categoryOf = (id) => CATEGORIES.find((c) => c.id === id);
// Names whose first matching word would pick the wrong part type.
const SPECIAL = [[/cabin/, 'Cabin filters'], [/fluid reservoir/, 'Master cylinders'], [/(crank ?shaft|camshaft) bearing/, 'Engine bearings'], [/main shaft bearing/, 'Bearing kits'], [/idler/, 'Tensioners'], [/strut support/, 'Suspension mounts']];
export function subOf(product) {
  if (product.sub) return product.sub;
  const n = product.name.toLowerCase();
  const cat = categoryOf(product.cat), special = SPECIAL.find(([re, s]) => re.test(n) && cat?.subs.some(([x]) => x === s));
  if (special) return special[1];
  return cat?.subs.find(([, words]) => words.split(',').some((w) => n.includes(w)))?.[0] || '';
}

export const SHOP_KINDS = [
  { id: 'parts', label: 'Spare parts shop', group: 'parts' },
  { id: 'car-mechanic', label: 'Car mechanic', group: 'mechanic' },
  { id: 'bike-mechanic', label: 'Motorcycle mechanic', group: 'mechanic' },
  { id: 'scooter-mechanic', label: 'Scooter mechanic', group: 'mechanic' },
  { id: 'truck-mechanic', label: 'Truck mechanic', group: 'mechanic' },
  { id: 'service', label: 'Automobile service centre', group: 'service' },
  { id: 'authorised', label: 'Authorised service centre', group: 'service' },
  { id: 'tyres', label: 'Tyre shop', group: 'tyres' },
  { id: 'puncture', label: 'Puncture repair shop', group: 'tyres' },
  { id: 'battery', label: 'Battery shop', group: 'battery' },
  { id: 'electrical', label: 'Automobile electrical shop', group: 'electrical' },
  { id: 'accessories', label: 'Accessories shop', group: 'parts' },
  { id: 'emergency', label: 'Emergency repair provider', group: 'emergency' },
];
export const GROUPS = { parts: 'Spare parts', mechanic: 'Mechanics', service: 'Service centres', tyres: 'Tyres and puncture', battery: 'Batteries', electrical: 'Electrical', emergency: 'Emergency' };
export const SERVICES = ['General service', 'Oil change', 'Brake repair', 'Clutch repair', 'Engine repair', 'AC service', 'Wheel alignment', 'Puncture repair', 'Battery replacement', 'Electrical repair', 'Denting and painting', 'Towing', 'Parts fitting', 'Home delivery'];
export const PART_MAKERS = ['Maruti Suzuki Genuine Parts', 'Hyundai Genuine Parts', 'Toyota Genuine Parts', 'Tata Genuine Parts', 'Mahindra Genuine Parts', 'Honda Genuine Parts', 'Hero Genuine Parts', 'TVS Genuine Parts', 'Bajaj Genuine Parts', 'Bosch', 'Denso', 'NGK', 'Valeo', 'SKF', 'MANN-FILTER', 'MAHLE', 'Uno Minda', 'Lumax', 'Gabriel', 'TVS Girling', 'Brembo', 'Exide', 'Amaron', 'Castrol', 'Shell', 'Motul', 'Gulf', 'Mobil', 'Gates', 'Continental', 'MRF', 'CEAT', 'Apollo', 'Michelin', 'Bridgestone', 'JK Tyre'];
export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const STATES = 'Andaman and Nicobar Islands,Andhra Pradesh,Arunachal Pradesh,Assam,Bihar,Chandigarh,Chhattisgarh,Dadra and Nagar Haveli and Daman and Diu,Delhi,Goa,Gujarat,Haryana,Himachal Pradesh,Jammu and Kashmir,Jharkhand,Karnataka,Kerala,Ladakh,Lakshadweep,Madhya Pradesh,Maharashtra,Manipur,Meghalaya,Mizoram,Nagaland,Odisha,Puducherry,Punjab,Rajasthan,Sikkim,Tamil Nadu,Telangana,Tripura,Uttar Pradesh,Uttarakhand,West Bengal'.split(',');
