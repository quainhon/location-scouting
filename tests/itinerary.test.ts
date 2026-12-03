import { describe, expect, it } from 'vitest';
import type { ScoutLocation, Tour } from '../src/types/scout';
import {
  addActivity,
  addTourDay,
  calculateEndTime,
  duplicateActivity,
  ensureTourHasDay,
  getDayActivities,
  getItineraryDayMapStops,
  getTourDays,
  moveActivityToDay,
  moveTourDay,
  removeActivity,
  removeTourDay,
  renameTourDay,
  reorderDayActivities,
  suggestNextStartTime,
  updateActivity,
  validateDaySchedule,
} from '../src/utils/itinerary';

const now = '2026-10-20T00:00:00Z';

const makeLoc = (id: string, name: string, status: 'active' | 'archived' = 'active'): ScoutLocation => ({
  id,
  code: `QN-${id}`,
  name,
  region: 'Quy Nhơn',
  coordinates: { lat: 14.48, lng: 109.03 },
  description: '',
  scouting_notes: 'Global spot note',
  camera_angles: [],
  best_time_to_shoot: '',
  drone_permitted: false,
  drive_reference: { asset_count: 0, folder_url: 'https://drive.google.com/drive/folders/abc' },
  tags: [],
  status,
  created_at: now,
  updated_at: now,
});

const makeTour = (): Tour => ({
  id: 'tour-1',
  code: 'QN-TOUR-1',
  title: 'Quài Nhơn Coastal Tour',
  description: '',
  status: 'planning',
  production_week: '',
  assigned_crew: [],
  stops: [
    {
      id: 'stop-1',
      tour_id: 'tour-1',
      location_id: 'loc-1',
      stop_order: 1,
      planned_duration_minutes: 60,
      focus_scenes: '',
      status: 'scheduled',
    },
  ],
  created_at: now,
  updated_at: now,
});

describe('Tour Itinerary Planner utilities', () => {
  it('creates, renames, reorders, and removes days cleanly', () => {
    let seq = 0;
    const nextId = () => `day-${++seq}`;
    let tour = ensureTourHasDay(makeTour(), nextId);
    expect(getTourDays(tour).map(d => d.title)).toEqual(['Day 1']);

    tour = addTourDay(tour, undefined, nextId);
    expect(getTourDays(tour).map(d => [d.day_order, d.title])).toEqual([[1, 'Day 1'], [2, 'Day 2']]);

    tour = renameTourDay(tour, 'day-2', 'Coastal Day');
    tour = moveTourDay(tour, 'day-2', 'up');
    expect(getTourDays(tour).map(d => [d.day_order, d.title])).toEqual([[1, 'Coastal Day'], [2, 'Day 1']]);

    tour = removeTourDay(tour, 'day-2');
    expect(getTourDays(tour).map(d => [d.day_order, d.title])).toEqual([[1, 'Day 1']]);
  });

  it('adds all activity types, calculates end times, and suggests next start time', () => {
    let tour = ensureTourHasDay(makeTour(), () => 'day-1');
    tour = addActivity(tour, 'day-1', { activity_type: 'stay', title: 'Base camp', start_time: '06:00', duration_minutes: 30 }, () => 'a1');
    tour = addActivity(tour, 'day-1', { activity_type: 'travel', title: 'Travel', start_time: suggestNextStartTime(getDayActivities(tour, 'day-1')), duration_minutes: 15 }, () => 'a2');
    tour = addActivity(tour, 'day-1', { activity_type: 'location', title: 'Cồn Rớ', location_id: 'loc-1', start_time: suggestNextStartTime(getDayActivities(tour, 'day-1')), duration_minutes: 60 }, () => 'a3');
    tour = addActivity(tour, 'day-1', { activity_type: 'meal', title: 'Breakfast', start_time: suggestNextStartTime(getDayActivities(tour, 'day-1')), duration_minutes: 45 }, () => 'a4');
    tour = addActivity(tour, 'day-1', { activity_type: 'break', title: 'Coffee', start_time: suggestNextStartTime(getDayActivities(tour, 'day-1')), duration_minutes: 15 }, () => 'a5');
    tour = addActivity(tour, 'day-1', { activity_type: 'experience', title: 'Boat ride', start_time: suggestNextStartTime(getDayActivities(tour, 'day-1')), duration_minutes: 60 }, () => 'a6');

    const acts = getDayActivities(tour, 'day-1');
    expect(acts.map(a => [a.start_time, a.duration_minutes])).toEqual([
      ['06:00', 30],
      ['06:30', 15],
      ['06:45', 60],
      ['07:45', 45],
      ['08:30', 15],
      ['08:45', 60],
    ]);
    expect(calculateEndTime('08:45', 60)).toEqual({ endTime: '09:45', endMinutes: 585, beyondMidnight: false });
  });

  it('auto-adjusts subsequent activities on duration change and reorder without affecting other days', () => {
    let tour = ensureTourHasDay(makeTour(), () => 'day-1');
    tour = addTourDay(tour, 'Day 2', () => 'day-2');
    tour = addActivity(tour, 'day-1', { activity_type: 'stay', title: 'Base camp', start_time: '06:00', duration_minutes: 30 }, () => 'a1');
    tour = addActivity(tour, 'day-1', { activity_type: 'travel', title: 'Travel', start_time: '06:30', duration_minutes: 15 }, () => 'a2');
    tour = addActivity(tour, 'day-1', { activity_type: 'location', title: 'Cồn Rớ', location_id: 'loc-1', start_time: '06:45', duration_minutes: 60 }, () => 'a3');
    tour = addActivity(tour, 'day-2', { activity_type: 'meal', title: 'Day 2 Breakfast', start_time: '07:00', duration_minutes: 45 }, () => 'b1');

    // Increase a1 duration from 30 -> 45 (+15 min) with autoAdjust=true
    tour = updateActivity(tour, 'a1', { duration_minutes: 45 }, true);
    expect(getDayActivities(tour, 'day-1').map(a => a.start_time)).toEqual(['06:00', '06:45', '07:00']);
    // Day 2 remains untouched
    expect(getDayActivities(tour, 'day-2').map(a => a.start_time)).toEqual(['07:00']);

    // Reorder [a3, a2, a1] with autoAdjust=true -> recalculates start times while preserving durations
    tour = reorderDayActivities(tour, 'day-1', ['a3', 'a2', 'a1'], true);
    expect(getDayActivities(tour, 'day-1').map(a => [a.id, a.start_time, a.duration_minutes])).toEqual([
      ['a3', '06:00', 60],
      ['a2', '07:00', 15],
      ['a1', '07:15', 45],
    ]);
  });

  it('preserves manual times and detects overlaps, gaps, midnight, and missing/archived locations when auto-adjust is off', () => {
    const loc1 = makeLoc('loc-1', 'Cồn Rớ', 'archived');
    let tour = ensureTourHasDay(makeTour(), () => 'day-1');
    tour = addActivity(tour, 'day-1', { activity_type: 'location', title: 'Cồn Rớ', location_id: 'loc-1', start_time: '08:00', duration_minutes: 60 }, () => 'a1');
    tour = addActivity(tour, 'day-1', { activity_type: 'meal', title: 'Lunch', start_time: '08:30', duration_minutes: 45 }, () => 'a2');
    tour = addActivity(tour, 'day-1', { activity_type: 'stay', title: 'Late check-in', location_id: 'missing-loc', start_time: '23:30', duration_minutes: 60 }, () => 'a3');

    // Manual edit with autoAdjust=false keeps a2 at 08:30
    tour = updateActivity(tour, 'a1', { duration_minutes: 90 }, false);
    expect(getDayActivities(tour, 'day-1')[1].start_time).toBe('08:30');

    const validation = validateDaySchedule(getDayActivities(tour, 'day-1'), [loc1]);
    expect(validation.overlappingIds.has('a1')).toBe(true);
    expect(validation.overlappingIds.has('a2')).toBe(true);
    expect(validation.overlappingIds.has('a3')).toBe(false);
    expect(validation.warnings.some(w => w.kind === 'overlap')).toBe(true);
    expect(validation.warnings.some(w => w.kind === 'midnight')).toBe(true);
    expect(validation.warnings.some(w => w.kind === 'archived_location')).toBe(true);
    expect(validation.warnings.some(w => w.kind === 'missing_location')).toBe(true);
  });

  it('duplicates, moves between days, and removes activities without deleting ScoutLocations or mutating Tour.stops', () => {
    const locations = [makeLoc('loc-1', 'Cồn Rớ')];
    let tour = ensureTourHasDay(makeTour(), () => 'day-1');
    tour = addTourDay(tour, 'Day 2', () => 'day-2');
    tour = addActivity(tour, 'day-1', { activity_type: 'location', title: 'Cồn Rớ', location_id: 'loc-1', start_time: '06:00', duration_minutes: 60, notes: 'Tour note' }, () => 'a1');

    tour = duplicateActivity(tour, 'a1', true, () => 'a2');
    expect(getDayActivities(tour, 'day-1').map(a => [a.id, a.start_time])).toEqual([['a1', '06:00'], ['a2', '07:00']]);

    // Map sync handles repeated visits to the same location on the same day
    const mapData = getItineraryDayMapStops(tour, 'day-1', locations);
    expect(mapData.stops.map(s => [s.stop_order, s.location_id])).toEqual([[1, 'loc-1'], [2, 'loc-1']]);
    expect(mapData.activityByLocationId.get('loc-1')?.map(a => a.id)).toEqual(['a1', 'a2']);

    tour = moveActivityToDay(tour, 'a2', 'day-2', true);
    expect(getDayActivities(tour, 'day-1').map(a => a.id)).toEqual(['a1']);
    expect(getDayActivities(tour, 'day-2').map(a => a.id)).toEqual(['a2']);

    tour = removeActivity(tour, 'a1', true);
    expect(getDayActivities(tour, 'day-1')).toEqual([]);
    // Existing Tour.stops and global ScoutLocation remain completely intact
    expect(tour.stops).toHaveLength(1);
    expect(locations[0].scouting_notes).toBe('Global spot note');
  });
});
