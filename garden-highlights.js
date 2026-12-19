// Mode rules use only the lightweight index. Opening a grant still fetches its full record.
export const views = {
  all: { name: "All plants", matches: () => true },
  arrivals: { name: "New arrivals", matches: s => s.record.feed_debut === true },
  deadline: { name: "Deadlines", hint: "Due within 45 days", matches: s => s.bloom },
  funding: { name: "Funding", hint: "Larger drops mean higher funding caps", matches: s => s.record.award_amount_parsed?.ceiling > 0 },
  research: { name: "Research", hint: "Bees for papers, fruit for prior awards", matches: s => s.papers > 0 || s.awards > 0 },
  gaps: { name: "High gaps", hint: "Evidence-backed gap score of 70+", matches: s => !s.neutral && s.score >= 70 },
  saved: { name: "My garden", hint: "Saved on this device", matches: (s, saved) => saved.has(s.record.opportunity_id) },
};

const drawings = {
  butterfly: `<path d="M18 13Q12 2 10 7M18 13Q24 2 26 7" fill="none"/>
    <g class="flutter"><path fill="#fc63ad" d="M18 18C-3-13-3 23 10 21C-1 33 15 36 18 22C21 36 37 33 26 21C39 23 39-13 18 18Z"/>
    <path fill="#904ce3" d="M15 21Q6 20 9 28Q15 30 15 21M21 21Q30 20 27 28Q21 30 21 21"/>
    <g fill="#fff298" stroke="none"><circle cx="9" cy="13" r="3"/><circle cx="27" cy="13" r="3"/></g></g>
    <ellipse cx="18" cy="19" rx="2" ry="7" fill="#422850"/>`,
  bee: `<g class="flutter" fill="#ddffff"><path d="M19 16C2 16 11-7 19 11C28-5 36 13 19 16Z"/></g>
    <path fill="#422850" d="M8 19L1 22L9 24Z"/><ellipse cx="18" cy="21" rx="13" ry="9" fill="#ffcd38"/>
    <path d="M12 14Q9 20 13 28M19 13Q16 20 20 29" fill="none" stroke-width="3.5"/>
    <circle cx="26" cy="19" r="1.4"/><path d="M25 24Q28 26 31 22" fill="none"/>`,
  firefly: `<g class="flutter" fill="#adffea"><path d="M18 17C-3 24 4 4 17 12C31 3 39 24 18 17Z"/></g>
    <circle cx="18" cy="10" r="5" fill="#243652"/><ellipse cx="18" cy="22" rx="7" ry="10" fill="#eaff43"/>
    <path d="M12 18H24" stroke-width="4"/><circle cx="18" cy="25" r="4" fill="#ffffcb" stroke="none"/>`,
  drop: '<path fill="#38cfff" d="M18 2Q30 18 30 22A12 12 0 0 1 6 22Q6 18 18 2Z"/><path d="M12 20Q10 24 14 26" stroke="white" stroke-width="3" fill="none"/>',
  fruit: '<path fill="#ff6755" d="M18 12C0 3 4 35 17 31C30 37 38 4 18 12Z"/><path d="M18 14Q19 2 8 4Q9 11 18 10L22 3" fill="#adf373"/><path d="M10 19L12 16" stroke="white" stroke-width="3"/>',
  sprout: '<path d="M17 32Q21 15 5 12Q4 28 18 24Q14 5 33 5Q33 23 18 21" fill="#8bf780" stroke-width="2.7"/>',
  flower: '<path d="M13 12C10-1 26-1 23 12C36 5 40 21 26 21C37 32 20 38 18 25C16 38-1 32 10 21C-4 21 0 5 13 12Z" fill="#ffcf38"/><circle cx="18" cy="18" r="5" fill="#fff4b8"/>',
};

export function visitor(mode, slot, saved) {
  if (mode === "all") {
    if (saved.has(slot.record.opportunity_id)) return "firefly";
    if (slot.record.feed_debut) return "butterfly";
    if (slot.papers >= 5) return "bee";
    return "";
  }
  if (mode === "research") return slot.papers ? "bee" : "fruit";
  return { funding: "drop", gaps: "sprout", deadline: "flower", arrivals: "butterfly", saved: "firefly" }[mode];
}

export function icon(kind) {
  return `<svg aria-hidden="true" class="garden-visitor ${kind}" viewBox="0 0 36 36" stroke="#352344" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${drawings[kind]}</svg>`;
}
