import React, { useState } from 'react';
import {
  Alert,
  Image,
  ImageBackground,
  Linking,
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Ellipse, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { RACING_THEME, RACING_FONT } from '@/lib/appTheme';
import { useAppCanvasDimensions } from '@/lib/appCanvas';
import {
  AccessibilityModeButton,
  AccessibilityText as Text,
} from '@/lib/accessibilityMode';

const SAFETY_SECTIONS = [
  {
    title: 'Universal & Gear Essentials',
    tips: [
      'Always wear a certified helmet (DOT, ECE 22.06, or Snell) that fits snugly without pressure points; replace it immediately after any significant impact.',
      'Invest in a quality neck brace (like a Leatt or Atlas) properly fitted to your chest protector to prevent catastrophic hyperflexion and axial compression injuries.',
      'Wear articulated motocross boots with stiff ankle support and steel-reinforced soles to prevent crushing injuries and foot-peg punctures.',
      'Use knee braces instead of simple knee guards to protect your ACL, MCL, and meniscus from twisting forces when dabbing a foot or crashing.',
      'Wear a roost deflector or CE-rated chest and back protector to shield vital organs and your spine from rocks, handlebars, and impacts.',
      'Never ride without shatterproof goggles equipped with tear-offs or roll-offs; a single rock or branch to the eye at speed can cause permanent blindness.',
      'Cover your wrists and hands with padded motocross gloves to maintain grip when sweaty and protect against abrasions and roost.',
      'Perform a pre-ride T-CLOCS inspection (Tires/wheels, Controls, Lights/electrics, Oil/fluids, Chassis, Stands) before every single ride.',
      'Check your throttle return snap before starting the bike; a stuck throttle on a high-compression dirt bike is an instant recipe for disaster.',
      'Keep your levers slightly loose on the bars (just tight enough not to slip while riding) so they rotate instead of snapping off in a tip-over.',
      'Ride in the attack position—standing on the balls of your feet, knees gripping the tank, elbows up, and head over the bars—to let the bike move underneath you without bucking you off.',
      'Cover the clutch and front brake with one or two fingers at all times to shave critical fractions of a second off your reaction time.',
      'Look where you want to go, not at the obstacle—target fixation will steer your bike directly into the exact rock, rut, or bumper you are staring at.',
      'Never ride alone in remote areas; if you must, leave a detailed route map and strict check-in time with someone reliable, or carry a satellite SOS beacon (like a Garmin inReach).',
    ],
  },
  {
    title: 'Motocross Tracks',
    tips: [
      'Walk or slowly roll the track on lap one to spot changed jump faces, deep braking bumps, slick mud patches, and fallen riders before hitting full speed.',
      'Hold your line when being lapped—faster riders will pass around you; suddenly swerving to “get out of the way” is the #1 cause of mid-air and corner collisions.',
      'Respect flaggers instantly: slow down and do not jump on a yellow flag, and stop immediately if you see a red flag.',
      'Never stop on the blind landing side of a jump; if you stall or crash, get yourself off the track first, then drag your bike to safety when clear.',
      'Control your bike’s pitch in the air—tap the rear brake (with the clutch pulled in) to drop the front end, or blip the throttle to raise it—so you never land nose-heavy over the bars.',
      'Commit fully to a jump or roll it completely; chopping the throttle right at the lip causes the front wheel to dive, leading to an endo (over-the-bars crash).',
      'Keep your weight back and stay on the gas through whoops to skim across the tops rather than letting the front wheel drop into a trough and pitch you forward.',
      'Stay clear of track edges near wooden stakes, banners, or fencing, as handlebars easily snag on track markers at high speed.',
    ],
  },
  {
    title: 'Urban Streets & Pavement',
    tips: [
      'Pure motocross bikes are illegal on public roads in most jurisdictions and lack turn signals, mirrors, and DOT tires. If riding a street-legal dual-sport or supermoto, treat every driver as blind.',
      'Assume you are completely invisible to cars—never rely on eye contact, as drivers often look right through motorcycles while scanning for larger vehicles.',
      'Watch the front wheels of waiting cars, not the drivers; wheel rotation is the earliest indicator that a car is about to pull out into your path.',
      'Account for knobby tire instability on asphalt; aggressive off-road knobbies flex and squirm under hard braking and leaning, drastically increasing stopping distances.',
      'Stay out of blind spots and never linger beside trucks or SUVs; either pass decisively or drop back where you are clearly visible in their mirrors.',
      'Keep a 3-to-4-second following distance on pavement to give yourself escape space if traffic stops abruptly.',
      'Scan intersections for left-turning vehicles—a car turning left in front of an oncoming bike is the most common fatal street collision.',
      'Beware of painted road lines, crosswalks, manhole covers, and oil strips, which become slick like ice—especially in the first 15 minutes of rain.',
      'Use both brakes progressively on pavement (roughly 70% front, 30% rear) without grabbing a fistful of front brake, which can lock the front wheel instantly on hard surfaces.',
      'Wear high-visibility accents or reflective gear if riding near dusk or dawn, as dirt bike plastics and dark gear blend into shadows.',
      'Always plan an escape route in traffic so you have an open lane or shoulder to swerve into if a car encroaches on your space.',
    ],
  },
  {
    title: 'Open Fields & Grasslands',
    tips: [
      'Beware of hidden barbed wire and downed fences—rusty wire lying flat in tall grass can tangle in your rear wheel or catch a rider at neck or chest height.',
      'Watch for concealed irrigation ditches, sinkholes, and animal burrows; tall grass hides sudden drop-offs that can swallow a front wheel and launch you instantly.',
      'Treat wet or dew-covered grass like wet ice—grass has almost zero lateral traction, so keep the bike upright and avoid aggressive front braking.',
      'Look for subtle terrain color changes (darker green patches often signal hidden mud bogs, standing water, or soft ground that will bog your front wheel).',
      'Watch out for hidden rocks, stumps, and discarded farm equipment buried in overgrown brush.',
      'Keep your exhaust spark arrestor clean and intact; hot exhaust pipes and sparks in dry field grass can ignite a fast-moving wildfire within seconds.',
      'Stay alert for livestock, wildlife, and blind farm-road crossings where tractors or trucks may emerge without warning.',
    ],
  },
  {
    title: 'Desert & Open Dunes',
    tips: [
      'Carry at least 3 to 4 liters of water (plus electrolytes) in a hydration pack, and drink before you feel thirsty; heatstroke and dehydration impair judgment long before you collapse.',
      'Mount a tall, high-visibility whip flag when riding sand dunes or rolling desert hills so oncoming riders can see you over blind crests.',
      'Never blast blindly over the crest of a razorback dune or desert ridge—someone could be stopped right on the other side, or the backside could be a vertical drop-off.',
      'Watch out for “witch’s eyes” (deep, sudden drop-off bowls in dunes) and silt beds (fesh-fesh)—fine talcum-like dust that hides deep ruts and blinds you instantly.',
      'Stay out of dust clouds left by other riders; never accelerate into thick dust where you cannot see boulders, washouts, or stopped riders.',
      'Read desert shadows carefully: at midday (high sun), flat lighting erases depth perception, making steep washouts, dry creek beds, and ledges look like flat ground.',
      'Keep your momentum up and weight back in deep sand; letting off the gas buries the front wheel and causes high-speed swaps (tank-slappers).',
      'Pack a compact survival kit (mylar emergency blanket, lighter, multi-tool, zip ties, tire plugs/CO2, tow strap, and basic first-aid/tourniquet) because desert temperatures plummet after sunset.',
      'Bring extra fuel or calculate your range strictly using the “rule of thirds” (one-third out, one-third back, one-third reserve for deep sand drag and navigation errors).',
      'Watch for flash-flood conditions in desert washes and canyons—even clear skies overhead can hide heavy rain miles away that sends a wall of water down dry washes.',
      'Download offline GPS maps (like onX Offroad or Gaia GPS) before losing cell service, and mark your truck or staging area as a waypoint before riding out.',
    ],
  },
] as const;

const SAFETY_QUIZ = [
  ['What should you do immediately after a significant helmet impact?', 'Replace the helmet immediately', 'Clean it and keep using it', 'Only replace it if it looks cracked', 'Add padding'],
  ['Why should knee braces be worn instead of simple guards?', 'They protect against twisting forces', 'They make feet lighter', 'They increase engine power', 'They prevent all crashes'],
  ['What is the purpose of CE-rated chest and back protection?', 'Shield organs and the spine', 'Improve fuel economy', 'Increase tire grip', 'Make the bike faster'],
  ['Which eye protection is safest for riding?', 'Shatterproof goggles', 'Regular sunglasses', 'Tinted glasses', 'No eye protection'],
  ['When should a pre-ride T-CLOCS inspection be performed?', 'Before every ride', 'Once per season', 'Only after a crash', 'Only before a race'],
  ['What can a stuck throttle cause?', 'Loss of control', 'Better fuel mileage', 'Reduced tire pressure', 'Automatic stopping'],
  ['How should levers be positioned on the bars?', 'Slightly loose enough to rotate', 'Fully welded tight', 'Pointing backward', 'Removed'],
  ['What is the correct attack position?', 'Standing, knees gripping the tank, elbows up', 'Seated, elbows down', 'Lying on the tank', 'Standing with straight rigid arms'],
  ['How many fingers should cover clutch and front brake?', 'One or two', 'All five', 'None', 'Only the thumb'],
  ['Where should a rider look while moving?', 'Where they want to go', 'Directly at the obstacle', 'At the front wheel', 'At the ground behind the bike'],
  ['What should you do before riding alone in remote areas?', 'Leave a route and check-in plan or carry SOS gear', 'Tell no one', 'Turn off all electronics', 'Ride after dark'],
  ['What is the purpose of walking or rolling lap one?', 'To spot changing track hazards', 'To warm the engine only', 'To clean the course', 'To practice starts'],
  ['What should you do when being lapped?', 'Hold your line', 'Swerve suddenly', 'Stop in the middle', 'Accelerate across the faster rider'],
  ['What does a yellow track flag mean?', 'Slow down and do not jump', 'Speed up', 'Stop racing forever', 'Return to the pits only'],
  ['What should you do if you see a red flag?', 'Stop immediately', 'Finish the lap', 'Move faster', 'Ignore it'],
  ['Where should you never stop after a crash or stall?', 'Blind landing side of a jump', 'Inside the pits', 'On the start pad', 'Beside a flagger'],
  ['How can you reduce nose-heavy landing risk?', 'Manage throttle and rear-brake pitch', 'Cut throttle at the lip', 'Hold full throttle backward', 'Lean straight forward'],
  ['What commonly happens if you chop throttle at a jump lip?', 'The front wheel dives', 'The bike gains lift', 'The brakes lock', 'The rider gains speed'],
  ['How should you ride through whoops?', 'Weight back and stay on the gas', 'Sit rigid and brake', 'Lean forward', 'Let off the throttle'],
  ['Why should riders stay clear of track edges?', 'Handlebars can snag markers', 'Edges improve grip', 'Edges provide free fuel', 'Edges prevent dust'],
  ['How should a rider assume cars behave near motorcycles?', 'As if they cannot see the bike', 'As if they always stop', 'As if they use mirrors perfectly', 'As if every driver expects a bike'],
  ['What is the earliest warning that a waiting car may pull out?', 'Front wheel movement', 'Engine sound', 'Mirror shine', 'Headlight color'],
  ['Why can knobby tires be unstable on pavement?', 'They flex and squirm during braking and leaning', 'They become magnetic', 'They create more fuel', 'They increase turning radius'],
  ['Where should you avoid lingering?', 'Beside trucks or SUVs in blind spots', 'Behind every vehicle', 'In an open lane', 'At a stop sign'],
  ['How much following distance should be kept on pavement?', '3 to 4 seconds', 'No distance', 'One tenth second', 'Only one bike length'],
  ['Which street hazard is most likely to turn a left in front of a motorcycle?', 'An intersection', 'A lawn', 'A mountain trail', 'A sand wash'],
  ['Which pavement surfaces can become especially slick?', 'Painted lines and metal covers', 'Dry concrete curbs', 'Clean gravel', 'Asphalt shoulders'],
  ['What brake technique is recommended on pavement?', 'Use both progressively, mainly front', 'Grab full front brake', 'Use only rear brake', 'Pump neither brake'],
  ['Why wear high-visibility gear near dusk or dawn?', 'Rider and bike may blend into shadows', 'It improves engine cooling', 'It cleans the plastics', 'It removes dust'],
  ['When traffic encroaches, what should you already have?', 'An escape route', 'A new license', 'A replacement helmet', 'A full tank only'],
  ['What hazard can hidden fence wire create in grass?', 'It can catch wheels or riders', 'It improves traction', 'It marks a perfect route', 'It prevents dust'],
  ['What should you do near wet or dew-covered grass?', 'Keep upright and avoid aggressive front braking', 'Brake hard', 'Lean aggressively', 'Accelerate through turns'],
  ['Why should you watch for terrain color changes?', 'They may reveal mud or soft ground', 'They indicate fuel', 'They make the bike faster', 'They mark legal speed limits'],
  ['What fire-prevention item is essential in dry grass?', 'Clean, intact spark arrestor', 'Extra mirrors', 'Chrome exhaust', 'Street horn'],
  ['How much water should a rider carry in the desert, plus electrolytes?', 'At least 3 to 4 liters', 'A small sip', 'No water', 'One bottle is always enough'],
  ['Why mount a tall high-visibility whip in dunes?', 'Other riders can see you over blind crests', 'It changes engine tone', 'It reduces fuel use', 'It improves tire pressure'],
  ['What is the safest rule at a desert dune crest?', 'Never blast over it blindly', 'Always accelerate', 'Stand straight with eyes closed', 'Follow dust at full speed'],
  ['What are “witch’s eyes” in dunes?', 'Deep sudden drop-off bowls', 'Safety flag signals', 'Healthy grass patches', 'Hard-packed ramps'],
  ['What should you do when a dust cloud is ahead?', 'Stay out of it and slow until visible', 'Accelerate through it', 'Follow one bike length away', 'Use only the rear brake'],
  ['What should you do before losing cell service in remote terrain?', 'Download offline maps and mark staging points', 'Delete navigation apps', 'Ride without a route', 'Use only memory'],
] as const;

function isLifeSavingTip(tip: string) {
  const criticalPatterns = [
    'certified helmet',
    'neck brace',
    'knee braces',
    'chest and back protector',
    'permanent blindness',
    'throttle',
    'ride alone',
    'blind landing',
    'red flag',
    'yellow flag',
    'target fixation',
    'left-turning vehicles',
    '70% front',
    'barbed wire',
    'wildfire',
    '3 to 4 liters',
    'dehydration',
    'blindly over',
    'flash-flood',
    'dust clouds',
  ];

  return criticalPatterns.some((pattern) => tip.toLowerCase().includes(pattern));
}

type QuizQuestion = {
  question: string;
  options: string[];
  correctIndex: number;
};

type SafetyReference = {
  title: string;
  detail: string;
  icon: keyof typeof Ionicons.glyphMap;
  visualLabel: string;
  photo?: ImageSourcePropType;
  photoAlt?: string;
  photoTitle?: string;
  photoCredit?: string;
  photoLicenseName?: string;
  photoSourceUrl?: string;
  photoLicenseUrl?: string;
  isCertificationLabel?: boolean;
  isNeckBrace?: boolean;
  sourceUrl: string;
};

const SAFETY_PHOTOS = {
  helmet: require('../../assets/images/safety-guide/full-face-helmet.jpg'),
  boot: require('../../assets/images/safety-guide/motocross-boot.jpg'),
};

function getSafetyVisualLabel(sectionTitle: string, tip: string) {
  const topicLabels: [RegExp, string][] = [
    [/certified helmet/i, 'Helmet certification label and rear DOT marking'],
    [/neck brace/i, 'Neck brace positioned with chest protection'],
    [/boots|foot-peg/i, 'Motocross boot with ankle and sole protection'],
    [/knee brace/i, 'Knee joint and protective brace'],
    [/roost deflector|chest and back protector/i, 'Chest and spine protection'],
    [/goggles|eye/i, 'Riding goggles protecting the eyes from debris'],
    [/gloves|hands/i, 'Gloved hand holding the handlebar'],
    [/t-clocs|inspection/i, 'Pre-ride motorcycle inspection points'],
    [/throttle/i, 'Throttle grip and return check'],
    [/levers/i, 'Handlebar lever mounting and movement'],
    [/attack position/i, 'Standing motocross riding position'],
    [/clutch|front brake/i, 'Hand placement over clutch and brake'],
    [/target fixation|look where/i, 'Rider sight line through a turn'],
    [/alone|remote|route|sos/i, 'Remote ride route and emergency check-in'],
    [/lap one|walk or slowly roll/i, 'Track inspection before riding at speed'],
    [/lapped|hold your line/i, 'Predictable line while another rider passes'],
    [/flagger|yellow flag|red flag/i, 'Track flag signals and rider response'],
    [/blind landing/i, 'Jump landing zone kept clear'],
    [/pitch|nose-heavy/i, 'Bike pitch control during a jump'],
    [/jump|lip|endo/i, 'Jump takeoff and safe roll-around option'],
    [/whoops/i, 'Body position through a whoop section'],
    [/track edges|stakes|banners|fencing/i, 'Track edge and fixed obstacle clearance'],
    [/public roads|street-legal/i, 'Street-legal motorcycle equipment'],
    [/invisible|eye contact/i, 'Motorcycle visibility in traffic'],
    [/front wheels|pull out/i, 'Car front wheel movement at an intersection'],
    [/knobby tire|knobbies/i, 'Knobby tire contact on pavement'],
    [/blind spots|trucks|suv/i, 'Motorcycle position outside a vehicle blind spot'],
    [/following distance|3-to-4-second/i, 'Following gap in moving traffic'],
    [/left-turning|left in front/i, 'Vehicle turning across an oncoming rider'],
    [/painted|crosswalk|manhole|oil strips/i, 'Slippery pavement markings and surfaces'],
    [/both brakes|70% front/i, 'Progressive front and rear braking'],
    [/high-visibility|reflective gear/i, 'Rider conspicuity in low light'],
    [/escape route/i, 'Open escape path in traffic'],
    [/barbed wire|downed fences/i, 'Hidden wire hazard in grass'],
    [/ditches|sinkholes|burrows/i, 'Concealed field drop-off'],
    [/wet or dew-covered grass/i, 'Reduced grip on wet grass'],
    [/terrain color|mud bogs/i, 'Terrain color change indicating soft ground'],
    [/rocks|stumps|farm equipment/i, 'Hidden obstacle in overgrown terrain'],
    [/spark arrestor|wildfire/i, 'Spark arrestor and dry grass fire risk'],
    [/livestock|wildlife|farm-road/i, 'Livestock and farm-road crossing hazard'],
    [/water|electrolytes|thirsty/i, 'Hydration pack for desert riding'],
    [/whip flag/i, 'High-visibility dune flag above a crest'],
    [/razorback dune|desert ridge|blindly over/i, 'Blind dune crest and restricted sightline'],
    [/witch’s eyes|witch's eyes|silt beds/i, 'Hidden dune bowl and soft silt hazard'],
    [/dust clouds/i, 'Visibility loss in a rider’s dust cloud'],
    [/desert shadows|depth perception/i, 'Low-contrast desert terrain and shadows'],
    [/deep sand|tank-slappers/i, 'Rider position and momentum in deep sand'],
    [/survival kit|first-aid/i, 'Remote desert emergency kit'],
    [/fuel|rule of thirds/i, 'Fuel range and reserve planning'],
    [/flash-flood|wash and canyons/i, 'Flash-flood hazard in a desert wash'],
    [/offline gps|waypoint/i, 'Offline route map and marked staging point'],
  ];

  return topicLabels.find(([pattern]) => pattern.test(tip))?.[1]
    || `${sectionTitle} tip illustration`;
}

function getSafetyReference(sectionTitle: string, tip: string): SafetyReference {
  if (/certified helmet/i.test(tip)) {
    return {
      title: 'Certified Helmet: What to Look For',
      detail:
        'For a DOT-compliant helmet, look for the DOT mark on the back. The manufacturer certifies the helmet to FMVSS No. 218; NHTSA does not approve individual helmets. ECE 22.06 and Snell use different markings. This graphic is an example only, not a real certification label.',
      icon: 'shield-checkmark',
      visualLabel: getSafetyVisualLabel(sectionTitle, tip),
      isCertificationLabel: true,
      photo: SAFETY_PHOTOS.helmet,
      photoAlt: 'White full-face motorcycle helmet',
      photoTitle: 'Full-Face Helmet 9274',
      photoCredit: 'Ashley Pomeroy',
      photoLicenseName: 'CC BY-SA 4.0',
      photoSourceUrl: 'https://commons.wikimedia.org/wiki/File:Full-Face_Helmet_9274.jpg',
      photoLicenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
      sourceUrl: 'https://www.nhtsa.gov/equipment/motorcycle-helmets',
    };
  }
  if (/neck brace/i.test(tip)) {
    return {
      title: 'Neck Brace Fit',
      detail:
        'A neck brace is worn around the base of the neck and fitted with the compatible chest protector according to both manufacturers’ instructions. Fit varies by model and rider; get guidance from a qualified dealer or clinician.',
      icon: 'body',
      visualLabel: getSafetyVisualLabel(sectionTitle, tip),
      isNeckBrace: true,
      sourceUrl: 'https://msf-usa.org/start-your-ride/dirtbike-school/',
    };
  }
  if (/boots|foot-peg/i.test(tip)) {
    return {
      title: 'Motocross Boots',
      detail: tip,
      icon: 'footsteps',
      visualLabel: getSafetyVisualLabel(sectionTitle, tip),
      photo: SAFETY_PHOTOS.boot,
      photoAlt: 'Close view of a motocross boot with stiff construction and buckles',
      photoTitle: 'Motocross boot',
      photoCredit: 'Caederus',
      photoLicenseName: 'CC BY-SA 3.0',
      photoSourceUrl: 'https://commons.wikimedia.org/wiki/File:Motocross_boot.jpeg',
      photoLicenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/',
      sourceUrl: 'https://msf-usa.org/start-your-ride/dirtbike-school/',
    };
  }
  if (/knee brace/i.test(tip)) {
    return {
      title: 'Knee Protection',
      detail: tip,
      icon: 'accessibility',
      visualLabel: getSafetyVisualLabel(sectionTitle, tip),
      sourceUrl: 'https://msf-usa.org/start-your-ride/dirtbike-school/',
    };
  }
  if (/chest and back protector|roost deflector/i.test(tip)) {
    return {
      title: 'Chest and Back Protection',
      detail: tip,
      icon: 'shield',
      visualLabel: getSafetyVisualLabel(sectionTitle, tip),
      sourceUrl: 'https://msf-usa.org/start-your-ride/dirtbike-school/',
    };
  }
  if (/goggles|eye/i.test(tip)) {
    return {
      title: 'Eye Protection',
      detail: tip,
      icon: 'eye',
      visualLabel: getSafetyVisualLabel(sectionTitle, tip),
      sourceUrl: 'https://msf-usa.org/start-your-ride/dirtbike-school/',
    };
  }
  if (/gloves|hands/i.test(tip)) {
    return {
      title: 'Riding Gloves',
      detail: tip,
      icon: 'hand-left',
      visualLabel: getSafetyVisualLabel(sectionTitle, tip),
      sourceUrl: 'https://msf-usa.org/start-your-ride/dirtbike-school/',
    };
  }
  if (sectionTitle === 'Desert & Open Dunes') {
    return {
      title: 'Desert riding reference',
      detail: tip,
      icon: /water|dehydration|thirsty/i.test(tip)
        ? 'water'
        : /flag|crest|dune/i.test(tip)
          ? 'flag'
          : /shadow|midday|depth perception/i.test(tip)
            ? 'sunny'
            : /deep sand|momentum|tank-slappers/i.test(tip)
              ? 'bicycle'
          : /map|gps|waypoint/i.test(tip)
            ? 'map'
            : /flash-flood|wash/i.test(tip)
              ? 'rainy'
              : /dust|silt|visibility/i.test(tip)
                ? 'cloudy'
                : /fuel|range/i.test(tip)
                  ? 'speedometer'
                  : /survival|first-aid|emergency/i.test(tip)
                    ? 'medkit'
                    : 'warning',
      visualLabel: getSafetyVisualLabel(sectionTitle, tip),
      sourceUrl: 'https://www.onxmaps.com/offroad/app',
    };
  }
  if (sectionTitle === 'Open Fields & Grasslands') {
    return {
      title: 'Field riding reference',
      detail: tip,
      icon: /wire|fence/i.test(tip)
        ? 'alert'
        : /ditch|sinkhole|burrow|drop-off/i.test(tip)
          ? 'trending-down'
          : /wet|dew|traction/i.test(tip)
            ? 'water'
            : /mud|color/i.test(tip)
              ? 'leaf'
              : /spark|fire|wildfire/i.test(tip)
                ? 'flame'
                : /livestock|wildlife|tractor|crossing/i.test(tip)
                  ? 'car'
                  : 'search',
      visualLabel: getSafetyVisualLabel(sectionTitle, tip),
      sourceUrl: 'https://offroad-ed.com/',
    };
  }
  if (sectionTitle === 'Urban Streets & Pavement') {
    return {
      title: 'Street visibility reference',
      detail: tip,
      icon: /invisible|visibility|high-visibility|shadows/i.test(tip)
        ? 'eye'
        : /front wheels|pull out|left-turning|intersection/i.test(tip)
          ? 'car'
          : /knobby|tires/i.test(tip)
            ? 'disc'
            : /blind spot|truck|suv/i.test(tip)
              ? 'bus'
              : /following distance|seconds/i.test(tip)
                ? 'time'
                : /painted|crosswalk|manhole|oil|rain/i.test(tip)
                  ? 'rainy'
                  : /brakes/i.test(tip)
                    ? 'speedometer'
                    : 'navigate',
      visualLabel: getSafetyVisualLabel(sectionTitle, tip),
      sourceUrl: 'https://msf-usa.org/start-your-ride/basicridercourse/',
    };
  }
  if (/jump|landing|air|whoop|pitch|lip/i.test(tip)) {
    return {
      title: 'Jump and air reference',
      detail: tip,
      icon: /whoop/i.test(tip)
        ? 'trending-up'
        : /landing|jump|air|pitch|lip/i.test(tip)
          ? 'airplane'
          : 'bicycle',
      visualLabel: getSafetyVisualLabel(sectionTitle, tip),
      sourceUrl: 'https://motocrossactionmag.com/video-how-to-jump-like-travis-baker-its-the-landing-thats-the-hard-part/',
    };
  }
  if (sectionTitle === 'Motocross Tracks') {
    return {
      title: 'Track safety reference',
      detail: tip,
      icon: /flagger|yellow flag|red flag/i.test(tip)
        ? 'flag'
        : /lapped|line|swerve/i.test(tip)
          ? 'swap-horizontal'
          : /landing|jump|stall|crash/i.test(tip)
            ? 'warning'
            : /lap one|walk|spot/i.test(tip)
              ? 'walk'
              : /edge|stake|banner|fencing/i.test(tip)
                ? 'alert'
                : 'bicycle',
      visualLabel: getSafetyVisualLabel(sectionTitle, tip),
      sourceUrl: 'https://msf-usa.org/start-your-ride/dirtbike-school/',
    };
  }
  return {
    title: 'Gear and riding reference',
    detail: tip,
    icon: /throttle/i.test(tip)
      ? 'speedometer'
      : /t-clocs|inspection/i.test(tip)
        ? 'build'
        : /levers/i.test(tip)
          ? 'construct'
          : /attack position|knees|elbows/i.test(tip)
            ? 'body'
            : /clutch|brake/i.test(tip)
              ? 'hand-left'
              : /look where|target fixation/i.test(tip)
                ? 'eye'
                : /alone|remote|route|sos/i.test(tip)
                  ? 'navigate'
                  : 'shield-checkmark',
    visualLabel: getSafetyVisualLabel(sectionTitle, tip),
    sourceUrl: 'https://msf-usa.org/start-your-ride/dirtbike-school/',
  };
}

function shuffleQuizQuestions() {
  const shuffledQuestions = SAFETY_QUIZ.map((item) => {
    const [question, ...options] = item;
    const shuffledOptions = [...options];

    for (let index = shuffledOptions.length - 1; index > 0; index -= 1) {
      const randomIndex = Math.floor(Math.random() * (index + 1));
      [shuffledOptions[index], shuffledOptions[randomIndex]] =
        [shuffledOptions[randomIndex], shuffledOptions[index]];
    }

    return {
      question,
      options: shuffledOptions,
      correctIndex: shuffledOptions.indexOf(options[0]),
    } satisfies QuizQuestion;
  });

  for (let index = shuffledQuestions.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [shuffledQuestions[index], shuffledQuestions[randomIndex]] =
      [shuffledQuestions[randomIndex], shuffledQuestions[index]];
  }

  return shuffledQuestions;
}

type SafetyBodyPart =
  | 'helmet'
  | 'eyes'
  | 'neck'
  | 'torso'
  | 'arms'
  | 'hands'
  | 'hips'
  | 'knees'
  | 'legs'
  | 'feet'
  | 'motorcycle';

function getSafetyBodyParts(tip: string): SafetyBodyPart[] {
  if (/certified helmet/i.test(tip)) return ['helmet'];
  if (/neck brace/i.test(tip)) return ['neck'];
  if (/boots|foot-peg/i.test(tip)) return ['feet'];
  if (/knee brace/i.test(tip)) return ['knees'];
  if (/roost deflector|chest and back protector/i.test(tip)) return ['torso'];
  if (/goggles|eye|target fixation|look where|scan|watch|beware|spot|invisible|visibility|wildlife|livestock/i.test(tip)) return ['eyes'];
  if (/gloves|hands|throttle|levers|clutch|brake|bars/i.test(tip)) return ['hands'];
  if (/t-clocs|spark arrestor|bike|motorcycle/i.test(tip)) return ['motorcycle'];
  if (/attack position|knees|elbows|weight back|body position/i.test(tip)) return ['arms', 'legs'];
  if (/jump|landing|whoop|pitch|lip|sway|traction|lean|grass|sand/i.test(tip)) return ['legs', 'feet'];
  if (/water|hydration|dehydration|survival kit|first-aid|emergency/i.test(tip)) return ['torso'];
  if (/route|gps|map|fuel|traffic|escape|following distance|turning|intersection|road|line|flag|pass|lapped/i.test(tip)) {
    return ['eyes', 'hands'];
  }
  return ['eyes'];
}

function SafetyCoverageFigure({ coveredParts }: { coveredParts: Set<SafetyBodyPart> }) {
  const bodyColor = (part: SafetyBodyPart) =>
    coveredParts.has(part) ? RACING_THEME.accent : RACING_THEME.primary;
  const bikeColor = bodyColor('motorcycle');

  return (
    <Svg
      width="100%"
      height={220}
      viewBox="0 0 460 250"
      accessibilityLabel="Motocross rider and motorcycle safety coverage diagram"
      accessibilityRole="image"
    >
      <Rect x="0" y="0" width="460" height="250" rx="14" fill={RACING_THEME.background} />
      <Path d="M20 218 H440" stroke={RACING_THEME.border} strokeWidth="2" />

      <Path
        d="M85 88 Q76 69 83 48 Q87 27 108 25 Q130 27 133 47 L128 65 L116 74 L113 89 Z"
        fill={bodyColor('helmet')}
        stroke={RACING_THEME.surface}
        strokeWidth="4"
      />
      <Path
        d="M115 48 Q134 44 143 53 L125 61 L113 59 Z"
        fill={bodyColor('eyes')}
        stroke={RACING_THEME.surface}
        strokeWidth="3"
      />
      <Path d="M98 73 L119 73 L119 91 L98 91 Z" fill={bodyColor('neck')} />
      <Path
        d="M83 88 Q101 77 127 89 L145 130 L125 147 L76 137 L73 110 Z"
        fill={bodyColor('torso')}
        stroke={RACING_THEME.surface}
        strokeWidth="4"
      />
      <Path
        d="M82 94 L63 108 L54 139"
        stroke={bodyColor('arms')}
        strokeWidth="16"
        strokeLinecap="round"
        fill="none"
      />
      <Path
        d="M128 95 L149 110 L158 138"
        stroke={bodyColor('arms')}
        strokeWidth="16"
        strokeLinecap="round"
        fill="none"
      />
      <Circle cx="53" cy="143" r="10" fill={bodyColor('hands')} />
      <Circle cx="159" cy="143" r="10" fill={bodyColor('hands')} />
      <Path
        d="M78 135 Q102 145 129 136 L135 157 L121 170 L84 166 L72 151 Z"
        fill={bodyColor('hips')}
        stroke={RACING_THEME.surface}
        strokeWidth="4"
      />
      <Path
        d="M82 157 L77 185 L91 199 L109 177 L113 164"
        fill={bodyColor('legs')}
        stroke={RACING_THEME.surface}
        strokeWidth="4"
      />
      <Path
        d="M119 160 L130 184 L118 201 L101 181"
        fill={bodyColor('legs')}
        stroke={RACING_THEME.surface}
        strokeWidth="4"
      />
      <Circle cx="91" cy="187" r="11" fill={bodyColor('knees')} stroke={RACING_THEME.surface} strokeWidth="3" />
      <Circle cx="126" cy="185" r="11" fill={bodyColor('knees')} stroke={RACING_THEME.surface} strokeWidth="3" />
      <Path d="M77 198 L99 199 L102 214 L69 214 Z" fill={bodyColor('feet')} stroke={RACING_THEME.surface} strokeWidth="3" />
      <Path d="M110 199 L129 197 L145 211 L111 214 Z" fill={bodyColor('feet')} stroke={RACING_THEME.surface} strokeWidth="3" />

      <Circle cx="290" cy="183" r="34" fill={RACING_THEME.background} stroke={bikeColor} strokeWidth="8" />
      <Circle cx="398" cy="183" r="34" fill={RACING_THEME.background} stroke={bikeColor} strokeWidth="8" />
      <Circle cx="290" cy="183" r="5" fill={bikeColor} />
      <Circle cx="398" cy="183" r="5" fill={bikeColor} />
      <Path
        d="M290 183 L324 132 L365 183 L331 183 L310 153 L355 151 L382 183"
        fill="none"
        stroke={bikeColor}
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <Path
        d="M320 129 Q333 113 357 123 L373 139 L346 151 L317 145 Z"
        fill={bikeColor}
        stroke={RACING_THEME.surface}
        strokeWidth="4"
      />
      <Path d="M308 125 L330 119 L317 111 L297 116 Z" fill={RACING_THEME.textMuted} />
      <Path d="M358 124 L380 119 L389 126 L367 133 Z" fill={RACING_THEME.textMuted} />
      <Path d="M380 132 L398 181" stroke={RACING_THEME.textMuted} strokeWidth="6" />
      <Ellipse cx="337" cy="169" rx="18" ry="12" fill={bikeColor} stroke={RACING_THEME.surface} strokeWidth="3" />
      <Path d="M383 125 L397 114 L411 116" fill="none" stroke={RACING_THEME.textMuted} strokeWidth="4" strokeLinecap="round" />
      <Path d="M315 122 L307 105 L321 99" fill="none" stroke={RACING_THEME.textMuted} strokeWidth="4" strokeLinecap="round" />
      <Line x1="315" y1="154" x2="351" y2="154" stroke={RACING_THEME.surface} strokeWidth="4" />
      <SvgText
        x="108"
        y="238"
        fill={RACING_THEME.textSecondary}
        fontSize="11"
        fontWeight="700"
        textAnchor="middle"
      >
        RIDER
      </SvgText>
      <SvgText
        x="344"
        y="238"
        fill={RACING_THEME.textSecondary}
        fontSize="11"
        fontWeight="700"
        textAnchor="middle"
      >
        MOTORCYCLE
      </SvgText>
    </Svg>
  );
}

export default function RideBetterScreen() {
  const { width, height } = useAppCanvasDimensions();
  const isCompactPhone = Math.min(width, height) <= 430;
  const [checkedTips, setCheckedTips] = useState<Set<string>>(() => new Set());
  const [quizVisible, setQuizVisible] = useState(false);
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizAnswers, setQuizAnswers] = useState<number[]>([]);
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [shuffledQuiz, setShuffledQuiz] = useState<QuizQuestion[]>([]);
  const [tipReference, setTipReference] = useState<SafetyReference | null>(null);
  const [activeSafetySectionIndex, setActiveSafetySectionIndex] = useState(0);
  const [activeTipIndex, setActiveTipIndex] = useState(0);

  const quizScore = quizAnswers.reduce(
    (score, answer, index) =>
      answer === shuffledQuiz[index]?.correctIndex ? score + 1 : score,
    0
  );
  const quizPassed = quizScore >= 35;

  const openQuiz = () => {
    setQuizIndex(0);
    setQuizAnswers([]);
    setQuizSubmitted(false);
    setShuffledQuiz(shuffleQuizQuestions());
    setQuizVisible(true);
  };

  const closeQuiz = () => {
    setQuizVisible(false);
  };

  const chooseAnswer = (answerIndex: number) => {
    setQuizAnswers((current) => {
      const next = [...current];
      next[quizIndex] = answerIndex;
      return next;
    });
  };

  const quizQuestion = shuffledQuiz[quizIndex];
  const selectedAnswer = quizAnswers[quizIndex];
  const totalSafetyTips = SAFETY_SECTIONS.reduce(
    (total, section) => total + section.tips.length,
    0
  );
  const coveredParts = new Set<SafetyBodyPart>();

  SAFETY_SECTIONS.forEach((section) => {
    section.tips.forEach((tip) => {
      if (checkedTips.has(`${section.title}:${tip}`)) {
        getSafetyBodyParts(tip).forEach((part) => coveredParts.add(part));
      }
    });
  });
  const activeSafetySection =
    SAFETY_SECTIONS[activeSafetySectionIndex] ?? SAFETY_SECTIONS[0];
  const activeTipIndexForSection = Math.min(
    activeTipIndex,
    Math.max(0, activeSafetySection.tips.length - 1)
  );

  const toggleSafetyTip = (tipId: string) => {
    setCheckedTips((current) => {
      const next = new Set(current);
      if (next.has(tipId)) {
        next.delete(tipId);
      } else {
        next.add(tipId);
      }
      return next;
    });
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />
      <ImageBackground
        source={require('../../assets/images/wreckless-skills-safety.jpeg')}
        style={styles.background}
        resizeMode="cover"
      >
        <ScrollView
          scrollEnabled={!isCompactPhone}
          contentContainerStyle={[styles.content, isCompactPhone && styles.compactContent]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.pageHeaderRow}>
            <View style={[styles.pageTitleCard, isCompactPhone && styles.compactPageTitleCard]}>
              <Text style={styles.eyebrow}>RIDER GUIDANCE</Text>
              <Text style={styles.pageTitle}>Safety</Text>
            </View>
            <AccessibilityModeButton />
          </View>

          <View style={[styles.coverageCard, isCompactPhone && styles.compactCoverageCard]}>
            <View style={styles.coverageHeading}>
              <Text style={styles.coverageTitle}>Your Safety Coverage</Text>
              <Text style={styles.coverageCount}>
                {checkedTips.size}/{totalSafetyTips}
              </Text>
            </View>
            {!isCompactPhone && <SafetyCoverageFigure coveredParts={coveredParts} />}
            {!isCompactPhone && <View style={styles.coverageLegend}>
                <View style={[styles.coverageLegendSwatch, styles.coverageLegendYellow]} />
              <Text style={styles.coverageLegendText}>
                  Yellow = covered
              </Text>
                <View style={[styles.coverageLegendSwatch, styles.coverageLegendRed]} />
                <Text style={styles.coverageLegendText}>Red = vulnerable</Text>
            </View>}
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Pass safety quiz for 1 month free premium"
            onPress={openQuiz}
            style={[styles.quizButton, isCompactPhone && styles.compactQuizButton]}
          >
            <Text style={[styles.quizButtonText, isCompactPhone && styles.compactQuizButtonText]}>
              Pass Safety Quiz for 1 Month Free Premium
            </Text>
          </Pressable>

          {isCompactPhone && (
            <View style={styles.compactSafetyPager}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Previous safety topic"
                disabled={activeSafetySectionIndex === 0}
                onPress={() => {
                  setActiveSafetySectionIndex((index) => Math.max(0, index - 1));
                  setActiveTipIndex(0);
                }}
              >
                <Ionicons
                  name="chevron-back"
                  size={20}
                  color={activeSafetySectionIndex === 0 ? RACING_THEME.textMuted : RACING_THEME.accent}
                />
              </Pressable>
              <Text style={styles.compactSafetyPagerText}>
                TOPIC {activeSafetySectionIndex + 1} OF {SAFETY_SECTIONS.length}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Next safety topic"
                disabled={activeSafetySectionIndex >= SAFETY_SECTIONS.length - 1}
                onPress={() => {
                  setActiveSafetySectionIndex((index) => Math.min(SAFETY_SECTIONS.length - 1, index + 1));
                  setActiveTipIndex(0);
                }}
              >
                <Ionicons
                  name="chevron-forward"
                  size={20}
                  color={activeSafetySectionIndex >= SAFETY_SECTIONS.length - 1 ? RACING_THEME.textMuted : RACING_THEME.accent}
                />
              </Pressable>
            </View>
          )}

          {(isCompactPhone ? [activeSafetySection] : SAFETY_SECTIONS).map((section) => (
            <View key={section.title} style={[styles.sectionCard, isCompactPhone && styles.compactSectionCard]}>
              <Text style={[styles.sectionTitle, isCompactPhone && styles.compactSectionTitle]}>{section.title}</Text>
              {(isCompactPhone ? [section.tips[activeTipIndexForSection]] : section.tips).map((tip, index) => {
                const critical = isLifeSavingTip(tip);
                const displayTipIndex = isCompactPhone ? activeTipIndexForSection : index;
                const tipId = `${section.title}:${tip}`;
                const isChecked = checkedTips.has(tipId);
                return (
                  <View
                    key={tip}
                    style={[
                      styles.tipRow,
                      isCompactPhone && styles.compactTipRow,
                      critical && styles.criticalTipRow,
                      isChecked && styles.checkedTipRow,
                    ]}
                  >
                    <View style={[
                      styles.tipNumber,
                      critical && styles.criticalTipNumber,
                    ]}>
                      <Text style={styles.tipNumberText}>{displayTipIndex + 1}</Text>
                    </View>
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityLabel={`${section.title}: ${tip}`}
                      accessibilityState={{ checked: isChecked }}
                      onPress={() => toggleSafetyTip(tipId)}
                      style={[
                        styles.tipCheckbox,
                        isChecked && styles.tipCheckboxChecked,
                      ]}
                    >
                      {isChecked && (
                        <Ionicons name="checkmark" size={18} color={RACING_THEME.background} />
                      )}
                    </Pressable>
                    <View style={styles.tipCopy}>
                      {critical && (
                        <Text style={styles.criticalLabel}>LIFE-SAVING PRIORITY</Text>
                      )}
                      <Text style={[
                        styles.tipText,
                        critical && styles.criticalTipText,
                      ]}>
                        {tip}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`More information about: ${tip}`}
                      onPress={() =>
                        setTipReference(getSafetyReference(section.title, tip))
                      }
                      style={styles.tipHelpButton}
                    >
                      <Ionicons name="help" size={17} color={RACING_THEME.background} />
                    </Pressable>
                  </View>
                );
              })}
              {isCompactPhone && section.tips.length > 1 && (
                <View style={styles.compactTipPager}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Previous tip"
                    disabled={activeTipIndexForSection === 0}
                    onPress={() => setActiveTipIndex((index) => Math.max(0, index - 1))}
                  >
                    <Ionicons
                      name="chevron-back"
                      size={20}
                      color={activeTipIndexForSection === 0 ? RACING_THEME.textMuted : RACING_THEME.accent}
                    />
                  </Pressable>
                  <Text style={styles.compactSafetyPagerText}>
                    TIP {activeTipIndexForSection + 1} OF {section.tips.length}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Next tip"
                    disabled={activeTipIndexForSection >= section.tips.length - 1}
                    onPress={() => setActiveTipIndex((index) => Math.min(section.tips.length - 1, index + 1))}
                  >
                    <Ionicons
                      name="chevron-forward"
                      size={20}
                      color={activeTipIndexForSection >= section.tips.length - 1 ? RACING_THEME.textMuted : RACING_THEME.accent}
                    />
                  </Pressable>
                </View>
              )}
            </View>
          ))}
        </ScrollView>
      </ImageBackground>

      <Modal
        visible={tipReference !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setTipReference(null)}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close tip reference"
          onPress={() => setTipReference(null)}
          style={styles.tipReferenceBackdrop}
        >
          {tipReference && (
            <Pressable
              accessibilityRole="summary"
              onPress={() => undefined}
              style={styles.tipReferenceCard}
            >
              <View style={styles.tipReferenceHeader}>
                <Text style={styles.tipReferenceTitle}>{tipReference.title}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close reference"
                  onPress={() => setTipReference(null)}
                  style={styles.tipReferenceClose}
                >
                  <Ionicons name="close" size={20} color={RACING_THEME.text} />
                </Pressable>
              </View>
              <ScrollView
                style={styles.tipReferenceScroll}
                contentContainerStyle={styles.tipReferenceScrollContent}
                showsVerticalScrollIndicator={false}
              >
                {tipReference.photo && (
                  <>
                    <Image
                      source={tipReference.photo}
                      style={styles.tipReferencePhoto}
                      resizeMode="contain"
                      accessible
                      accessibilityLabel={tipReference.photoAlt || tipReference.visualLabel}
                    />
                    {tipReference.photoCredit && tipReference.photoSourceUrl && (
                      <Pressable
                        accessibilityRole="link"
                        onPress={() => {
                          const sourceUrl = tipReference.photoSourceUrl;
                          if (sourceUrl) {
                            void Linking.openURL(sourceUrl).catch((error: unknown) => {
                              console.error('Could not open photo attribution:', error);
                              Alert.alert('Could not open photo credit', 'Please try again.');
                            });
                          }
                        }}
                        style={styles.photoCreditLink}
                      >
                        <Text style={styles.photoCreditText}>
                          Photo: {tipReference.photoCredit}
                          {tipReference.photoTitle ? ` — ${tipReference.photoTitle}` : ''} · source
                        </Text>
                      </Pressable>
                    )}
                    {tipReference.photoLicenseName && tipReference.photoLicenseUrl && (
                      <Pressable
                        accessibilityRole="link"
                        onPress={() => {
                          const licenseUrl = tipReference.photoLicenseUrl;
                          if (licenseUrl) {
                            void Linking.openURL(licenseUrl).catch((error: unknown) => {
                              console.error('Could not open photo license:', error);
                              Alert.alert('Could not open photo license', 'Please try again.');
                            });
                          }
                        }}
                        style={styles.photoCreditLink}
                      >
                        <Text style={styles.photoCreditText}>
                          License: {tipReference.photoLicenseName}
                        </Text>
                      </Pressable>
                    )}
                  </>
                )}
                {(tipReference.isCertificationLabel ||
                  tipReference.isNeckBrace ||
                  !tipReference.photo) && (
                  <View
                    style={styles.tipReferenceVisual}
                    accessibilityLabel={tipReference.visualLabel}
                    accessibilityRole="image"
                  >
                    {tipReference.isCertificationLabel ? (
                  <View style={styles.certificationLabel}>
                    <View style={styles.certificationMark}>
                      <Text style={styles.certificationDot}>DOT</Text>
                    </View>
                    <Text style={styles.certificationCopy}>FMVSS NO. 218</Text>
                    <Text style={styles.certificationCopy}>CERTIFIED</Text>
                    <Text style={styles.certificationCaption}>EXAMPLE MARK — CHECK BACK OF HELMET</Text>
                  </View>
                    ) : tipReference.isNeckBrace ? (
                      <View style={styles.neckBraceIllustration}>
                        <Ionicons name="body" size={112} color={RACING_THEME.text} />
                        <View style={styles.neckBraceRing} />
                        <Text style={styles.illustrationCaption}>
                          NECK BRACE + CHEST PROTECTOR
                        </Text>
                      </View>
                    ) : (
                      <View style={styles.topicIllustration}>
                        <Ionicons name={tipReference.icon} size={86} color={RACING_THEME.accent} />
                        <Text style={styles.illustrationCaption}>
                          {tipReference.visualLabel.toUpperCase()}
                        </Text>
                      </View>
                    )}
                  </View>
                )}
                <Text style={styles.tipReferenceDetail}>{tipReference.detail}</Text>
                <Text style={styles.tipReferenceDisclaimer}>
                    {tipReference.isCertificationLabel
                      ? 'Example marking only, not a real certification label. Confirm certification on the helmet itself.'
                      : tipReference.isNeckBrace
                        ? 'Illustration only. Fit the specific brace and chest protector according to their manufacturers’ instructions.'
                        : tipReference.photo
                          ? 'Reference photo for context; it does not certify a specific product or guarantee safety.'
                          : 'Topic illustration, not a photograph. Follow local rules, track instructions, and equipment manufacturers’ guidance.'}
                </Text>
                <Pressable
                  accessibilityRole="link"
                  onPress={() => {
                    void Linking.openURL(tipReference.sourceUrl).catch((error: unknown) => {
                      console.error('Could not open safety reference:', error);
                      Alert.alert('Could not open reference', 'Please try again or search for the official source.');
                    });
                  }}
                  style={styles.tipReferenceLink}
                >
                  <Ionicons name="open-outline" size={17} color={RACING_THEME.background} />
                  <Text style={styles.tipReferenceLinkText}>Open helpful reference</Text>
                </Pressable>
              </ScrollView>
            </Pressable>
          )}
        </Pressable>
      </Modal>

      <Modal
        visible={quizVisible}
        animationType="slide"
        onRequestClose={closeQuiz}
      >
        <SafeAreaView style={styles.quizModal}>
          <View style={styles.quizHeader}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close safety quiz"
              onPress={closeQuiz}
              style={styles.quizCloseButton}
            >
              <Text style={styles.quizCloseText}>Close</Text>
            </Pressable>
            <Text style={styles.quizHeaderTitle}>Safety Quiz</Text>
            <Text style={styles.quizProgress}>
              {quizSubmitted ? `${quizScore}/40` : `${quizIndex + 1}/40`}
            </Text>
          </View>

          {quizSubmitted ? (
            <View style={styles.quizResult}>
              <Text style={quizPassed ? styles.quizPassTitle : styles.quizFailTitle}>
                {quizPassed ? 'QUIZ PASSED' : 'NOT QUITE'}
              </Text>
              <Text style={styles.quizScore}>
                {quizScore} out of 40 correct
              </Text>
              <Text style={styles.quizResultText}>
                {quizPassed
                  ? 'You passed with 35 or more correct answers. This result is ready to award 1 month of free premium when the subscription reward is connected.'
                  : 'A passing score requires 35 out of 40 correct answers. Review the safety tips and try again.'}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={openQuiz}
                style={styles.quizActionButton}
              >
                <Text style={styles.quizActionText}>
                  {quizPassed ? 'Retake Quiz' : 'Try Again'}
                </Text>
              </Pressable>
            </View>
          ) : (
            <ScrollView contentContainerStyle={styles.quizContent}>
              <Text style={styles.quizQuestionNumber}>
                Question {quizIndex + 1}
              </Text>
              <Text style={styles.quizQuestion}>
                {quizQuestion?.question}
              </Text>

              {quizQuestion?.options.map((answer, answerIndex) => (
                <Pressable
                  key={answer}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selectedAnswer === answerIndex }}
                  onPress={() => chooseAnswer(answerIndex)}
                  style={[
                    styles.quizAnswer,
                    selectedAnswer === answerIndex && styles.quizAnswerSelected,
                  ]}
                >
                  <View style={[
                    styles.quizAnswerDot,
                    selectedAnswer === answerIndex && styles.quizAnswerDotSelected,
                  ]} />
                  <Text style={[
                    styles.quizAnswerText,
                    selectedAnswer === answerIndex && styles.quizAnswerTextSelected,
                  ]}>
                    {answer}
                  </Text>
                </Pressable>
              ))}

              <View style={styles.quizNavigation}>
                <Pressable
                  accessibilityRole="button"
                  disabled={quizIndex === 0}
                  onPress={() => setQuizIndex((current) => current - 1)}
                  style={[
                    styles.quizNavButton,
                    quizIndex === 0 && styles.quizNavButtonDisabled,
                  ]}
                >
                  <Text style={styles.quizNavText}>Previous</Text>
                </Pressable>

                {quizIndex < 39 ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setQuizIndex((current) => current + 1)}
                    style={[styles.quizNavButton, styles.floatingQuizNextButton]}
                  >
                    <Text style={[styles.quizNavText, styles.floatingQuizNextText]}>Next</Text>
                  </Pressable>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setQuizSubmitted(true)}
                    style={styles.quizSubmitButton}
                  >
                    <Text style={styles.quizSubmitText}>Submit Quiz</Text>
                  </Pressable>
                )}
              </View>
            </ScrollView>
          )}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: RACING_THEME.background,
  },
  background: {
    flex: 1,
  },
  content: {
    minHeight: '100%',
    paddingHorizontal: 16,
    paddingBottom: 32,
  },
  compactContent: {
    paddingHorizontal: 10,
    paddingBottom: 4,
  },
  header: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 8,
  },
  compactHeader: {
    paddingTop: 1,
  },
  headerLogo: {
    width: '92%',
    height: 118,
  },
  compactHeaderLogo: {
    height: 68,
  },
  pageHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pageTitleCard: {
    flex: 1,
    alignSelf: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  compactPageTitleCard: {
    marginBottom: 4,
  },
  eyebrow: {
    color: RACING_THEME.accent,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.8,
  },
  pageTitle: {
    marginTop: 2,
    color: RACING_THEME.text,
    fontFamily: RACING_FONT.display,
    fontSize: 28,
    fontWeight: '900',
  },
  coverageCard: {
    marginBottom: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: RACING_THEME.border,
    borderRadius: 16,
    backgroundColor: RACING_THEME.surface,
  },
  compactCoverageCard: {
    marginBottom: 6,
    padding: 8,
    borderRadius: 10,
  },
  coverageHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  compactSafetyPager: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
  },
  compactSafetyPagerText: {
    color: RACING_THEME.textSecondary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  compactTipPager: {
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
  },
  coverageTitle: {
    color: RACING_THEME.text,
    fontFamily: RACING_FONT.display,
    fontSize: 17,
    fontWeight: '900',
  },
  coverageCount: {
    color: RACING_THEME.accent,
    fontSize: 15,
    fontWeight: '900',
  },
  coverageLegend: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 7,
  },
  coverageLegendSwatch: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  coverageLegendYellow: {
    backgroundColor: RACING_THEME.accent,
  },
  coverageLegendRed: {
    backgroundColor: RACING_THEME.primary,
  },
  coverageLegendText: {
    flex: 1,
    color: RACING_THEME.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  sectionCard: {
    marginBottom: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: RACING_THEME.border,
    borderRadius: 16,
    backgroundColor: RACING_THEME.surface,
  },
  compactSectionCard: {
    marginBottom: 0,
    padding: 8,
    borderRadius: 10,
  },
  sectionTitle: {
    marginBottom: 12,
    color: RACING_THEME.accent,
    fontFamily: RACING_FONT.display,
    fontSize: 18,
    fontWeight: '900',
  },
  compactSectionTitle: {
    marginBottom: 4,
    fontSize: 15,
  },
  tipRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    marginBottom: 10,
    paddingVertical: 5,
  },
  compactTipRow: {
    gap: 6,
    marginBottom: 4,
    paddingVertical: 2,
  },
  criticalTipRow: {
    paddingHorizontal: 10,
    paddingVertical: 11,
    marginHorizontal: -4,
    marginBottom: 12,
    borderWidth: 2,
    borderColor: RACING_THEME.accent,
    borderRadius: 12,
    backgroundColor: RACING_THEME.surface,
  },
  tipNumber: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
    backgroundColor: RACING_THEME.accent,
  },
  criticalTipNumber: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: RACING_THEME.accent,
  },
  tipNumberText: {
    color: RACING_THEME.text,
    fontSize: 11,
    fontWeight: '900',
  },
  tipCheckbox: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: RACING_THEME.textSecondary,
    borderRadius: 7,
    backgroundColor: RACING_THEME.background,
  },
  tipCheckboxChecked: {
    borderColor: RACING_THEME.accent,
    backgroundColor: RACING_THEME.accent,
  },
  checkedTipRow: {
    borderRadius: 10,
    backgroundColor: RACING_THEME.primarySoft,
  },
  tipCopy: {
    flex: 1,
  },
  tipHelpButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
    borderRadius: 16,
    backgroundColor: RACING_THEME.accent,
  },
  criticalLabel: {
    marginBottom: 4,
    color: RACING_THEME.accent,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
  },
  tipText: {
    color: RACING_THEME.text,
    fontSize: 13,
    lineHeight: 20,
  },
  criticalTipText: {
    color: RACING_THEME.text,
    fontSize: 14,
    lineHeight: 21,
    fontWeight: '800',
  },
  tipReferenceBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
  },
  tipReferenceCard: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '82%',
    padding: 14,
    borderWidth: 2,
    borderColor: RACING_THEME.accent,
    borderRadius: 18,
    backgroundColor: RACING_THEME.surface,
  },
  tipReferenceScroll: {
    flexShrink: 1,
  },
  tipReferenceScrollContent: {
    paddingBottom: 4,
  },
  tipReferenceHeader: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tipReferenceTitle: {
    flex: 1,
    color: RACING_THEME.text,
    fontFamily: RACING_FONT.display,
    fontSize: 17,
    fontWeight: '900',
  },
  tipReferenceClose: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tipReferenceVisual: {
    width: '100%',
    minHeight: 150,
    marginTop: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: RACING_THEME.background,
  },
  tipReferencePhoto: {
    width: '100%',
    height: 190,
    marginTop: 6,
    borderRadius: 12,
    backgroundColor: RACING_THEME.text,
  },
  photoCreditLink: {
    alignSelf: 'flex-start',
    marginTop: 5,
    paddingVertical: 2,
  },
  photoCreditText: {
    color: RACING_THEME.textSecondary,
    fontSize: 10,
    lineHeight: 14,
    textDecorationLine: 'underline',
  },
  certificationLabel: {
    width: 218,
    minHeight: 128,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
    borderWidth: 3,
    borderColor: RACING_THEME.text,
    borderRadius: 9,
    backgroundColor: RACING_THEME.text,
  },
  certificationDot: {
    color: RACING_THEME.text,
    fontSize: 30,
    lineHeight: 32,
    fontWeight: '900',
    letterSpacing: 1,
  },
  certificationMark: {
    minWidth: 86,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
    paddingHorizontal: 10,
    borderWidth: 3,
    borderColor: '#000000',
    borderRadius: 30,
  },
  certificationCopy: {
    color: RACING_THEME.text,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1,
  },
  certificationCaption: {
    marginTop: 6,
    color: RACING_THEME.textMuted,
    fontSize: 8,
    fontWeight: '800',
    textAlign: 'center',
  },
  neckBraceIllustration: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  neckBraceRing: {
    position: 'absolute',
    top: 42,
    width: 58,
    height: 28,
    borderWidth: 5,
    borderColor: RACING_THEME.accent,
    borderRadius: 20,
  },
  topicIllustration: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 12,
  },
  illustrationCaption: {
    color: RACING_THEME.accent,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
    textAlign: 'center',
  },
  tipReferenceDetail: {
    marginTop: 12,
    color: RACING_THEME.text,
    fontSize: 14,
    lineHeight: 21,
  },
  tipReferenceDisclaimer: {
    marginTop: 8,
    color: RACING_THEME.textSecondary,
    fontSize: 11,
    lineHeight: 16,
  },
  tipReferenceLink: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 12,
    borderRadius: 12,
    backgroundColor: RACING_THEME.primary,
  },
  tipReferenceLinkText: {
    color: RACING_THEME.text,
    fontFamily: RACING_FONT.display,
    fontSize: 14,
    fontWeight: '900',
  },
  quizButton: {
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    paddingHorizontal: 16,
    borderWidth: 2,
    borderColor: RACING_THEME.accent,
    borderRadius: 14,
    backgroundColor: RACING_THEME.primary,
  },
  compactQuizButton: {
    minHeight: 40,
    marginBottom: 4,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  quizButtonText: {
    color: RACING_THEME.text,
    fontSize: 16,
    fontWeight: '900',
    textAlign: 'center',
  },
  compactQuizButtonText: {
    fontSize: 12,
  },
  quizModal: {
    flex: 1,
    backgroundColor: RACING_THEME.background,
  },
  quizHeader: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: RACING_THEME.border,
  },
  quizCloseButton: {
    minWidth: 54,
    minHeight: 44,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  quizCloseText: {
    color: RACING_THEME.text,
    fontSize: 14,
    fontWeight: '800',
  },
  quizHeaderTitle: {
    color: RACING_THEME.accent,
    fontFamily: RACING_FONT.display,
    fontSize: 17,
    fontWeight: '900',
  },
  quizProgress: {
    minWidth: 54,
    color: RACING_THEME.text,
    fontSize: 14,
    fontWeight: '900',
    textAlign: 'right',
  },
  quizContent: {
    padding: 16,
    paddingBottom: 36,
  },
  quizQuestionNumber: {
    color: RACING_THEME.accent,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1,
  },
  quizQuestion: {
    marginTop: 8,
    marginBottom: 18,
    color: RACING_THEME.text,
    fontSize: 21,
    lineHeight: 29,
    fontWeight: '900',
  },
  quizAnswer: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
    paddingHorizontal: 14,
    borderWidth: 2,
    borderColor: RACING_THEME.border,
    borderRadius: 12,
    backgroundColor: RACING_THEME.surface,
  },
  quizAnswerSelected: {
    borderColor: RACING_THEME.accent,
    backgroundColor: RACING_THEME.surface,
  },
  quizAnswerDot: {
    width: 18,
    height: 18,
    borderWidth: 2,
    borderColor: RACING_THEME.text,
    borderRadius: 9,
  },
  quizAnswerDotSelected: {
    borderWidth: 5,
    borderColor: RACING_THEME.accent,
  },
  quizAnswerText: {
    flex: 1,
    color: RACING_THEME.text,
    fontSize: 15,
    lineHeight: 20,
  },
  quizAnswerTextSelected: {
    color: RACING_THEME.text,
    fontWeight: '900',
  },
  quizNavigation: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 12,
  },
  quizNavButton: {
    flex: 1,
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: RACING_THEME.accent,
    borderRadius: 12,
  },
  quizNavButtonDisabled: {
    opacity: 0.35,
  },
  quizNavText: {
    color: RACING_THEME.text,
    fontSize: 15,
    fontWeight: '900',
  },
  floatingQuizNextButton: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    borderColor: 'transparent',
    borderRadius: 0,
  },
  floatingQuizNextText: {
    color: RACING_THEME.accent,
  },
  quizSubmitButton: {
    flex: 1,
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: RACING_THEME.primary,
  },
  quizSubmitText: {
    color: RACING_THEME.text,
    fontSize: 15,
    fontWeight: '900',
  },
  quizResult: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  quizPassTitle: {
    color: RACING_THEME.accent,
    fontFamily: RACING_FONT.display,
    fontSize: 28,
    fontWeight: '900',
  },
  quizFailTitle: {
    color: RACING_THEME.text,
    fontFamily: RACING_FONT.display,
    fontSize: 28,
    fontWeight: '900',
  },
  quizScore: {
    marginTop: 10,
    color: RACING_THEME.text,
    fontSize: 20,
    fontWeight: '900',
  },
  quizResultText: {
    marginTop: 14,
    color: RACING_THEME.text,
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
  },
  quizActionButton: {
    minWidth: 180,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 24,
    borderRadius: 12,
    backgroundColor: RACING_THEME.primary,
  },
  quizActionText: {
    color: RACING_THEME.text,
    fontFamily: RACING_FONT.display,
    fontSize: 16,
    fontWeight: '900',
  },
});
