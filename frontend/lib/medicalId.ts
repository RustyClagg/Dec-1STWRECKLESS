import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Medical ID shown to paramedics after a crash.
 *
 * Stored only on this device (AsyncStorage). It is never sent to the backend.
 * AsyncStorage is used instead of expo-secure-store because Medical ID must be
 * readable instantly in an emergency and secure-store has no web support.
 */
export interface MedicalId {
  name: string;
  dateOfBirth: string; // free text, ideally YYYY-MM-DD or MM/DD/YYYY
  bloodType: string;
  allergies: string;
  medications: string;
  conditions: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  notes: string;
  updatedAt?: number;
}

export const EMPTY_MEDICAL_ID: MedicalId = {
  name: '',
  dateOfBirth: '',
  bloodType: '',
  allergies: '',
  medications: '',
  conditions: '',
  emergencyContactName: '',
  emergencyContactPhone: '',
  notes: '',
};

const MEDICAL_ID_STORAGE_KEY = 'wreckless_medical_id_v1';
const ANDROID_EMERGENCY_NOTE_KEY = 'wreckless_android_emergency_note_seen_v1';

export const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown'] as const;

export async function getMedicalId(): Promise<MedicalId> {
  try {
    const raw = await AsyncStorage.getItem(MEDICAL_ID_STORAGE_KEY);
    if (!raw) {
      return { ...EMPTY_MEDICAL_ID };
    }
    const parsed = JSON.parse(raw) as Partial<MedicalId>;
    return { ...EMPTY_MEDICAL_ID, ...parsed };
  } catch (error) {
    console.error('Could not read Medical ID:', error);
    return { ...EMPTY_MEDICAL_ID };
  }
}

export async function saveMedicalId(medicalId: MedicalId): Promise<MedicalId> {
  const next: MedicalId = { ...medicalId, updatedAt: Date.now() };
  await AsyncStorage.setItem(MEDICAL_ID_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function hasMedicalInfo(medicalId: MedicalId | null | undefined): boolean {
  if (!medicalId) {
    return false;
  }
  return (Object.keys(EMPTY_MEDICAL_ID) as (keyof MedicalId)[]).some((key) => {
    const value = medicalId[key];
    return typeof value === 'string' && value.trim().length > 0;
  });
}

/** Parses YYYY-MM-DD, YYYY/MM/DD or MM/DD/YYYY. Returns null when unknown. */
export function parseDateOfBirth(value: string): Date | null {
  const trimmed = value.trim();
  let match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(trimmed);
  if (match) {
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return Number.isNaN(date.getTime()) ? null : date;
  }
  match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(trimmed);
  if (match) {
    const date = new Date(Number(match[3]), Number(match[1]) - 1, Number(match[2]));
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}

export function ageFromDateOfBirth(value: string, now: Date = new Date()): number | null {
  const dob = parseDateOfBirth(value);
  if (!dob || dob > now) {
    return null;
  }
  let age = now.getFullYear() - dob.getFullYear();
  const hadBirthday =
    now.getMonth() > dob.getMonth() ||
    (now.getMonth() === dob.getMonth() && now.getDate() >= dob.getDate());
  if (!hadBirthday) {
    age -= 1;
  }
  return age >= 0 && age < 130 ? age : null;
}

export async function hasSeenAndroidEmergencyNote(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(ANDROID_EMERGENCY_NOTE_KEY)) === 'true';
  } catch {
    return false;
  }
}

export async function markAndroidEmergencyNoteSeen(): Promise<void> {
  try {
    await AsyncStorage.setItem(ANDROID_EMERGENCY_NOTE_KEY, 'true');
  } catch (error) {
    console.error('Could not save emergency note preference:', error);
  }
}
