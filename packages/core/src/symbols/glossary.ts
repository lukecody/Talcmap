// The hand-written glossary: what the most used symbols actually are and do, in plain English.
// No published table has this, only the standards' terse names. Loaded with the symbol table.
//
// Every entry names its code and a `check` word that must appear in the table's name for that
// code: a test fails if the two drift apart, so a wrong code cannot hide behind good prose.
// `title` is the noun used in titles ("Enemy mortar section"); `does` is one or two sentences in
// the style of the nine original arms; `keywords` are other things people type to find it.

/** Plain-English notes on one entity, or on an entity with particular modifiers (a "recipe"). */
export interface GlossaryEntry {
  /** Symbol set digits. */
  set: string;
  /** Six-digit entity code. */
  entity: string;
  /** First modifier, for a recipe. */
  m1?: string;
  /** Second modifier, for a recipe. */
  m2?: string;
  /** A word or phrase the table's name for the entity must contain. */
  check: string;
  /** Lower-case noun phrase for titles. */
  title: string;
  /** What it is and does. */
  does: string;
  /** Other words people search by. */
  keywords: readonly string[];
  /** What the icon looks like, where that helps. */
  icon?: string;
}

/** Plain-English notes on one modifier. */
export interface ModifierGlossaryEntry {
  /** Symbol set digits. */
  set: string;
  /** 1 or 2. */
  sector: 1 | 2;
  /** Two-digit code. */
  code: string;
  /** A word the table's APP-6 name for the modifier must contain. */
  check: string;
  /** What it adds. */
  does: string;
}

type Row = [
  code: string,
  check: string,
  title: string,
  does: string,
  keywords?: string,
  icon?: string,
];

function rows(set: string, list: Row[]): GlossaryEntry[] {
  return list.map(([code, check, title, does, keywords, icon]) => {
    const [entity, m1, m2] = code.split(':') as [string, string?, string?];
    const entry: GlossaryEntry = {
      set,
      entity,
      check,
      title,
      does,
      keywords: keywords ? keywords.split(',').map((word) => word.trim()) : [],
    };
    if (m1 && m1 !== '00') entry.m1 = m1;
    if (m2 && m2 !== '00') entry.m2 = m2;
    if (icon) entry.icon = icon;
    return entry;
  });
}

const LAND_UNITS = rows('10', [
  // The nine arms of the simple picker keep the prototype's wording exactly.
  ['121100', 'Infantry', 'infantry', 'Soldiers who fight on foot.', 'inf, rifle, rifles, riflemen, foot, soldiers', 'Crossed diagonals'],
  ['121102', 'Mechanized', 'mechanised infantry', 'Infantry carried in armoured vehicles they can fight from.', 'mech, mechanised, mechanized, armoured infantry, armored infantry, ifv, warrior, bmp', 'Crossed diagonals with an oval'],
  ['120500', 'Armour', 'tank', 'Tanks.', 'tank, tanks, armour, armor, armoured, armored, mbt', 'Oval, like a track seen from the side'],
  ['121300', 'Reconnaissance', 'reconnaissance', 'Finds and reports the enemy, usually ahead of the main force.', 'recce, recon, scout, scouts, cavalry, cav, observation', 'Single diagonal'],
  ['130300', 'Field Artillery', 'artillery', 'Indirect fire: guns hitting targets they cannot see.', 'arty, gun, guns, battery, howitzer, fires', 'Solid dot'],
  ['140700', 'Engineer', 'engineer', 'Builds and breaches obstacles, bridges and minefields.', 'engineers, sapper, sappers, eng', 'Bridge-shaped bar'],
  ['120400', 'Antitank', 'anti-tank', 'Weapons made to destroy armoured vehicles.', 'anti tank, antitank, anti-armour, anti armour, atgm, javelin', 'Upturned V'],
  ['161300', 'Medical', 'medical', 'Treats casualties and moves them to care.', 'medic, ambulance, aid, casevac', 'Cross'],
  ['163400', 'Supply', 'logistics', 'Brings food, fuel and ammunition forward.', 'logistic, supply, log, fuel, ammo, ammunition, transport', 'Bar across the bottom'],
  // Command and control.
  ['110200', 'Civil Affairs', 'civil affairs', 'Works with the local population and civil authorities.', 'ca'],
  ['110300', 'Civil-Military', 'civil-military co-operation', 'Links the force with civilian agencies and local people.', 'cimic'],
  ['110400', 'Information Operations', 'information operations', 'Plans how information is used to affect what people know and decide.', 'info ops'],
  ['110500', 'Liaison', 'liaison', 'Passes information between two headquarters so they can work together.', 'lo, liaison officer'],
  ['110600', 'Psychological', 'psychological operations', 'Tries to influence what the other side and the population think.', 'psyops, miso'],
  ['111000', 'Signal', 'signals', 'Provides the radio, data and telephone links a force is commanded over.', 'signal, comms, communications, royal signals', 'Lightning flash'],
  ['110800', 'Radio Relay', 'radio relay', 'Passes radio traffic on, so sets that are out of range of each other can talk.', 'rebro, rebroadcast'],
  // Movement and manoeuvre.
  ['120100', 'Air Assault', 'air assault', 'Infantry who go into action in their own helicopters.', 'air assault infantry, airmobile'],
  ['120300', 'Amphibious', 'amphibious', 'Troops who land from the sea.', 'landing force'],
  ['120401', 'Armoured', 'armoured anti-tank', 'Anti-tank weapons mounted on armoured vehicles.', 'tank destroyer'],
  ['120501', 'Reconnaissance', 'armoured reconnaissance', 'Reconnaissance in armoured vehicles: finds the enemy and can fight for information.', 'armoured recce, armored recce, armd recce, armoured cavalry, armored cavalry, formation recce'],
  ['120600', 'Rotary Wing', 'aviation', 'Army helicopters.', 'army aviation, helicopter unit, helicopter squadron, aac, army air corps'],
  ['120800', 'Fixed Wing', 'fixed-wing aviation', 'Army aeroplanes.', 'fixed wing'],
  ['121000', 'Combined Arms', 'combined arms', 'Infantry and armour grouped to fight together.', 'battlegroup, battle group'],
  ['121101', 'Amphibious', 'amphibious infantry', 'Infantry trained to land from the sea, such as marines.', 'marine, marines, royal marines, naval infantry, commando'],
  ['121104', 'Motorized', 'motorised infantry', 'Infantry carried in wheeled vehicles, who get out to fight.', 'motorised, motorized, mot inf, light mechanised'],
  ['121105', 'Main Gun', 'armoured infantry with cannon', 'Infantry in fighting vehicles that carry a cannon.', 'infantry fighting vehicle unit'],
  ['121200', 'Observer', 'observer', 'Watches an area and reports what it sees.', 'observers'],
  ['121301', 'Surveillance', 'reconnaissance and surveillance', 'Reconnaissance troops who also keep watch over an area for long periods.', 'istar, r&s'],
  ['121303', 'Motorized', 'motorised reconnaissance', 'Reconnaissance in light wheeled vehicles.', 'light cavalry, light cav, wheeled recce, jackal'],
  ['121500', 'Sniper', 'sniper', 'Marksmen who watch and shoot from hidden positions.', 'snipers, sharpshooter'],
  ['121600', 'Surveillance', 'surveillance', 'Watches an area over time with sensors or observers.', 'stap, surveillance and target acquisition'],
  ['121700', 'Special Forces', 'special forces', 'Small, highly trained teams for raids, reconnaissance and work behind enemy lines.', 'sf, sas, sbs, spetsnaz', 'The letters SF'],
  ['121800', 'Special Operations', 'special operations forces', 'Forces organised and trained for special operations.', 'sof'],
  ['121900', 'Unmanned', 'unmanned air system', 'Flies drones to watch and to find targets.', 'uas, uav, drone, drones, rpas, watchkeeper'],
  // Fires.
  ['130100', 'Air Defence', 'air defence', 'Shoots down aircraft, drones and missiles.', 'ad, gbad, anti-aircraft, anti aircraft, aa, air defense, sam', 'Dome across the bottom'],
  ['130102', 'Missile', 'air defence missile', 'Air defence that uses guided missiles.', 'sam battery, surface to air missile'],
  ['130301', 'Self-propelled', 'self-propelled artillery', 'Guns on their own tracked or wheeled chassis, which can fire and move off quickly.', 'sp artillery, sp gun, as90, archer'],
  ['130302', 'Target Acquisition', 'artillery target acquisition', 'Finds targets for the guns with radar and other sensors.', 'weapon locating, counter-battery radar, sta'],
  ['130400', 'Observer', 'artillery observer', 'Directs artillery fire onto targets it can see.', 'fire support team, fst, foo, forward observer, forward observation officer'],
  ['130500', 'Joint Fire Support', 'joint fires', 'Coordinates artillery, air and naval fire onto targets.', 'joint fire support, jtac, fac, tacp'],
  ['130700', 'Missile', 'missile', 'Surface-to-surface missiles.', 'ssm, surface to surface missile, ballistic missile'],
  ['130800', 'Mortar', 'mortar', 'Short-range indirect fire that lobs bombs over cover. Usually part of an infantry battalion.', 'mortars', 'Arrow pointing up from a small circle'],
  // Protection.
  ['140100', 'Chemical Biological', 'CBRN defence', 'Detects chemical, biological, radiological and nuclear hazards and cleans up after them.', 'cbrn, nbc, chemical, decontamination', 'Two crossed retorts'],
  ['140500', 'Dog', 'military working dog', 'Dog teams for search, patrol and protection.', 'dog, dogs, mwd'],
  ['140701', 'Mechanized', 'armoured engineer', 'Engineers in armoured vehicles who breach obstacles under fire.', 'armoured engineers, armored engineer, close support engineer'],
  ['140800', 'Explosive Ordnance', 'explosive ordnance disposal', 'Makes bombs, mines and unexploded shells safe.', 'eod, bomb disposal, ied disposal, ato', 'The letters EOD'],
  ['141100', 'Geospatial', 'geographic support', 'Makes and supplies maps and terrain analysis.', 'geo, geospatial, mapping'],
  ['141200', 'Military Police', 'military police', 'Polices the force, controls routes and handles prisoners.', 'mp, rmp, provost, redcaps', 'The letters MP'],
  ['141700', 'Security', 'security', 'Guards a place, a route or a headquarters.', 'guard, force protection'],
  ['141800', 'Search and Rescue', 'search and rescue', 'Finds and recovers people who are lost, shot down or cut off.', 'sar'],
  // Intelligence.
  ['151000', 'Military Intelligence', 'military intelligence', 'Collects and analyses information about the enemy and the ground.', 'int, intelligence, int corps'],
  ['150200', 'Counterintelligence', 'counter-intelligence', 'Protects the force against spying, sabotage and subversion.', 'ci, counter intelligence'],
  ['150500', 'Electronic Warfare', 'electronic warfare', 'Listens to, locates and jams enemy radios and radars.', 'ew, jamming, sigint', 'The letters EW'],
  ['150700', 'Interrogation', 'interrogation', 'Questions prisoners for information.', 'debriefing'],
  ['151200', 'Sensor', 'sensor', 'Operates ground sensors that detect movement.', 'ugs'],
  // Sustainment.
  ['160100', 'Administrative', 'administration', 'Handles pay, records and paperwork.', 'admin, agc'],
  ['160400', 'Ammunition', 'ammunition supply', 'Stores and issues ammunition.', 'ammunition point, ammo point'],
  ['160600', 'Combat Service Support', 'combat service support', 'Supply, repair and medical support for the fighting units.', 'css, echelon, a1 echelon, a2 echelon'],
  ['161100', 'Maintenance', 'maintenance', 'Repairs and recovers vehicles and equipment.', 'reme, repair, workshop, lad, recovery, fitters', 'Spanner'],
  ['161400', 'Medical Treatment Facility', 'medical treatment facility', 'A place where casualties are treated: an aid post, a dressing station or a field hospital.', 'aid post, rap, regimental aid post, dressing station, mtf'],
  ['161600', 'Mortuary', 'mortuary affairs', 'Recovers, identifies and cares for the dead.', 'graves registration'],
  ['162500', 'Petroleum', 'fuel supply', 'Stores and issues fuel.', 'pol, petrol, bulk fuel'],
  ['162700', 'Postal', 'postal', 'Moves the force’s mail.', 'post, bfpo'],
  ['163100', 'Religious', 'chaplaincy', 'Chaplains: pastoral and religious support.', 'chaplain, padre'],
  ['163600', 'Transportation', 'transport', 'Moves people and stores by road.', 'trucks, lorries, rlc, movement', 'Spoked wheel'],
  ['164700', 'Water', 'water supply', 'Finds, stores and issues drinking water.', 'water point'],
  ['164800', 'Water Purification', 'water purification', 'Makes water safe to drink.', ''],
  ['170100', 'Naval', 'naval unit', 'A naval unit shown on land.', 'navy'],
  ['200700', 'Police', 'police', 'Civilian police.', 'police unit, constabulary'],
  ['200200', 'Border Patrol', 'border guard', 'Guards and patrols a border.', 'border guards, border police'],
  // Recipes: an entity with the modifiers that make a well-known kind of unit.
  ['161400:44', 'Medical Treatment Facility', 'field hospital', 'A deployed hospital with surgery, wards and intensive care (NATO Role 3).', 'field hospital, hospital, role 3'],
  ['161400:42', 'Medical Treatment Facility', 'aid post', 'First medical help close to the fighting: a regimental aid post (NATO Role 1).', 'role 1, regimental aid post'],
  ['161400:43', 'Medical Treatment Facility', 'forward surgical facility', 'Emergency surgery and resuscitation near the front (NATO Role 2).', 'role 2, field ambulance, forward surgical'],
  ['120600:03', 'Rotary Wing', 'attack aviation', 'A unit of armed helicopters that destroy tanks and support troops on the ground.', 'attack helicopter unit, attack helicopter squadron, attack helicopter regiment, apache squadron, attack helicopter'],
  ['130300:41', 'Field Artillery', 'rocket artillery', 'Fires salvos of rockets over long range.', 'mlrs, gmlrs, rocket artillery, rockets, multiple rocket launcher unit'],
  ['140700:06', 'Engineer', 'bridging engineer', 'Engineers who carry, build and launch bridges.', 'bridging, bridging unit'],
  ['121100:00:01', 'Infantry', 'airborne infantry', 'Infantry who can arrive by parachute.', 'para, paras, parachute, airborne, parachute regiment'],
  ['121100:00:27', 'Infantry', 'mountain infantry', 'Infantry trained and equipped to fight in mountains.', 'mountain troops'],
  ['121100:00:19', 'Infantry', 'light infantry', 'Infantry with little transport of their own, who move on foot or in light vehicles.', 'light role infantry'],
  ['161300:75', 'Medical', 'medical evacuation', 'Moves casualties back to treatment.', 'medevac, evacuation, ambulance unit'],
  ['150500:00:84', 'Electronic Warfare', 'electronic warfare (jamming)', 'Blocks enemy radios and radars with its own transmissions.', 'jammer, jamming unit'],
]); // prettier-ignore

const LAND_EQUIPMENT = rows('15', [
  ['110100', 'Rifle', 'rifle', 'A soldier’s personal weapon.', 'rifles'],
  ['110200', 'Machine Gun', 'machine gun', 'An automatic weapon for sustained fire.', 'mg, gpmg, hmg, lmg'],
  ['110300', 'Grenade Launcher', 'grenade launcher', 'Throws small explosive grenades further than a hand can.', 'gmg, ugl'],
  ['110500', 'Air Defence Gun', 'air defence gun', 'A gun for shooting at aircraft and drones.', 'anti-aircraft gun, aaa, flak'],
  ['110600', 'Antitank Gun', 'anti-tank gun', 'A gun made to knock out armoured vehicles.', 'at gun'],
  ['110900', 'Howitzer', 'howitzer', 'An artillery gun that fires shells in a high arc.', 'artillery piece, field gun, light gun'],
  ['111000', 'Missile Launcher', 'missile launcher', 'Launches guided missiles.', 'launcher'],
  ['111100', 'Air Defence Missile', 'air defence missile launcher', 'Launches missiles at aircraft, drones and other missiles.', 'sam launcher, surface to air missile, manpads'],
  ['111200', 'Antitank Missile', 'anti-tank missile launcher', 'Launches guided missiles at armoured vehicles.', 'atgw, anti tank missile, nlaw'],
  ['111300', 'Surface-to-Surface', 'surface-to-surface missile launcher', 'Launches missiles at targets on the ground.', 'ssm launcher, tel'],
  ['111400', 'Mortar', 'mortar (weapon)', 'A tube that lobs bombs in a high arc over cover.', 'mortar tube, 81mm, 60mm, 120mm'],
  ['111600', 'Multiple Rocket', 'multiple rocket launcher', 'Fires a salvo of rockets from one vehicle.', 'mlrs launcher, himars, grad, rocket launcher'],
  ['111700', 'Antitank Rocket', 'anti-tank rocket launcher', 'A shoulder-fired rocket for use against vehicles.', 'rpg, law'],
  ['120100', 'Armoured', 'armoured vehicle', 'Any vehicle with armour.', 'armored vehicle'],
  ['120101', 'Fighting Vehicle', 'armoured fighting vehicle', 'An armoured vehicle that carries troops and fights with its own cannon.', 'afv, infantry fighting vehicle, cv90, ajax, bradley'],
  ['120103', 'Personnel Carrier', 'armoured personnel carrier', 'An armoured vehicle that carries infantry to the fight. Lightly armed.', 'apc, boxer, bulldog, mastiff, btr'],
  ['120104', 'Ambulance', 'armoured ambulance', 'An armoured vehicle fitted out to carry casualties.', 'armored ambulance'],
  ['120105', 'Protected', 'protected vehicle', 'A vehicle built to survive mines and roadside bombs.', 'ppv, mrap, foxhound, protected patrol vehicle'],
  ['120110', 'Light Wheeled', 'light armoured vehicle', 'A light, wheeled armoured vehicle.', 'lav'],
  ['120200', 'Tank', 'tank (vehicle)', 'A main battle tank: heavy armour, a big gun and tracks.', 'main battle tank, challenger, leopard, abrams, t-72, t-80, t-90'],
  ['120300', 'Tank Recovery', 'armoured recovery vehicle', 'An armoured vehicle that tows and repairs broken-down or damaged tanks.', 'arv, crarrv, recovery vehicle'],
  ['130100', 'Bridge', 'bridge layer', 'A vehicle that carries a bridge and lays it across a gap.', 'bridge layer, bridgelayer, avlb, titan, bridging vehicle'],
  ['130400', 'Floating Bridge', 'floating bridge', 'A bridge that floats on pontoons.', 'pontoon bridge, m3 rig'],
  ['130800', 'Earthmover', 'earthmover', 'Plant for digging and moving earth.', 'digger, excavator, plant'],
  ['130900', 'Mine Clearing', 'mine clearing equipment', 'Clears a lane through a minefield.', 'flail, plough, trojan, python'],
  ['131000', 'Mine Laying', 'mine laying equipment', 'Lays mines quickly from a vehicle.', 'minelayer, shielder'],
  ['131100', 'Dozer', 'dozer', 'A bulldozer.', 'bulldozer'],
  ['140100', 'Utility', 'utility vehicle', 'A general-purpose light vehicle.', 'land rover, 4x4, jeep, humvee'],
  ['140300', 'Medical Evacuation', 'ambulance (vehicle)', 'A vehicle that carries casualties.', 'battlefield ambulance'],
  ['140700', 'Limited Cross Country', 'truck', 'A lorry that is best kept to roads and tracks.', 'lorry, cargo truck'],
  ['140800', 'Cross Country Truck', 'cross-country truck', 'A lorry built to leave the road.', 'off-road truck, support vehicle'],
  ['140900', 'Petroleum', 'fuel tanker', 'A vehicle that carries fuel.', 'bowser, tanker, cst'],
  ['141000', 'Water', 'water tanker', 'A vehicle that carries water.', 'water bowser'],
  ['141200', 'Tow Truck', 'recovery truck', 'A wheeled vehicle that tows broken-down vehicles.', 'wrecker, svr'],
  ['160100', 'Automobile', 'civilian car', 'An ordinary car.', 'car, saloon'],
  ['160200', 'Open-Bed', 'pickup truck', 'A civilian truck with an open load bed.', 'pickup, technical'],
  ['200700', 'Generator', 'generator', 'Makes electricity in the field.', 'genset'],
  ['210100', 'Land Mine', 'land mine', 'An explosive buried or laid to go off when something passes.', 'mine, mines'],
  ['210200', 'Antipersonnel', 'anti-personnel mine', 'A mine meant to injure people on foot.', 'ap mine'],
  ['210300', 'Antitank Mine', 'anti-tank mine', 'A mine meant to stop vehicles.', 'at mine'],
  ['210400', 'Improvised Explosive', 'improvised explosive device', 'A home-made bomb.', 'ied, roadside bomb'],
  ['220100', 'Sensor', 'sensor', 'A device that detects movement, sound or heat.', 'ground sensor'],
  ['220300', 'Radar', 'radar', 'Finds things by bouncing radio waves off them.', 'radars'],
]); // prettier-ignore

const INSTALLATIONS = rows('20', [
  ['110300', 'Ammunition Cache', 'ammunition cache', 'A hidden store of ammunition.', 'arms cache, weapons cache'],
  ['111900', 'Tented Camp', 'tented camp', 'A camp of tents.', 'camp, refugee camp'],
  ['112000', 'Warehouse', 'warehouse', 'A building where stores are kept.', 'storage, depot'],
  ['111700', 'Safe House', 'safe house', 'A house used secretly to hide people or kit.', ''],
  ['120500', 'Energy', 'energy facility', 'A place that makes or handles power or fuel.', 'power station, refinery'],
  ['120600', 'Government Site', 'government site', 'A government building.', 'government building'],
  ['120702', 'Hospital', 'hospital', 'A fixed hospital.', 'hospital building, civilian hospital'],
  ['120802', 'Military Base', 'military base', 'A permanent or semi-permanent base.', 'base, barracks, fob, forward operating base'],
  ['121301', 'Airport', 'airfield', 'An airport or air base.', 'airport, air base, airstrip'],
  ['121305', 'Helicopter Landing', 'helicopter landing site', 'A place prepared for helicopters to land.', 'hls, helipad, lz'],
  ['121307', 'Railhead', 'railway station', 'A station or railhead where trains load and unload.', 'railhead, station'],
  ['121309', 'Sea Port', 'sea port', 'A port or naval base.', 'port, harbour, naval base, docks'],
  ['121313', 'Tunnel', 'tunnel', 'A road or rail tunnel.', ''],
  ['121200', 'Telecommunications', 'telecommunications site', 'A site that carries telephone, radio or data traffic.', 'mast, exchange'],
  ['121400', 'Water Supply', 'water supply site', 'A reservoir, pumping station or treatment works.', 'reservoir, waterworks'],
]); // prettier-ignore

const CIVILIANS = rows('11', [
  ['110300', 'Individual', 'civilian', 'One civilian person.', 'person, individual'],
  ['110400', 'Organization or Group', 'civilian group', 'A group or organisation of civilians.', 'ngo, crowd, organisation, aid agency'],
  ['110200', 'Government', 'government organisation', 'A civilian part of government.', 'government, council'],
]); // prettier-ignore

const INDIVIDUALS = rows('27', [
  ['110101', 'Infantry', 'rifleman', 'One infantry soldier on foot.', 'soldier, infantryman'],
  ['110209', 'Sniper', 'sniper (individual)', 'One sniper.', ''],
  ['110212', 'Medic', 'medic', 'One medic.', 'combat medic'],
  ['110220', 'Commander', 'commander', 'The person in command.', 'cdr, oc'],
  ['110305', 'Machine Gun', 'machine gunner', 'One soldier with a machine gun.', 'gunner'],
  ['120101', 'Police', 'police officer', 'One civilian police officer.', 'policeman'],
]); // prettier-ignore

const AIR = rows('01', [
  ['110100', 'Fixed Wing', 'military aeroplane', 'A military aircraft with fixed wings.', 'aircraft, plane, aeroplane, airplane, jet, fixed wing'],
  ['110102', 'Attack', 'attack aircraft', 'An aircraft that strikes targets on the ground.', 'strike aircraft, ground attack, cas'],
  ['110103', 'Bomber', 'bomber', 'An aircraft that carries heavy bomb or missile loads over long range.', 'bombers'],
  ['110104', 'Fighter', 'fighter', 'An aircraft that fights other aircraft.', 'fighters, typhoon, f-35, fast jet'],
  ['110107', 'Cargo', 'transport aircraft', 'An aircraft that carries troops and stores.', 'cargo aircraft, airlift, a400m, c-130, c-17'],
  ['110109', 'Tanker', 'tanker aircraft', 'An aircraft that refuels others in the air.', 'air refuelling, voyager'],
  ['110111', 'Reconnaissance', 'reconnaissance aircraft', 'An aircraft that looks and listens.', 'recce aircraft, isr aircraft'],
  ['110116', 'Early Warning', 'airborne early warning aircraft', 'A flying radar station that watches the air picture.', 'aew, awacs'],
  ['110200', 'Rotary Wing', 'helicopter', 'A military helicopter.', 'helicopter, helo, heli, chopper, rotary wing'],
  ['110300', 'Unmanned', 'drone', 'An aircraft with no pilot on board.', 'uav, uas, rpas, unmanned aircraft, drone'],
  ['120100', 'Fixed Wing', 'civilian aeroplane', 'A civilian aircraft with fixed wings.', 'airliner, civil aircraft'],
  ['120200', 'Rotary Wing', 'civilian helicopter', 'A civilian helicopter.', 'air ambulance'],
  ['110200:01', 'Rotary Wing', 'attack helicopter', 'A helicopter armed to destroy tanks and support troops on the ground.', 'attack helicopter, apache, gunship, ah'],
  ['110200:03', 'Rotary Wing', 'transport helicopter', 'A helicopter that lifts troops and stores.', 'support helicopter, chinook, cargo helicopter, lift helicopter'],
  ['110200:07', 'Rotary Wing', 'utility helicopter', 'A general-purpose helicopter.', 'wildcat, utility helo'],
  ['110200:14', 'Rotary Wing', 'medical evacuation helicopter', 'A helicopter that carries casualties to hospital.', 'medevac helicopter, mert, air ambulance helicopter'],
  ['110300:18', 'Unmanned', 'reconnaissance drone', 'A drone that watches from above.', 'surveillance drone, recce drone, isr drone'],
  ['110300:01', 'Unmanned', 'attack drone', 'A drone armed to strike targets.', 'armed drone, strike drone, ucav'],
]); // prettier-ignore

const SEA = rows('30', [
  ['120000', 'Combatant', 'warship', 'A fighting ship.', 'warships, combatant'],
  ['120100', 'Carrier', 'aircraft carrier', 'A ship that aircraft fly from.', 'carrier'],
  ['120202', 'Cruiser', 'cruiser', 'A large surface warship.', ''],
  ['120203', 'Destroyer', 'destroyer', 'A fast warship that defends a fleet, mainly against aircraft and missiles.', 'type 45'],
  ['120204', 'Frigate', 'frigate', 'A general-purpose escort, often hunting submarines.', 'type 23, type 26'],
  ['120205', 'Corvette', 'corvette', 'A small, lightly armed warship.', ''],
  ['120300', 'Amphibious Warfare', 'amphibious ship', 'A ship that carries a landing force and puts it ashore.', 'assault ship, lpd'],
  ['120308', 'Landing Craft', 'landing craft', 'A boat that carries troops and vehicles from ship to shore.', 'lcu, lcvp'],
  ['120402', 'Mine Sweeper', 'minesweeper', 'A ship that clears sea mines.', 'mine sweeper'],
  ['120404', 'Mine Hunter', 'minehunter', 'A ship that finds sea mines and destroys them one by one.', 'mine hunter, mcmv'],
  ['120500', 'Patrol Boat', 'patrol boat', 'A small armed boat for coastal and river patrols.', 'patrol vessel, opv'],
  ['130107', 'Hospital Ship', 'hospital ship', 'A ship fitted out as a hospital.', ''],
  ['140100', 'Merchant Ship', 'merchant ship', 'A civilian cargo ship.', 'cargo ship, freighter'],
  ['140109', 'Tanker', 'tanker (ship)', 'A civilian ship carrying oil or other liquids.', 'oil tanker'],
  ['140200', 'Fishing Vessel', 'fishing vessel', 'A fishing boat.', 'fishing boat, trawler'],
]); // prettier-ignore

const SUBSURFACE = rows('35', [
  ['110100', 'Submarine', 'submarine', 'A military submarine.', 'sub, ssn, ssk, ssbn'],
  ['110500', 'Diver', 'military diver', 'A military diver.', 'diver, frogman, clearance diver'],
  ['130100', 'Torpedo', 'torpedo', 'An underwater weapon running towards its target.', ''],
  ['110400', 'Underwater Vehicle', 'underwater drone', 'An underwater vehicle with no crew.', 'uuv, auv'],
]); // prettier-ignore

const MINES = rows('36', [
  ['110000', 'Sea Mine', 'sea mine', 'An explosive laid in the sea to sink or damage ships.', 'naval mine'],
]); // prettier-ignore

const SPACE = rows('05', [
  ['110700', 'Satellite', 'satellite', 'A military satellite.', 'sat'],
  ['111100', 'Communications', 'communications satellite', 'A satellite that relays radio and data.', 'satcom, skynet'],
  ['111400', 'Navigational', 'navigation satellite', 'A satellite that lets receivers work out where they are.', 'gps, gnss'],
  ['111500', 'Reconnaissance', 'reconnaissance satellite', 'A satellite that takes pictures or listens.', 'spy satellite'],
  ['111600', 'Space Station', 'space station', 'A crewed station in orbit.', ''],
]); // prettier-ignore

const ACTIVITIES = rows('40', [
  ['110100', 'Criminal', 'criminal activity', 'A crime was reported here.', 'crime'],
  ['110200', 'Bomb', 'bombing', 'A bomb went off here.', 'bomb'],
  ['110300', 'IED', 'IED event', 'An improvised explosive device was found or went off here.', 'ied strike, ied find'],
  ['110400', 'Shooting', 'shooting', 'Shots were fired here.', 'small arms fire, contact'],
  ['110600', 'Explosion', 'explosion', 'Something exploded here.', 'blast'],
  ['120000', 'Civil Disturbance', 'civil disturbance', 'Public disorder: a riot or unrest.', 'riot, unrest, public disorder'],
  ['120100', 'Demonstration', 'demonstration', 'A crowd protesting.', 'protest, march'],
  ['130100', 'Patrolling', 'patrol activity', 'Patrols have been seen here.', 'patrolling'],
  ['130500', 'Mine Laying', 'mine laying', 'Mines are being laid here.', ''],
  ['131000', 'Meeting', 'meeting', 'A meeting took place or is planned here.', 'shura, kle, key leader engagement'],
  ['140000', 'Fire Event', 'fire', 'Something is on fire here.', 'blaze'],
]); // prettier-ignore

const POINTS = rows('25', [
  ['130100', 'Control Point', 'action point', 'A point on the ground where something is to be done. The label says what.', 'point, action point'],
  ['130200', 'Amnesty', 'amnesty point', 'Where people can hand in weapons or contraband without penalty.', ''],
  ['130300', 'Checkpoint', 'checkpoint', 'A place where movement is checked and reported.', 'cp, check point, vcp'],
  ['130400', 'Main Effort', 'centre of main effort', 'Marks where the commander is putting the main weight of the operation.', 'main effort'],
  ['130500', 'Contact Point', 'contact point', 'Where two units are to make physical contact.', ''],
  ['130600', 'Coordinating Point', 'coordinating point', 'A point on a boundary where neighbouring units coordinate fire and movement.', 'coordination point'],
  ['130700', 'Decision Point', 'decision point', 'Where, or when, the commander expects to have to make a decision.', 'dp'],
  ['130900', 'Entry Control', 'entry control point', 'A guarded way in to a base or area.', 'ecp, gate'],
  ['131100', 'Linkup', 'link-up point', 'Where two forces moving towards each other plan to meet.', 'linkup, link up'],
  ['131200', 'Passage Point', 'passage point', 'Where one unit passes through another’s position.', 'pp'],
  ['131300', 'Point of Interest', 'point of interest', 'Something worth noting at this spot.', 'poi'],
  ['131400', 'Rally Point', 'rally point', 'Where a unit regroups if it is split up.', 'rv, rendezvous, erv, rally'],
  ['131500', 'Release Point', 'release point', 'Where units on a route come back under their own commanders.', 'rel p'],
  ['131600', 'Start Point', 'start point', 'Where a move along a route begins and timings are counted from.', 'sp'],
  ['131800', 'Waypoint', 'waypoint', 'A point to steer by along a route.', 'way point'],
  ['132100', 'Key Terrain', 'key terrain', 'Ground that gives a marked advantage to whoever holds it.', ''],
  ['132300', 'Vital Ground', 'vital ground', 'Ground that must be held or taken for the mission to succeed.', ''],
  ['160100', 'Observation Post', 'observation post', 'A position to watch from and report.', 'op, observation post, outpost'],
  ['160205', 'Combat Outpost', 'combat outpost', 'A small position pushed forward to give warning and delay the enemy.', 'cop'],
  ['160300', 'Target Reference', 'target reference point', 'An easily recognised point used to direct and control fire.', 'trp'],
  ['210700', 'Ground Zero', 'ground zero', 'The point on the ground at or below a nuclear burst.', ''],
  ['210800', 'Impact Point', 'impact point', 'Where a weapon struck or is expected to strike.', ''],
]); // prettier-ignore

/** Every glossary entry: entities first, recipes among them. */
export const GLOSSARY: readonly GlossaryEntry[] = [
  ...LAND_UNITS,
  ...LAND_EQUIPMENT,
  ...INSTALLATIONS,
  ...CIVILIANS,
  ...INDIVIDUALS,
  ...AIR,
  ...SEA,
  ...SUBSURFACE,
  ...MINES,
  ...SPACE,
  ...ACTIVITIES,
  ...POINTS,
];

type ModRow = [code: string, check: string, does: string];

function mods(set: string, sector: 1 | 2, list: ModRow[]): ModifierGlossaryEntry[] {
  return list.map(([code, check, does]) => ({ set, sector, code, check, does }));
}

/** Plain-English notes on the modifiers that come up most. */
export const MODIFIER_GLOSSARY: readonly ModifierGlossaryEntry[] = [
  ...mods('10', 1, [
    ['03', 'Attack', 'Its job is to attack: for aviation, armed helicopters.'],
    ['06', 'Bridging', 'It carries and builds bridges.'],
    ['07', 'Chemical', 'It deals with chemical hazards.'],
    ['09', 'Combat', 'A fighting part of an arm that also has support parts.'],
    ['15', 'Decontamination', 'It cleans people and kit after a chemical, biological or nuclear attack.'],
    ['20', 'Dog', 'It works with dogs.'],
    ['24', 'Explosive Ordnance', 'It makes bombs and unexploded shells safe.'],
    ['25', 'Fire Direction', 'It works out and orders the fire of guns or mortars.'],
    ['31', 'Maintenance', 'It repairs kit.'],
    ['34', 'Missile', 'Its main weapon is a guided missile.'],
    ['39', 'Multinational', 'It is made up of troops from more than one nation.'],
    ['41', 'Multiple Rocket', 'It fires salvos of rockets.'],
    ['42', 'Role 1', 'NATO Role 1: first medical help at unit level, such as a regimental aid post.'],
    ['43', 'Role 2', 'NATO Role 2: emergency surgery and resuscitation near the front.'],
    ['44', 'Role 3', 'NATO Role 3: a deployed hospital with surgery, wards and intensive care.'],
    ['45', 'Role 4', 'NATO Role 4: full hospital care, usually back in the home country.'],
    ['46', 'Naval', 'It belongs to a navy.'],
    ['50', 'Radar', 'It works with radar.'],
    ['53', 'Search and Rescue', 'It finds and recovers people.'],
    ['54', 'Security', 'Its job is to guard.'],
    ['57', 'Signals Intelligence', 'It gathers intelligence from radio and radar signals.'],
    ['61', 'Sniper', 'It has snipers.'],
    ['63', 'Special Operations', 'It is part of the special operations forces.'],
    ['67', 'Target Acquisition', 'It finds targets for weapons to hit.'],
    ['75', 'Medevac', 'It moves casualties back to treatment.'],
    ['78', 'Aviation', 'It serves or belongs to aviation.'],
    ['98', 'Headquarters', 'A part of the headquarters or its staff.'],
  ]),
  ...mods('10', 2, [
    ['01', 'Airborne', 'It can arrive by parachute.'],
    ['02', 'Arctic', 'It is trained and equipped for extreme cold.'],
    ['15', 'Heavy', 'The heavy kind: more armour, bigger weapons or bigger loads.'],
    ['19', 'Light', 'The light kind: easier to move, with less armour and firepower.'],
    ['22', 'Long Range', 'Its weapons or sensors reach a long way.'],
    ['24', 'Medium', 'Between light and heavy.'],
    ['26', 'Medium Range', 'Its weapons or sensors have a medium reach.'],
    ['27', 'Mountain', 'It is trained and equipped for mountains.'],
    ['31', 'Pack Animal', 'It moves its loads on animals.'],
    ['38', 'Recovery', 'It recovers broken-down and damaged vehicles.'],
    ['40', 'Riverine', 'It works on rivers and inland waters.'],
    ['42', 'Ski', 'It moves on skis.'],
    ['43', 'Short Range', 'Its weapons or sensors have a short reach.'],
    ['47', 'Towed', 'Its guns are pulled by vehicles rather than self-propelled.'],
    ['51', 'Wheeled', 'It moves on wheeled vehicles.'],
    ['54', 'Attack', 'Its job is to attack.'],
    ['59', 'Air Assault', 'It goes into action by helicopter.'],
    ['60', 'Amphibious', 'It can land from the sea.'],
    ['77', 'Tracked', 'It moves on tracked vehicles.'],
    ['81', 'Surgical', 'It can operate on casualties.'],
    ['84', 'Jamming', 'It blocks enemy radios and radars.'],
  ]),
  ...mods('01', 1, [
    ['01', 'Attack', 'Armed to strike targets on the ground.'],
    ['02', 'Bomber', 'Carries heavy loads of bombs or missiles.'],
    ['03', 'Cargo', 'Carries troops and stores.'],
    ['04', 'Fighter', 'Fights other aircraft.'],
    ['06', 'Tanker', 'Refuels other aircraft in the air.'],
    ['07', 'Utility', 'General purpose.'],
    ['12', 'Early Warning', 'Carries a radar to watch the air picture.'],
    ['14', 'Medical Evacuation', 'Carries casualties.'],
    ['16', 'Jammer', 'Blocks enemy radios and radars.'],
    ['18', 'Reconnaissance', 'Looks and listens.'],
    ['26', 'Search and Rescue', 'Finds and recovers people.'],
  ]),
  ...mods('01', 2, [
    ['01', 'Heavy', 'The heavy kind.'],
    ['02', 'Medium', 'Between light and heavy.'],
    ['03', 'Light', 'The light kind.'],
  ]),
]; // prettier-ignore
