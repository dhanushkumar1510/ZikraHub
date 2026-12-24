export const SPECIAL_MARKS = ["-", "N/A", "NIL"];

export function isValidMark(value, maximum, allowBlank = true) {
  const mark = String(value ?? "").trim().toUpperCase();
  if (!mark) return allowBlank;
  if (SPECIAL_MARKS.includes(mark)) return true;
  if (!/^\d+(\.\d{1,2})?$/.test(mark)) return false;
  const numeric = Number(mark);
  return Number.isFinite(numeric) && numeric >= 0 && numeric <= Number(maximum);
}

export function isValidMaximum(value) {
  const str = String(value ?? "").trim();
  return /^\d+(\.\d{1,2})?$/.test(str) &&
    Number(str) >= 0.01 && Number(str) <= 99999.99;
}

export function emptySubject(count = 0) {
  return {
    name: "", internals: Array(count).fill(""), external_maximum: "100",
    external_mark: "", attempts: [],
  };
}

export function adjustInternalCount(draft, count) {
  const n = Math.max(0, Math.min(12, count));
  return {
    ...draft,
    internal_maximums: Array.from({ length: n }, (_, i) => draft.internal_maximums[i] ?? "25"),
    subjects: draft.subjects.map((subject) => ({
      ...subject, internals: Array.from({ length: n }, (_, i) => subject.internals[i] ?? ""),
    })),
  };
}

export function draftError(draft, complete = false) {
  if (!draft.internal_maximums.every(isValidMaximum)) return "Enter a valid maximum for every internal exam.";
  if (complete && !draft.subjects.length) return "Add at least one subject.";
  for (const [i, subject] of draft.subjects.entries()) {
    if (complete && !subject.name.trim()) return `Enter the name of subject ${i + 1}.`;
    if (!isValidMaximum(subject.external_maximum)) return `Enter a valid external maximum for subject ${i + 1}.`;
    if (!isValidMark(subject.external_mark, subject.external_maximum, !complete)) return `Check the external mark for subject ${i + 1}.`;
    if (subject.internals.length !== draft.internal_maximums.length) return "Internal exam counts do not match.";
    if (!subject.internals.every((mark, j) => isValidMark(mark, draft.internal_maximums[j], !complete))) {
      return `Check the internal marks for subject ${i + 1}.`;
    }
  }
  return "";
}

export function eligibleYear(year, semesters, currentYear = new Date().getFullYear()) {
  return Number.isInteger(Number(year)) && Number(year) >= 1960 &&
    Number(year) <= currentYear && Number(year) + Math.ceil(semesters / 2) - 1 >= currentYear;
}

export function countdown(deadline, now = Date.now()) {
  if (!deadline) return null;
  const total = Math.max(0, Math.ceil((new Date(deadline).getTime() - now) / 1000));
  return { days: Math.floor(total / 86400), hours: Math.floor(total % 86400 / 3600),
    minutes: Math.floor(total % 3600 / 60), seconds: total % 60, locked: total === 0 };
}

export function formattedDate(date) {
  return date ? new Date(date).toLocaleString("en-IN", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata"
  }) : "";
}
