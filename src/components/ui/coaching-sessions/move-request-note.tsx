/** What someone wrote with a request or its answer, as plain text. */
export function MoveRequestNote({ note }: { note: string }) {
  return (
    <blockquote className="min-w-0 whitespace-pre-wrap rounded-input border px-3 py-2.5 text-sm text-ink-2 [overflow-wrap:anywhere]">
      {note}
    </blockquote>
  );
}
