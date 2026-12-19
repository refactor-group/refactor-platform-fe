"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface RemoveMemberDialogProps {
  name: string;
  organizationName: string;
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function RemoveMemberDialog({
  name,
  organizationName,
  pending,
  onConfirm,
  onCancel,
}: RemoveMemberDialogProps) {
  return (
    <AlertDialog
      open
      onOpenChange={(next) => {
        if (!next && !pending) onCancel();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            Remove {name} from {organizationName}
          </AlertDialogTitle>
          {/* asChild because the description holds two paragraphs, and
              AlertDialogDescription renders a <p> that cannot nest them. */}
          <AlertDialogDescription asChild>
            <div className="space-y-2">
              <p>
                They immediately lose access to this organization&apos;s
                coaching sessions, notes and actions.
              </p>
              <p>
                <span className="italic text-foreground">
                  Nothing is deleted.
                </span>{" "}
                Their coaching history stays with the people they work with
                here. Their account and other organizations are unaffected.
              </p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              e.preventDefault();
              onConfirm();
            }}
            disabled={pending}
          >
            {pending ? "Removing..." : "Remove"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
