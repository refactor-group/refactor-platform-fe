/** A user's email notification choices; the backend fills defaults for any never chosen. */
export interface NotificationSettings {
  suggested_actions_email_enabled: boolean;
  action_due_reminder_email_enabled: boolean;
}

/** A PUT body: each field sent changes that setting, each omitted keeps it. */
export interface NotificationSettingsUpdate {
  suggested_actions_email_enabled?: boolean;
  action_due_reminder_email_enabled?: boolean;
}
