export function buildPrivacyPayload({
  readme = "",
  fileTree = [],
  languages = {},
  commitMessages = [],
  contributionAnswers = {}
}) {
  return {
    readme: String(readme).slice(0, 20_000),
    fileTree: fileTree.slice(0, 500),
    languages,
    commitMessages: commitMessages.slice(0, 100),
    contributionAnswers
  };
}

export function previewPrivacyPayload(payload) {
  return JSON.parse(JSON.stringify(payload));
}

