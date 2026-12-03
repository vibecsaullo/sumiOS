export type CalendarViewMode = "day" | "week" | "month";
export type CalendarEventKind = "appointment" | "block" | "task";
export type CalendarTaskPhase = "waiting" | "completed" | "overdue";
export type CalendarEventStatus =
  | "scheduled"
  | "confirmed"
  | "in_progress"
  | "completed"
  | "cancelled"
  | "no_show";

export type CalendarRecurrence = "none" | "daily" | "weekly" | "monthly" | "yearly";

export interface CalendarEvent {
  id: string;
  title: string;
  clientName: string;
  type: "call" | "delivery" | "meeting" | "payment";
  date: string; // YYYY-MM-DD (legado / local)
  time: string; // HH:mm (legado / local)
  meetingLink?: string;
  notes?: string;
  completed?: boolean;
  color?: string;
  all_day?: boolean;
  recurrence?: CalendarRecurrence;
  recurrence_count?: number;

  // Campos profissionais (Fase 1 & 2)
  start_at?: string; // UTC ISO 8601
  end_at?: string; // UTC ISO 8601
  kind?: CalendarEventKind;
  status?: CalendarEventStatus;
  category?: string;
  owner_id?: string | null;
  owner_name?: string;
  owner_avatar?: string | null;
  owners?: { id?: string | null; name: string; avatar_url?: string | null }[];
  lead_id?: string | null;
  deal_id?: string | null;
  series_id?: string | null;
  session_number?: number | null;
  total_sessions?: number | null;
  reminder_at?: string | null;
  reminder_status?: "none" | "pending" | "sent" | "cancelled";
}

export interface AvailabilityRule {
  id?: string;
  owner_id?: string | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
  active: boolean;
}

export interface WaitlistItem {
  id: string;
  lead_id: string | null;
  client_name: string;
  contact_phone: string;
  preferred_owner_id: string | null;
  preferred_owner_name: string;
  category: string;
  desired_window: string;
  notes: string;
  status: "waiting" | "scheduled" | "dismissed";
  created_at: string;
}

export interface PositionedCalendarEvent {
  event: CalendarEvent;
  startMs: number;
  endMs: number;
  topPx: number;
  heightPx: number;
  columnIndex: number;
  totalColumns: number;
}
