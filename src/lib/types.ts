export type Decision = 'approved' | 'rejected'

export type Profile = {
  id: string
  name: string
  age: number
  phone: string
  email: string
  deadline: string
  registered_at: string
  decision?: Decision | null
  decision_at?: string | null
}

export type Submission = {
  id: string
  url: string
  submitted_at: string
  updated_at: string
}

export type CandidateDashboard = {
  token: string
  profile: Profile | null
  submission: Submission | null
}

export type AdminCandidateRow = {
  token: string
  token_id: string
  token_note: string
  candidate: Profile
  submission: Submission | null
}

export type AdminTokenRow = {
  id: string
  token: string
  role: 'candidate'
  note: string
  revoked: boolean
  revoked_at: string | null
  created_at: string
  recipient_email: string | null
  email_sent_at: string | null
  usage: {
    name: string
    phone: string
    email: string
    has_submission: boolean
    registered_at: string
  } | null
}

export type EmailTemplateKind = 'token_invite' | 'result_approved' | 'result_rejected'

export type EmailTemplate = {
  kind: EmailTemplateKind
  subject: string
  body_text: string
  updated_at: string
  updated_by: string | null
}

export type CandidateDecisionResult = {
  decision: Decision
  decision_at: string
  candidate_name: string
}

export type BulkCreateResult = {
  email: string
  token: string | null
  status: 'created' | 'error'
  error_code: string | null
}

export type CreatedTokenWithEmail = {
  id: string
  token: string
  recipient_email: string
  note: string
  created_at: string
}

export type ValidateTokenResult = {
  token_id: string
  candidate_id: string | null
  has_profile: boolean
}

export type CreatedToken = {
  id: string
  token: string
  note: string
  created_at: string
}

export type SubmitResult = {
  id: string
  submitted_at: string
  updated_at: string
  is_new: boolean
}

export type WhoamiAdmin = {
  github_username: string | null
  is_admin: boolean
}

export type RpcErrorCode =
  | 'TOKEN_REQUIRED'
  | 'TOKEN_INVALID'
  | 'TOKEN_REVOKED'
  | 'TOKEN_ROLE_MISMATCH'
  | 'TOKEN_NOT_FOUND'
  | 'TOKEN_NOT_REVOKED'
  | 'TOKEN_HAS_CANDIDATE'
  | 'TOKEN_GENERATION_FAILED'
  | 'CANDIDATE_ALREADY_REGISTERED'
  | 'CANDIDATE_NOT_REGISTERED'
  | 'DEADLINE_EXPIRED'
  | 'INVALID_REPO_URL'
  | 'INVALID_DAYS'
  | 'INVALID_EMAIL'
  | 'NOT_AUTHENTICATED'
  | 'NOT_AUTHORIZED'
  | 'RESEND_NOT_CONFIGURED'
  | 'RESEND_FAILED'
  | 'EMAIL_ALREADY_HAS_ACTIVE_TOKEN'
  | 'INVALID_EMAILS_ARRAY'
  | 'INVALID_SUBJECT'
  | 'INVALID_BODY'
  | 'TEMPLATE_NOT_FOUND'
  | 'INVALID_DECISION'
  | 'CANDIDATE_ALREADY_DECIDED'
  | 'CANDIDATE_NOT_FOUND'

export type AuditAction =
  | 'token.create'
  | 'token.revoke'
  | 'token.restore'
  | 'token.delete'
  | 'token.invited'
  | 'token.bulk_invited'
  | 'candidate.deadline_extended'
  | 'candidate.email_resent'
  | 'candidate.approved'
  | 'candidate.rejected'
  | 'template.updated'

export type AuditEntry = {
  id: string
  actor_username: string
  action: AuditAction
  target_type: 'token' | 'candidate'
  target_label: string
  metadata: Record<string, unknown>
  created_at: string
}

export type ExtendDeadlineResult = {
  new_deadline: string
  candidate_name: string
}

export type SendEmailResult = {
  ok: true
  resend_id?: string
  candidate_name: string
  recipient_email: string
}
