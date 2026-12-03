import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Bed,
  Car,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  Compass,
  Copy,
  Eye,
  GripVertical,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import type { ActivityType, ItineraryActivity, ScoutLocation, Tour, TourDay } from '../types/scout';
import {
  ACTIVITY_TYPE_META,
  addActivity,
  addTourDay,
  calculateEndTime,
  duplicateActivity,
  ensureTourHasDay,
  formatElapsedDuration,
  getDayActivities,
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
} from '../utils/itinerary';

export function ActivityIcon({ type, size = 15 }: { type: ActivityType; size?: number }) {
  switch (type) {
    case 'location': return <MapPin size={size} />;
    case 'travel': return <Car size={size} />;
    case 'meal': return <Utensils size={size} />;
    case 'experience': return <Compass size={size} />;
    case 'break': return <Coffee size={size} />;
    case 'stay': return <Bed size={size} />;
  }
}

type ItineraryPanelProps = {
  tour: Tour;
  locations: ScoutLocation[];
  activeDayId: string;
  selectedActivityId: string;
  autoAdjust: boolean;
  busy: boolean;
  onSelectDay: (dayId: string) => void;
  onSelectActivity: (activity: ItineraryActivity) => void;
  onToggleAutoAdjust: () => void;
  onUpdateTour: (next: Tour) => Promise<boolean | void>;
  onOpenAdd: () => void;
  onOpenPreview: () => void;
};

export function TourItineraryPanel({
  tour,
  locations,
  activeDayId,
  selectedActivityId,
  autoAdjust,
  busy,
  onSelectDay,
  onSelectActivity,
  onToggleAutoAdjust,
  onUpdateTour,
  onOpenAdd,
  onOpenPreview,
}: ItineraryPanelProps) {
  const days = getTourDays(tour);
  const displayDays: TourDay[] = days.length
    ? days
    : [{ id: 'virtual-day-1', tour_id: tour.id, day_order: 1, title: 'Day 1' }];
  const currentDay = displayDays.find(d => d.id === activeDayId) || displayDays[0];
  const dayActivities = days.length ? getDayActivities(tour, currentDay.id) : [];
  const validation = validateDaySchedule(dayActivities, locations);
  const draggedActivity = useRef('');
  const [editingTimeId, setEditingTimeId] = useState('');

  async function handleAddDay() {
    const base = ensureTourHasDay(tour);
    const next = addTourDay(base);
    const nextDays = getTourDays(next);
    const created = nextDays[nextDays.length - 1];
    const ok = await onUpdateTour(next);
    if (ok !== false && created) onSelectDay(created.id);
  }

  async function handleRenameDay() {
    const base = ensureTourHasDay(tour);
    const targetDay = getTourDays(base).find(d => d.id === currentDay.id) || getTourDays(base)[0];
    const nextTitle = window.prompt('Tên ngày:', targetDay.title);
    if (!nextTitle || !nextTitle.trim() || nextTitle.trim() === targetDay.title) return;
    await onUpdateTour(renameTourDay(base, targetDay.id, nextTitle));
  }

  async function handleRemoveDay() {
    if (days.length <= 1) return;
    if (dayActivities.length > 0 && !window.confirm(`Xóa "${currentDay.title}" và ${dayActivities.length} hoạt động trong ngày này?`)) return;
    const next = removeTourDay(tour, currentDay.id);
    const nextFirst = getTourDays(next)[0];
    const ok = await onUpdateTour(next);
    if (ok !== false && nextFirst) onSelectDay(nextFirst.id);
  }

  return (
    <div className="itinerary-panel">
      <div className="itinerary-days-bar" role="tablist" aria-label="Ngày trong lịch trình">
        {displayDays.map(d => (
          <button
            key={d.id}
            type="button"
            role="tab"
            aria-selected={currentDay.id === d.id}
            className={currentDay.id === d.id ? 'active' : ''}
            onClick={() => onSelectDay(d.id)}
          >
            {d.title}
          </button>
        ))}
        <button
          type="button"
          className="day-add-btn"
          title="Thêm ngày"
          aria-label="Thêm ngày"
          disabled={busy}
          onClick={() => void handleAddDay()}
        >
          <Plus size={14} />
        </button>
      </div>

      <div className="itinerary-controls-row">
        <button
          type="button"
          className={`auto-adjust-toggle ${autoAdjust ? 'active' : ''}`}
          aria-pressed={autoAdjust}
          onClick={onToggleAutoAdjust}
          title="Tự động cập nhật giờ các hoạt động sau khi đổi thời lượng hoặc thứ tự"
        >
          <Clock size={13} />
          <span>Auto-adjust Time</span>
        </button>
        <div className="day-manage-actions">
          <button type="button" className="icon-button" title="Đổi tên ngày" aria-label="Đổi tên ngày" disabled={busy} onClick={() => void handleRenameDay()}><Pencil size={13} /></button>
          {days.length > 1 && <>
            <button type="button" className="icon-button" title="Chuyển ngày lên trước" aria-label="Chuyển ngày lên trước" disabled={busy || currentDay.day_order <= 1} onClick={() => void onUpdateTour(moveTourDay(tour, currentDay.id, 'up'))}><ChevronLeft size={14} /></button>
            <button type="button" className="icon-button" title="Chuyển ngày ra sau" aria-label="Chuyển ngày ra sau" disabled={busy || currentDay.day_order >= days.length} onClick={() => void onUpdateTour(moveTourDay(tour, currentDay.id, 'down'))}><ChevronRight size={14} /></button>
            <button type="button" className="icon-button danger-icon" title="Xóa ngày" aria-label="Xóa ngày" disabled={busy} onClick={() => void handleRemoveDay()}><Trash2 size={13} /></button>
          </>}
        </div>
      </div>

      <div className="itinerary-day-summary">
        {validation.dayStart && validation.dayEnd
          ? <span>{validation.dayStart} – {validation.dayEnd} · {formatElapsedDuration(validation.totalElapsedMinutes)}</span>
          : <span className="muted">Chưa có hoạt động trong ngày</span>}
      </div>

      {validation.warnings.length > 0 && (
        <div className="itinerary-warnings" role="status">
          {validation.warnings.slice(0, 3).map((w, idx) => (
            <div key={idx} className="itinerary-warning-item">
              <AlertTriangle size={12} />
              <span>{w.message}</span>
            </div>
          ))}
        </div>
      )}

      <div className="stops-scroll itinerary-list">
        {dayActivities.length === 0 ? (
          <div className="itinerary-empty">
            <p>Chưa có hoạt động cho {currentDay.title}.</p>
          </div>
        ) : dayActivities.map(act => {
          const isOverlap = validation.overlappingIds.has(act.id);
          const isSelected = selectedActivityId === act.id;
          return (
            <div
              key={act.id}
              draggable={!busy}
              onDragStart={() => { draggedActivity.current = act.id; }}
              onDragOver={e => e.preventDefault()}
              onDrop={e => {
                e.preventDefault();
                if (busy || !draggedActivity.current || draggedActivity.current === act.id) return;
                const ids = dayActivities.map(item => item.id).filter(id => id !== draggedActivity.current);
                ids.splice(ids.indexOf(act.id), 0, draggedActivity.current);
                draggedActivity.current = '';
                void onUpdateTour(reorderDayActivities(tour, currentDay.id, ids, autoAdjust));
              }}
              onDragEnd={() => { draggedActivity.current = ''; }}
              className={`itinerary-row ${isSelected ? 'selected' : ''} ${isOverlap ? 'overlap' : ''}`}
            >
              <div className="itinerary-time-col">
                {editingTimeId === act.id ? (
                  <input
                    type="time"
                    className="itinerary-inline-time"
                    aria-label={`Giờ bắt đầu ${act.title}`}
                    defaultValue={act.start_time}
                    autoFocus
                    onBlur={e => {
                      const val = e.target.value;
                      setEditingTimeId('');
                      if (val && val !== act.start_time) {
                        void onUpdateTour(updateActivity(tour, act.id, { start_time: val }, autoAdjust));
                      }
                    }}
                    onKeyDown={e => {
                      if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
                      if (e.key === 'Escape') setEditingTimeId('');
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    className="itinerary-time-btn"
                    title="Nhấp để chỉnh giờ bắt đầu"
                    onClick={e => { e.stopPropagation(); setEditingTimeId(act.id); }}
                  >
                    {act.start_time}
                  </button>
                )}
              </div>
              <button
                type="button"
                className="itinerary-row-main"
                onClick={() => onSelectActivity(act)}
              >
                <span className={`itinerary-type-icon type-${act.activity_type}`}>
                  <ActivityIcon type={act.activity_type} size={14} />
                </span>
                <span className="itinerary-row-text">
                  <strong>{act.title}</strong>
                  <small>{act.duration_minutes} min</small>
                </span>
              </button>
              <GripVertical size={14} className="grip" />
            </div>
          );
        })}

        <div className="itinerary-footer-actions">
          <button type="button" className="add-stop" disabled={busy} onClick={onOpenAdd}>
            <Plus size={18} /> Add Activity
          </button>
          <button type="button" className="preview-itinerary-btn" onClick={onOpenPreview}>
            <Eye size={15} /> Preview Itinerary
          </button>
        </div>
      </div>
    </div>
  );
}

type AddActivityFormProps = {
  tour: Tour;
  dayId: string;
  locations: ScoutLocation[];
  busy: boolean;
  onCancel: () => void;
  onSave: (nextTour: Tour, createdId: string) => Promise<void>;
};

export function AddActivityForm({ tour, dayId, locations, busy, onCancel, onSave }: AddActivityFormProps) {
  const baseTour = ensureTourHasDay(tour);
  const targetDay = getTourDays(baseTour).find(d => d.id === dayId) || getTourDays(baseTour)[0];
  const dayActivities = getDayActivities(baseTour, targetDay.id);
  const [activityType, setActivityType] = useState<ActivityType>('location');
  const [locationId, setLocationId] = useState('');
  const [title, setTitle] = useState('');
  const [startTime, setStartTime] = useState(() => suggestNextStartTime(dayActivities));
  const [duration, setDuration] = useState(60);
  const [notes, setNotes] = useState('');

  const activeLocations = locations.filter(l => l.status === 'active');
  const tourStopIds = new Set(tour.stops.map(s => s.location_id));
  const tourStopLocations = tour.stops
    .map(s => activeLocations.find(l => l.id === s.location_id))
    .filter((l): l is ScoutLocation => !!l);
  const otherLibraryLocations = activeLocations.filter(l => !tourStopIds.has(l.id));

  const endCalc = calculateEndTime(startTime, duration);
  const canLinkLocation = ['location', 'meal', 'experience', 'stay'].includes(activityType);

  function handleTypeChange(nextType: ActivityType) {
    setActivityType(nextType);
    setDuration(ACTIVITY_TYPE_META[nextType].defaultDuration);
    if (!['location', 'meal', 'experience', 'stay'].includes(nextType)) {
      setLocationId('');
    }
  }

  function handleLocationSelect(nextLocId: string) {
    setLocationId(nextLocId);
    const loc = activeLocations.find(l => l.id === nextLocId);
    if (loc && (!title.trim() || activeLocations.some(l => l.name === title.trim()))) {
      setTitle(loc.name);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const resolvedTitle = title.trim() || activeLocations.find(l => l.id === locationId)?.name || '';
    if (!resolvedTitle) return;
    const matchedStop = locationId ? tour.stops.find(s => s.location_id === locationId) : undefined;
    const nextId = crypto.randomUUID();
    const nextTour = addActivity(
      baseTour,
      targetDay.id,
      {
        activity_type: activityType,
        title: resolvedTitle,
        location_id: canLinkLocation && locationId ? locationId : undefined,
        tour_stop_id: matchedStop?.id,
        start_time: startTime,
        duration_minutes: Math.max(0, Math.round(duration)),
        notes,
      },
      () => nextId,
    );
    await onSave(nextTour, nextId);
  }

  return (
    <form className="editor-form" onSubmit={e => void handleSubmit(e)}>
      <div className="form-grid">
        <label>
          Loại hoạt động
          <select value={activityType} onChange={e => handleTypeChange(e.target.value as ActivityType)}>
            {(Object.keys(ACTIVITY_TYPE_META) as ActivityType[]).map(t => (
              <option key={t} value={t}>{ACTIVITY_TYPE_META[t].label}</option>
            ))}
          </select>
        </label>

        {canLinkLocation ? (
          <label>
            {activityType === 'location' ? 'Chọn Scout Location' : 'Liên kết địa điểm (tùy chọn)'}
            <select
              value={locationId}
              required={activityType === 'location' && !title.trim()}
              onChange={e => handleLocationSelect(e.target.value)}
            >
              <option value="">{activityType === 'location' ? '— Chọn địa điểm hoặc nhập tên —' : '— Không liên kết địa điểm —'}</option>
              {tourStopLocations.length > 0 && (
                <optgroup label="Trong Tour Stops">
                  {tourStopLocations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                </optgroup>
              )}
              {otherLibraryLocations.length > 0 && (
                <optgroup label="Trong Scout Library">
                  {otherLibraryLocations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                </optgroup>
              )}
            </select>
          </label>
        ) : <div />}

        <label className="full">
          Tên hoạt động
          <input
            required
            maxLength={150}
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder={activityType === 'travel' ? 'Ví dụ: Di chuyển sang Cồn Rớ' : 'Tên hoạt động'}
          />
        </label>

        <label>
          Giờ bắt đầu
          <input type="time" required value={startTime} onChange={e => setStartTime(e.target.value)} />
        </label>

        <label>
          Thời lượng (phút) · Kết thúc: {endCalc.endTime}
          <input
            type="number"
            min={0}
            step={5}
            required
            value={duration}
            onChange={e => setDuration(Math.max(0, Number(e.target.value) || 0))}
          />
        </label>

        <label className="full">
          Ghi chú lịch trình (tùy chọn)
          <textarea rows={2} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Lưu ý riêng cho hoạt động này trong tour…" />
        </label>
      </div>

      <div className="form-actions">
        <button type="button" onClick={onCancel}>Cancel</button>
        <button type="submit" className="primary" disabled={busy}><Check size={16} /> Save</button>
      </div>
    </form>
  );
}

type ScheduleSectionProps = {
  tour: Tour;
  activity: ItineraryActivity;
  autoAdjust: boolean;
  busy: boolean;
  onUpdateTour: (next: Tour) => Promise<boolean | void>;
  onAfterRemove: () => void;
};

export function ActivityScheduleSection({
  tour,
  activity,
  autoAdjust,
  busy,
  onUpdateTour,
  onAfterRemove,
}: ScheduleSectionProps) {
  const days = getTourDays(tour);
  const currentDay = days.find(d => d.id === activity.tour_day_id);
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState(activity.notes || '');
  useEffect(() => {
    setNotesDraft(activity.notes || '');
    setEditingNotes(false);
  }, [activity.id, activity.notes]);

  const endCalc = calculateEndTime(activity.start_time, activity.duration_minutes);

  return (
    <section className="activity-schedule-box" aria-label="Activity Schedule">
      <div className="activity-schedule-head">
        <strong>Activity Schedule</strong>
        <span className="activity-type-pill">
          <ActivityIcon type={activity.activity_type} size={13} />
          {ACTIVITY_TYPE_META[activity.activity_type].label}
        </span>
      </div>

      <dl className="activity-schedule-grid">
        <div>
          <dt>Day</dt>
          <dd>
            {days.length > 1 ? (
              <select
                aria-label="Chuyển sang ngày khác"
                disabled={busy}
                value={activity.tour_day_id}
                onChange={e => void onUpdateTour(moveActivityToDay(tour, activity.id, e.target.value, autoAdjust))}
              >
                {days.map(d => <option key={d.id} value={d.id}>{d.title}</option>)}
              </select>
            ) : (currentDay?.title || 'Day 1')}
          </dd>
        </div>
        <div>
          <dt>Start</dt>
          <dd>
            <input
              type="time"
              aria-label="Start time"
              disabled={busy}
              value={activity.start_time}
              onChange={e => {
                if (e.target.value) void onUpdateTour(updateActivity(tour, activity.id, { start_time: e.target.value }, autoAdjust));
              }}
            />
          </dd>
        </div>
        <div>
          <dt>Duration</dt>
          <dd>
            <input
              type="number"
              min={0}
              step={5}
              aria-label="Duration minutes"
              disabled={busy}
              value={activity.duration_minutes}
              onChange={e => {
                const val = Math.max(0, Math.round(Number(e.target.value) || 0));
                void onUpdateTour(updateActivity(tour, activity.id, { duration_minutes: val }, autoAdjust));
              }}
            />
            <span>min</span>
          </dd>
        </div>
        <div>
          <dt>End</dt>
          <dd>{endCalc.endTime}{endCalc.beyondMidnight ? ' (+1d)' : ''}</dd>
        </div>
      </dl>

      <div className="activity-notes-block">
        <div className="activity-notes-head">
          <span>Notes</span>
          {!editingNotes && (
            <button type="button" className="subtle" onClick={() => setEditingNotes(true)}>
              <Pencil size={12} /> Edit notes
            </button>
          )}
        </div>
        {editingNotes ? (
          <form
            className="activity-notes-form"
            onSubmit={e => {
              e.preventDefault();
              void onUpdateTour(updateActivity(tour, activity.id, { notes: notesDraft }, false)).then(ok => {
                if (ok !== false) setEditingNotes(false);
              });
            }}
          >
            <textarea rows={3} value={notesDraft} onChange={e => setNotesDraft(e.target.value)} placeholder="Ghi chú riêng cho hoạt động trong tour…" />
            <div className="activity-notes-actions">
              <button type="button" onClick={() => { setNotesDraft(activity.notes || ''); setEditingNotes(false); }}>Cancel</button>
              <button type="submit" className="primary" disabled={busy}>Save</button>
            </div>
          </form>
        ) : (
          <p className="note-box">{activity.notes || 'Chưa có ghi chú lịch trình.'}</p>
        )}
      </div>

      <div className="activity-schedule-actions">
        <button type="button" disabled={busy} onClick={() => void onUpdateTour(duplicateActivity(tour, activity.id, autoAdjust))}>
          <Copy size={13} /> Duplicate
        </button>
        <button
          type="button"
          className="danger"
          disabled={busy}
          onClick={() => {
            void onUpdateTour(removeActivity(tour, activity.id, autoAdjust)).then(ok => {
              if (ok !== false) onAfterRemove();
            });
          }}
        >
          <Trash2 size={13} /> Remove
        </button>
      </div>
    </section>
  );
}

export function NonLocationActivityDetail({
  tour,
  activity,
  autoAdjust,
  busy,
  onClose,
  onUpdateTour,
}: {
  tour: Tour;
  activity: ItineraryActivity;
  autoAdjust: boolean;
  busy: boolean;
  onClose: () => void;
  onUpdateTour: (next: Tour) => Promise<boolean | void>;
}) {
  const [titleDraft, setTitleDraft] = useState(activity.title);
  useEffect(() => setTitleDraft(activity.title), [activity.id, activity.title]);

  return (
    <>
      <div className="detail-heading">
        <span className={`number activity-detail-badge type-${activity.activity_type}`}>
          <ActivityIcon type={activity.activity_type} size={16} />
        </span>
        <h2>{activity.title}</h2>
        <button className="icon-button" aria-label="Đóng chi tiết" onClick={onClose}><X size={21} /></button>
      </div>
      <div className="detail-scroll">
        <div className="activity-detail-body">
          <form
            className="activity-title-form"
            onSubmit={e => {
              e.preventDefault();
              if (titleDraft.trim() && titleDraft.trim() !== activity.title) {
                void onUpdateTour(updateActivity(tour, activity.id, { title: titleDraft.trim() }, false));
              }
            }}
          >
            <label>
              Tên hoạt động
              <div className="activity-title-input-row">
                <input
                  value={titleDraft}
                  maxLength={150}
                  required
                  disabled={busy}
                  onChange={e => setTitleDraft(e.target.value)}
                />
                <button type="submit" disabled={busy || !titleDraft.trim() || titleDraft.trim() === activity.title}>
                  <Check size={14} />
                </button>
              </div>
            </label>
          </form>

          <ActivityScheduleSection
            tour={tour}
            activity={activity}
            autoAdjust={autoAdjust}
            busy={busy}
            onUpdateTour={onUpdateTour}
            onAfterRemove={onClose}
          />
        </div>
      </div>
    </>
  );
}
