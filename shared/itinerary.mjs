export const ACTIVITY_TYPES = ['location', 'travel', 'meal', 'experience', 'break', 'stay'];

export const ITINERARY_SCHEMAS = [
  `CREATE TABLE IF NOT EXISTS tour_days (
    id TEXT PRIMARY KEY,
    tour_id TEXT NOT NULL REFERENCES tours(id) ON DELETE RESTRICT,
    day_order INTEGER NOT NULL CHECK(day_order >= 1),
    title TEXT NOT NULL CHECK(length(trim(title)) > 0),
    UNIQUE(tour_id, day_order)
  )`,
  `CREATE INDEX IF NOT EXISTS tour_days_tour ON tour_days(tour_id)`,
  `CREATE TABLE IF NOT EXISTS itinerary_activities (
    id TEXT PRIMARY KEY,
    tour_day_id TEXT NOT NULL REFERENCES tour_days(id) ON DELETE RESTRICT,
    activity_type TEXT NOT NULL CHECK(activity_type IN ('location','travel','meal','experience','break','stay')),
    title TEXT NOT NULL CHECK(length(trim(title)) > 0),
    location_id TEXT,
    tour_stop_id TEXT,
    start_time TEXT NOT NULL,
    duration_minutes INTEGER NOT NULL CHECK(duration_minutes >= 0),
    sequence INTEGER NOT NULL CHECK(sequence >= 1),
    notes TEXT,
    UNIQUE(tour_day_id, sequence)
  )`,
  `CREATE INDEX IF NOT EXISTS itinerary_activities_day ON itinerary_activities(tour_day_id)`,
];
