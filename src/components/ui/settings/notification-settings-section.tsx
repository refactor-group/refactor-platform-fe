"use client";

import { useState } from "react";
import type { FC } from "react";
import { toast } from "@/lib/toast";
import { useAuthStore } from "@/lib/providers/auth-store-provider";
import { useNotificationSettings } from "@/lib/api/notification-settings";
import { Switch } from "@/components/ui/switch";
import {
  FieldSet,
  FieldGroup,
  Field,
  FieldLabel,
  FieldContent,
  FieldDescription,
} from "@/components/kibo/ui/field";
import { isForbiddenError, PERMISSION_DENIED_MESSAGE } from "@/types/entity-api-error";
import type { NotificationSettings } from "@/types/notification-settings";
import type { Option } from "@/types/option";

type SettingKey = keyof NotificationSettings;

interface SettingRow {
  key: SettingKey;
  id: string;
  label: string;
  description: string;
}

const ROWS: SettingRow[] = [
  {
    key: "suggested_actions_email_enabled",
    id: "suggested-actions-email",
    label: "Suggested actions",
    description: "After a recorded session, email me the actions suggested from its transcript.",
  },
  {
    key: "action_due_reminder_email_enabled",
    id: "action-due-reminder-email",
    label: "Action due reminders",
    description: "The day before my actions are due, email me a list of them.",
  },
];

export const NotificationSettingsSection: FC = () => {
  const userId = useAuthStore((state) => state.userId);
  const { settings, isError, update } = useNotificationSettings(userId);
  // One save at a time across all switches, so an older reply can't land after a newer one.
  const [saving, setSaving] = useState(false);

  if (settings.none && isError) {
    return (
      <p className="text-sm text-muted-foreground">
        Couldn&apos;t load your notification settings. Refresh to try again.
      </p>
    );
  }

  const toggle = (key: SettingKey, enabled: boolean) => {
    if (settings.none || saving) return;
    setSaving(true);
    void update(settings.val, { [key]: enabled })
      .mapErr((error) =>
        toast.error(
          isForbiddenError(error)
            ? PERMISSION_DENIED_MESSAGE
            : "Couldn't save that change · Try again"
        )
      )
      .then(() => setSaving(false));
  };

  return (
    <FieldSet>
      <FieldGroup>
        {ROWS.map((row) => (
          <SettingSwitch key={row.key} row={row} settings={settings} onToggle={toggle} />
        ))}
      </FieldGroup>
    </FieldSet>
  );
};

const SettingSwitch: FC<{
  row: SettingRow;
  settings: Option<NotificationSettings>;
  onToggle: (key: SettingKey, enabled: boolean) => void;
}> = ({ row, settings, onToggle }) => (
  <Field orientation="horizontal">
    <FieldContent>
      <FieldLabel htmlFor={row.id}>{row.label}</FieldLabel>
      <FieldDescription>{row.description}</FieldDescription>
    </FieldContent>
    {/* Holds its place while loading so the row doesn't jump. */}
    <Switch
      id={row.id}
      className={settings.none ? "invisible" : undefined}
      disabled={settings.none}
      checked={settings.some && settings.val[row.key] === true}
      onCheckedChange={(enabled) => onToggle(row.key, enabled)}
    />
  </Field>
);
