import type {
  ActivityType,
  HydratedTourStop,
  ItineraryActivity,
  ScoutLocation,
  Tour,
  TourDay,
} from '../types/scout';

export const ACTIVITY_TYPE_META: Record<ActivityType, { label: string; defaultDuration: number }> = {
  location: { label: 'Location', defaultDuration: 60 },
  travel: { label: 'Travel', defaultDuration: 20 },
  meal: { label: 'Meal', defaultDuration: 45 },
  experience: { label: 'Experience', defaultDuration: 60 },
  break: { label: 'Break', defaultDuration: 15 },
  stay: { label: 'Stay', defaultDuration: 480 },
};

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Parses "HH:MM" into minutes since 00:00, or null if invalid. */
export function parseTimeMinutes(hhmm: string): number | null {
  const match = TIME_PATTERN.exec(hhmm.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/** Formats minutes since 00:00 as "HH:MM" (wraps into 24h clock). */
export function formatMinutesTime(totalMinutes: number): string {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function calculateEndTime(startTime: string, durationMinutes: number): {
  endTime: string;
  endMinutes: number | null;
  beyondMidnight: boolean;
} {
  const start = parseTimeMinutes(startTime);
  if (start === null || !Number.isFinite(durationMinutes) || durationMinutes < 0) {
    return { endTime: '--:--', endMinutes: null, beyondMidnight: false };
  }
  const endMinutes = start + Math.round(durationMinutes);
  return {
    endTime: formatMinutesTime(endMinutes),
    endMinutes,
    beyondMidnight: endMinutes > 1440,
  };
}

export function formatElapsedDuration(totalMinutes: number): string {
  if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) return '0m';
  const rounded = Math.round(totalMinutes);
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

export function getTourDays(tour: Tour): TourDay[] {
  return [...(tour.days || [])].sort((a, b) => a.day_order - b.day_order);
}

export function getDayActivities(tour: Tour, dayId: string): ItineraryActivity[] {
  return (tour.activities || [])
    .filter(a => a.tour_day_id === dayId)
    .sort((a, b) => a.sequence - b.sequence);
}

/** Ensures a tour has at least Day 1 when entering Itinerary mode. */
export function ensureTourHasDay(tour: Tour, makeId: () => string = () => crypto.randomUUID()): Tour {
  const days = getTourDays(tour);
  if (days.length > 0) return tour;
  const day1: TourDay = {
    id: makeId(),
    tour_id: tour.id,
    day_order: 1,
    title: 'Day 1',
  };
  return {
    ...tour,
    days: [day1],
    activities: tour.activities || [],
    updated_at: new Date().toISOString(),
  };
}

export function addTourDay(tour: Tour, title?: string, makeId: () => string = () => crypto.randomUUID()): Tour {
  const days = getTourDays(tour);
  const nextOrder = days.length + 1;
  const nextDay: TourDay = {
    id: makeId(),
    tour_id: tour.id,
    day_order: nextOrder,
    title: (title || `Day ${nextOrder}`).trim() || `Day ${nextOrder}`,
  };
  return {
    ...tour,
    days: [...days, nextDay],
    activities: tour.activities || [],
    updated_at: new Date().toISOString(),
  };
}

export function renameTourDay(tour: Tour, dayId: string, title: string): Tour {
  const trimmed = title.trim();
  if (!trimmed) throw new Error('Tên ngày không được để trống.');
  return {
    ...tour,
    days: getTourDays(tour).map(d => (d.id === dayId ? { ...d, title: trimmed } : d)),
    updated_at: new Date().toISOString(),
  };
}

export function moveTourDay(tour: Tour, dayId: string, direction: 'up' | 'down'): Tour {
  const days = getTourDays(tour);
  const index = days.findIndex(d => d.id === dayId);
  const target = direction === 'up' ? index - 1 : index + 1;
  if (index < 0 || target < 0 || target >= days.length) return tour;
  const next = [...days];
  [next[index], next[target]] = [next[target], next[index]];
  return {
    ...tour,
    days: next.map((d, i) => ({ ...d, day_order: i + 1 })),
    updated_at: new Date().toISOString(),
  };
}

export function removeTourDay(tour: Tour, dayId: string): Tour {
  const days = getTourDays(tour).filter(d => d.id !== dayId).map((d, i) => ({ ...d, day_order: i + 1 }));
  const activities = (tour.activities || []).filter(a => a.tour_day_id !== dayId);
  return {
    ...tour,
    days,
    activities,
    updated_at: new Date().toISOString(),
  };
}

function replaceDayActivities(tour: Tour, dayId: string, nextDayActivities: ItineraryActivity[]): Tour {
  const others = (tour.activities || []).filter(a => a.tour_day_id !== dayId);
  const reindexed = nextDayActivities.map((a, i) => ({ ...a, tour_day_id: dayId, sequence: i + 1 }));
  return {
    ...tour,
    activities: [...others, ...reindexed],
    updated_at: new Date().toISOString(),
  };
}

/** Recalculates start_time sequentially from the first activity's start time while preserving durations. */
export function cascadeDayStartTimes(dayActivities: ItineraryActivity[], anchorStartTime?: string): ItineraryActivity[] {
  if (dayActivities.length === 0) return [];
  const firstStart = parseTimeMinutes(anchorStartTime || dayActivities[0].start_time) ?? 480;
  let cursor = firstStart;
  return dayActivities.map((act, index) => {
    const start_time = index === 0 && !anchorStartTime
      ? (parseTimeMinutes(act.start_time) !== null ? act.start_time : formatMinutesTime(cursor))
      : formatMinutesTime(cursor);
    const parsedStart = parseTimeMinutes(start_time) ?? cursor;
    const duration = Math.max(0, Math.round(act.duration_minutes));
    cursor = parsedStart + duration;
    return { ...act, start_time, sequence: index + 1 };
  });
}

export function suggestNextStartTime(dayActivities: ItineraryActivity[]): string {
  if (dayActivities.length === 0) return '06:00';
  const last = dayActivities[dayActivities.length - 1];
  const calc = calculateEndTime(last.start_time, last.duration_minutes);
  return calc.endMinutes !== null ? calc.endTime : '06:00';
}

export type AddActivityInput = {
  activity_type: ActivityType;
  title: string;
  location_id?: string;
  tour_stop_id?: string;
  start_time: string;
  duration_minutes: number;
  notes?: string;
};

export function addActivity(
  tour: Tour,
  dayId: string,
  input: AddActivityInput,
  makeId: () => string = () => crypto.randomUUID(),
): Tour {
  const existing = getDayActivities(tour, dayId);
  const activity: ItineraryActivity = {
    id: makeId(),
    tour_day_id: dayId,
    activity_type: input.activity_type,
    title: input.title.trim(),
    location_id: input.location_id || undefined,
    tour_stop_id: input.tour_stop_id || undefined,
    start_time: input.start_time.trim(),
    duration_minutes: Math.round(input.duration_minutes),
    sequence: existing.length + 1,
    notes: input.notes?.trim() ? input.notes.trim() : undefined,
  };
  return replaceDayActivities(tour, dayId, [...existing, activity]);
}

export function updateActivity(
  tour: Tour,
  activityId: string,
  patch: Partial<ItineraryActivity>,
  autoAdjust: boolean,
): Tour {
  const current = (tour.activities || []).find(a => a.id === activityId);
  if (!current) return tour;
  const dayActivities = getDayActivities(tour, current.tour_day_id);
  const index = dayActivities.findIndex(a => a.id === activityId);
  if (index < 0) return tour;

  const updated: ItineraryActivity = {
    ...current,
    ...patch,
    title: (patch.title !== undefined ? patch.title : current.title).trim(),
    notes: patch.notes !== undefined ? (patch.notes.trim() ? patch.notes.trim() : undefined) : current.notes,
  };

  let deltaMinutes = 0;
  if (autoAdjust) {
    const oldStart = parseTimeMinutes(current.start_time);
    const newStart = parseTimeMinutes(updated.start_time);
    const oldEnd = oldStart !== null ? oldStart + current.duration_minutes : null;
    const newEnd = newStart !== null ? newStart + updated.duration_minutes : null;
    if (oldEnd !== null && newEnd !== null) {
      deltaMinutes = newEnd - oldEnd;
    }
  }

  const next = dayActivities.map((act, i) => {
    if (i === index) return updated;
    if (autoAdjust && i > index && deltaMinutes !== 0) {
      const start = parseTimeMinutes(act.start_time);
      if (start !== null) {
        return { ...act, start_time: formatMinutesTime(start + deltaMinutes) };
      }
    }
    return act;
  });

  return replaceDayActivities(tour, current.tour_day_id, next);
}

export function reorderDayActivities(
  tour: Tour,
  dayId: string,
  orderedIds: string[],
  autoAdjust: boolean,
): Tour {
  const current = getDayActivities(tour, dayId);
  const byId = new Map(current.map(a => [a.id, a]));
  if (orderedIds.length !== current.length || orderedIds.some(id => !byId.has(id))) return tour;

  const anchorStart = current[0]?.start_time;
  const reordered = orderedIds.map(id => byId.get(id)!);
  const next = autoAdjust ? cascadeDayStartTimes(reordered, anchorStart) : reordered;
  return replaceDayActivities(tour, dayId, next);
}

export function moveActivityToDay(
  tour: Tour,
  activityId: string,
  targetDayId: string,
  autoAdjust: boolean,
): Tour {
  const current = (tour.activities || []).find(a => a.id === activityId);
  if (!current || current.tour_day_id === targetDayId) return tour;

  const sourceList = getDayActivities(tour, current.tour_day_id).filter(a => a.id !== activityId);
  const targetList = getDayActivities(tour, targetDayId);
  const movedStart = autoAdjust && targetList.length > 0 ? suggestNextStartTime(targetList) : current.start_time;
  const moved: ItineraryActivity = { ...current, tour_day_id: targetDayId, start_time: movedStart };

  const nextSource = autoAdjust && sourceList.length > 0
    ? cascadeDayStartTimes(sourceList, sourceList[0].start_time)
    : sourceList;
  const nextTarget = [...targetList, moved];

  const afterSource = replaceDayActivities(tour, current.tour_day_id, nextSource);
  return replaceDayActivities(afterSource, targetDayId, nextTarget);
}

export function duplicateActivity(
  tour: Tour,
  activityId: string,
  autoAdjust: boolean,
  makeId: () => string = () => crypto.randomUUID(),
): Tour {
  const current = (tour.activities || []).find(a => a.id === activityId);
  if (!current) return tour;
  const dayList = getDayActivities(tour, current.tour_day_id);
  const index = dayList.findIndex(a => a.id === activityId);
  const calc = calculateEndTime(current.start_time, current.duration_minutes);
  const clone: ItineraryActivity = {
    ...current,
    id: makeId(),
    title: `${current.title} (copy)`,
    start_time: autoAdjust && calc.endMinutes !== null ? calc.endTime : current.start_time,
  };
  const next = [...dayList.slice(0, index + 1), clone, ...dayList.slice(index + 1)];
  const adjusted = autoAdjust ? cascadeDayStartTimes(next, dayList[0]?.start_time) : next;
  return replaceDayActivities(tour, current.tour_day_id, adjusted);
}

export function removeActivity(tour: Tour, activityId: string, autoAdjust: boolean): Tour {
  const current = (tour.activities || []).find(a => a.id === activityId);
  if (!current) return tour;
  const remaining = getDayActivities(tour, current.tour_day_id).filter(a => a.id !== activityId);
  const adjusted = autoAdjust && remaining.length > 0
    ? cascadeDayStartTimes(remaining, remaining[0].start_time)
    : remaining;
  return replaceDayActivities(tour, current.tour_day_id, adjusted);
}

export type ScheduleWarning = {
  activityId?: string;
  kind: 'overlap' | 'invalid_time' | 'invalid_duration' | 'midnight' | 'missing_location' | 'archived_location';
  message: string;
};

export type DayScheduleValidation = {
  dayStart: string | null;
  dayEnd: string | null;
  totalElapsedMinutes: number;
  overlappingIds: Set<string>;
  warnings: ScheduleWarning[];
};

export function validateDaySchedule(
  activities: ItineraryActivity[],
  locations: ScoutLocation[],
): DayScheduleValidation {
  const byLocationId = new Map(locations.map(l => [l.id, l]));
  const overlappingIds = new Set<string>();
  const warnings: ScheduleWarning[] = [];

  type Span = { activity: ItineraryActivity; start: number; end: number };
  const validSpans: Span[] = [];

  for (const act of activities) {
    const start = parseTimeMinutes(act.start_time);
    if (start === null) {
      warnings.push({ activityId: act.id, kind: 'invalid_time', message: `${act.title}: giờ bắt đầu không hợp lệ (${act.start_time}).` });
    }
    if (!Number.isFinite(act.duration_minutes) || act.duration_minutes < 0) {
      warnings.push({ activityId: act.id, kind: 'invalid_duration', message: `${act.title}: thời lượng không hợp lệ.` });
    }
    if (start !== null && Number.isFinite(act.duration_minutes) && act.duration_minutes >= 0) {
      const end = start + act.duration_minutes;
      validSpans.push({ activity: act, start, end });
      if (end > 1440) {
        warnings.push({ activityId: act.id, kind: 'midnight', message: `${act.title}: kéo dài qua 00:00.` });
      }
    }
    if (act.location_id) {
      const loc = byLocationId.get(act.location_id);
      if (!loc) {
        warnings.push({ activityId: act.id, kind: 'missing_location', message: `${act.title}: địa điểm liên kết không còn tồn tại.` });
      } else if (loc.status === 'archived') {
        warnings.push({ activityId: act.id, kind: 'archived_location', message: `${act.title}: địa điểm "${loc.name}" đang ở trạng thái Lưu trữ.` });
      }
    }
  }

  for (let i = 0; i < validSpans.length; i++) {
    for (let j = i + 1; j < validSpans.length; j++) {
      const a = validSpans[i];
      const b = validSpans[j];
      if (a.start < b.end && b.start < a.end) {
        overlappingIds.add(a.activity.id);
        overlappingIds.add(b.activity.id);
      }
    }
  }
  if (overlappingIds.size > 0) {
    warnings.unshift({
      kind: 'overlap',
      message: `${overlappingIds.size} hoạt động bị trùng khung giờ.`,
    });
  }

  if (validSpans.length === 0) {
    return { dayStart: null, dayEnd: null, totalElapsedMinutes: 0, overlappingIds, warnings };
  }
  const earliest = Math.min(...validSpans.map(s => s.start));
  const latest = Math.max(...validSpans.map(s => s.end));
  return {
    dayStart: formatMinutesTime(earliest),
    dayEnd: formatMinutesTime(latest),
    totalElapsedMinutes: Math.max(0, latest - earliest),
    overlappingIds,
    warnings,
  };
}

/** Builds ordered virtual HydratedTourStops for the selected day's location-linked activities. */
export function getItineraryDayMapStops(
  tour: Tour,
  dayId: string,
  locations: ScoutLocation[],
): { stops: HydratedTourStop[]; activityByLocationId: Map<string, ItineraryActivity[]> } {
  const byLocationId = new Map(locations.map(l => [l.id, l]));
  const dayActivities = getDayActivities(tour, dayId);
  const stops: HydratedTourStop[] = [];
  const activityByLocationId = new Map<string, ItineraryActivity[]>();

  for (const act of dayActivities) {
    if (!act.location_id) continue;
    const loc = byLocationId.get(act.location_id);
    if (!loc) continue;
    const stopOrder = stops.length + 1;
    stops.push({
      id: `itin-stop-${act.id}`,
      tour_id: tour.id,
      location_id: loc.id,
      stop_order: stopOrder,
      target_arrival_time: parseTimeMinutes(act.start_time) !== null ? act.start_time : undefined,
      planned_duration_minutes: Math.max(0, Math.round(act.duration_minutes)),
      focus_scenes: '',
      notes: act.notes,
      status: 'scheduled',
      location: loc,
    });
    const list = activityByLocationId.get(loc.id) || [];
    list.push(act);
    activityByLocationId.set(loc.id, list);
  }

  return { stops, activityByLocationId };
}
