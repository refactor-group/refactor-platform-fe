"use client";

import { LabeledSelect } from "@/components/ui/labeled-select";
import { PersonCard, PersonPicker } from "@/components/ui/person-picker";
import { Skeleton } from "@/components/ui/skeleton";
import type { CoachChoice, WhoModel } from "@/lib/new-session-dialog-model";
import { menuPerson } from "@/lib/people";
import { None } from "@/types/option";

const SKELETON_CARDS = 4;

function WhoSkeleton() {
  return (
    <div aria-busy className="flex flex-col gap-4">
      <Skeleton className="h-11 max-w-[360px] rounded-input motion-reduce:animate-none modal:h-10" />
      <div className="grid grid-cols-1 gap-2 modal:grid-cols-2">
        {Array.from({ length: SKELETON_CARDS }, (_, index) => (
          <div key={index} className="flex min-h-14 items-center gap-3 px-3 py-2.5">
            <Skeleton className="h-9 w-9 shrink-0 rounded-full motion-reduce:animate-none" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-3.5 w-28 motion-reduce:animate-none" />
              <Skeleton className="h-3 w-36 motion-reduce:animate-none" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function WhoNote({ text }: { text: string }) {
  return <p className="text-sm text-muted-foreground">{text}</p>;
}

function WhoBody({ state, selectedId, onSelect }: Omit<WhoModel, "organization" | "coaches">) {
  switch (state.kind) {
    case "loading":
      return <WhoSkeleton />;
    case "error":
      return <WhoNote text="Couldn't load who you can schedule with. Close and try again." />;
    case "empty":
      return <WhoNote text="You have nobody to schedule with in this organization yet." />;
    case "ready":
      return <PersonPicker people={state.people} selectedId={selectedId} onSelect={onSelect} />;
    default: {
      const _exhaustive: never = state;
      throw new Error(`Unhandled who state: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

/** Apart from the people to schedule with: someone can be both. */
function Coaches({ coaches, onPick }: CoachChoice) {
  return (
    <section aria-labelledby="who-coaches">
      <h3 id="who-coaches" className="text-label font-medium text-muted-foreground">
        {coaches.length === 1 ? "Your coach" : "Your coaches"}
      </h3>
      <p className="mt-0.5 text-xs text-muted-foreground">You send a request, and they accept it.</p>
      <div className="mt-2 grid grid-cols-1 gap-2 modal:grid-cols-2">
        {coaches.map(({ relationshipId, coach }) => (
          <PersonCard
            key={relationshipId}
            person={{
              ...menuPerson(coach.id, coach.first_name, coach.last_name, coach.email),
              subline: None,
              inactive: false,
              selectable: true,
            }}
            selected={false}
            movesOn
            onSelect={() => onPick(relationshipId)}
          />
        ))}
      </div>
    </section>
  );
}

export function WhoStep({ organization, coaches, ...who }: WhoModel) {
  if (organization.none && coaches.none) return <WhoBody {...who} />;
  return (
    <div className="flex flex-col gap-4">
      {organization.some && <LabeledSelect label="Organization" {...organization.val} />}
      {coaches.some && <Coaches {...coaches.val} />}
      {coaches.some ? (
        <section aria-labelledby="who-schedule">
          <h3 id="who-schedule" className="mb-2 text-label font-medium text-muted-foreground">
            People you schedule
          </h3>
          <WhoBody {...who} />
        </section>
      ) : (
        <WhoBody {...who} />
      )}
    </div>
  );
}
