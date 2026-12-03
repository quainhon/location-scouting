import { useEffect, useRef } from 'react';
import { Printer, X } from 'lucide-react';
import type { Tour } from '../types/scout';
import { formatElapsedDuration, getDayActivities, getTourDays, validateDaySchedule } from '../utils/itinerary';

export function ItineraryPreviewModal({ tour, onClose }: { tour: Tour; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const days = getTourDays(tour);

  return (
    <dialog
      ref={ref}
      className="itinerary-preview-dialog"
      onCancel={e => { e.preventDefault(); onClose(); }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="modal-head itinerary-preview-head">
        <div>
          <h2 className="itinerary-preview-title">{tour.title}</h2>
          <span className="muted">{days.length || 1} {days.length > 1 ? 'Days' : 'Day'}</span>
        </div>
        <div className="itinerary-preview-actions">
          <button type="button" onClick={() => window.print()}>
            <Printer size={16} /> Print
          </button>
          <button type="button" className="icon-button" aria-label="Đóng" onClick={onClose}>
            <X />
          </button>
        </div>
      </div>

      <div className="itinerary-preview-body">
        {days.length === 0 ? (
          <p className="muted">Chưa có hoạt động nào trong lịch trình của tour này.</p>
        ) : (
          days.map(day => {
            const acts = getDayActivities(tour, day.id);
            const summary = validateDaySchedule(acts, []);
            return (
              <section key={day.id} className="itinerary-preview-day">
                <div className="itinerary-preview-day-head">
                  <h3>{day.title.toUpperCase()}</h3>
                  {summary.dayStart && summary.dayEnd && (
                    <span>{summary.dayStart} – {summary.dayEnd} · {formatElapsedDuration(summary.totalElapsedMinutes)}</span>
                  )}
                </div>
                {acts.length === 0 ? (
                  <p className="muted">Chưa có hoạt động.</p>
                ) : (
                  <ol className="itinerary-preview-timeline">
                    {acts.map(act => (
                      <li key={act.id}>
                        <span className="preview-time">{act.start_time}</span>
                        <span className="preview-name">{act.title}</span>
                        <span className="preview-duration">{act.duration_minutes} min</span>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            );
          })
        )}
      </div>
    </dialog>
  );
}
