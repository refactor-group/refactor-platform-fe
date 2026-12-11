import type { ReactNode, Ref } from "react";
import { cn } from "@/components/lib/utils";
import { Card } from "@/components/ui/card";

export enum BriefingCardTone {
  Hero = "hero",
  Plain = "plain",
  Standard = "standard",
}

function shellToneClass(tone: BriefingCardTone): string {
  switch (tone) {
    case BriefingCardTone.Hero:
      return "border-brand-border bg-hero-wash";
    case BriefingCardTone.Plain:
      return "shadow-none";
    case BriefingCardTone.Standard:
      return "";
    default: {
      const _exhaustive: never = tone;
      throw new Error(`Unhandled briefing card tone: ${_exhaustive}`);
    }
  }
}

export function BriefingCard({
  tone,
  testId,
  children,
}: {
  tone: BriefingCardTone;
  testId: string;
  children: ReactNode;
}) {
  return (
    <Card
      data-testid={testId}
      className={cn("flex min-h-[420px] flex-col p-[22px]", shellToneClass(tone))}
    >
      {children}
    </Card>
  );
}

export function PlaceholderBar({ className }: { className: string }) {
  return <span aria-hidden className={cn("block rounded-md bg-fill", className)} />;
}

const LABEL_CLASS = "text-label font-medium text-ink-2";

export function BriefingCardLabel({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <p className={LABEL_CLASS}>
      {text}
      {children}
    </p>
  );
}

/** A label that can take focus when the control holding it inside the card goes away. */
export function FocusableBriefingCardLabel({ text, ref }: { text: string; ref: Ref<HTMLParagraphElement> }) {
  return (
    <p ref={ref} tabIndex={-1} className={cn(LABEL_CLASS, "outline-none")}>
      {text}
    </p>
  );
}
