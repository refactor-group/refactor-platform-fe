import { InfoButton, InfoButtonSize } from "@/components/ui/info-button";
import { TimezoneChip } from "@/components/ui/timezone/timezone-chip";
import { TimezoneChipSize } from "@/lib/timezone-menu";

/** The (i) beside the header's time; it also holds the zone chip while the viewer is away. */
export function SessionHeaderTimeInfo({ info }: { info: string }) {
  return (
    <InfoButton
      title="Session time"
      info={info}
      size={InfoButtonSize.Label}
      contentClassName="w-72"
      className="-ml-1"
    >
      <TimezoneChip size={TimezoneChipSize.Inline} />
    </InfoButton>
  );
}
