const TECH_TERMS = [
  "java", "python", "c++", "sql", "javascript", "typescript", "html", "css", "react", "express",
  "node", "mongodb", "mongoose", "docker", "git", "vhdl", "fpga", "jwt", "oauth", "bcrypt", "tls",
  "scrum", "agile", "rest", "api", "gui", "mlfq", "hrrn", "round robin", "tomasulo"
];

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function sourceLines({
  readme = "",
  fileTree = [],
  languages = {},
  commitMessages = [],
  contribution = {}
}) {
  const lines = [];
  for (const line of String(readme).split(/\r?\n/)) lines.push({ kind: "README", text: line });
  for (const entry of fileTree) {
    const text = typeof entry === "string" ? entry : entry?.path;
    if (text) lines.push({ kind: "file tree", text: String(text) });
  }
  for (const language of Object.keys(languages || {})) {
    lines.push({ kind: "repository language", text: language });
  }
  for (const message of commitMessages) lines.push({ kind: "commit", text: String(message) });
  for (const field of ["role", "details", "results"]) {
    for (const line of String(contribution[field] || "").split(/\r?\n/)) {
      lines.push({ kind: "your answer", text: line });
    }
  }
  return lines.filter((line) => line.text.trim());
}

function hasTerm(text, term) {
  return new RegExp(`(^|[^a-z0-9])${escapeRegex(term)}($|[^a-z0-9])`, "i").test(text);
}

function hasNumber(text, number) {
  return new RegExp(`(?<![\\d.])${escapeRegex(number)}(?!\\d)`).test(text);
}

export function checkBullet(bullet, sources) {
  const lines = sourceLines(sources);
  const tokens = [];
  for (const match of String(bullet).matchAll(/\d+(?:[.,]\d+)?/g)) {
    tokens.push({ token: match[0], test: (text) => hasNumber(text, match[0]) });
  }
  for (const term of TECH_TERMS) {
    if (hasTerm(bullet, term)) tokens.push({ token: term, test: (text) => hasTerm(text, term) });
  }
  const supported = [];
  const unsupported = [];
  for (const { token, test } of tokens) {
    const line = lines.find((entry) => test(entry.text));
    if (line) supported.push({ token, kind: line.kind, evidence: line.text.slice(0, 160) });
    else unsupported.push(token);
  }
  const status = unsupported.length ? "unsupported" : supported.length ? "supported" : "unchecked";
  return { bullet, status, supported, unsupported };
}

export function checkClaims({ bullets, sources }) {
  const results = bullets.map((bullet) => checkBullet(bullet, sources));
  return { ok: results.every((r) => r.status !== "unsupported"), results };
}
