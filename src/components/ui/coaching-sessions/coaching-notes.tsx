"use client";

import { useEffect, useState } from "react";
import { EditorProvider, useCurrentEditor } from "@tiptap/react";
import { FileText } from "lucide-react";
import { SimpleToolbar } from "@/components/ui/coaching-sessions/coaching-notes/simple-toolbar";
import { LinkBubbleMenu } from "@/components/ui/tiptap-ui/link-bubble-menu/link-bubble-menu";
import { SelectionBubbleMenu } from "@/components/ui/tiptap-ui/selection-bubble-menu/selection-bubble-menu";
import type { PanelSection } from "@/components/ui/coaching-sessions/coaching-session-panel-selector";
import { useEditorCache } from "@/components/ui/coaching-sessions/editor-cache-context";
import { useIsCoachingSessionCancelled } from "@/lib/contexts/coaching-session-cancelled-context";
import { Spinner } from "@/components/ui/spinner";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import type { Extensions } from "@tiptap/core";
import { toast } from "@/lib/toast";
import "@/styles/simple-editor.scss";
import "@/styles/tiptap-table.scss";

// Suppresses the reassurance hint on the fast path (sub-second joins).
const PREPARING_HINT_DELAY_MS = 1500;

// Main component: orchestrates editor state and rendering logic

interface CoachingNotesProps {
  onAddAs?: (section: PanelSection, selectedText: string) => void;
  lockedSections?: readonly PanelSection[];
}

const CoachingNotes = ({ onAddAs, lockedSections = [] }: CoachingNotesProps) => {
  const { extensions, isReady, isLoading, error, resetCache } = useEditorCache();
  const isCancelled = useIsCoachingSessionCancelled();

  if (isCancelled && (error || extensions.length === 0)) {
    return <NotesUnavailable />;
  }

  if (error) {
    return renderErrorState(resetCache);
  }

  if (isLoading || extensions.length === 0) {
    return <LoadingState />;
  }

  return renderReadyEditor(extensions, isReady && !isCancelled, isCancelled ? undefined : onAddAs, lockedSections);
};

const LoadingState = () => {
  const [showHint, setShowHint] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShowHint(true), PREPARING_HINT_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="coaching-notes-editor">
      <div className="toolbar-container">
        <div className="flex items-center gap-2 p-2">
          <Skeleton className="h-8 w-8 rounded" />
          <Skeleton className="h-8 w-8 rounded" />
          <Skeleton className="h-8 w-8 rounded" />
          <Skeleton className="h-8 w-px bg-border mx-1" />
          <Skeleton className="h-8 w-8 rounded" />
          <Skeleton className="h-8 w-8 rounded" />
        </div>
      </div>
      <div className="coaching-notes-loading">
        <Spinner className="size-8" />
        <p className="text-sm text-muted-foreground">
          Preparing your coaching notes…
        </p>
        {showHint && (
          <p className="text-xs text-muted-foreground max-w-xs text-center">
            New sessions can take a few seconds to get ready the first time.
          </p>
        )}
      </div>
    </div>
  );
};

const NotesUnavailable = () => (
  <div className="coaching-notes-editor">
    <div className="flex min-h-[300px] items-center justify-center">
      <div className="flex flex-col items-center text-center">
        <FileText className="size-12 text-muted-foreground mb-4" />
        <p className="text-sm text-muted-foreground">These notes are no longer available.</p>
      </div>
    </div>
  </div>
);

const renderErrorState = (onRetry: () => void) => (
  <div className="coaching-notes-editor">
    <div className="coaching-notes-error">
      <div className="flex flex-col items-center text-center">
        <FileText className="size-12 text-muted-foreground mb-4" />
        <p className="mb-2 font-medium">Couldn&apos;t load the notes</p>
        <p className="text-sm text-muted-foreground mb-4">
          Try again, or refresh the page if it keeps happening.
        </p>
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try Again
        </Button>
      </div>
    </div>
  </div>
);

const renderReadyEditor = (
  extensions: Extensions,
  editable: boolean,
  onAddAs?: (section: PanelSection, selectedText: string) => void,
  lockedSections: readonly PanelSection[] = [],
) => {
  try {
    return renderReadyEditorContent(extensions, editable, onAddAs, lockedSections);
  } catch (error) {
    console.error("Editor initialization failed:", error);
    return (
      <div className="coaching-notes-editor">
        <div className="coaching-notes-error">
          <div className="text-center">
            <p className="mb-2">Couldn&apos;t load the notes editor</p>
            <p className="text-sm opacity-80">Refresh the page to try again.</p>
          </div>
        </div>
      </div>
    );
  }
};

// Editor rendering

const renderReadyEditorContent = (
  extensions: Extensions,
  editable: boolean,
  onAddAs?: (section: PanelSection, selectedText: string) => void,
  lockedSections: readonly PanelSection[] = [],
) => (
  <div className="coaching-notes-editor">
    <EditorProvider
      extensions={extensions}
      autofocus={false}
      immediatelyRender={false}
      shouldRerenderOnTransaction={false}
      onContentError={handleEditorContentError}
      editorProps={{
        attributes: {
          class: "tiptap ProseMirror",
          spellcheck: "true",
        },
        editable: () => editable,
        handleDOMEvents: {
          click: createLinkClickHandler(),
        },
      }}
      slotBefore={
        <div className="toolbar-container">
          <NotesToolbar />
        </div>
      }
    >
      <NotesEditorRegistrar editable={editable} />
      <LinkBubbleMenu />
      {onAddAs && <SelectionBubbleMenu onAddAs={onAddAs} lockedSections={lockedSections} />}
    </EditorProvider>
  </div>
);

const NotesToolbar = () => {
  const { imageUploadContext } = useEditorCache();

  return <SimpleToolbar imageContext={imageUploadContext} />;
};

// Bridges the live editor instance up to the shared EditorCacheContext so
// non-editor descendants (the Topics panel) can insert content into the notes.
const NotesEditorRegistrar = ({ editable }: { editable: boolean }) => {
  const { editor } = useCurrentEditor();
  const { registerEditor } = useEditorCache();

  // editorProps alone doesn't re-render the toolbar; setEditable emits an update that does.
  useEffect(() => {
    editor?.setEditable(editable);
  }, [editor, editable]);

  useEffect(() => {
    registerEditor(editor ?? null);
    return () => registerEditor(null);
  }, [editor, registerEditor]);

  return null;
};

// Event handling utilities

const createLinkClickHandler = () => (_view: unknown, event: Event) => {
  const target = event.target as HTMLElement;
  const mouseEvent = event as MouseEvent;

  if (isShiftClickOnLink(target, mouseEvent)) {
    event.preventDefault();
    openLinkInNewTab(target);
    return true;
  }
  return false;
};

const isShiftClickOnLink = (
  target: HTMLElement,
  event: MouseEvent
): boolean => {
  return !!(
    (target.tagName === "A" || target.parentElement?.tagName === "A") &&
    event.shiftKey
  );
};

const openLinkInNewTab = (target: HTMLElement) => {
  const href =
    target.getAttribute("href") || target.parentElement?.getAttribute("href");
  if (href) {
    window.open(href, "_blank")?.focus();
  }
};

const handleEditorContentError = (error: unknown) => {
  console.error("Editor content error:", error);

  // Show user-friendly error message via toast
  toast.error("Couldn't update the notes · Try again");
};

export { CoachingNotes };
