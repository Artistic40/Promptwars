const SESSIONS_KEY = 'tripsplit_sessions';
const ACTIVE_KEY = 'tripsplit_active';
const MY_TRIPS_KEY = 'tripsplit_my_trips';

export interface TripSession {
  tripId: string;
  memberId: string;
}

export interface SavedTripEntry {
  tripId: string;
  memberId: string;
  name: string;
  joinedAt: string;
  isDemo?: boolean;
}

export function saveTripSession(
  tripId: string,
  memberId: string,
  meta?: { name?: string; isDemo?: boolean },
): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ACTIVE_KEY, JSON.stringify({ tripId, memberId }));
    const raw = localStorage.getItem(SESSIONS_KEY);
    const map: Record<string, string> = raw ? JSON.parse(raw) : {};
    map[tripId] = memberId;
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(map));

    const existingList = getMyTrips();
    const prev = existingList.find((item) => item.tripId === tripId);
    const nextEntry: SavedTripEntry = {
      tripId,
      memberId,
      name: meta?.name?.trim() || prev?.name || 'Saved trip',
      joinedAt: prev?.joinedAt || new Date().toISOString(),
      isDemo: meta?.isDemo ?? prev?.isDemo,
    };
    const updated = [nextEntry, ...existingList.filter((item) => item.tripId !== tripId)];
    localStorage.setItem(MY_TRIPS_KEY, JSON.stringify(updated));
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

export function getMyTrips(): SavedTripEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(MY_TRIPS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (item): item is SavedTripEntry =>
            Boolean(item && typeof item.tripId === 'string' && typeof item.memberId === 'string'),
        );
      }
    }

    // Migrate legacy single active / sessions entries into MY_TRIPS_KEY once.
    const migrated: SavedTripEntry[] = [];
    const seen = new Set<string>();
    const nowIso = new Date().toISOString();

    const activeRaw = localStorage.getItem(ACTIVE_KEY);
    if (activeRaw) {
      const active = JSON.parse(activeRaw) as TripSession;
      if (active?.tripId && active?.memberId) {
        seen.add(active.tripId);
        migrated.push({
          tripId: active.tripId,
          memberId: active.memberId,
          name: 'Recent trip',
          joinedAt: nowIso,
        });
      }
    }

    const sessionsRaw = localStorage.getItem(SESSIONS_KEY);
    if (sessionsRaw) {
      const map: Record<string, string> = JSON.parse(sessionsRaw);
      for (const [tripId, memberId] of Object.entries(map)) {
        if (tripId && memberId && !seen.has(tripId)) {
          seen.add(tripId);
          migrated.push({
            tripId,
            memberId,
            name: 'Recent trip',
            joinedAt: nowIso,
          });
        }
      }
    }

    if (migrated.length > 0) {
      localStorage.setItem(MY_TRIPS_KEY, JSON.stringify(migrated));
    }
    return migrated;
  } catch {
    return [];
  }
}
