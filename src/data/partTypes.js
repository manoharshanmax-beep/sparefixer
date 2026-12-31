// One line per type of part:
// name | picture | vehicle types | fuel | what it does | signs it needs replacing | what to match when buying
// Vehicle types: C car, S SUV, P van or pickup, B motorcycle, O scooter, A auto rickshaw, T truck, U bus, R tractor, X construction, * all.
// Fuel: i engine only (not electric), p petrol or gas, d diesel, e electric, empty for any.
import { slug } from './types.js';

const TEXT = `
#brakes
Brake pads|brake-pads|CSPBOATU||Press against the disc to slow the wheel.|Squealing or grinding when braking; friction material thinner than about 3 mm; longer stopping distance|Axle (front or rear), pad shape, thickness and any wear-sensor wire
Brake shoes|brake-shoes|CSPBOATU||Push outward against the inside of the brake drum.|Low or soft brake pedal; scraping noise from a drum; weak handbrake|Drum diameter, shoe width and axle
Brake discs|brake-disc|CSPBOTUR||The steel disc the pads grip.|Vibration through the pedal; deep grooves; thickness below the minimum stamped on the disc|Diameter, thickness, number of bolt holes, and vented or solid
Brake drums|brake-drum|CSPBOATU||The rotating drum the shoes press against.|Pulsing pedal; a lip or grooves inside the drum; squeal after new shoes|Inside diameter, depth and bolt pattern
Brake calipers|brake-caliper|CSPBO||Holds the pads and squeezes them with a piston.|Vehicle pulls to one side; one pad wears faster; brake fluid leak at the wheel|Left or right side, front or rear, and piston diameter
Master cylinders|master-cylinder|CSPBOAX||Turns pedal or lever force into hydraulic pressure.|Pedal sinks slowly; fluid level drops; brakes feel spongy after bleeding|Bore size, number of ports, and with or without ABS
Wheel cylinders|wheel-cylinder|CSPA||Pushes the brake shoes apart inside the drum.|Wet patch inside the wheel; low brake fluid; uneven rear braking|Bore size and left or right side
Brake boosters|brake-booster|CSP||Uses engine vacuum to make the pedal lighter.|Very hard brake pedal; hissing when you press it; engine note changes while braking|Mounting stud pattern, pushrod length and ABS type
Brake hoses|brake-hose|CSPBOATUX||Carries brake fluid to a moving wheel.|Cracks or swelling in the rubber; damp fittings; brakes that drag|Length, end fittings and wheel position
ABS sensors|abs-sensor|CSPBOTU||Reads wheel speed for the anti-lock system.|ABS warning lamp stays on; ABS cuts in at low speed|Wheel position, plug shape and cable length
ABS modules|abs-module|CSPTUB||Controls the brake pressure so the wheels do not lock.|ABS lamp stays on; no pressure at one wheel|The number on the module and its plug shape
Brake fluid|brake-fluid|CSPBOAX||Carries pedal pressure to the brakes.|Dark or cloudy fluid; spongy pedal; more than two years since it was changed|The DOT grade printed on the reservoir cap
Parking brake|parking-brake|CSPATURX||Holds the vehicle still when parked.|Lever travels too far; vehicle rolls on a slope; cable feels stiff|Lever or cable, cable length and left or right side
#filters
Air filters|air-filter|*|i|Keeps dust out of the engine.|Grey or clogged paper; weaker pull; higher fuel use|Length, width and height, or the number on the old filter
Oil filters|oil-filter|*|i|Traps metal and carbon from the engine oil.|Due at every oil change; oil leak around the filter; oil light at idle|Thread size, gasket diameter, and spin-on or element type
Fuel filters|fuel-filter|*|i|Stops dirt and water reaching the injectors or carburettor.|Hard starting; jerking under load; water-in-fuel lamp on diesels|Petrol or diesel, pipe diameter and number of outlets
Cabin filters|cabin-filter|CSPTUX||Cleans the air blown into the cabin.|Weak AC airflow; dusty or musty smell; fogged glass|Length, width and thickness, plain or carbon type
#engine
Pistons|piston|*|i|Turns burning fuel into movement.|Blue smoke; knocking when cold; low compression|Bore size, standard or oversize, and engine code
Piston rings|piston-rings|*|i|Seal the piston against the cylinder wall.|High oil use; blue smoke on acceleration; low compression|Bore size, standard or oversize, and ring thickness
Connecting rods|connecting-rod|*|i|Links the piston to the crankshaft.|Deep knock that rises with engine speed; damage after low oil|Engine code, length and big-end diameter
Crankshafts|crankshaft|*|i|Turns piston movement into rotation.|Low oil pressure; rumbling from the bottom of the engine; scored journals|Engine code, journal size and undersize if ground
Camshafts|camshaft|*|i|Opens and closes the valves.|Ticking from the top of the engine; loss of power; worn lobes|Engine code, and intake or exhaust side
Cylinder heads|cylinder-head|*|i|Closes the top of the engine and holds the valves.|Coolant loss with no leak; white smoke; repeated head gasket failure|Engine code, bare or with valves
Cylinder blocks|cylinder-block|*|i|The main body of the engine.|Cracks; cylinders worn past the oversize limit|Engine code and bore size
Engine assemblies|engine-assembly|*|i|A complete engine, without the parts bolted to it.|Damage inside the block; a repair costs more than a replacement|Engine code, emission stage, and papers for the engine number
Engine valves|engine-valves|*|i|Let air in and exhaust gas out.|Low compression; popping from the exhaust; ticking noise|Intake or exhaust, head and stem diameter, length
Rocker arms|rocker-arm|*|i|Pass the camshaft’s movement on to the valves.|Ticking from the top of the engine; loss of power; worn pad|Engine code, and intake or exhaust side
Valve guides|valve-guides|*|i|Hold each valve straight in the cylinder head.|Blue smoke after idling; high oil use; ticking noise|Engine code, stem diameter and outside diameter
Timing belts and chains|timing-kit|*|i|Keeps the valves in step with the pistons.|Rattle at cold start; past the maker’s change interval; engine will not start|Belt or chain, tooth or link count, and engine code
Drive belts|drive-belt|CSPATURX|i|Drives the alternator, water pump and AC.|Squeal at start-up; cracks across the ribs; battery lamp on|Number of ribs and length, printed on the back of the belt
Tensioners|tensioner|*|i|Keeps a belt or chain tight.|Chirping or rattling; belt wandering off its pulley|Belt or chain type and engine code
Engine mounts|engine-mount|*||Rubber blocks that hold the engine and absorb vibration.|Thump when changing gear; strong vibration at idle; cracked rubber|Position (left, right, front or rear) and gearbox type
Gaskets|gasket|*|i|Seal the joints between engine parts.|Oil or coolant seeping from a joint; milky oil; overheating|Engine code and which joint it seals
Oil seals|oil-seal|*||Keep oil in where a shaft passes through.|Oil drip near a pulley, gearbox or wheel; dust stuck to an oily patch|Inside diameter, outside diameter and width, printed on the seal
Oil pumps|oil-pump|*|i|Pushes oil through the engine.|Oil pressure lamp on with correct oil level; noisy valve gear|Engine code and rotor type
Water pumps|water-pump|*|i|Moves coolant round the engine. Only on liquid-cooled engines.|Coolant drip near the belt; whining bearing; overheating|Engine code, pulley type and number of bolts
Engine bearings|engine-bearing|*|i|Thin shells the crankshaft runs in.|Low oil pressure when hot; dull knocking|Engine code, and standard or undersize
Spark plugs|spark-plug|CSPBOA|p|Lights the petrol and air in the cylinder.|Hard starting; misfiring; worn or black electrode|The full plug number, including heat range and thread length
Glow plugs|glow-plug|CSPRX|d|Warms a diesel cylinder for cold starts.|Slow cold start; white smoke for the first minute; glow lamp blinking|Thread, length and voltage
Fuel injectors|fuel-injector|*|i|Sprays a measured amount of fuel into the engine.|Rough idle; black smoke; diesel knock; fuel smell|The number on the injector body, and petrol or diesel
Fuel pumps|fuel-pump|*|i|Moves fuel from the tank to the engine.|Engine cuts out; long cranking; whining from the tank|Pressure rating, in-tank or in-line, and plug shape
Fuel rails|fuel-rail|CSPTUBX|i|Carries fuel under pressure to every injector.|Fuel smell; seepage at an injector; hard starting|Engine code, number of injectors, and the number on the rail
Fuel pressure regulators|fuel-regulator|CSPTUBRX|i|Keeps the fuel pressure steady.|Black smoke; fuel in the vacuum hose; uneven idle|The number on the part, pressure, and engine code
Turbochargers|turbocharger|CSPTURX|i|Uses exhaust gas to push more air into the engine.|Loss of power; blue smoke; siren-like whistle|The number on the turbo’s plate and the engine code
Manifolds|manifold|CSPATURX|i|Pipes that feed air in or lead exhaust out.|Hissing near the engine; ticking when cold; high idle|Intake or exhaust, and engine code
Throttle bodies|throttle-body|CSPBOA|p|Lets a measured amount of air into the engine.|Uneven idle; jerky pull; engine lamp on|Bore size, plug shape, and cable or electronic type
Silencers|exhaust|CSPTURX|i|Quietens the exhaust and carries gas to the back.|Loud exhaust; rust holes; exhaust smell in the cabin|Section (front, middle or rear), pipe diameter and hanger positions
Catalytic converters|catalytic-converter|CSPTUBOA|i|Cleans harmful gases out of the exhaust.|Rattle under the vehicle; weak pull; fails the pollution test|Emission stage (BS4 or BS6), pipe diameter and sensor holes
Diesel particulate filters|dpf|CSPTUX|d|Catches the soot of a diesel engine.|Filter lamp on; weak pull; engine speed is limited|Emission stage, the number on the case, and sensor positions
Oxygen sensors|oxygen-sensor|CSPTUBOA|i|Measures the oxygen in the exhaust, so the engine mixes fuel correctly.|Engine lamp on; high fuel use; uneven idle|Number of wires, cable length, plug shape, and before or after the converter
Exhaust pipes|exhaust-pipe|CSPTURXBA|i|Carry the gas from the engine to the silencer.|Loud exhaust; rust holes; smell under the bonnet|Section, pipe diameter and flange holes
#suspension
Shock absorbers|shock-absorber|CSPBOATU||Stops the vehicle bouncing after a bump.|Oil on the shock body; bouncing more than twice when pushed; uneven tyre wear|Front or rear, mounting eye or stud, and open length
Struts|strut|CSP||A shock absorber that also carries the spring and wheel.|Knocking over bumps; oil leak; nose dips when braking|Left or right side, and gas or oil type
Coil springs|coil-spring|CSPBOA||Carries the vehicle’s weight.|One corner sits lower; broken coil; metal clunk|Wire thickness, free height and number of coils
Leaf springs|leaf-spring|SPTU||Stacked steel strips that carry heavy loads.|Cracked leaf; vehicle leans; axle sits out of line|Number of leaves, width, length and eye diameter
Control arms|control-arm|CSP||Links the wheel hub to the body.|Clunk when braking; steering wander; torn bush|Left or right, upper or lower, with or without ball joint
Ball joints|ball-joint|CSPTURX||A pivot that lets the wheel steer and move up and down.|Clicking while turning; play when you rock the wheel; split boot|Taper size, stud length and bolt-on or press-in type
Bushes|bush|*||Rubber sleeves that let joints move quietly.|Squeaks; clunks over bumps; perished rubber|Inside and outside diameter, length and position
Stabiliser links|stabiliser-link|CSPTU||Connects the anti-roll bar to the suspension.|Rattle on small bumps; more lean in corners|Length, thread size and left or right side
Stabiliser bars|stabiliser-bar|CSPTU||Keeps the body level in a bend.|Leans more in bends; knock from one side; cracked end|Bar diameter, front or rear, and mounting points
Suspension mounts|suspension-mount|CSPBOTU||The rubber and bearing at the top of the strut or shock.|Creak while turning the wheel; knock from the top of the suspension|Stud pattern, and with or without bearing
#steering
Steering racks|steering-rack|CSP||Turns the steering wheel’s rotation into side movement.|Play in the wheel; knocking on rough roads; fluid leak or steering lamp|Manual, hydraulic or electric, and right-hand drive
Rack ends|rack-end|CSP||The inner joint between the rack and the tie rod.|Vague steering; clunk when the wheel is rocked side to side|Thread at both ends and total length
Steering columns|steering-column|CSPTURX||Connects the steering wheel to the rack or gearbox.|Clunk or stiffness when turning; play in the wheel|Tilt or fixed, and spline count
Tie rods|tie-rod|CSPTURX||The outer joint that turns the wheel.|Uneven tyre wear; steering shake; split rubber boot|Left or right thread, taper size and length
Steering pumps|steering-pump|CSPTURX|i|Supplies oil pressure for power steering.|Heavy steering; whine at full lock; oil leak|Pulley type, pressure line and engine code
Steering bearings|steering-bearing|BOACSP||The bearing set the front fork or steering turns on.|Handlebar catches in the centre; clunk when braking|Inside and outside diameter, ball or taper roller type
Steering sensors|steering-sensor|CSP||Tells the electric steering how far and how hard you turn.|Steering warning lamp; assistance cuts in and out|Plug shape and the number on the sensor
Steering assemblies|steering-wheel|CSPATURX||The steering wheel or steering box as a unit.|Cracked rim; loose fit on the shaft; worn grip|Spline count, diameter and airbag type
#clutch
Clutch plates|clutch-plate|CSPBATURX|i|Grips the flywheel to pass engine power to the gearbox.|Engine revs rise but speed does not; burning smell; judder when starting off|Diameter, spline count and, on bikes, number of plates
Pressure plates|pressure-plate|CSPBATURX|i|Clamps the clutch plate to the flywheel.|Hard pedal; clutch slips under load; chatter|Diameter, bolt pattern and diaphragm or finger type
Clutch cables|clutch-cable|CSPBAR|i|Pulls the clutch release arm.|Stiff pedal or lever; hard gear changes; frayed strands|Outer length, inner length and end fittings
Clutch bearings|clutch-bearing|CSPATURX|i|Presses the clutch open while it spins.|Noise that appears or stops when you press the pedal|Inside diameter, height and fork type
Clutch kits|clutch-kit|CSPBATUR|i|Plate, cover and release bearing sold together.|Slipping; high biting point; more than one worn clutch part|Diameter, spline count, engine code and gearbox
#transmission
Gearboxes|gearbox|CSPBATURX|i|Changes the engine’s speed and pull to suit the road.|Jumps out of gear; grinding; howling in one gear|Gearbox code, number of gears and final drive ratio
Transmission mounts|transmission-mount|CSPTURX||Rubber blocks that hold the gearbox.|Clunk when moving off; gear lever shakes|Position and gearbox type
Gear assemblies|gears|*||The gears, shafts and hubs inside the gearbox.|Whining in one gear; hard shifting; metal in the oil|Tooth count, gearbox code and which gear
Synchroniser rings|synchro-ring|CSPTURX||Bring two gears to the same speed before they lock.|Crunch when changing gear; gear jumps out|Gearbox code and which gear
Drive shafts|drive-shaft|CSPA||Takes power from the gearbox to the wheels.|Clicking on full turns; grease on the inside of the wheel; vibration|Left or right side, length and spline count
CV joints|cv-joint|CSPA||A joint that drives the wheel while it steers.|Clicking when turning; split boot; grease thrown around|Inner or outer joint, spline count and ABS ring
Differential parts|differential|CSPATURX||Lets the driven wheels turn at different speeds.|Whine that changes with speed; clunk on taking up drive|Ratio, tooth count and axle type
Transmission filters|transmission-filter|CSPTURX||Cleans the oil in an automatic gearbox.|Slow or harsh shifts; due with a gearbox oil change|Gearbox code, and with or without pan gasket
CVT belts|cvt-belt|CS|i|The steel belt inside a CVT automatic.|Slipping feel; judder at low speed; gearbox lamp|Gearbox code. Fit only at a gearbox specialist
Bearing kits|bearing-kit|*||The bearings that gearbox and wheel shafts run in.|Rumble that rises with speed; play in a shaft|Bearing number stamped on the ring
#electrical
Alternators|alternator|CSPATURX|i|Charges the battery while the engine runs.|Battery lamp on; dim lights at idle; battery goes flat|Amp rating, plug shape and pulley type
Regulators and rectifiers|regulator-rectifier|BOAR|i|Turns the alternator’s current into a steady charge for the battery.|Battery keeps going flat; bulbs blow; battery boils|Number of wires, plug shape, and single or three phase
Starter motors|starter-motor|*|i|Cranks the engine.|Single click and no crank; slow cranking with a good battery|Tooth count, voltage and mounting holes
Wiring harnesses|wiring-harness|*||The bundled wires that feed every circuit.|Faults that come and go; melted insulation; rat damage|Variant, year and which section of the vehicle
Relays|relay|*||A switch that lets a small current control a big one.|Horn, fan or pump works on and off; no click when switched|Voltage, amp rating and pin layout
Fuses|fuses|*||Breaks the circuit before a wire burns.|One circuit stops working; broken strip inside|Amp rating and blade size. Never fit a higher rating
Ignition coils|ignition-coil|CSPBOA|p|Raises battery voltage to fire the spark plug.|Misfire; check-engine lamp; loss of power in the wet|Plug shape, number of pins and engine code
Sensors|sensors|*||Tell the engine computer about air, exhaust, heat and speed.|Check-engine lamp; high fuel use; unsteady idle|Sensor type, plug shape and the number on the body
Switches|switches|*||Controls for lights, windows and starting.|Has to be pressed hard; works only sometimes|Side, plug pins and variant
Horns|horn|*||Warns other road users.|Weak or no sound; works only when tapped|Voltage, high or low tone, and bracket type
ECUs|ecu|*||The computer that runs the engine or motor.|Several warning lamps together; no start with good fuel and battery|The full number on the label. It may need coding
Instrument clusters|instrument-cluster|*||Shows speed, fuel and warnings.|Dead needles or display; wrong fuel reading|Variant, plug type and unit number
Infotainment systems|infotainment|CSPTU||The screen for music, maps and calls.|Screen stays black; no sound; touch does not react|Screen size, frame for your model, and plug type
Speakers|speaker|CSPTU||Turn the signal of the music system into sound.|Crackling; one side is silent; torn cone|Diameter, depth and position (front, rear or shelf)
#battery
Car batteries|car-battery|CSP||Starts the engine and runs the electrics.|Slow cranking; swollen case; more than four years old|Ah rating, terminal side, and length, width and height
Two-wheeler batteries|bike-battery|BO||Runs the starter, horn and lights on two-wheelers.|Self-start fails; dim indicators; horn sounds weak|Ah rating, terminal side and size of the tray
Commercial batteries|truck-battery|ATUPRX||Large batteries for heavy starting loads.|Slow cranking; needs frequent topping up|Ah rating, 12 V or 24 V system, and tray size
Chargers|battery-charger|*||Refills a flat battery from the mains.|Useful when the vehicle stands for weeks|Battery voltage, amp rating and battery type
#cooling
Radiators|radiator|*|i|Cools the engine’s coolant. Only on liquid-cooled engines.|Overheating; coolant stains on the fins; low coolant|Core size, manual or automatic, and hose positions
Radiator caps|radiator-cap|*|i|Closes the cooling system and holds its pressure.|Coolant boils over; dried coolant round the cap; collapsed hose|Pressure printed on the cap, and diameter
Cooling fans|cooling-fan|*|i|Pulls air through the radiator in slow traffic.|Overheats only in traffic; fan never starts; loud whirring|Fan diameter, plug pins and shroud shape
Thermostats|thermostat|*|i|Holds coolant back until the engine is warm.|Slow warm-up; sudden overheating; heater blows cold|Opening temperature and housing type
Coolant reservoirs|coolant-reservoir|*||Holds spare coolant as it expands.|Cracks; coolant below MIN soon after filling|Hose positions and cap type
Radiator hoses|radiator-hose|*|i|Carries hot coolant to and from the engine.|Soft, swollen or cracked rubber; leak at a clamp|Upper or lower hose, inside diameter and shape
Coolant|coolant|*||Carries heat away and prevents rust and freezing.|Rusty colour; low level; past the change date|The type in the owner’s manual. Do not mix colours
#ac
AC compressors|ac-compressor|CSPTUX||Pumps refrigerant round the AC system.|No cooling; loud clutch; oil stain on the body|Pulley grooves, plug pins and pipe positions
Condensers|condenser|CSPTUX||Sheds the AC system’s heat in front of the radiator.|Weak cooling in traffic; oily patch or bent fins|Core size and pipe fittings
AC pipes|ac-pipes|CSPTURX||Carry the refrigerant between the parts of the AC.|AC loses its cooling; oily stain at a joint|Section, model and year, and refrigerant type
Evaporators|evaporator|CSPTUX||The cold coil that chills cabin air.|Cooling fades; bad smell; gas needs refilling often|Core size, pipe fittings and left or right dashboard
Blower motors|blower-motor|CSPTUX||Pushes air through the vents.|Air only at top speed; squeal behind the dashboard|Fan diameter, rotation direction and plug
Expansion valves|expansion-valve|CSPTUX||Meters refrigerant into the evaporator.|Frost on pipes; cooling that comes and goes|Block or pipe type and tonnage
AC switches|ac-switches|CSPTUX||The controls for temperature, fan and airflow.|Knob turns without effect; lamp does not light|Manual or automatic, and plug type
#body
Wiper blades|wiper-blades|CSPATUX||Clears rain from the glass.|Streaks; juddering; torn rubber|Length for each side, and hook or button arm
Wiper motors|wiper-motor|CSPATURX||Moves the wipers.|Wipers stop halfway; one speed only; humming|Front or rear, plug shape and number of pins
Bumpers|bumper|CSPTU||Absorbs small knocks at the front and rear.|Cracks; broken clips; loose fit|Front or rear, year, and fog lamp or sensor holes
Bonnets|bonnet|CSPR||Covers the engine.|Dent; rust along the edge; does not close level|Model year and hinge type
Radiator supports|radiator-support|CSPTU||The frame that holds the radiator and the front lamps.|Bent after a front hit; lamps out of line|Model, year, and manual or automatic
Doors|car-door|CSPTUX||The door shell, handles and hinges.|Drops when opened; water leaks; rust|Side, front or rear, and variant
Fenders|fender|CSPBOTR||The panel over the wheel.|Dent; rust round the arch|Left or right side and model year
Grilles|grille|CSPTUR||Lets air reach the radiator.|Broken bars or clips; faded chrome|Year, variant and badge size
Mirrors|mirrors|*||Shows what is behind you.|Cracked glass; loose arm; motor does not move|Left or right, manual or electric, and thread on two-wheelers
Lamp bezels|lamp-bezel|CSPBO||The trim ring round a lamp.|Cracked; missing after a bump|Left or right, and with or without lamp hole
Windshields|windshield|CSPATUX||The laminated front glass.|Crack in the driver’s view; chips that spread|Sensor or antenna cut-outs, tint band and year
Window glass|window-glass|CSPTUX||Door and quarter glass.|Scratches; slow or tilted movement|Side, front or rear, and hole positions
Window regulators|window-regulator|CSPTU||Lifts and lowers the door glass.|Glass drops or tilts; grinding noise; works only by hand|Door, left or right, and manual or electric
Mudguards|mudguard|BOATUR||Stops mud and stones thrown by the tyre.|Cracks; rubs on the tyre|Front or rear, tyre size and mounting holes
Door handles|car-door|CSPTUX||Opens a door from outside or inside.|Handle is loose or broken; door opens from one side only; handle does not spring back|Front or rear door, left or right side, inside or outside, and colour
Dashboard parts|ac-vents|CSPATU||The panels, vents and trims in front of the driver.|Cracked or faded panel; broken vent; rattling trim|Which panel or vent, its colour, and with or without an airbag
Door panels|door-panel|CSPT||The inside trim of a door.|Loose or broken clips; torn trim; rattles|Door, left or right, colour, and window switch type
Car seats|seat-covers|CSPTU||Seats with their frames and rails.|Torn cushion; seat does not slide or lock; broken recline lever|Front or rear, left or right side, and fabric or leather
Body panels|body-panel|*||Outer panels such as tailgates, side covers and quarter panels.|Dents; rust; broken lugs|Panel name, side, colour code and year
#lighting
Headlights|headlight|*||Lights the road ahead.|Yellowed lens; water inside; weak beam|Left or right, bulb or LED, and levelling motor
Tail lights|tail-light|*||Shows your position and braking to traffic behind.|Cracked lens; brake lamp out with a good bulb|Left or right, bulb or LED, and year
Fog lamps|fog-lamp|CSPTUB||A low, wide beam for fog and rain.|Broken glass; does not light|Bulb type, bracket and bumper shape
Indicators|indicators|*||Shows which way you will turn.|Blinks fast; dim or cracked lens|Position, bulb type and stalk length on two-wheelers
DRLs|drl|CSBO||Daytime running lamps that make you easier to see.|One strip dead or flickering|Side, voltage and plug
Interior lights|interior-lights|CSPTUX||Lights the cabin and boot.|Does not come on with the door|Size, bulb type and switch style
Number plate lights|plate-light|*||Lights the rear number plate at night.|Plate cannot be read at night|Clip shape and bulb type
Bulbs|bulbs|*||Replaceable bulbs for every lamp.|Lamp out; blackened glass|Bulb type (such as H4, H7 or W5W), wattage and voltage
#wheels
Tyres|tyre|*||The only part that touches the road.|Tread at the 1.6 mm wear bar; cracks; bulge in the side wall|Size, load index and speed rating on the side wall
Tubes|tube|BOATURX||Holds the air in a tube-type tyre.|Slow leak; repeated punctures near the valve|Tyre size and valve type
Alloy wheels|alloy-wheel|CSBO||Light metal wheels.|Bent rim; crack; air loss at the rim|Diameter, width, bolt pattern and offset
Steel wheels|steel-wheel|*||Pressed steel wheels.|Bent edge; rust; vibration|Diameter, width, bolt pattern and offset
Wheel bearings|wheel-bearing|*||Lets the wheel spin freely.|Humming that rises with speed; play when you rock the wheel|Front or rear, bearing number and ABS ring
Wheel hubs|wheel-hub|*||The part the wheel bolts to.|Damaged studs; wobble; worn splines|Number of studs, spline count and ABS type
Nuts and bolts|nuts-bolts|*||Wheel nuts, bolts and studs.|Rounded corners; damaged thread; rust|Thread size and pitch, seat shape and length
Tyre valves|tyre-valve|*||Lets air in and keeps it there.|Slow leak; cracked rubber stem|Rubber or metal, hole size and TPMS type
Tyre pressure sensors|tpms-sensor|CSPBTU||Tell the driver when a tyre loses air.|Tyre lamp stays on; one wheel shows no value|Model and year, frequency, and valve type
#twowheeler
Chain and sprocket kits|chain-sprocket|B||Chain with front and rear sprockets.|Hooked teeth; chain needs tightening often; jerky ride|Chain size, link count and tooth counts
Drive chains|drive-chain|B||Takes power to the rear wheel.|Tight spots; rust; can be pulled off the sprocket|Size (such as 428 or 520) and number of links
Cables|clutch-cable|BOA||Throttle, brake, clutch and speedometer cables.|Stiff control; frayed wire at the lever|Which control, length and end fittings
Carburettors|carburettor|BOA|p|Mixes petrol and air on older engines.|Flooding; uneven idle; black plug|Bore size, slide or CV type, and model
Footrests|footrests|BO||Pegs for the rider and passenger.|Bent bracket; worn rubber|Rider or passenger, side and pin size
Handlebars|handlebar|BOA||The bar you steer with.|Bent after a fall; turns in the clamp|Bar diameter, width and rise
Fork assemblies|fork|BO||The front suspension of a two-wheeler.|Oil on the fork leg; dives hard when braking; bent after a fall|Model, year, and drum or disc brake
Grips and levers|grips-levers|BOA||Where your hands hold the bike.|Slippery grip; bent or loose lever|Bar diameter, side and brake type
Stands|stands|BO||Centre and side stands.|Leans too far; spring hangs loose|Centre or side, and mounting bolt size
Seats|bike-seat|BO||Seat base, foam and cover.|Split cover; flat foam; broken lock|Model, single or split seat
Fuel tanks|fuel-tank|BOA|i|Holds the fuel.|Rust in the filter; seepage; dent|Petrol tap or fuel pump type, colour and year
Fairings|fairings|BO||The body panels that cut the wind.|Cracks; broken lugs; rattles|Panel name, side, colour and year
Exhausts|exhaust|BOA|i|Carries exhaust gas away and quietens it.|Loud note; rust hole; blowing at the joint|Full system or silencer only, and emission stage
Scooter CVT belts|scooter-belt|O|i|The rubber belt that drives a scooter’s rear wheel.|Slow pick-up; squeal; past the maker’s change distance|Length and width printed on the belt
Variators and rollers|variator|O|i|Changes a scooter’s gear ratio as speed rises.|Jerky start; engine revs without speed|Roller diameter, width and weight
Kick-start parts|kick-start|BO|i|Starts the engine by foot.|Slips; does not return|Spline count and lever shape
#ev
Battery packs|battery-pack|*|e|Stores the energy that drives the vehicle.|Range drops sharply; battery warning; swelling|Voltage, capacity and connector. Only a trained technician should fit it
Battery management|bms|*|e|Watches cell voltage and heat.|Sudden cut-off; charge stops early|Cell count, voltage and communication type
Motors|ev-motor|*|e|Drives the wheels.|Grinding; loss of power; overheating message|Power, voltage, and hub or mid mount
Motor controllers|motor-controller|*|e|Meters battery power to the motor.|Jerking; error code; no drive with a charged battery|Voltage, current rating and connector set
Charging ports|charging-port|*|e|Where the charger plugs in.|Loose plug; burn marks; charging stops and starts|Connector standard and number of pins
Charging cables|charging-cable|*|e|Links the vehicle to the socket or charger.|Hot plug; damaged sheath|Connector standard, current rating and length
High-voltage cables|hv-cable|CSPBOATU|e|Carry the battery’s current to the motor and charger.|Damaged orange cover; warning lamp; vehicle does not start|Model, position and plug type. Only a trained workshop may fit it
Onboard chargers|onboard-charger|*|e|Turns mains AC into DC for the battery.|Will not charge at home but does at a fast charger|Power, voltage and connector set
DC-DC converters|dc-converter|*|e|Makes 12 V from the main battery for lights and horn.|12 V battery goes flat; dim lights|Input voltage range and output current
Thermal parts|thermal-parts|CSPTU|e|Keeps the battery and motor at a safe temperature.|Reduced power in heat; coolant leak|Position, pipe size and vehicle version
#commercial
Air brake parts|air-brake|TU||Chambers, valves and hoses that work brakes by air.|Pressure drops when parked; hiss; long pedal travel|Chamber type (such as 24/30), port thread and stroke
Heavy-duty clutches|clutch-kit|TUX|i|Large clutches for heavy loads.|Slips on a slope when loaded; judder|Diameter, spline size and push or pull type
Axles|axle|PTURX||Carries the load and turns the wheels.|Oil leak at the hub; whine; bent housing|Load rating, ratio and track width
Propeller shafts|propeller-shaft|SPTU||Takes drive from the gearbox to the rear axle.|Vibration at speed; clunk when moving off|Length, flange size and joint size
Differentials|differential|PTU||The gear set in the driven axle.|Whine on load; metal in the oil|Ratio and axle model
Heavy-duty filters|heavy-filters|TURX|i|Large oil, fuel and air filters.|Due by engine hours or distance; low power|The number on the old filter, thread and height
Hydraulics|hydraulics|TRX||Cylinders, pumps and hoses that lift and dig.|Arm sinks on its own; slow lift; oil leak|Bore, rod diameter, stroke and hose thread
Cabin parts|cabin-parts|TUX||Mirrors, steps, seats and cabin fittings.|Broken or loose fittings|Cabin type, side and year
Diesel injection|diesel-injection|PTURX|d|The pump and pipes that feed diesel at high pressure.|Hard starting; black smoke; low power|The number on the pump’s plate
Trailer parts|trailer-parts|TR||Couplings, air lines and fittings for trailers.|Air leak at the coupling; loose hitch|Coupling type and line colour
#lubricants
Engine oils|engine-oil|*|i|Lubricates and cools the engine.|Due by distance or time; dark, thin oil; low on the dipstick|The grade and standard in the owner’s manual, such as 5W-30
Gear oils|gear-oil|*||Lubricates the gearbox and axle.|Stiff shifting; whine; due by distance|The grade in the owner’s manual, and how much is needed
Greases|grease|*||Thick lubricant for bearings and joints.|Squeaks; dry joints|Bearing, chassis or silicone type
Lubricants|lubricant|*||Chain lube and sprays that free rusted parts.|Dry chain; stuck bolts|O-ring safe for chains, and plastic safe near trim
#accessories
Floor mats|floor-mats|CSPTU||Protects the cabin floor.|Slides under the pedals; torn|Model, year and driver-side hooks
Seat covers|seat-covers|CSPBOATU||Protects the seats.|Torn or loose cover|Seat layout and side-airbag openings
Mobile holders|mobile-holder|*||Holds your phone in view.|Slips on rough roads|Phone width and mount type
Dashboard accessories|dash-accessories|CSPTU||Dash cameras, chargers and small fittings.|Loose plug; no power|12 V or 24 V supply and mount type
Vehicle covers|vehicle-cover|CSBO||Keeps sun, dust and rain off a parked vehicle.|Torn seams; water soaks through|Vehicle length and mirror pockets
Cleaning products|cleaning-products|*||Shampoo, glass cleaner and cloths.|Dull paint; smeared glass|Safe for paint, glass or leather
Car care|car-care|CSPBO||Polish, wax and scratch care.|Water no longer beads; light scratches|Paint type and hand or machine use
Maintenance kits|maintenance-kit|*|i|Oil, filters and plugs for one service.|A service is due|Engine code and what the kit contains`;

const LETTERS = { car: 'C', suv: 'S', pickup: 'P', bike: 'B', scooter: 'O', auto: 'A', truck: 'T', bus: 'U', tractor: 'R', construction: 'X' };
const SAME = { 'Brake fluids': 'Brake fluid', Coolants: 'Coolant' };
let cat = '';
export const PART_TYPES = TEXT.trim().split('\n').flatMap((line) => {
  if (line[0] === '#') { cat = line.slice(1); return []; }
  const [name, pic, types, fuel, does, signs, match] = line.split('|');
  return [{ id: slug(name), name, cat, pic, types, fuel, does, signs: signs.split('; '), match }];
});
const byName = new Map(PART_TYPES.map((t) => [t.name, t])), byId = new Map(PART_TYPES.map((t) => [t.id, t]));
export const partType = (id) => byId.get(id);
export const partTypeByName = (name) => byName.get(SAME[name] || name);
export const FUEL_NOTE = { d: 'Diesel only', p: 'Petrol only' };

// Could a vehicle with this fuel and gearbox have this kind of part? `ev` is true, false or undefined when not known.
export function suits(t, { ev, fuel, trans } = {}) {
  if (t.fuel === 'e') return !!ev;
  if (t.fuel && ev) return false;
  if (t.cat === 'clutch' && /^\d?(AT|CVT|IVT|DCT|DSG)$/.test(trans)) return false; // no clutch pedal, so no clutch plate to buy
  if (t.name === 'CVT belts' && /^\d?(MT|AMT|AGS|AT|DCT|DSG)$/.test(trans)) return false;
  if (fuel === 'Diesel') return t.fuel !== 'p';
  if (fuel) return t.fuel !== 'd';
  return true;
}
// Is this kind of part used on this kind of vehicle?
export const applies = (t, type, v) => (t.types === '*' || t.types.includes(LETTERS[type])) && suits(t, v);
