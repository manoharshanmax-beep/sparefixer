/* SpareFixer catalogue data (demo). Loaded before script.js; also read by the Node SEO layer (server/seo.mjs).
   Replace with real catalogue data (or an API) before enabling product indexing - see seo.config.json. */

const DATA = {
  brand: {
    name: 'SpareFixer',
    tagline: 'Find the Right Part. Fix It Right.',
    whatsapp: '919626750414',
    phone: '+91 96267 50414',
    email: 'manohar@sparefixer.com'
  },

  types: [
    { id: 'car', label: 'Car' },
    { id: 'suv', label: 'SUV' },
    { id: 'bike', label: 'Motorcycle' },
    { id: 'scooter', label: 'Scooter' }
  ],

  /* type -> make -> [model, fromYear, toYear, 'variant|variant|…'] */
  vehicles: {
    car: {
      'Maruti Suzuki': [
        ['Swift', 2011, 2025, '1.2L Petrol MT|1.2L Petrol AMT|1.2L CNG|1.3L Diesel MT'],
        ['Baleno', 2015, 2025, '1.2L Petrol MT|1.2L Petrol AMT|1.2L CNG|1.3L Diesel MT'],
        ['Dzire', 2012, 2025, '1.2L Petrol MT|1.2L Petrol AMT|1.2L CNG|1.3L Diesel MT'],
        ['Alto K10', 2010, 2025, '1.0L Petrol MT|1.0L Petrol AMT|1.0L CNG'],
        ['Ertiga', 2012, 2025, '1.5L Petrol MT|1.5L CNG|1.3L Diesel MT']
      ],
      Hyundai: [
        ['i20', 2014, 2025, '1.2L Petrol MT|1.0L Turbo Petrol DCT|1.4L Diesel MT'],
        ['Grand i10 Nios', 2019, 2025, '1.2L Petrol MT|1.2L Petrol AMT|1.2L CNG'],
        ['Verna', 2011, 2025, '1.5L Petrol MT|1.5L Petrol IVT|1.5L Diesel MT']
      ],
      Tata: [
        ['Tiago', 2016, 2025, '1.2L Petrol MT|1.2L Petrol AMT|1.2L CNG'],
        ['Altroz', 2020, 2025, '1.2L Petrol MT|1.5L Diesel MT|1.2L CNG']
      ],
      Honda: [
        ['City', 2012, 2025, '1.5L Petrol MT|1.5L Petrol CVT|1.5L Diesel MT'],
        ['Amaze', 2013, 2025, '1.2L Petrol MT|1.2L Petrol CVT|1.5L Diesel MT']
      ],
      Toyota: [
        ['Glanza', 2019, 2025, '1.2L Petrol MT|1.2L Petrol AMT|1.2L CNG'],
        ['Innova Crysta', 2016, 2025, '2.4L Diesel MT|2.4L Diesel AT|2.7L Petrol AT']
      ],
      Volkswagen: [
        ['Polo', 2010, 2022, '1.2L Petrol MT|1.0L TSI Petrol AT|1.5L Diesel MT'],
        ['Virtus', 2022, 2025, '1.0L TSI Petrol MT|1.5L TSI Petrol DSG']
      ],
      Skoda: [
        ['Rapid', 2011, 2020, '1.6L Petrol MT|1.5L Diesel MT|1.0L TSI Petrol AT'],
        ['Slavia', 2022, 2025, '1.0L TSI Petrol MT|1.5L TSI Petrol DSG']
      ],
      Ford: [
        ['Figo', 2010, 2021, '1.2L Petrol MT|1.5L Diesel MT'],
        ['Aspire', 2015, 2021, '1.2L Petrol MT|1.5L Diesel MT']
      ],
      Nissan: [['Micra', 2010, 2019, '1.2L Petrol MT|1.5L Diesel MT']],
      Renault: [
        ['Kwid', 2015, 2025, '0.8L Petrol MT|1.0L Petrol AMT'],
        ['Triber', 2019, 2025, '1.0L Petrol MT|1.0L Petrol AMT']
      ],
      Kia: [['Carens', 2022, 2025, '1.5L Petrol MT|1.5L Diesel MT|1.5L Diesel AT']],
      BMW: [['3 Series', 2012, 2025, '320d Diesel AT|330i Petrol AT']],
      'Mercedes-Benz': [['C-Class', 2012, 2025, 'C 200 Petrol AT|C 220d Diesel AT']],
      Audi: [['A4', 2012, 2025, '35 TFSI Petrol AT|2.0 TDI Diesel AT']],
      MG: [['Comet EV', 2023, 2025, '17.3 kWh Electric']],
      BYD: [['e6', 2021, 2025, '71.7 kWh Electric']]
    },
    suv: {
      Hyundai: [
        ['Creta', 2015, 2025, '1.5L Petrol MT|1.5L Petrol IVT|1.5L Diesel MT|1.5L Diesel AT'],
        ['Venue', 2019, 2025, '1.2L Petrol MT|1.0L Turbo Petrol DCT|1.5L Diesel MT']
      ],
      Kia: [
        ['Seltos', 2019, 2025, '1.5L Petrol MT|1.5L Petrol IVT|1.5L Diesel MT|1.5L Turbo Petrol DCT'],
        ['Sonet', 2020, 2025, '1.2L Petrol MT|1.0L Turbo Petrol DCT|1.5L Diesel MT']
      ],
      Tata: [
        ['Nexon', 2017, 2025, '1.2L Turbo Petrol MT|1.5L Diesel MT|1.2L Turbo Petrol AMT'],
        ['Harrier', 2019, 2025, '2.0L Diesel MT|2.0L Diesel AT']
      ],
      Mahindra: [
        ['XUV700', 2021, 2025, '2.0L Turbo Petrol AT|2.2L Diesel MT|2.2L Diesel AT'],
        ['Scorpio-N', 2022, 2025, '2.0L Turbo Petrol MT|2.2L Diesel MT|2.2L Diesel AT'],
        ['Thar', 2020, 2025, '2.0L Petrol MT|2.2L Diesel MT|1.5L Diesel RWD'],
        ['XUV300', 2019, 2024, '1.2L Turbo Petrol MT|1.5L Diesel MT|1.5L Diesel AMT']
      ],
      'Maruti Suzuki': [
        ['Brezza', 2016, 2025, '1.5L Petrol MT|1.5L Petrol AT|1.5L CNG|1.3L Diesel MT'],
        ['Grand Vitara', 2022, 2025, '1.5L Petrol MT|1.5L Strong Hybrid|1.5L CNG']
      ],
      Toyota: [
        ['Fortuner', 2016, 2025, '2.8L Diesel MT|2.8L Diesel AT|2.7L Petrol AT'],
        ['Urban Cruiser Hyryder', 2022, 2025, '1.5L Petrol MT|1.5L Strong Hybrid']
      ],
      Honda: [['Elevate', 2023, 2025, '1.5L Petrol MT|1.5L Petrol CVT']],
      Volkswagen: [['Taigun', 2021, 2025, '1.0L TSI Petrol MT|1.5L TSI Petrol DSG']],
      Skoda: [['Kushaq', 2021, 2025, '1.0L TSI Petrol MT|1.5L TSI Petrol DSG']],
      Ford: [
        ['EcoSport', 2013, 2021, '1.5L Petrol MT|1.5L Diesel MT|1.0L EcoBoost Petrol'],
        ['Endeavour', 2016, 2022, '2.0L Diesel AT|3.2L Diesel AT']
      ],
      Nissan: [['Magnite', 2020, 2025, '1.0L Petrol MT|1.0L Turbo Petrol CVT']],
      Renault: [
        ['Kiger', 2021, 2025, '1.0L Petrol MT|1.0L Turbo Petrol CVT'],
        ['Duster', 2012, 2022, '1.5L Petrol MT|1.5L Diesel MT|1.3L Turbo Petrol']
      ],
      Jeep: [
        ['Compass', 2017, 2025, '1.4L Turbo Petrol MT|2.0L Diesel MT|2.0L Diesel AT'],
        ['Meridian', 2022, 2025, '2.0L Diesel MT|2.0L Diesel AT']
      ],
      MG: [
        ['Hector', 2019, 2025, '1.5L Turbo Petrol MT|2.0L Diesel MT|1.5L Turbo Petrol CVT'],
        ['Astor', 2021, 2025, '1.5L Petrol MT|1.3L Turbo Petrol AT'],
        ['ZS EV', 2020, 2025, '50.3 kWh Electric']
      ],
      BMW: [['X1', 2016, 2025, 'sDrive20d Diesel AT|sDrive18i Petrol AT']],
      'Mercedes-Benz': [['GLA', 2015, 2025, 'GLA 200 Petrol AT|GLA 220d Diesel AT']],
      Audi: [['Q3', 2012, 2025, '35 TFSI Petrol AT|2.0 TDI Diesel AT']],
      BYD: [['Atto 3', 2022, 2025, '60.5 kWh Electric']]
    },
    bike: {
      Hero: [['Splendor Plus', 2011, 2025, '97.2cc Petrol']],
      Honda: [
        ['Shine', 2010, 2025, '125cc Petrol'],
        ['Unicorn', 2010, 2025, '160cc Petrol']
      ],
      Bajaj: [
        ['Pulsar 150', 2010, 2025, '149.5cc Petrol'],
        ['Pulsar NS200', 2012, 2025, '199.5cc Petrol']
      ],
      TVS: [
        ['Apache RTR 160', 2012, 2025, '159.7cc Petrol'],
        ['Apache RTR 200 4V', 2016, 2025, '197.75cc Petrol']
      ],
      'Royal Enfield': [
        ['Classic 350', 2010, 2025, '349cc Petrol'],
        ['Hunter 350', 2022, 2025, '349cc Petrol']
      ],
      KTM: [['Duke 200', 2012, 2025, '199.5cc Petrol']],
      Yamaha: [
        ['FZ-S', 2012, 2025, '149cc Petrol'],
        ['R15 V4', 2021, 2025, '155cc Petrol']
      ]
    },
    scooter: {
      Honda: [
        ['Activa 6G', 2020, 2025, '109.5cc Petrol'],
        ['Dio', 2010, 2025, '109.5cc Petrol']
      ],
      TVS: [
        ['Jupiter', 2013, 2025, '109.7cc Petrol'],
        ['Ntorq 125', 2018, 2025, '124.8cc Petrol']
      ],
      Suzuki: [['Access 125', 2016, 2025, '124cc Petrol']],
      Yamaha: [['Fascino 125', 2015, 2025, '125cc Petrol']],
      Hero: [['Maestro Edge 125', 2015, 2025, '124.6cc Petrol']]
    }
  },

  categories: [
    { id: 'engine', name: 'Engine', blurb: 'Belts, plugs, gaskets' },
    { id: 'brakes', name: 'Brakes', blurb: 'Pads, discs, calipers' },
    { id: 'suspension', name: 'Suspension', blurb: 'Shocks, links, bushes' },
    { id: 'steering', name: 'Steering', blurb: 'Tie rods, racks, pumps' },
    { id: 'clutch', name: 'Clutch', blurb: 'Kits, plates, bearings' },
    { id: 'transmission', name: 'Transmission', blurb: 'Gear oil, chains, belts' },
    { id: 'electrical', name: 'Electrical', blurb: 'Alternators, starters, coils' },
    { id: 'battery', name: 'Battery', blurb: 'Car and bike batteries' },
    { id: 'filters', name: 'Filters', blurb: 'Air, oil, fuel' },
    { id: 'cooling', name: 'Cooling', blurb: 'Radiators, coolant, hoses' },
    { id: 'body', name: 'Body', blurb: 'Mirrors, wipers, panels' },
    { id: 'lighting', name: 'Lighting', blurb: 'Headlamps, bulbs, fogs' },
    { id: 'ac', name: 'AC', blurb: 'Compressors, cabin filters' },
    { id: 'accessories', name: 'Accessories', blurb: 'Mats, covers, gadgets' },
    { id: 'wheels', name: 'Wheels & Tyres', blurb: 'Tyres, bearings, rims' },
    { id: 'lubricants', name: 'Lubricants', blurb: 'Engine oil, grease, fluids' }
  ],

  vehicleBrands: [
    'Toyota', 'Honda', 'Hyundai', 'Kia', 'Tata', 'Mahindra', 'Maruti Suzuki', 'BMW', 'Mercedes-Benz',
    'Audi', 'Volkswagen', 'Ford', 'Nissan', 'Renault', 'Jeep', 'Skoda', 'MG', 'BYD'
  ],

  /* fits rule: 'Make|Model,Model|fromYear-toYear|fuel,fuel' (* = any) */
  products: [
    {
      id: 'p01', name: 'Ceramic Front Brake Pad Set', brand: 'Brembo', cat: 'brakes', price: 2450, mrp: 3100,
      partNo: 'BR-P-2041', oem: '55810-68P00', stock: 42, rating: 4.7, count: 318, seller: 's1', warranty: '12 months',
      tpl: 'pads', tint: '#c9773a',
      fits: ['Maruti Suzuki|Swift,Baleno,Dzire|2015-2025|*', 'Hyundai|i20,Grand i10 Nios|2014-2025|*', 'Tata|Tiago,Altroz|2016-2025|*'],
      specs: [['Material', 'Low-dust ceramic'], ['Position', 'Front axle'], ['Pieces', '4 pads with wear sensor'], ['Noise', 'Shimmed, low squeal'], ['Fitment note', 'Compare caliper type before ordering']],
      about: 'Low-dust ceramic compound that stays quiet under repeated braking. Ships with shims and a fresh set of clips.'
    },
    {
      id: 'p02', name: 'Ventilated Front Brake Disc (Pair)', brand: 'Bosch', cat: 'brakes', price: 5890, mrp: 7200,
      partNo: 'BS-D-0986', oem: '51712-2S000', stock: 18, rating: 4.6, count: 204, seller: 's3', warranty: '12 months',
      tpl: 'disc', tint: '#8a97a6',
      fits: ['Hyundai|Creta,Venue|2015-2025|*', 'Kia|Seltos,Sonet|2019-2025|*'],
      specs: [['Diameter', '280 mm'], ['Thickness', '24 mm'], ['Type', 'Vented, coated'], ['Bolt holes', '5'], ['Sold as', 'Pair (left and right)']],
      about: 'Zinc-coated vented discs machined to a tight run-out tolerance for smooth, vibration-free stops.'
    },
    {
      id: 'p03', name: 'Panel Air Filter', brand: 'Mann-Filter', cat: 'filters', price: 640, mrp: 820,
      partNo: 'MF-C-2757', oem: '13780-M68K00', stock: 120, rating: 4.8, count: 912, seller: 's2', warranty: '6 months',
      tpl: 'airfilter', tint: '#5ea4c8',
      fits: ['Maruti Suzuki|Swift,Baleno,Dzire|2017-2025|petrol,cng', 'Hyundai|i20,Grand i10 Nios|2018-2025|petrol'],
      specs: [['Media', 'Multi-layer cellulose'], ['Length', '236 mm'], ['Width', '181 mm'], ['Height', '48 mm'], ['Change interval', 'About 15,000 km']],
      about: 'High-flow pleated media that traps fine dust without starving the engine of air.'
    },
    {
      id: 'p04', name: 'Spin-on Oil Filter', brand: 'Mahle', cat: 'filters', price: 355, mrp: 450,
      partNo: 'MH-OC-1224', oem: '15400-RTA-003', stock: 260, rating: 4.7, count: 1406, seller: 's2', warranty: '6 months',
      tpl: 'oilfilter', tint: '#3b78b5',
      fits: ['Honda|City,Amaze|2013-2025|petrol', 'Toyota|Glanza|2019-2025|petrol,cng', 'Maruti Suzuki|Baleno,Swift|2015-2025|petrol'],
      specs: [['Thread', 'M20 x 1.5'], ['Height', '79 mm'], ['Anti-drain valve', 'Yes'], ['Bypass valve', 'Yes'], ['Oil capacity', '0.35 L']],
      about: 'Full-flow spin-on filter with anti-drain valve so the engine gets oil pressure the moment you start it.'
    },
    {
      id: 'p05', name: 'Maintenance-Free Battery 12V 45Ah', brand: 'Exide', cat: 'battery', price: 5299, mrp: 6400,
      partNo: 'EX-B-45L', oem: 'N/A', stock: 24, rating: 4.6, count: 642, seller: 's5', warranty: '48 months',
      tpl: 'battery', tint: '#d9b13b',
      fits: ['Maruti Suzuki|Swift,Baleno,Dzire,Alto K10|2010-2025|petrol,cng', 'Hyundai|i20,Grand i10 Nios|2014-2025|petrol', 'Tata|Tiago|2016-2025|petrol', 'Renault|Kwid|2015-2025|petrol'],
      specs: [['Voltage', '12 V'], ['Capacity', '45 Ah'], ['Cold cranking', '350 A'], ['Terminal', 'Left positive'], ['Size', '238 x 129 x 227 mm']],
      about: 'Sealed maintenance-free battery. No topping up with distilled water. Comes charged and ready to fit.'
    },
    {
      id: 'p06', name: 'Iridium Spark Plug Set (4 pcs)', brand: 'NGK', cat: 'engine', price: 1680, mrp: 2100,
      partNo: 'NG-IR-5544', oem: '09482-00610', stock: 75, rating: 4.9, count: 301, seller: 's4', warranty: '12 months',
      tpl: 'sparkplug', tint: '#e0d8a8',
      fits: ['Honda|City,Amaze|2014-2025|petrol', 'Maruti Suzuki|Swift,Baleno|2015-2025|petrol', 'Hyundai|i20|2014-2025|petrol'],
      specs: [['Electrode', 'Iridium tip'], ['Thread', '14 mm, 19 mm reach'], ['Hex size', '16 mm'], ['Gap', '1.0 mm, pre-set'], ['Pack', '4 plugs']],
      about: 'Fine-wire iridium electrode for reliable cold starts and a steadier idle across the plug life.'
    },
    {
      id: 'p07', name: 'Gas Shock Absorber, Front (Pair)', brand: 'KYB', cat: 'suspension', price: 4980, mrp: 6200,
      partNo: 'KY-S-3345', oem: '54661-3X000', stock: 16, rating: 4.5, count: 187, seller: 's7', warranty: '12 months',
      tpl: 'shock', tint: '#e7b53d',
      fits: ['Hyundai|Creta|2015-2025|*', 'Kia|Seltos|2019-2025|*', 'Hyundai|Venue|2019-2025|*'],
      specs: [['Type', 'Twin-tube gas'], ['Position', 'Front, left and right'], ['Extended length', '507 mm'], ['Piston rod', '22 mm'], ['Sold as', 'Pair']],
      about: 'Gas-charged twin-tube dampers tuned for Indian road surfaces. Firm on highways, forgiving over broken tarmac.'
    },
    {
      id: 'p08', name: 'LED Headlamp Assembly, Right', brand: 'Uno Minda', cat: 'lighting', price: 8450, mrp: 10900,
      partNo: 'UM-H-7710', oem: '92102-C1100', stock: 6, rating: 4.4, count: 93, seller: 's6', warranty: '12 months',
      tpl: 'headlamp', tint: '#9fc5ff',
      fits: ['Hyundai|Creta|2015-2019|*', 'Tata|Nexon|2017-2020|*'],
      specs: [['Side', 'Right (driver side, India)'], ['Light source', 'Projector with LED DRL'], ['Includes', 'Wiring harness, no bulbs'], ['Adjuster', 'Manual'], ['Finish', 'Clear lens, black bezel']],
      about: 'Direct-fit projector headlamp with a crisp cut-off line and a daytime running strip.'
    },
    {
      id: 'p09', name: 'Radial Tubeless Tyre 185/65 R15', brand: 'MRF', cat: 'wheels', price: 5150, mrp: 5900,
      partNo: 'MR-T-18565', oem: 'N/A', stock: 60, rating: 4.6, count: 528, seller: 's8', warranty: '60 months',
      tpl: 'tyre', tint: '#4a5561',
      fits: ['Honda|City|2014-2019|*', 'Hyundai|Verna|2011-2017|*', 'Toyota|Glanza|2019-2025|petrol'],
      specs: [['Size', '185/65 R15'], ['Load index', '88'], ['Speed rating', 'H (210 km/h)'], ['Type', 'Tubeless radial'], ['Tread', 'Asymmetric']],
      about: 'Long-wearing radial with a stiff sidewall for stable cornering and shorter wet braking distances.'
    },
    {
      id: 'p10', name: 'Fully Synthetic Engine Oil 5W-30 (3.5 L)', brand: 'Castrol', cat: 'lubricants', price: 3290, mrp: 3850,
      partNo: 'CS-E-5W30', oem: 'N/A', stock: 300, rating: 4.8, count: 2304, seller: 's1', warranty: 'Sealed pack',
      tpl: 'jug', tint: '#e2413d', universal: true,
      fits: [],
      specs: [['Grade', 'SAE 5W-30'], ['Spec', 'API SP / ACEA C3'], ['Base', 'Fully synthetic'], ['Pack', '3.5 litres'], ['Check', 'Match the grade in your owner manual']],
      about: 'Low-viscosity synthetic for modern petrol and diesel engines. Confirm the grade in your manual before buying.'
    },
    {
      id: 'p11', name: 'Clutch Kit: Plate, Cover and Release Bearing', brand: 'LuK', cat: 'clutch', price: 9850, mrp: 12500,
      partNo: 'LK-CK-6210', oem: '41100-4A000', stock: 9, rating: 4.7, count: 142, seller: 's9', warranty: '12 months',
      tpl: 'clutch', tint: '#b9873a',
      fits: ['Maruti Suzuki|Swift,Dzire|2011-2017|diesel', 'Hyundai|i20|2014-2018|diesel', 'Ford|Figo,Aspire|2010-2021|diesel'],
      specs: [['Disc diameter', '215 mm'], ['Splines', '24'], ['Includes', 'Disc, pressure plate, bearing'], ['Damper', 'Torsion damped hub'], ['Note', 'Replace flywheel surface while fitting']],
      about: 'Complete three-piece kit so plate, cover and bearing wear together and you only open the gearbox once.'
    },
    {
      id: 'p12', name: 'Aluminium Radiator', brand: 'Valeo', cat: 'cooling', price: 7120, mrp: 8900,
      partNo: 'VL-R-3320', oem: '25310-1R000', stock: 11, rating: 4.5, count: 76, seller: 's3', warranty: '12 months',
      tpl: 'radiator', tint: '#8fb3d6',
      fits: ['Honda|City|2014-2019|petrol', 'Hyundai|Verna|2011-2017|*'],
      specs: [['Core', 'Aluminium, brazed'], ['Core size', '580 x 350 x 26 mm'], ['Rows', '1'], ['Transmission', 'Manual'], ['Includes', 'Drain plug, rubber mounts']],
      about: 'Brazed aluminium core with plastic tanks. Sheds engine heat quickly in stop-and-go traffic.'
    },
    {
      id: 'p13', name: 'Long-Life Coolant Concentrate (1 L)', brand: 'Prestone', cat: 'cooling', price: 520, mrp: 650,
      partNo: 'PR-C-1001', oem: 'N/A', stock: 180, rating: 4.6, count: 388, seller: 's2', warranty: 'Sealed pack',
      tpl: 'jug', tint: '#39b58a', universal: true, variant: 'coolant',
      fits: [],
      specs: [['Type', 'OAT long-life'], ['Colour', 'Green'], ['Mix', '1 : 1 with demineralised water'], ['Pack', '1 litre'], ['Check', 'Match the coolant colour and spec in your manual']],
      about: 'Corrosion-protecting coolant concentrate. Mix with demineralised water in equal parts.'
    },
    {
      id: 'p14', name: 'Alternator 90A', brand: 'Bosch', cat: 'electrical', price: 11300, mrp: 14000,
      partNo: 'BS-A-9012', oem: '37300-4X100', stock: 5, rating: 4.6, count: 58, seller: 's5', warranty: '12 months',
      tpl: 'alternator', tint: '#6f7f91',
      fits: ['Toyota|Innova Crysta|2016-2025|diesel', 'Mahindra|Scorpio-N,XUV700|2021-2025|diesel'],
      specs: [['Output', '12 V, 90 A'], ['Pulley', '6-rib'], ['Regulator', 'Built-in'], ['Rotation', 'Clockwise'], ['Condition', 'New, not remanufactured']],
      about: 'New alternator with an integrated regulator. Holds charging voltage steady at idle and at speed.'
    },
    {
      id: 'p15', name: 'Aero Wiper Blade Set (24 in / 16 in)', brand: 'Bosch', cat: 'body', price: 1150, mrp: 1450,
      partNo: 'BS-W-A3-24', oem: 'N/A', stock: 90, rating: 4.5, count: 445, seller: 's4', warranty: '6 months',
      tpl: 'wiper', tint: '#6d7883',
      fits: ['Hyundai|Creta,Venue|2015-2025|*', 'Kia|Seltos,Sonet|2019-2025|*', 'Tata|Nexon|2017-2025|*'],
      specs: [['Sizes', '24 in driver, 16 in passenger'], ['Type', 'Flat beam'], ['Connector', 'Hook arm'], ['Rubber', 'Graphite-coated'], ['Pack', '2 blades']],
      about: 'Flat-beam blades that stay in contact on curved windscreens and clear rain in a single wipe.'
    },
    {
      id: 'p16', name: 'Timing Belt Kit with Tensioner', brand: 'Gates', cat: 'engine', price: 4460, mrp: 5600,
      partNo: 'GT-TB-1178', oem: '04E109119', stock: 22, rating: 4.8, count: 167, seller: 's10', warranty: '12 months',
      tpl: 'belt', tint: '#c89a3a',
      fits: ['Volkswagen|Polo|2010-2022|petrol', 'Skoda|Rapid|2011-2020|petrol', 'Ford|Figo|2010-2021|petrol'],
      specs: [['Teeth', '113'], ['Width', '25 mm'], ['Includes', 'Belt, tensioner, idler'], ['Material', 'HNBR with glass cord'], ['Change interval', 'About 90,000 km']],
      about: 'Kit includes belt and tensioner so the whole timing drive is renewed together.'
    },
    {
      id: 'p17', name: 'Tie Rod End, Outer', brand: 'TRW', cat: 'steering', price: 890, mrp: 1150,
      partNo: 'TR-T-0451', oem: '48520-M68K00', stock: 64, rating: 4.4, count: 132, seller: 's7', warranty: '12 months',
      tpl: 'tierod', tint: '#7a8794',
      fits: ['Maruti Suzuki|Swift,Dzire|2011-2025|*', 'Hyundai|i20|2014-2025|*'],
      specs: [['Position', 'Outer, left or right'], ['Thread', 'M14 x 1.5'], ['Stud taper', '12.3 mm'], ['Includes', 'Castle nut, split pin'], ['Note', 'Get a wheel alignment after fitting']],
      about: 'Forged steel body with a greased ball joint and dust boot. Restores sharp steering response.'
    },
    {
      id: 'p18', name: 'Manual Gearbox Oil 75W-85 (1 L)', brand: 'Motul', cat: 'transmission', price: 890, mrp: 1050,
      partNo: 'MT-G-7585', oem: 'N/A', stock: 140, rating: 4.7, count: 211, seller: 's1', warranty: 'Sealed pack',
      tpl: 'jug', tint: '#2f6fb0', universal: true, variant: 'gear',
      fits: [],
      specs: [['Grade', 'SAE 75W-85'], ['Spec', 'API GL-4'], ['Use', 'Manual gearboxes'], ['Pack', '1 litre'], ['Check', 'Match the grade in your owner manual']],
      about: 'Synthetic gear oil for smoother shifts. Confirm the grade and capacity for your gearbox first.'
    },
    {
      id: 'p19', name: 'Side Mirror Assembly, Left, Electric', brand: 'Minda', cat: 'body', price: 3650, mrp: 4600,
      partNo: 'MD-M-2210', oem: '87610-M68K01', stock: 14, rating: 4.3, count: 69, seller: 's6', warranty: '6 months',
      tpl: 'mirror', tint: '#59636e',
      fits: ['Maruti Suzuki|Baleno|2015-2021|*', 'Hyundai|i20|2014-2020|*'],
      specs: [['Side', 'Left (passenger side)'], ['Adjustment', 'Electric'], ['Indicator', 'Integrated LED'], ['Folding', 'Manual'], ['Finish', 'Primed, ready to paint']],
      about: 'Complete mirror with glass, motor and indicator. Comes primed so it can be colour-matched.'
    },
    {
      id: 'p20', name: 'AC Compressor', brand: 'Denso', cat: 'ac', price: 14900, mrp: 18500,
      partNo: 'DN-AC-6SEU', oem: '88320-0K150', stock: 4, rating: 4.6, count: 41, seller: 's9', warranty: '12 months',
      tpl: 'compressor', tint: '#7b8ea1',
      fits: ['Honda|City|2014-2019|petrol', 'Toyota|Innova Crysta|2016-2025|diesel'],
      specs: [['Type', 'Swash plate, 7 cylinder'], ['Clutch', '12 V electromagnetic'], ['Refrigerant', 'R134a'], ['Pulley', '6-groove'], ['Includes', 'PAG oil pre-filled']],
      about: 'Pre-charged with compressor oil. Restores full cooling on hot afternoons.'
    },
    {
      id: 'p21', name: 'Activated Carbon Cabin Air Filter', brand: 'Purolator', cat: 'ac', price: 520, mrp: 690,
      partNo: 'PU-CF-2210', oem: '97133-3X000', stock: 210, rating: 4.7, count: 683, seller: 's2', warranty: '6 months',
      tpl: 'airfilter', tint: '#4f6e5b', variant: 'cabin',
      fits: ['Hyundai|Creta|2015-2025|*', 'Kia|Seltos|2019-2025|*', 'Tata|Nexon|2017-2025|*'],
      specs: [['Media', 'Activated carbon'], ['Length', '215 mm'], ['Width', '196 mm'], ['Height', '30 mm'], ['Change interval', 'About 10,000 km']],
      about: 'Carbon layer cuts traffic odour, pollen and fine dust before it reaches the cabin.'
    },
    {
      id: 'p22', name: '3D Floor Mat Set (5 pcs)', brand: 'Autoform', cat: 'accessories', price: 3900, mrp: 5200,
      partNo: 'AF-FM-3D5', oem: 'N/A', stock: 33, rating: 4.5, count: 254, seller: 's8', warranty: '12 months',
      tpl: 'mat', tint: '#4a5561',
      fits: ['Hyundai|Creta|2020-2025|*', 'Kia|Seltos|2019-2025|*'],
      specs: [['Material', 'TPE, odourless'], ['Pieces', '5 (front, rear, boot lip)'], ['Edges', 'Raised 30 mm'], ['Fit', 'Vehicle-specific moulding'], ['Care', 'Hose down and dry']],
      about: 'Laser-measured TPE mats with raised edges that hold rain, mud and spills off the carpet.'
    },
    {
      id: 'p23', name: 'LED Headlight Bulb H4 (Pair)', brand: 'Philips', cat: 'lighting', price: 2750, mrp: 3400,
      partNo: 'PH-L-H4X2', oem: 'N/A', stock: 88, rating: 4.5, count: 497, seller: 's4', warranty: '24 months',
      tpl: 'bulb', tint: '#cfe3ff',
      fits: ['Maruti Suzuki|Alto K10,Swift|2010-2017|*', 'Hyundai|Verna|2011-2017|*', 'Honda|Shine,Unicorn|2010-2025|*'],
      specs: [['Base', 'H4 (P43t)'], ['Output', '2,000 lumens each'], ['Colour', '6,000 K white'], ['Cooling', 'Passive heat sink'], ['Pack', '2 bulbs']],
      about: 'Plug-in H4 upgrade with a clean beam pattern. Fits halogen housings without cutting or drilling.'
    },
    {
      id: 'p24', name: 'Chain and Sprocket Kit', brand: 'Rolon', cat: 'transmission', price: 1890, mrp: 2350,
      partNo: 'RL-CS-428', oem: 'N/A', stock: 47, rating: 4.4, count: 122, seller: 's10', warranty: '6 months',
      tpl: 'chainkit', tint: '#c9a24a',
      fits: ['Bajaj|Pulsar 150|2010-2025|*', 'TVS|Apache RTR 160|2012-2025|*', 'Hero|Splendor Plus|2011-2025|*'],
      specs: [['Chain', '428H, 132 links'], ['Front sprocket', '15T'], ['Rear sprocket', '43T'], ['Finish', 'Gold, X-ring'], ['Includes', 'Chain, 2 sprockets, clip link']],
      about: 'Matched chain and both sprockets so they wear evenly and stay quiet.'
    },
    {
      id: 'p25', name: 'Front Disc Brake Pad Set (Motorcycle)', brand: 'Ferodo', cat: 'brakes', price: 690, mrp: 890,
      partNo: 'FR-B-2211', oem: 'N/A', stock: 110, rating: 4.6, count: 376, seller: 's7', warranty: '6 months',
      tpl: 'pads', tint: '#b8642f', variant: 'bike',
      fits: ['Bajaj|Pulsar NS200|2012-2025|*', 'KTM|Duke 200|2012-2025|*', 'Yamaha|FZ-S|2012-2025|*'],
      specs: [['Material', 'Sintered'], ['Position', 'Front'], ['Pieces', '2 pads'], ['Thickness', '7 mm'], ['Note', 'Bed in over the first 200 km']],
      about: 'Sintered pads with strong initial bite and steady feel in wet and dry conditions.'
    },
    {
      id: 'p26', name: 'CVT Drive Belt (Scooter)', brand: 'Gates', cat: 'transmission', price: 1290, mrp: 1600,
      partNo: 'GT-CVT-2510', oem: 'N/A', stock: 58, rating: 4.5, count: 98, seller: 's8', warranty: '12 months',
      tpl: 'cvtbelt', tint: '#8a9098',
      fits: ['Honda|Activa 6G,Dio|2010-2025|*', 'TVS|Jupiter|2013-2025|*', 'Suzuki|Access 125|2016-2025|*'],
      specs: [['Width', '18.5 mm'], ['Length', '669 mm'], ['Construction', 'Aramid cord, rubber teeth'], ['Use', 'Automatic scooters'], ['Change interval', 'About 20,000 km']],
      about: 'Kevlar-corded variator belt for smooth acceleration and quiet cruising.'
    },
    {
      id: 'p27', name: 'Front Stabiliser Link (Pair)', brand: 'Moog', cat: 'suspension', price: 1380, mrp: 1750,
      partNo: 'MG-SL-5520', oem: '54830-3X000', stock: 52, rating: 4.5, count: 176, seller: 's7', warranty: '12 months',
      tpl: 'tierod', tint: '#73808c', variant: 'link',
      fits: ['Hyundai|Creta,Venue|2015-2025|*', 'Kia|Seltos,Sonet|2019-2025|*', 'Maruti Suzuki|Baleno|2015-2025|*'],
      specs: [['Position', 'Front, left and right'], ['Length', '265 mm'], ['Joints', 'Two greased ball joints'], ['Thread', 'M12 x 1.25'], ['Fixes', 'Knocking over speed breakers']],
      about: 'Ends the rattle over speed breakers. Sealed ball joints keep grease in and grit out.'
    },
    {
      id: 'p28', name: 'Ignition Coil Set (4 pcs)', brand: 'Delphi', cat: 'electrical', price: 3980, mrp: 4900,
      partNo: 'DP-IC-1044', oem: '33400-M68K01', stock: 27, rating: 4.6, count: 119, seller: 's5', warranty: '12 months',
      tpl: 'coil', tint: '#6b7fa0',
      fits: ['Maruti Suzuki|Swift,Baleno,Dzire|2015-2025|petrol', 'Toyota|Glanza|2019-2025|petrol'],
      specs: [['Type', 'Pencil coil-on-plug'], ['Voltage', '12 V'], ['Connector', '3-pin'], ['Pack', '4 coils'], ['Fixes', 'Misfire, rough idle']],
      about: 'Coil-on-plug units that put a full spark on every cylinder. Cures misfires from worn coils.'
    },
    {
      id: 'p29', name: 'Motorcycle Battery 12V 5Ah', brand: 'Amaron', cat: 'battery', price: 1690, mrp: 2050,
      partNo: 'AM-BB-12N5', oem: 'N/A', stock: 66, rating: 4.5, count: 233, seller: 's5', warranty: '24 months',
      tpl: 'battery', tint: '#3fa66a', variant: 'bike',
      fits: ['Hero|Splendor Plus|2011-2025|*', 'Honda|Shine|2010-2025|*', 'Bajaj|Pulsar 150|2010-2025|*'],
      specs: [['Voltage', '12 V'], ['Capacity', '5 Ah'], ['Type', 'Sealed, maintenance free'], ['Terminal', 'Left positive'], ['Size', '120 x 60 x 130 mm']],
      about: 'Sealed lead-calcium battery with strong cranking on cold mornings. No acid topping up.'
    },
    {
      id: 'p30', name: 'Front Wheel Bearing Kit', brand: 'SKF', cat: 'wheels', price: 2290, mrp: 2850,
      partNo: 'SK-WB-7108', oem: '51720-1R000', stock: 38, rating: 4.7, count: 154, seller: 's3', warranty: '12 months',
      tpl: 'bearing', tint: '#8590a0',
      fits: ['Hyundai|i20,Verna|2014-2025|*', 'Kia|Seltos|2019-2025|*', 'Honda|City|2014-2025|*'],
      specs: [['Type', 'Double-row ball bearing'], ['Inner diameter', '35 mm'], ['Outer diameter', '68 mm'], ['Includes', 'Circlip, hub nut'], ['Fixes', 'Humming that rises with speed']],
      about: 'Pre-greased sealed bearing with everything needed for the swap in the box.'
    }
  ],

  sellers: [
    { id: 's1', name: 'Anna Nagar Auto Hub', city: 'Chennai', since: 2012, rating: 4.8, reviews: 1860, reply: '10 min', verified: true, hue: 22, focus: 'Brakes, lubricants and service kits', about: 'Family-run parts counter serving Chennai workshops for over a decade. Ships the same day before 4 pm.' },
    { id: 's2', name: 'Velachery Filter House', city: 'Chennai', since: 2015, rating: 4.7, reviews: 1420, reply: '15 min', verified: true, hue: 200, focus: 'Filters, coolants and AC', about: 'Specialist in filtration for petrol and diesel cars. Every filter is matched to the engine code.' },
    { id: 's3', name: 'Coimbatore Autoparts Co.', city: 'Coimbatore', since: 2009, rating: 4.6, reviews: 980, reply: '30 min', verified: true, hue: 140, focus: 'Discs, radiators and bearings', about: 'Authorised stockist for cooling and brake systems across Tamil Nadu and Kerala.' },
    { id: 's4', name: 'Bengaluru Torque Mart', city: 'Bengaluru', since: 2016, rating: 4.9, reviews: 1120, reply: '8 min', verified: true, hue: 262, focus: 'Ignition, wipers and lighting', about: 'Enthusiast-run store known for careful packing and quick answers on fitment.' },
    { id: 's5', name: 'Hyderabad Voltline Traders', city: 'Hyderabad', since: 2011, rating: 4.6, reviews: 860, reply: '20 min', verified: true, hue: 48, focus: 'Batteries and electricals', about: 'Battery and electrical specialists. Old battery pickup available in Hyderabad.' },
    { id: 's6', name: 'Pune Lumen Auto', city: 'Pune', since: 2018, rating: 4.4, reviews: 410, reply: '45 min', verified: false, hue: 320, focus: 'Headlamps and body parts', about: 'Lighting and body-panel specialists with a large stock of headlamp assemblies.' },
    { id: 's7', name: 'Kashmere Gate Spares', city: 'New Delhi', since: 2005, rating: 4.5, reviews: 2210, reply: '25 min', verified: true, hue: 8, focus: 'Suspension, steering and two-wheeler brakes', about: 'From the heart of Delhi\'s parts market. Deep stock of steering and suspension parts.' },
    { id: 's8', name: 'Mumbai Wheelhouse', city: 'Mumbai', since: 2013, rating: 4.7, reviews: 1340, reply: '12 min', verified: true, hue: 180, focus: 'Tyres, mats and scooter parts', about: 'Tyre and accessories dealer with fitting partners across Mumbai and Thane.' },
    { id: 's9', name: 'Chowringhee Motors', city: 'Kolkata', since: 2008, rating: 4.5, reviews: 720, reply: '35 min', verified: true, hue: 30, focus: 'Clutches and air conditioning', about: 'Clutch and AC repair parts, sold with fitting advice for local workshops.' },
    { id: 's10', name: 'Ahmedabad Gearline', city: 'Ahmedabad', since: 2014, rating: 4.6, reviews: 640, reply: '18 min', verified: true, hue: 96, focus: 'Belts, chains and drivetrain', about: 'Drivetrain specialists supplying belts, chains and sprockets to dealers across Gujarat.' }
  ],

  reviews: [
    { name: 'Karthik Raman', city: 'Chennai', vehicle: 'Hyundai Creta 2019', rating: 5, product: 'p02', text: 'Chose my Creta, got a green tick on the discs, and they fit without any filing. Brakes feel new and the vibration at 100 km/h is gone.' },
    { name: 'Priya Nair', city: 'Kochi', vehicle: 'Maruti Swift 2018', rating: 5, product: 'p01', text: 'The site told me plainly which pad set matched my Swift. Delivered in two days with clips included. My mechanic was impressed.' },
    { name: 'Aditya Sharma', city: 'New Delhi', vehicle: 'Honda City 2016', rating: 4, product: 'p06', text: 'Idle is smoother and mileage is up by a bit. Delivery was a day late but the seller messaged me the moment it slipped.' },
    { name: 'Meera Iyer', city: 'Bengaluru', vehicle: 'Kia Seltos 2021', rating: 5, product: 'p22', text: 'Mats fit the Seltos perfectly, edges hold the mud from monsoon commutes. Worth it over the generic ones.' },
    { name: 'Faisal Khan', city: 'Hyderabad', vehicle: 'Toyota Innova Crysta 2018', rating: 5, product: 'p14', text: 'Alternator was flagged as compatible for my diesel. Fitted by my workshop in an hour. Battery light gone.' },
    { name: 'Lakshmi Venkat', city: 'Coimbatore', vehicle: 'Tata Nexon 2020', rating: 4, product: 'p21', text: 'Cabin filter change made the AC smell fresh again. Simple ordering and honest fit info for the Nexon.' },
    { name: 'Rohan Deshmukh', city: 'Pune', vehicle: 'Bajaj Pulsar NS200', rating: 5, product: 'p25', text: 'Pads have strong bite from day one. Cheaper than the local shop and the part number matched exactly.' },
    { name: 'Sunita Patel', city: 'Ahmedabad', vehicle: 'Volkswagen Polo 2015', rating: 5, product: 'p16', text: 'Timing belt kit came as a full set with the tensioner. Workshop appreciated not having to hunt for extra parts.' },
    { name: 'Arjun Menon', city: 'Chennai', vehicle: 'Maruti Baleno 2019', rating: 4, product: 'p05', text: 'Battery arrived charged and the old one was picked up on delivery. Cranks instantly now, even on cold mornings.' },
    { name: 'Neha Kulkarni', city: 'Mumbai', vehicle: 'Honda Activa 6G', rating: 5, product: 'p26', text: 'Belt replaced, the scooter no longer judders off the line. The fitment badge saved me a wrong purchase.' },
    { name: 'Vikram Singh', city: 'Jaipur', vehicle: 'Mahindra Scorpio-N 2023', rating: 4, product: 'p14', text: 'Good packaging and a proper invoice with GST for my workshop. Support answered my fitment question within minutes.' },
    { name: 'Deepa Krishnan', city: 'Chennai', vehicle: 'Hyundai i20 2017', rating: 5, product: 'p17', text: 'Steering felt loose after potholes. New tie rod ends and an alignment fixed it. Straightforward, honest listing.' }
  ],

  workshops: [
    { id: 'w1', name: 'TorqueLab Garage', city: 'Chennai', area: 'Guindy', rating: 4.8, reviews: 612, from: 1499, brands: 'All makes', services: ['General service', 'Brake service', 'AC service', 'Wheel alignment', 'Battery replacement'], hours: 'Mon to Sat, 9 am to 7 pm', pickup: true },
    { id: 'w2', name: 'PitStop Motors', city: 'Bengaluru', area: 'Indiranagar', rating: 4.7, reviews: 438, from: 1799, brands: 'Hatchbacks, sedans, SUVs', services: ['General service', 'Brake service', 'Clutch repair', 'Suspension check', 'Wheel alignment'], hours: 'Mon to Sun, 8 am to 8 pm', pickup: true },
    { id: 'w3', name: 'Gearhead Auto Clinic', city: 'Hyderabad', area: 'Banjara Hills', rating: 4.6, reviews: 297, from: 1299, brands: 'All makes', services: ['General service', 'AC service', 'Battery replacement', 'Electrical diagnosis'], hours: 'Mon to Sat, 9 am to 6 pm', pickup: false },
    { id: 'w4', name: 'Apex Motor Works', city: 'Mumbai', area: 'Andheri East', rating: 4.7, reviews: 521, from: 1999, brands: 'Premium and luxury', services: ['General service', 'Brake service', 'Suspension check', 'Clutch repair', 'Electrical diagnosis'], hours: 'Mon to Sat, 9 am to 7 pm', pickup: true },
    { id: 'w5', name: 'Ring Road Car Care', city: 'New Delhi', area: 'Sarita Vihar', rating: 4.5, reviews: 356, from: 1399, brands: 'All makes', services: ['General service', 'AC service', 'Wheel alignment', 'Brake service', 'Battery replacement'], hours: 'Mon to Sun, 9 am to 8 pm', pickup: true }
  ],

  serviceTypes: ['General service', 'Brake service', 'AC service', 'Clutch repair', 'Suspension check', 'Wheel alignment', 'Battery replacement', 'Electrical diagnosis'],

  blog: [
    {
      id: 'b1', title: 'How to find the right spare part for your car', tag: 'Buying guide', read: 6, date: '12 Sep 2026', art: 'b1',
      excerpt: 'Model, year and engine all decide what fits. Here is the four-step check we use before we say a part is compatible.',
      body: ['Start with the exact model and year, then the engine. Two cars with the same badge can use different brake calipers, belts or filters depending on the month they were built.', 'Next, read the part number printed on the old part. Match it with the OEM number in the listing, or with the cross-reference number the seller shows.', 'Third, check the physical specs. Diameter, length and thread size are usually printed in the specification table, and a two-minute check with a tape measure saves a return.', 'Finally, ask the seller. A good seller answers fitment questions quickly and will tell you when a part is not right for your car.']
    },
    {
      id: 'b2', title: 'OEM or aftermarket: what really matters', tag: 'Parts explained', read: 5, date: '05 Sep 2026', art: 'b2',
      excerpt: 'Genuine parts cost more, but not every aftermarket part is a compromise. When to spend and when to save.',
      body: ['OEM parts are made to the carmaker\'s specification and usually carry the carmaker\'s warranty. They are the safest choice for safety and electronic parts.', 'Reputed aftermarket makers often supply the same factory lines under their own brand. Filters, belts, pads and plugs from these makers match OEM performance for less.', 'Avoid unbranded parts for anything that keeps the car on the road: brakes, tyres, steering and suspension. Look for a brand, a part number and a warranty card.', 'When you compare, look at the warranty period and return policy along with the price.']
    },
    {
      id: 'b3', title: 'Brake pads and discs: when to replace which', tag: 'Maintenance', read: 7, date: '28 Aug 2026', art: 'b3',
      excerpt: 'Squeal, judder or a long pedal? Each symptom points to a different part. A simple guide to reading them.',
      body: ['A high squeal at low speed usually means the wear indicator is touching the disc. That is your cue to change the pads soon.', 'A steering-wheel shake under braking points to warped or uneven discs. Pads alone will not cure it.', 'A soft, low pedal can mean air in the brake fluid or a leaking hose. Have the system checked before driving on.', 'Replace pads on both wheels of an axle together, and fit new discs when they are below the minimum thickness stamped on the edge.']
    },
    {
      id: 'b4', title: 'Engine oil grades explained: 5W-30, 0W-20, 10W-40', tag: 'Fluids', read: 5, date: '19 Aug 2026', art: 'b4',
      excerpt: 'The numbers describe how oil flows cold and hot. Choose the grade in your manual, then choose a brand.',
      body: ['The first number with a W is how thick the oil is in the cold. A lower number flows faster at start-up, which is when most engine wear happens.', 'The second number is thickness at operating temperature. Higher numbers give a thicker film in hot Indian summers and heavy traffic.', 'Always start with the grade your owner manual lists. Using a much thinner or thicker oil can reduce mileage or raise wear.', 'Between grades, look at the approval codes: API and ACEA specs tell you the oil passed the tests your engine needs.']
    },
    {
      id: 'b5', title: 'Monsoon car care: a pre-rain checklist', tag: 'Seasonal', read: 4, date: '08 Aug 2026', art: 'b5',
      excerpt: 'Wipers, tyres, brakes and lights matter most when the road is wet. Ten minutes of checks before the first storm.',
      body: ['Check the wipers first. Cracked or streaking rubber should be replaced before the rains, not during them.', 'Look at tyre tread depth. Below 3 mm, grip on wet roads falls sharply and stopping distances grow.', 'Test the headlamps, fog lamps and brake lights, and clean the lenses. Good visibility is the cheapest safety upgrade.', 'Finally, check the battery terminals for corrosion and keep the AC drain clear so water does not collect in the cabin.']
    }
  ],

  coupons: { FIXIT10: { pct: 10, label: '10% off parts' }, WELCOME5: { pct: 5, label: '5% off your first order' } },

  demoAccounts: {
    customer: { name: 'Demo Customer', email: 'customer@demo.in', role: 'customer', city: 'Chennai' },
    seller: { name: 'Anna Nagar Auto Hub', email: 'seller@demo.in', role: 'seller', city: 'Chennai', sellerId: 's1' },
    admin: { name: 'SpareFixer Admin', email: 'admin@demo.in', role: 'admin', city: 'Chennai' }
  }
};

if (typeof module !== 'undefined' && module.exports) module.exports = DATA;
