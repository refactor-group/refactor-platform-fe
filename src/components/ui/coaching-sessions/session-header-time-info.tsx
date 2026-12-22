import { InfoButton, InfoButtonSize } from "@/components/ui/info-button";
import { TimezoneChip } from "@/components/ui/timezone/timezone-chip";
import { TimezoneChipSize } from "@/lib/timezone-menu";

/** The (i) beside the header's time: the zone note, and the zone chip while the viewer is away. */
export function SessionHeaderTimeInfo({ info, zoneNote }: { info: string; zoneNote: string }) {
  return (
    <InfoButton
      title="Session time"
      info={info}
      size={InfoButtonSize.Label}
      contentClassName="w-72"
      className="-ml-1"
    >
      <p className="text-muted-foreground">{zoneNote}</p>
      <TimezoneChip size={TimezoneChipSize.Inline} className="mt-2" />
    </InfoButton>
  );
}
