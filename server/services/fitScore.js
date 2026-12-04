const PROFILES = {
  software: {
    label: "Software Engineering",
    perHit: 4,
    keywords: [
      "api", "rest", "backend", "frontend", "full-stack", "database", "sql", "agile", "scrum",
      "testing", "unit test", "architecture", "oop", "object-oriented", "design pattern",
      "algorithm", "web", "react", "express", "node", "java", "python", "git", "gui",
      "simulator", "concurrency", "synchronization", "scheduling", "memory management"
    ]
  },
  cyber: {
    label: "Cybersecurity",
    perHit: 8,
    keywords: [
      "security", "authentication", "authorization", "encryption", "cryptography",
      "vulnerability", "exploit", "xss", "csrf", "sql injection", "jwt", "oauth", "hash",
      "bcrypt", "firewall", "penetration", "pentest", "ctf", "malware", "tls", "password",
      "session", "sanitization", "threat", "owasp"
    ]
  }
};

const CV_STACK = new Set(["java", "python", "c", "c++", "sql", "javascript", "html", "css", "express", "git", "vhdl", "fpga"]);

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function findHits(text, words) {
  const lower = String(text || "").toLowerCase();
  return words.filter((word) =>
    new RegExp(`(^|[^a-z0-9])${escapeRegex(word)}($|[^a-z0-9])`).test(lower)
  );
}

function entryText(entry) {
  const c = entry.contribution || {};
  return [entry.name, entry.text, (entry.tags || []).join(" "), c.role, c.details, c.results]
    .filter(Boolean)
    .join("\n");
}

export function scoreEntry(entry, emphasis = "software") {
  const profile = PROFILES[emphasis];
  if (!profile) throw new Error(`Unknown emphasis: ${emphasis}`);
  const text = entryText(entry);
  const matched = findHits(text, profile.keywords);
  const keywordPoints = Math.min(40, matched.length * profile.perHit);
  const stack = (entry.languages || []).map((l) => l.toLowerCase()).filter((l) => CV_STACK.has(l));
  const stackPoints = Math.min(20, stack.length * 5);
  const c = entry.contribution || {};
  let contribution = 0;
  let impact = 0;
  let docs = 0;
  if (entry.onCv) {
    contribution = 20;
    docs = 10;
  } else {
    contribution = (c.role ? 5 : 0) + ((c.details || "").length >= 80 ? 15 : 0);
    impact = (c.results || "").trim().length >= 10 ? 10 : 0;
    docs = text.length >= 300 ? 10 : 0;
  }
  const reasons = [
    { key: "keywords", label: `Matches ${profile.label} keywords`, points: keywordPoints, max: 40,
      detail: matched.length ? matched.slice(0, 6).join(", ") : "none found" },
    { key: "stack", label: "Uses languages from your CV", points: stackPoints, max: 20,
      detail: stack.length ? stack.join(", ") : "none found" },
    { key: "contribution", label: "Your contribution is described", points: contribution, max: 20,
      detail: entry.onCv ? "Already on your CV, so your contribution is vetted" : contribution ? "Role and details provided" : "Add your role and what you built" },
    { key: "impact", label: "Results are stated", points: impact, max: 10,
      detail: impact ? "Results provided by you" : entry.onCv ? "Not tracked for CV entries" : "No results provided" },
    { key: "docs", label: "Enough written material", points: docs, max: 10,
      detail: docs ? "Enough text to write from" : "Little written material" }
  ];
  return { score: reasons.reduce((sum, r) => sum + r.points, 0), reasons, matched };
}

export function findCyberGap(entries) {
  return !entries.some((entry) => findHits(entryText(entry), PROFILES.cyber.keywords).length >= 2);
}

export function proposeSwap({ candidate, entries, emphasis = "software", margin = 8 }) {
  const scored = scoreEntry(candidate, emphasis);
  const gap = findCyberGap(entries);
  const cyberHits = findHits(entryText(candidate), PROFILES.cyber.keywords).length;
  const reasons = [...scored.reasons];
  let score = scored.score;
  if (gap && cyberHits >= 2) {
    score = Math.min(100, score + 10);
    reasons.push({ key: "gap", label: "Fills the Cybersecurity gap", points: 10, max: 10,
      detail: "No project on your CV shows security work yet" });
  }
  const entryScores = entries.map((e) => ({ id: e.id, name: e.name, score: scoreEntry(e, emphasis).score }));
  const out = entryScores.length ? entryScores.reduce((a, b) => (b.score < a.score ? b : a)) : null;
  const difference = out ? score - out.score : 0;
  const shouldSwap = Boolean(out) && difference >= margin;
  const summary = shouldSwap
    ? `${candidate.name} scores ${score} and would replace ${out.name} (${out.score}).`
    : out
      ? `${candidate.name} scores ${score}, not enough above ${out.name} (${out.score}) to suggest a swap.`
      : "There are no CV entries to compare against.";
  return {
    candidate: { id: candidate.id, name: candidate.name, score, reasons },
    out, entryScores, margin, difference, gap, shouldSwap, summary
  };
}

export { PROFILES };
