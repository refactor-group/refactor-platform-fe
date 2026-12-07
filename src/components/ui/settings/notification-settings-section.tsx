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

const SUGGESTED_ACTIONS_EMAIL_ID = "suggested-actions-email";

function savedMessage(enabled: boolean): string {
  return enabled ? "Suggested actions email is on" : "Suggested actions email is off";
}

export const NotificationSettingsSection: FC = () => {
  const userId = useAuthStore((state) => state.userId);
  const { settings, isError, update } = useNotificationSettings(userId);
  // One save at a time, so an older reply can't land after a newer one.
  const [saving, setSaving] = useState(false);

  if (settings.none && isError) {
    return (
      <p className="text-sm text-muted-foreground">
        Couldn&apos;t load your notification settings. Refresh to try again.
      </p>
    );
  }

  const toggle = (current: NotificationSettings, enabled: boolean) => {
    setSaving(true);
    return update(current, { suggested_actions_email_enabled: enabled })
      .match(
      (saved) => toast.success(savedMessage(saved.suggested_actions_email_enabled)),
      (error) =>
        toast.error(
          isForbiddenError(error)
            ? PERMISSION_DENIED_MESSAGE
            : "Couldn't save that change · Try again"
        )
      )
      .finally(() => setSaving(false));
  };

  return (
    <FieldSet>
      <FieldGroup>
        <Field orientation="horizontal">
          <FieldContent>
            <FieldLabel htmlFor={SUGGESTED_ACTIONS_EMAIL_ID}>Suggested actions</FieldLabel>
            <FieldDescription>
              After a recorded session, email me the actions suggested from its transcript.
            </FieldDescription>
          </FieldContent>
          {/* Holds its place while loading so the row doesn't jump. */}
          <Switch
            id={SUGGESTED_ACTIONS_EMAIL_ID}
            className={settings.none ? "invisible" : undefined}
            disabled={settings.none}
            checked={settings.some && settings.val.suggested_actions_email_enabled}
            onCheckedChange={(enabled) => {
              if (settings.some && !saving) void toggle(settings.val, enabled);
            }}
          />
        </Field>
      </FieldGroup>
    </FieldSet>
  );
};
