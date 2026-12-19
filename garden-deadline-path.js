const isoDeadline = /^(\d{4}-\d{2}-\d{2})(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2}))?$/;
const rollingLabel = /^rolling(?: basis| deadlines?| applications?| submissions?)?\.?$/i;
const rollingStatement = /\b(?:no (?:application )?submission deadlines?|open until superseded|indefinite opportunity|(?:accepted|submitted|reviewed) (?:anytime|at any time|on (?:an? )?(?:rolling|continuing|ongoing) basis))\b/i;
const negativeSubmission = /\b(?:not|never) (?:be )?(?:accepted|submitted|reviewed)\b/i;

function deadlineInstant(value) {
  if (typeof value !== "string") return NaN;
  const raw = value.trim();
  const parts = isoDeadline.exec(raw);
  if (!parts) return NaN;
  const calendarDay = new Date(parts[1]);
  if (!Number.isFinite(calendarDay.getTime()) || calendarDay.toISOString().slice(0, 10) !== parts[1]) {
    return NaN;
  }
  return Date.parse(raw);
}

function explicitlyRolling(description) {
  if (typeof description !== "string") return false;
  if (rollingLabel.test(description.trim())) return true;
  return description.split(/[.!?;]+/).some(statement =>
    rollingStatement.test(statement) && !negativeSubmission.test(statement));
}

const bands = [
  { id: "urgent", label: "0–14 days", color: "#ff806e" },
  { id: "soon", label: "15–45 days", color: "#ffc547" },
  { id: "later", label: "46+ days", color: "#b69aff" },
  { id: "rolling", label: "Rolling", color: "#57d5af" },
  { id: "unstated", label: "Unstated", color: "#92c4ea" },
  { id: "past", label: "Passed", color: "#a5a6ad" },
];

const dayMs = 86400000;

export function deadlineBand(record, now) {
  if (record.deadline_precision === "rolling") return "rolling";
  const instant = deadlineInstant(record.deadline_parsed);
  if (!Number.isFinite(instant)) return explicitlyRolling(record.deadline_description) ? "rolling" : "unstated";
  const days = Math.floor(instant / dayMs) - Math.floor(now / dayMs);
  if (days < 0) return "past";
  if (days <= 14) return "urgent";
  if (days <= 45) return "soon";
  return "later";
}

/** Keep source order for ties and use the same groups for navigation and counts. */
export function makeDeadlinePath(slots, now = Date.now()) {
  const groups = new Map(bands.map(band => [band.id, []]));
  const open = [];
  for (const slot of slots) {
    const id = deadlineBand(slot.record, now);
    groups.get(id).push(slot);
    if (id !== "past" && id !== "unstated") open.push(slot);
  }
  const terraces = [];
  let nextDeadline;
  for (const band of bands) {
    const members = groups.get(band.id);
    if (!members.length) continue;
    if (band.id !== "rolling" && band.id !== "unstated") {
      members.sort((a, b) => Date.parse(a.record.deadline_parsed) - Date.parse(b.record.deadline_parsed));
      if (band.id !== "past") nextDeadline ??= members[0].record.deadline_parsed;
    }
    terraces.push({ ...band, slots: members, label: band.label + " · " + members.length });
  }
  return {
    terraces,
    slots: terraces.flatMap(terrace => terrace.slots),
    openCount: open.length,
    closingCount: groups.get("urgent").length + groups.get("soon").length,
    ceilingCount: open.filter(slot => slot.record.award_amount_parsed?.ceiling > 0).length,
    nextDeadline,
  };
}
