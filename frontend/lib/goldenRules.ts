import type { Ionicons } from '@expo/vector-icons';

// The Golden Rules: short, memorable, conservative safety rules shown at the
// top of the Safety screen, rotated on the Ride screen, and checked by
// "Prove it". General riding-safety guidance only — not medical advice.
// Source keys point at SKILL_SOURCES in lib/rideBetterSkills.ts.

export type GoldenRuleId =
  | 'walk-it'
  | 'never-alone'
  | 'full-gear'
  | 'clear-landing'
  | 'build-speed'
  | 'smooth-throttle'
  | 'eyes-landing'
  | 'bike-check'
  | 'quit-fresh'
  | 'rider-down';

export type GoldenRule = {
  id: GoldenRuleId;
  headline: string;
  why: string;
  icon: keyof typeof Ionicons.glyphMap;
  sources: string[];
};

export const GOLDEN_RULES: GoldenRule[] = [
  {
    id: 'walk-it',
    headline: 'Walk the jump first',
    why: 'Check the takeoff, the landing and the run-out on foot before you ever ride it.',
    icon: 'footsteps',
    sources: ['msf', 'jump'],
  },
  {
    id: 'never-alone',
    headline: 'Never ride alone',
    why: 'Bring a buddy, and tell someone where you are riding and when you will be back.',
    icon: 'people',
    sources: ['msf'],
  },
  {
    id: 'full-gear',
    headline: 'Full gear every ride',
    why: 'DOT, ECE or Snell helmet, goggles, gloves, boots and chest protection — and replace a helmet after a hard hit.',
    icon: 'shield-checkmark',
    sources: ['msf', 'helmets'],
  },
  {
    id: 'clear-landing',
    headline: 'Clear the landing',
    why: 'Use a spotter so you never jump onto a rider or a fallen bike you cannot see.',
    icon: 'flag',
    sources: ['msf'],
  },
  {
    id: 'build-speed',
    headline: 'Build speed in steps',
    why: 'Roll it first, then add a little speed each pass — never full send a jump you have not hit.',
    icon: 'trending-up',
    sources: ['msf', 'jump'],
  },
  {
    id: 'smooth-throttle',
    headline: "Don't chop the throttle",
    why: 'Stay smooth and steady up the face; snapping off the gas at the lip can drop the front end.',
    icon: 'speedometer',
    sources: ['jump'],
  },
  {
    id: 'eyes-landing',
    headline: 'Eyes on the landing',
    why: 'Look where you want to go, not at the lip or your front wheel — the bike follows your eyes.',
    icon: 'eye',
    sources: ['msf', 'jump'],
  },
  {
    id: 'bike-check',
    headline: 'Check your bike first',
    why: 'Brakes work, throttle snaps back, chain and tires are good — before every ride, like the MSF T-CLOCS check.',
    icon: 'construct',
    sources: ['tclocs'],
  },
  {
    id: 'quit-fresh',
    headline: "Quit while you're fresh",
    why: 'Tired riders make mistakes, so end the session before your arms and focus fade.',
    icon: 'battery-half',
    sources: ['msf'],
  },
  {
    id: 'rider-down',
    headline: 'Rider down? Call 911',
    why: 'If the neck or back may be hurt, do not move them or take off the helmet — keep them still and get help.',
    icon: 'medkit',
    sources: ['spinalFirstAid'],
  },
];

export const GOLDEN_RULE_IDS = GOLDEN_RULES.map((rule) => rule.id);

export function getGoldenRule(id: GoldenRuleId) {
  return GOLDEN_RULES.find((rule) => rule.id === id) ?? GOLDEN_RULES[0];
}

export function getGoldenRuleNumber(id: GoldenRuleId) {
  return GOLDEN_RULES.findIndex((rule) => rule.id === id) + 1;
}

// "Prove it" scenarios: the rider taps the rule that fits. Each scenario
// answers to exactly one rule; wrong options are drawn from other rules.
export type RuleScenario = {
  ruleId: GoldenRuleId;
  prompt: string;
};

export const RULE_SCENARIOS: RuleScenario[] = [
  { ruleId: 'walk-it', prompt: 'You pull up to a jump you have never seen before. What comes first?' },
  { ruleId: 'walk-it', prompt: 'The track crew just reshaped the big double overnight. Before your first lap at it, you…' },
  { ruleId: 'never-alone', prompt: 'Your buddy bailed, but you want to hit the trails out past cell service today.' },
  { ruleId: 'never-alone', prompt: 'You are heading out solo to the back pasture jumps. Nobody at home knows.' },
  { ruleId: 'full-gear', prompt: 'It is hot and it is only a quick ride. You are thinking about skipping the boots and chest protector.' },
  { ruleId: 'full-gear', prompt: 'You hit your head hard in a crash yesterday. The helmet looks fine from the outside.' },
  { ruleId: 'clear-landing', prompt: 'The landing is blind from the takeoff and your friend went over a minute ago.' },
  { ruleId: 'build-speed', prompt: 'First time at a big tabletop and your friend yells "just send it!"' },
  { ruleId: 'build-speed', prompt: 'The app says about 30 mph. You have never hit this jump before.' },
  { ruleId: 'smooth-throttle', prompt: 'Halfway up the face you get nervous and want to let off the gas.' },
  { ruleId: 'eyes-landing', prompt: 'In the air you catch yourself staring down at your front wheel.' },
  { ruleId: 'bike-check', prompt: 'The bike sat all winter. You roll it out of the shed and want to go straight to the jumps.' },
  { ruleId: 'bike-check', prompt: 'You twist the throttle with the engine off and it is slow to snap back.' },
  { ruleId: 'quit-fresh', prompt: 'It is your 20th lap, your arms are pumped and you want "one more" big one.' },
  { ruleId: 'rider-down', prompt: 'Your friend crashed hard, is lying still and says his neck hurts.' },
  { ruleId: 'rider-down', prompt: 'A rider went down hard and his back hurts. Someone wants to sit him up and pull his helmet off.' },
];
