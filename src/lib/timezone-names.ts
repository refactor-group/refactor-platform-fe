const UTC_IDS = new Set(["UTC", "GMT", "Etc/UTC", "Etc/GMT", "Etc/Universal"]);

// The id's sign is inverted: Etc/GMT+5 is five hours behind UTC.
const FIXED_OFFSET = /^Etc\/GMT([+-])(\d{1,2})$/;

const RENAMED = new Map([
  ["Calcutta", "Kolkata"],
  ["Kiev", "Kyiv"],
  ["Saigon", "Ho Chi Minh"],
  ["Katmandu", "Kathmandu"],
  ["Rangoon", "Yangon"],
  ["Godthab", "Nuuk"],
  ["Faeroe", "Faroe"],
  ["St_Johns", "St. John's"],
  ["DumontDUrville", "Dumont d'Urville"],
]);

function fixedOffsetName(sign: string, hours: string): string {
  if (Number(hours) === 0) return "UTC";
  return `UTC${sign === "+" ? "-" : "+"}${Number(hours)}`;
}

function segmentName(segment: string): string {
  return RENAMED.get(segment) ?? segment.replace(/^St_/, "St. ").replace(/_/g, " ");
}

/** A zone's city, e.g. "Lisbon" for "Europe/Lisbon". */
export function zoneCity(zone: string): string {
  if (UTC_IDS.has(zone)) return "UTC";
  const fixed = FIXED_OFFSET.exec(zone);
  if (fixed) return fixedOffsetName(fixed[1], fixed[2]);
  return segmentName(zone.slice(zone.lastIndexOf("/") + 1));
}

/** A zone's name in a sentence, e.g. "Lisbon time". */
export function zoneLabel(zone: string): string {
  return `${zoneCity(zone)} time`;
}
