const SESSIONS_KEY = 'tripsplit_sessions';
const ACTIVE_KEY = 'tripsplit_active';

export interface TripSession {
  tripId: string;
  memberId: string;
}

export function saveTripSession(tripId: string, memberId: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ACTIVE_KEY, JSON.stringify({ tripId, memberId }));
    const raw = localStorage.getItem(SESSIONS_KEY);
    const map: Record<string, string> = raw ? JSON.parse(raw) : {};
    map[tripId] = memberId;
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function getTripMemberId(tripId: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(SESSIONS_KEY);
    if (raw) {
      const map: Record<string, string> = JSON.parse(raw);
      if (map[tripId]) return map[tripId];
    }
    const activeRaw = localStorage.getItem(ACTIVE_KEY);
    if (activeRaw) {
      const active = JSON.parse(activeRaw) as TripSession;
      if (active.tripId === tripId) return active.memberId;
    }
  } catch {
    return null;
  }
  return null;
}
