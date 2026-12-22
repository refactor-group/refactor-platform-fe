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
import { buttonVariants } from "@/components/ui/button";

interface ReplaceTranscriptionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: (event: Event) => void;
  /** Opens the meeting without starting a recording. */
  onJoinOnly: () => void;
  onReplace: () => void;
}

export function ReplaceTranscriptionDialog({ open, onOpenChange, onCloseAutoFocus, onJoinOnly, onReplace }: ReplaceTranscriptionDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent onCloseAutoFocus={onCloseAutoFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle>Replace existing transcription?</AlertDialogTitle>
          <AlertDialogDescription>
            This coaching session already has a transcription. Joining with transcription again will start a new
            recording and replace the existing transcript. This can&apos;t be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep existing transcript</AlertDialogCancel>
          <AlertDialogAction className={buttonVariants({ variant: "secondary" })} onClick={onJoinOnly}>
            Join without recording
          </AlertDialogAction>
          <AlertDialogAction onClick={onReplace}>Replace transcription</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
