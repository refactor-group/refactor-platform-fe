"use client";

import { redirect } from "next/navigation";
import { useAuthStore } from "@/lib/providers/auth-store-provider";

/** Opens the first settings page that applies to the viewer. */
export default function SettingsPage() {
  const canScheduleSessions = useAuthStore((state) => state.canScheduleSessions);
  redirect(canScheduleSessions ? "/settings/preferences" : "/settings/notifications");
}
