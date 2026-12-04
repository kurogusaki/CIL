export function buildPrivacyPayload({
  readme = "",
  fileTree = [],
  languages = {},
  commitMessages = [],
  contributionAnswers = {},
  include
}) {
  const values = {
    readme: String(readme).slice(0, 20_000),
    fileTree: fileTree.slice(0, 500),
    languages,
    commitMessages: commitMessages.slice(0, 100),
    contributionAnswers
  };
  if (!include) return values;
  return Object.fromEntries(
    Object.entries(values).filter(([field]) => include[field] !== false)
  );
}

export function previewPrivacyPayload(payload) {
  return JSON.parse(JSON.stringify(payload));
}

