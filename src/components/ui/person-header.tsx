"use client";

import type { ReactNode } from "react";
import { PersonAvatar } from "@/components/ui/avatar";
import type { Id } from "@/types/general";
import { type Option, None } from "@/types/option";

interface PersonHeaderProps {
  userId: Id;
  initials: string;
  fullName: string;
  detail: Option<string>;
  /** Follows the detail on its line, wrapping under it when the rail is narrow. */
  trailing?: Option<ReactNode>;
}

function DetailLine({ detail, trailing }: { detail: string; trailing: Option<ReactNode> }) {
  if (trailing.none) return <p className="truncate text-xs text-muted-foreground">{detail}</p>;
  return (
    <p className="flex flex-wrap items-center text-xs text-muted-foreground">
      <span className="min-w-0 truncate">{detail}</span>
      {trailing.val}
    </p>
  );
}

/** A dialog rail's 36px avatar and name, with an optional line beneath. */
export function PersonHeader({ userId, initials, fullName, detail, trailing = None }: PersonHeaderProps) {
  return (
    <div className="flex items-center gap-3">
      <PersonAvatar userId={userId} initials={initials} size={36} />
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{fullName}</p>
        {detail.some && <DetailLine detail={detail.val} trailing={trailing} />}
      </div>
    </div>
  );
}
