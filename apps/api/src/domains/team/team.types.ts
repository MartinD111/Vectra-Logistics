// Company team members (users belonging to a company) + per-user KPIs computed
// from the activity_events event spine (actor_id).

export interface TeamMember {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  role: string;
  custom_role_title: string | null;
  phone: string | null;
  is_verified: boolean;
  created_at: Date;
}

export type InvitationStatus = 'pending' | 'accepted' | 'expired' | 'revoked';
export type InvitationDeliveryStatus = 'pending' | 'sent' | 'failed';

export interface TeamInvitation {
  id: string;
  company_id: string;
  email: string;
  role: 'carrier' | 'shipper' | 'admin';
  role_label: string | null;
  status: InvitationStatus;
  delivery_status: InvitationDeliveryStatus;
  delivery_error: string | null;
  expires_at: Date;
  invited_by: string | null;
  accepted_by: string | null;
  accepted_at: Date | null;
  revoked_at: Date | null;
  last_resent_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface PublicInvitation {
  status: InvitationStatus;
  role_label: string | null;
  expires_at: Date;
  email_hint: string;
}

/** A project the member is assigned to, with their planned % of workday. */
export interface ProjectAssignment {
  id: string;
  company_id: string;
  project_id: string;
  user_id: string;
  planned_pct: number;
  created_at: Date;
  updated_at: Date;
}

/** Per-member activity summary for the team overview. */
export interface TeamMemberActivity extends TeamMember {
  total_events: number;
  events_last_7d: number;
  last_activity_at: string | null;
}

/** Detailed KPIs for a single member. */
export interface MemberStats {
  user_id: string;
  total_events: number;
  events_last_7d: number;
  by_verb: { verb: string; count: number }[];
  last_activity_at: string | null;
}

/** A project's assigned members, joined with user identity — used by the people block. */
export interface ProjectMember {
  assignment_id: string;
  user_id: string;
  first_name: string;
  last_name: string;
  email: string;
  custom_role_title: string | null;
  planned_pct: number;
}
