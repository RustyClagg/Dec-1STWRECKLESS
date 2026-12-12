import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetchJsonWithBackend, isBackendConfigured } from './appSupport';
import {
  GOLDEN_RULE_IDS,
  RULE_SCENARIOS,
  type GoldenRuleId,
  type RuleScenario,
} from './goldenRules';

// Simple spaced repetition for the Golden Rules, kept in AsyncStorage.
// - "Got it" marks a rule as read (it comes back a little less often).
// - A right answer in "Prove it" locks the rule in.
// - A wrong answer unlocks it and adds a miss, so it comes back more often.
// - Locking in every rule earns the 1-month free Premium reward (the hook
//   the old 40-question safety quiz advertised). The reward is granted by
//   the backend (POST /api/rewards/golden-rules, once per device); until that
//   call succeeds it stays "earned" on the phone and is retried.

const STORAGE_KEY = 'wreckless_golden_rules_v1';
const GEAR_CHECK_KEY = 'wreckless_gear_check_v1';

export type RuleProgressEntry = {
  gotIt: boolean;
  lockedIn: boolean;
  misses: number;
  lastShownAt: number;
};

export type GoldenRulesState = {
  rules: Record<GoldenRuleId, RuleProgressEntry>;
  lastRuleOfTheRide: GoldenRuleId | null;
  rewardEarnedAt: string | null;
  rewardClaimedAt: string | null;
  rewardExpiresAt: string | null;
};

function emptyEntry(): RuleProgressEntry {
  return { gotIt: false, lockedIn: false, misses: 0, lastShownAt: 0 };
}

function emptyState(): GoldenRulesState {
  const rules = {} as Record<GoldenRuleId, RuleProgressEntry>;
  GOLDEN_RULE_IDS.forEach((id) => {
    rules[id] = emptyEntry();
  });
  return {
    rules,
    lastRuleOfTheRide: null,
    rewardEarnedAt: null,
    rewardClaimedAt: null,
    rewardExpiresAt: null,
  };
}

let state: GoldenRulesState = emptyState();
let loaded = false;
let loadPromise: Promise<GoldenRulesState> | null = null;
const listeners = new Set<(next: GoldenRulesState) => void>();

function emit() {
  listeners.forEach((listener) => listener(state));
}

function persist() {
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch((error: unknown) => {
    console.error('Could not save Golden Rules progress:', error);
  });
}

function update(mutator: (draft: GoldenRulesState) => void) {
  const draft: GoldenRulesState = {
    ...state,
    rules: Object.fromEntries(
      Object.entries(state.rules).map(([id, entry]) => [id, { ...entry }])
    ) as Record<GoldenRuleId, RuleProgressEntry>,
  };
  mutator(draft);
  state = draft;
  persist();
  emit();
}

export function loadGoldenRulesProgress(): Promise<GoldenRulesState> {
  if (loaded) return Promise.resolve(state);
  if (!loadPromise) {
    loadPromise = AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        const base = emptyState();
        if (raw) {
          try {
            const parsed = JSON.parse(raw) as Partial<GoldenRulesState>;
            GOLDEN_RULE_IDS.forEach((id) => {
              const saved = parsed.rules?.[id];
              if (saved) base.rules[id] = { ...emptyEntry(), ...saved };
            });
            base.lastRuleOfTheRide = parsed.lastRuleOfTheRide ?? null;
            base.rewardEarnedAt = parsed.rewardEarnedAt ?? null;
            base.rewardClaimedAt = parsed.rewardClaimedAt ?? null;
            base.rewardExpiresAt = parsed.rewardExpiresAt ?? null;
          } catch {
            // Corrupt value: start fresh.
          }
        }
        state = base;
        loaded = true;
        emit();
        return state;
      })
      .catch((error: unknown) => {
        console.error('Could not load Golden Rules progress:', error);
        loaded = true;
        return state;
      });
  }
  return loadPromise;
}

export function useGoldenRulesProgress() {
  const [current, setCurrent] = useState<GoldenRulesState>(state);
  const [isLoaded, setIsLoaded] = useState(loaded);

  useEffect(() => {
    const listener = (next: GoldenRulesState) => {
      setCurrent(next);
      setIsLoaded(true);
    };
    listeners.add(listener);
    void loadGoldenRulesProgress().then(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return { progress: current, isLoaded };
}

export function countLockedIn(progress: GoldenRulesState) {
  return GOLDEN_RULE_IDS.filter((id) => progress.rules[id]?.lockedIn).length;
}

export function markRuleGotIt(id: GoldenRuleId) {
  update((draft) => {
    draft.rules[id].gotIt = true;
  });
}

// Higher weight = more likely to be shown. Unlocked and missed rules first.
function ruleWeight(entry: RuleProgressEntry) {
  if (entry.lockedIn) return 1;
  return 4 + entry.misses * 4 - (entry.gotIt ? 1 : 0);
}

function weightedPick<T>(items: T[], weightOf: (item: T) => number): T {
  const total = items.reduce((sum, item) => sum + weightOf(item), 0);
  let roll = Math.random() * total;
  for (const item of items) {
    roll -= weightOf(item);
    if (roll <= 0) return item;
  }
  return items[items.length - 1];
}

// Picks the rule for this visit to the Ride screen (each app open / each
// return from a scan) and remembers it so the next pick is a different rule.
export function pickRuleOfTheRide(): GoldenRuleId {
  const candidates = GOLDEN_RULE_IDS.filter((id) => id !== state.lastRuleOfTheRide);
  const picked = weightedPick(candidates, (id) => ruleWeight(state.rules[id]));
  update((draft) => {
    draft.lastRuleOfTheRide = picked;
    draft.rules[picked].lastShownAt = Date.now();
  });
  return picked;
}

export type ProveItQuestion = {
  scenario: RuleScenario;
  options: GoldenRuleId[];
};

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[swap]] = [copy[swap], copy[index]];
  }
  return copy;
}

// Three questions, drawn from rules not yet locked in (missed ones first),
// topped up with locked rules once fewer than three remain.
export function buildProveItRound(count = 3): ProveItQuestion[] {
  const unlocked = GOLDEN_RULE_IDS.filter((id) => !state.rules[id].lockedIn);
  const locked = GOLDEN_RULE_IDS.filter((id) => state.rules[id].lockedIn);
  const chosen: GoldenRuleId[] = [];
  const pool = [...unlocked];
  while (chosen.length < count && pool.length > 0) {
    const pick = weightedPick(pool, (id) => ruleWeight(state.rules[id]));
    chosen.push(pick);
    pool.splice(pool.indexOf(pick), 1);
  }
  shuffle(locked).forEach((id) => {
    if (chosen.length < count) chosen.push(id);
  });

  return chosen.map((ruleId) => {
    const scenarios = RULE_SCENARIOS.filter((scenario) => scenario.ruleId === ruleId);
    const scenario = scenarios[Math.floor(Math.random() * scenarios.length)];
    const distractors = shuffle(GOLDEN_RULE_IDS.filter((id) => id !== ruleId)).slice(0, 2);
    return { scenario, options: shuffle([ruleId, ...distractors]) };
  });
}

export function recordProveItAnswer(ruleId: GoldenRuleId, correct: boolean) {
  update((draft) => {
    const entry = draft.rules[ruleId];
    if (correct) {
      entry.lockedIn = true;
    } else {
      entry.lockedIn = false;
      entry.misses += 1;
    }
    const allLocked = GOLDEN_RULE_IDS.every((id) => draft.rules[id].lockedIn);
    if (allLocked && !draft.rewardEarnedAt) {
      draft.rewardEarnedAt = new Date().toISOString();
    }
  });
}

/* ------------------------------------------------------------------ */
/* Premium reward: ask the backend to grant it once all rules are in.  */
/* ------------------------------------------------------------------ */

type RewardResponse = {
  granted: boolean;
  already_claimed?: boolean;
  message: string;
  expires_at?: string | null;
};

let claimInFlight: Promise<boolean> | null = null;

// Returns true once the backend has granted (or already granted) the reward.
// Safe to call repeatedly; does nothing until the reward is earned.
export function claimGoldenRulesReward(deviceId: string): Promise<boolean> {
  if (!state.rewardEarnedAt || state.rewardClaimedAt) {
    return Promise.resolve(Boolean(state.rewardClaimedAt));
  }
  if (!deviceId || !isBackendConfigured) return Promise.resolve(false);
  if (claimInFlight) return claimInFlight;

  claimInFlight = fetchJsonWithBackend<RewardResponse>('/api/rewards/golden-rules', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // The reward was earned with every rule locked in, so claim with all of them.
    body: JSON.stringify({ device_id: deviceId, locked_rule_ids: GOLDEN_RULE_IDS }),
  })
    .then((response) => {
      if (!response.granted && !response.already_claimed) return false;
      update((draft) => {
        draft.rewardClaimedAt = new Date().toISOString();
        draft.rewardExpiresAt = response.expires_at ?? null;
      });
      return true;
    })
    .catch((error: unknown) => {
      console.warn('Golden Rules reward not claimed yet, will retry:', error);
      return false;
    })
    .finally(() => {
      claimInFlight = null;
    });
  return claimInFlight;
}

// Keeps trying to claim an earned reward whenever the screen using it is open,
// then refreshes the subscription so Premium unlocks right away.
export function useGoldenRulesRewardSync(
  progress: GoldenRulesState,
  deviceId: string,
  onClaimed?: () => void | Promise<void>
) {
  const needsClaim = Boolean(progress.rewardEarnedAt) && !progress.rewardClaimedAt;
  useEffect(() => {
    if (!needsClaim || !deviceId) return;
    let cancelled = false;
    void claimGoldenRulesReward(deviceId).then((claimed) => {
      if (claimed && !cancelled && onClaimed) void onClaimed();
    });
    return () => {
      cancelled = true;
    };
  }, [needsClaim, deviceId, onClaimed]);
}

export function rewardStatusText(progress: GoldenRulesState, total: number) {
  if (progress.rewardClaimedAt) {
    if (progress.rewardExpiresAt) {
      const until = new Date(progress.rewardExpiresAt).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
      return `1 month free Premium unlocked — active until ${until}`;
    }
    return '1 month free Premium unlocked';
  }
  if (progress.rewardEarnedAt) {
    return '1 month free Premium earned — it unlocks as soon as you are online';
  }
  return `Lock in all ${total} rules → 1 month free Premium`;
}

/* ------------------------------------------------------------------ */
/* Gear check: a quick, optional tap-to-confirm row. Resets each day.  */
/* ------------------------------------------------------------------ */

function todayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
}

export function useGearCheck() {
  const [checked, setChecked] = useState<string[]>([]);

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(GEAR_CHECK_KEY)
      .then((raw) => {
        if (!mounted || !raw) return;
        const parsed = JSON.parse(raw) as { day?: string; items?: string[] };
        if (parsed.day === todayKey() && Array.isArray(parsed.items)) {
          setChecked(parsed.items);
        }
      })
      .catch(() => undefined);
    return () => {
      mounted = false;
    };
  }, []);

  const toggle = (item: string) => {
    setChecked((current) => {
      const next = current.includes(item)
        ? current.filter((value) => value !== item)
        : [...current, item];
      AsyncStorage.setItem(GEAR_CHECK_KEY, JSON.stringify({ day: todayKey(), items: next })).catch(
        () => undefined
      );
      return next;
    });
  };

  return { checked, toggle };
}
