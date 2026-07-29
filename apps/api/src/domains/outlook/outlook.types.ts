// Microsoft 365 / Outlook mail connection (per-company), stored in
// connections with connector_id = 'outlook'.

export interface OutlookStatus {
  connected: boolean;
  /** The connected mailbox address, when known. */
  email: string | null;
  connected_at: string | null;
  /** True when running without real Microsoft credentials (simulated link). */
  demo: boolean;
}

/** What we persist in connections.credentials_json (connector_id = 'outlook') — encrypted at rest (secretBox). */
export interface OutlookCredentials {
  demo: boolean;
  email: string | null;
  access_token?: string;
  refresh_token?: string;
  expires_at?: number; // epoch ms
  scope?: string;
}

/** An email synced from Graph sent mail, matched to a client via email.matcher.ts. */
export interface EmailMessage {
  id: string;
  company_id: string;
  client_id: string | null;
  outlook_id: string | null;
  sender_email: string;
  recipient_emails: string[];
  subject: string;
  body_preview: string | null;
  full_body: string | null;
  received_at: Date;
  is_draft: boolean;
  synced_at: Date;
  created_at: Date;
}

/** A calendar event synced from Graph, categorized to a project via its `categories`. */
export interface CalendarEvent {
  id: string;
  company_id: string;
  project_id: string | null;
  external_id: string;
  subject: string | null;
  start_at: Date;
  end_at: Date;
  is_all_day: boolean;
  categories: string[];
  attendee_emails: string[];
  synced_at: Date;
  created_at: Date;
}
