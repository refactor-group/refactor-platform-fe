"use client";

import { NotificationSettingsSection } from "@/components/ui/settings/notification-settings-section";

export default function NotificationsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Email notifications</h2>
        <p className="text-sm text-muted-foreground">
          Choose which emails you get.
        </p>
      </div>
      <NotificationSettingsSection />
    </div>
  );
}
