import { useState, useMemo } from 'react';

interface EventItem {
  _id: string;
  title: string;
  type?: string;
  startDate: string;
  endDate?: string;
  location?: string;
  description?: string;
  matterId?: string;
  clientId?: string;
  reminders?: { minutesBefore: number }[];
}

interface CalendarViewProps {
  events: EventItem[];
  matters: any[];
  onSelectMatter?: (matter: any) => void;
}

export default function CalendarView({ events, matters, onSelectMatter }: CalendarViewProps) {
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const [selectedEvent, setSelectedEvent] = useState<EventItem | null>(null);
  const [selectedMatterFilter, setSelectedMatterFilter] = useState<string>('all');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'month' | 'agenda'>('month');

  // Month navigation
  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const handlePrevMonth = () => {
    setCurrentDate(new Date(year, month - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentDate(new Date(year, month + 1, 1));
  };

  const handleToday = () => {
    setCurrentDate(new Date());
  };

  // Filter events
  const filteredEvents = useMemo(() => {
    return events.filter(ev => {
      if (selectedMatterFilter !== 'all' && String(ev.matterId) !== selectedMatterFilter) {
        return false;
      }
      if (selectedTypeFilter !== 'all') {
        const evType = (ev.type || 'general').toLowerCase();
        if (selectedTypeFilter === 'hearing' && !evType.includes('hearing') && !evType.includes('court')) return false;
        if (selectedTypeFilter === 'deadline' && !evType.includes('deadline') && !evType.includes('filing')) return false;
        if (selectedTypeFilter === 'meeting' && !evType.includes('meeting') && !evType.includes('consultation')) return false;
      }
      return true;
    }).sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime());
  }, [events, selectedMatterFilter, selectedTypeFilter]);

  // Calendar Grid generation
  const calendarDays = useMemo(() => {
    const firstDayIndex = new Date(year, month, 1).getDay(); // 0 is Sun
    const lastDayOfMonth = new Date(year, month + 1, 0).getDate();
    const lastDayOfPrevMonth = new Date(year, month, 0).getDate();

    const days = [];

    // Prev month days padding
    for (let i = firstDayIndex - 1; i >= 0; i--) {
      const d = lastDayOfPrevMonth - i;
      const dateObj = new Date(year, month - 1, d);
      days.push({
        dayNumber: d,
        date: dateObj,
        isCurrentMonth: false,
        isToday: false,
      });
    }

    // Current month days
    const today = new Date();
    for (let i = 1; i <= lastDayOfMonth; i++) {
      const dateObj = new Date(year, month, i);
      const isToday =
        today.getFullYear() === year &&
        today.getMonth() === month &&
        today.getDate() === i;

      days.push({
        dayNumber: i,
        date: dateObj,
        isCurrentMonth: true,
        isToday,
      });
    }

    // Next month days padding to fill 35 or 42 grid cells
    const remainingDays = 42 - days.length;
    for (let i = 1; i <= (remainingDays >= 7 ? remainingDays - 7 : remainingDays); i++) {
      const dateObj = new Date(year, month + 1, i);
      days.push({
        dayNumber: i,
        date: dateObj,
        isCurrentMonth: false,
        isToday: false,
      });
    }

    return days;
  }, [year, month]);

  const toLocalDateKey = (d: Date): string => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  // Helper: map events to day (using local calendar date to avoid UTC off-by-one shifts)
  const getEventsForDay = (date: Date) => {
    const dStr = toLocalDateKey(date);
    return filteredEvents.filter(ev => {
      try {
        const evDate = new Date(ev.startDate);
        if (Number.isNaN(evDate.getTime())) return false;
        return toLocalDateKey(evDate) === dStr;
      } catch {
        return false;
      }
    });
  };

  // Helper: Get Matter Title
  const getMatterTitle = (matterId?: string) => {
    if (!matterId) return null;
    const m = matters.find(item => String(item._id) === String(matterId));
    return m?.title || m?.matterNumber || null;
  };

  // Helper: Event type color & label
  const getEventTypeMeta = (type?: string) => {
    const t = (type || 'general').toLowerCase();
    if (t.includes('court') || t.includes('hearing') || t.includes('trial')) {
      return { label: 'Court Hearing', bg: 'rgba(213, 170, 109, 0.15)', text: '#c4995c', icon: '⚖️', border: '#D5AA6D' };
    }
    if (t.includes('deadline') || t.includes('filing')) {
      return { label: 'Filing Deadline', bg: 'rgba(239, 68, 68, 0.12)', text: '#ef4444', icon: '⚠️', border: '#ef4444' };
    }
    if (t.includes('meeting') || t.includes('consultation') || t.includes('conference')) {
      return { label: 'Counsel Meeting', bg: 'rgba(59, 130, 246, 0.12)', text: '#3b82f6', icon: '💬', border: '#3b82f6' };
    }
    return { label: 'Legal Milestone', bg: 'rgba(100, 116, 139, 0.12)', text: '#64748b', icon: '📌', border: '#64748b' };
  };

  // Helper: Relative date countdown string
  const getCountdownString = (dateStr: string) => {
    const targetDate = new Date(dateStr);
    const targetMidnight = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate()).getTime();
    const now = new Date();
    const nowMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const diffDays = Math.round((targetMidnight - nowMidnight) / (1000 * 60 * 60 * 24));

    if (diffDays === 0) return { text: 'Today', isUrgent: true };
    if (diffDays === 1) return { text: 'Tomorrow', isUrgent: true };
    if (diffDays < 0) return { text: `${Math.abs(diffDays)}d ago`, isUrgent: false, isPast: true };
    if (diffDays <= 7) return { text: `In ${diffDays} days`, isUrgent: true };
    return { text: `In ${diffDays} days`, isUrgent: false };
  };

  // iCal (.ics) download for a single event or all events
  const handleDownloadIcs = (eventToExport?: EventItem) => {
    const eventsList = eventToExport ? [eventToExport] : filteredEvents;
    if (eventsList.length === 0) return;

    const formatIcsDate = (d: Date) => {
      return d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
    };

    let icsContent = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Stalwart Law Consult//Client Portal//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH'
    ];

    eventsList.forEach(ev => {
      const start = new Date(ev.startDate || Date.now());
      const end = ev.endDate ? new Date(ev.endDate) : new Date(start.getTime() + 60 * 60 * 1000);
      const matterTitle = getMatterTitle(ev.matterId);

      icsContent.push(
        'BEGIN:VEVENT',
        `UID:${ev._id || Date.now()}@stalwartlc.com`,
        `DTSTAMP:${formatIcsDate(new Date())}`,
        `DTSTART:${formatIcsDate(start)}`,
        `DTEND:${formatIcsDate(end)}`,
        `SUMMARY:${ev.title || 'Legal Proceedings'} — Stalwart Law Consult`,
        `DESCRIPTION:${(ev.description || 'Legal consultation / court appearance').replace(/\n/g, '\\n')}${matterTitle ? `\\nCase: ${matterTitle}` : ''}`,
        `LOCATION:${ev.location || 'Stalwart Law Consult, 12 Broad Street, Marina, Lagos'}`,
        'STATUS:CONFIRMED',
        'END:VEVENT'
      );
    });

    icsContent.push('END:VCALENDAR');

    const blob = new Blob([icsContent.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', eventToExport ? `${eventToExport.title.replace(/[^a-zA-Z0-9]/g, '_')}.ics` : 'Stalwart_Legal_Schedule.ics');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  return (
    <div className="calendar-view-container animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Header & Controls */}
      <div className="glass-panel" style={{ padding: '1.5rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', marginBottom: '1.25rem' }}>
          <div>
            <h2 className="title-medium" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span>📅</span> Court Dates & Legal Calendar
            </h2>
            <p className="text-secondary" style={{ fontSize: '0.9rem', marginTop: '0.25rem' }}>
              Stay informed on upcoming hearings, evidentiary filing cutoffs, and client-counsel sessions.
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            {/* View Mode Switcher */}
            <div style={{ display: 'flex', background: 'var(--bg-tertiary)', padding: '3px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-subtle)' }}>
              <button
                onClick={() => setViewMode('month')}
                style={{
                  padding: '0.4rem 0.85rem',
                  fontSize: '0.85rem',
                  borderRadius: 'var(--radius-sm)',
                  border: 'none',
                  background: viewMode === 'month' ? 'var(--accent-primary)' : 'transparent',
                  color: viewMode === 'month' ? 'var(--text-primary)' : 'var(--text-secondary)',
                  fontWeight: viewMode === 'month' ? 600 : 400,
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                }}
              >
                Month Grid
              </button>
              <button
                onClick={() => setViewMode('agenda')}
                style={{
                  padding: '0.4rem 0.85rem',
                  fontSize: '0.85rem',
                  borderRadius: 'var(--radius-sm)',
                  border: 'none',
                  background: viewMode === 'agenda' ? 'var(--accent-primary)' : 'transparent',
                  color: viewMode === 'agenda' ? 'var(--text-primary)' : 'var(--text-secondary)',
                  fontWeight: viewMode === 'agenda' ? 600 : 400,
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                }}
              >
                Agenda List ({filteredEvents.length})
              </button>
            </div>

            {/* Export All iCal Button */}
            {filteredEvents.length > 0 && (
              <button
                onClick={() => handleDownloadIcs()}
                className="btn btn-secondary"
                style={{ fontSize: '0.85rem', padding: '0.45rem 0.85rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
                title="Sync all dates to Apple Calendar, Outlook or Google Calendar"
              >
                <span>📥</span> Sync iCal
              </button>
            )}
          </div>
        </div>

        {/* Filter Toolbar */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'center', paddingTop: '1rem', borderTop: '1px solid var(--border-subtle)' }}>
          {/* Matter Filter */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>MATTER:</span>
            <select
              value={selectedMatterFilter}
              onChange={(e) => setSelectedMatterFilter(e.target.value)}
              style={{
                padding: '0.4rem 0.75rem',
                fontSize: '0.85rem',
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--border-subtle)',
                background: 'var(--bg-secondary)',
                color: 'var(--text-primary)',
                outline: 'none',
              }}
            >
              <option value="all">All Matters ({events.length})</option>
              {matters.map((m) => (
                <option key={m._id} value={String(m._id)}>
                  {m.title}
                </option>
              ))}
            </select>
          </div>

          {/* Event Type Filter */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>TYPE:</span>
            <select
              value={selectedTypeFilter}
              onChange={(e) => setSelectedTypeFilter(e.target.value)}
              style={{
                padding: '0.4rem 0.75rem',
                fontSize: '0.85rem',
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--border-subtle)',
                background: 'var(--bg-secondary)',
                color: 'var(--text-primary)',
                outline: 'none',
              }}
            >
              <option value="all">All Event Types</option>
              <option value="hearing">Court Hearings ⚖️</option>
              <option value="deadline">Filing Deadlines ⚠️</option>
              <option value="meeting">Counsel Meetings 💬</option>
            </select>
          </div>

          {/* Clear Filters */}
          {(selectedMatterFilter !== 'all' || selectedTypeFilter !== 'all') && (
            <button
              onClick={() => {
                setSelectedMatterFilter('all');
                setSelectedTypeFilter('all');
              }}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--accent-primary)',
                fontSize: '0.85rem',
                cursor: 'pointer',
                textDecoration: 'underline',
              }}
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* ── VIEW 1: MONTH GRID ── */}
      {viewMode === 'month' && (
        <div className="glass-panel" style={{ padding: '1.5rem' }}>
          {/* Month Header & Nav */}
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', marginBottom: '1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <h3 className="title-small" style={{ fontSize: '1.25rem', margin: 0 }}>
                {monthNames[month]} {year}
              </h3>
              <button
                onClick={handleToday}
                className="btn btn-secondary"
                style={{ padding: '0.25rem 0.65rem', fontSize: '0.75rem', borderRadius: 'var(--radius-sm)' }}
              >
                Today
              </button>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                onClick={handlePrevMonth}
                className="btn btn-secondary"
                style={{ padding: '0.4rem 0.85rem', fontSize: '0.9rem', borderRadius: 'var(--radius-sm)' }}
                title="Previous Month"
              >
                ‹ Prev
              </button>
              <button
                onClick={handleNextMonth}
                className="btn btn-secondary"
                style={{ padding: '0.4rem 0.85rem', fontSize: '0.9rem', borderRadius: 'var(--radius-sm)' }}
                title="Next Month"
              >
                Next ›
              </button>
            </div>
          </div>

          <div className="calendar-grid-scroll">
            <div className="calendar-grid-inner">
              {/* Weekday Columns */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
              textAlign: 'center',
              fontWeight: 600,
              fontSize: '0.8rem',
              color: 'var(--text-muted)',
              borderBottom: '1px solid var(--border-subtle)',
              paddingBottom: '0.75rem',
              marginBottom: '0.5rem',
              fontFamily: 'monospace',
              letterSpacing: '0.05em',
            }}
          >
            <div>SUN</div>
            <div>MON</div>
            <div>TUE</div>
            <div>WED</div>
            <div>THU</div>
            <div>FRI</div>
            <div>SAT</div>
          </div>

          {/* Day Cells Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
              gap: '4px',
              minHeight: '480px',
            }}
          >
            {calendarDays.map((cd, idx) => {
              const dayEvents = getEventsForDay(cd.date);
              return (
                <div
                  key={idx}
                  style={{
                    minHeight: '90px',
                    padding: '0.5rem',
                    background: cd.isToday
                      ? 'rgba(213, 170, 109, 0.08)'
                      : cd.isCurrentMonth
                      ? 'var(--bg-secondary)'
                      : 'var(--bg-tertiary)',
                    borderRadius: 'var(--radius-sm)',
                    border: cd.isToday
                      ? '2px solid var(--accent-primary)'
                      : '1px solid var(--border-subtle)',
                    opacity: cd.isCurrentMonth ? 1 : 0.45,
                    display: 'flex',
                    flexDirection: 'column',
                    transition: 'background 0.2s',
                    cursor: dayEvents.length > 0 ? 'pointer' : 'default',
                  }}
                  onClick={() => {
                    if (dayEvents.length > 0) {
                      setSelectedEvent(dayEvents[0]);
                    }
                  }}
                >
                  {/* Date Number */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                    <span
                      style={{
                        fontSize: '0.85rem',
                        fontWeight: cd.isToday ? 700 : 500,
                        color: cd.isToday ? 'var(--accent-hover)' : 'var(--text-primary)',
                        width: '24px',
                        height: '24px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderRadius: cd.isToday ? '50%' : 'none',
                        background: cd.isToday ? 'var(--accent-subtle)' : 'transparent',
                      }}
                    >
                      {cd.dayNumber}
                    </span>
                    {dayEvents.length > 0 && (
                      <span
                        style={{
                          fontSize: '0.7rem',
                          background: 'var(--text-primary)',
                          color: '#fff',
                          borderRadius: '10px',
                          padding: '1px 5px',
                          fontWeight: 600,
                        }}
                      >
                        {dayEvents.length}
                      </span>
                    )}
                  </div>

                  {/* Day Events Pills */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', flex: 1, overflowY: 'auto' }}>
                    {dayEvents.slice(0, 2).map((ev) => {
                      const meta = getEventTypeMeta(ev.type);
                      return (
                        <div
                          key={ev._id}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedEvent(ev);
                          }}
                          style={{
                            fontSize: '0.7rem',
                            padding: '2px 5px',
                            borderRadius: '3px',
                            background: meta.bg,
                            color: meta.text,
                            borderLeft: `2px solid ${meta.border}`,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            fontWeight: 500,
                            lineHeight: 1.2,
                          }}
                          title={ev.title}
                        >
                          {meta.icon} {ev.title}
                        </div>
                      );
                    })}
                    {dayEvents.length > 2 && (
                      <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                        +{dayEvents.length - 2} more
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── VIEW 2: AGENDA LIST ── */}
      {viewMode === 'agenda' && (
        <div className="glass-panel" style={{ padding: '1.5rem' }}>
          <h3 className="title-small" style={{ marginBottom: '1.25rem' }}>
            Chronological Agenda & Deadlines
          </h3>

          {filteredEvents.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-muted)' }}>
              <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem', opacity: 0.5 }}>⚖️</div>
              <h4 style={{ color: 'var(--text-primary)', marginBottom: '0.25rem' }}>No events found</h4>
              <p style={{ fontSize: '0.9rem' }}>There are no scheduled hearings or deadlines matching your current filters.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {filteredEvents.map((ev) => {
                const dateObj = new Date(ev.startDate);
                const meta = getEventTypeMeta(ev.type);
                const countdown = getCountdownString(ev.startDate);
                const matterTitle = getMatterTitle(ev.matterId);

                return (
                  <div
                    key={ev._id}
                    className="event-card"
                    style={{
                      borderLeft: `4px solid ${meta.border}`,
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '1rem',
                      cursor: 'pointer',
                    }}
                    onClick={() => setSelectedEvent(ev)}
                  >
                    {/* Left: Date Block & Basic Info */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flex: '1 1 200px', minWidth: 0 }}>
                      <div className="event-date">
                        <span className="month">{dateObj.toLocaleString('default', { month: 'short' }).toUpperCase()}</span>
                        <span className="day">{dateObj.getDate()}</span>
                      </div>

                      <div className="event-details">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem', flexWrap: 'wrap' }}>
                          <span
                            style={{
                              fontSize: '0.7rem',
                              padding: '2px 8px',
                              borderRadius: '4px',
                              background: meta.bg,
                              color: meta.text,
                              fontWeight: 600,
                              fontFamily: 'monospace',
                              textTransform: 'uppercase',
                            }}
                          >
                            {meta.label}
                          </span>

                          <span
                            style={{
                              fontSize: '0.75rem',
                              padding: '2px 8px',
                              borderRadius: '4px',
                              background: countdown.isUrgent ? 'rgba(239, 68, 68, 0.1)' : 'rgba(100, 116, 139, 0.1)',
                              color: countdown.isUrgent ? '#ef4444' : 'var(--text-secondary)',
                              fontWeight: 600,
                            }}
                          >
                            {countdown.text}
                          </span>
                        </div>

                        <h4 style={{ color: 'var(--text-primary)', fontSize: '1.05rem', margin: 0 }}>
                          {ev.title}
                        </h4>

                        {matterTitle && (
                          <p style={{ color: 'var(--accent-hover)', fontSize: '0.85rem', marginTop: '0.25rem', fontWeight: 500 }}>
                            {matterTitle}
                          </p>
                        )}

                        {ev.location && (
                          <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                            <span>📍</span> {ev.location}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Right: Actions */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDownloadIcs(ev);
                        }}
                        className="btn btn-secondary"
                        style={{ fontSize: '0.8rem', padding: '0.4rem 0.75rem' }}
                        title="Add to personal calendar (.ics)"
                      >
                        📥 Add to Calendar
                      </button>

                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedEvent(ev);
                        }}
                        className="btn btn-primary"
                        style={{ fontSize: '0.8rem', padding: '0.4rem 0.75rem' }}
                      >
                        View Details →
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── EVENT DETAILS MODAL ── */}
      {selectedEvent && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.6)',
            backdropFilter: 'blur(3px)',
            WebkitBackdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: '1rem',
          }}
          onClick={() => setSelectedEvent(null)}
        >
          <div
            className="glass-panel"
            style={{
              maxWidth: '560px',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              background: 'var(--bg-secondary)',
              padding: '1.5rem',
              borderRadius: 'var(--radius-lg)',
              boxShadow: 'var(--shadow-lg)',
              position: 'relative',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.25rem' }}>
              <div>
                <span
                  style={{
                    fontSize: '0.75rem',
                    padding: '3px 8px',
                    borderRadius: '4px',
                    background: getEventTypeMeta(selectedEvent.type).bg,
                    color: getEventTypeMeta(selectedEvent.type).text,
                    fontWeight: 600,
                    fontFamily: 'monospace',
                    textTransform: 'uppercase',
                  }}
                >
                  {getEventTypeMeta(selectedEvent.type).label}
                </span>
                <h3 className="title-medium" style={{ marginTop: '0.5rem', color: 'var(--text-primary)' }}>
                  {selectedEvent.title}
                </h3>
              </div>

              <button
                onClick={() => setSelectedEvent(null)}
                style={{
                  background: 'none',
                  border: 'none',
                  fontSize: '1.25rem',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  padding: '4px',
                }}
              >
                ✕
              </button>
            </div>

            {/* Event Info Grid */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', fontSize: '0.9rem', marginBottom: '1.5rem' }}>
              <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
                <span style={{ color: 'var(--accent-primary)', fontSize: '1.1rem' }}>📅</span>
                <div>
                  <strong style={{ color: 'var(--text-primary)' }}>Date:</strong>{' '}
                  <span style={{ color: 'var(--text-secondary)' }}>
                    {new Date(selectedEvent.startDate).toLocaleDateString('en-GB', {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                    })}
                  </span>
                </div>
              </div>

              {selectedEvent.location && (
                <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
                  <span style={{ color: 'var(--accent-primary)', fontSize: '1.1rem' }}>📍</span>
                  <div>
                    <strong style={{ color: 'var(--text-primary)' }}>Venue:</strong>{' '}
                    <span style={{ color: 'var(--text-secondary)' }}>{selectedEvent.location}</span>
                  </div>
                </div>
              )}

              {selectedEvent.matterId && (
                <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
                  <span style={{ color: 'var(--accent-primary)', fontSize: '1.1rem' }}>⚖️</span>
                  <div>
                    <strong style={{ color: 'var(--text-primary)' }}>Related Case:</strong>{' '}
                    <span style={{ color: 'var(--accent-hover)', fontWeight: 500 }}>
                      {getMatterTitle(selectedEvent.matterId) || 'Matter Workspace'}
                    </span>
                  </div>
                </div>
              )}

              {selectedEvent.description && (
                <div style={{ marginTop: '0.5rem', padding: '1rem', background: 'var(--bg-tertiary)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-subtle)' }}>
                  <strong style={{ color: 'var(--text-primary)', display: 'block', marginBottom: '0.25rem', fontSize: '0.85rem' }}>
                    Counsel Instructions & Brief:
                  </strong>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', lineHeight: 1.5, margin: 0 }}>
                    {selectedEvent.description}
                  </p>
                </div>
              )}
            </div>

            {/* Modal Actions */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: '0.75rem', borderTop: '1px solid var(--border-subtle)', paddingTop: '1rem' }}>
              <button
                onClick={() => handleDownloadIcs(selectedEvent)}
                className="btn btn-secondary"
                style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem' }}
              >
                <span>📥</span> Add to Calendar (.ics)
              </button>

              {selectedEvent.matterId && onSelectMatter && (
                <button
                  onClick={() => {
                    const m = matters.find(item => String(item._id) === String(selectedEvent.matterId));
                    if (m) {
                      onSelectMatter(m);
                      setSelectedEvent(null);
                    }
                  }}
                  className="btn btn-primary"
                  style={{ fontSize: '0.85rem' }}
                >
                  Open Case Workspace →
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
