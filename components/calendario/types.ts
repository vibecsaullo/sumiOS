export interface CalendarEvent {
  id: string;
  title: string;
  clientName: string;
  type: "call" | "delivery" | "meeting" | "payment";
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  meetingLink?: string;
  notes?: string;
  completed?: boolean;
}
