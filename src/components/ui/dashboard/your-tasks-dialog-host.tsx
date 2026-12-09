"use client";

import { YourTasksDialog } from "@/components/ui/dashboard/your-tasks-dialog";
import { useYourTasksDialogStore } from "@/lib/providers/your-tasks-dialog-store-provider";
import { siteConfig } from "@/site.config";

export function YourTasksDialogHost() {
  const open = useYourTasksDialogStore((state) => state.open);
  const close = useYourTasksDialogStore((state) => state.close);
  if (open.none) return null;
  const { id, request } = open.val;
  return <YourTasksDialog key={id} request={request} onClose={() => close(id)} locale={siteConfig.locale} />;
}
