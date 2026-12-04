const API_BASE = "https://api.github.com";
const README_LIMIT = 20_000;
const TREE_LIMIT = 500;
const COMMIT_LIMIT = 100;
const IMAGE_EXTENSION = /\.(?:png|jpe?g|gif|webp|svg|bmp)$/i;
const VIDEO_EXTENSION = /\.(?:mp4|webm|mov)$/i;

export class GitHubError extends Error {
  constructor(message, { status = 502, code = "GITHUB_ERROR" } = {}) {
    super(message);
    this.name = "GitHubError";
    this.status = status;
    this.code = code;
  }
}

export function parseGitHubRepoUrl(repoUrl) {
  if (typeof repoUrl !== "string" || repoUrl.length > 500) {
    throw new GitHubError("Enter a valid GitHub repository URL.", {
      status: 400,
      code: "INVALID_REPOSITORY_URL"
    });
  }

  let url;
  try {
    url = new URL(repoUrl.trim());
  } catch {
    throw new GitHubError("Enter a valid GitHub repository URL.", {
      status: 400,
      code: "INVALID_REPOSITORY_URL"
    });
  }

  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.hostname.toLowerCase() !== "github.com" ||
    url.username ||
    url.password ||
    url.port ||
    url.search ||
    url.hash
  ) {
    throw new GitHubError("Use a repository URL hosted on github.com.", {
      status: 400,
      code: "INVALID_REPOSITORY_URL"
    });
  }

  let path;
  try {
    path = decodeURIComponent(url.pathname).replace(/^\/|\/$/g, "");
  } catch {
    throw new GitHubError("The GitHub repository URL contains invalid characters.", {
      status: 400,
      code: "INVALID_REPOSITORY_URL"
    });
  }

  const parts = path.split("/");
  if (parts.length === 2 && parts[1].endsWith(".git")) {
    parts[1] = parts[1].slice(0, -4);
  }
  const [owner, repo] = parts;

  if (
    parts.length !== 2 ||
    !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(owner || "") ||
    !/^[A-Za-z0-9._-]{1,100}$/.test(repo || "") ||
    repo === "." ||
    repo === ".."
  ) {
    throw new GitHubError("Use a repository URL in the form github.com/owner/repo.", {
      status: 400,
      code: "INVALID_REPOSITORY_URL"
    });
  }

  return { owner, repo };
}

function mapGitHubError(response, endpoint) {
  if (response.status === 404) {
    return new GitHubError(
      "Repository not found or inaccessible. Check the URL and read-only GitHub token.",
      { status: 404, code: "REPOSITORY_NOT_FOUND" }
    );
  }
  if (response.status === 401) {
    return new GitHubError(
      "GitHub rejected the token. Check its permissions and update GITHUB_TOKEN in .env.",
      { status: 401, code: "GITHUB_TOKEN_INVALID" }
    );
  }
  if (response.status === 403 && response.headers?.get?.("x-ratelimit-remaining") === "0") {
    return new GitHubError(
      "GitHub API rate limit reached. Wait for the limit to reset, then retry.",
      { status: 429, code: "GITHUB_RATE_LIMITED" }
    );
  }
  if (response.status === 403) {
    return new GitHubError(
      "GitHub denied access. Give the token read-only repository metadata and contents access.",
      { status: 403, code: "GITHUB_ACCESS_DENIED" }
    );
  }
  return new GitHubError(
    `GitHub could not provide repository ${endpoint}. Check connectivity and try again.`,
    { status: response.status >= 400 && response.status < 600 ? response.status : 502 }
  );
}

export function createGitHubReader({
  fetchImpl = globalThis.fetch,
  token
} = {}) {
  async function getJson(endpoint, { allowNotFound = false, allowConflict = false } = {}) {
    let response;
    const authToken = token ?? process.env.GITHUB_TOKEN;
    try {
      response = await fetchImpl(`${API_BASE}${endpoint}`, {
        headers: {
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": "Career-Showcase-Assistant",
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {})
        },
        signal: AbortSignal.timeout(15_000)
      });
    } catch (error) {
      if (error?.name === "TimeoutError" || error?.name === "AbortError") {
        throw new GitHubError("GitHub took too long to respond. Retry in a moment.", {
          status: 504,
          code: "GITHUB_TIMEOUT"
        });
      }
      throw new GitHubError("Could not reach GitHub. Check your internet connection and retry.", {
        status: 502,
        code: "GITHUB_UNREACHABLE"
      });
    }

    if (allowNotFound && response.status === 404) return null;
    if (allowConflict && response.status === 409) return null;
    if (!response.ok) throw mapGitHubError(response, endpoint);
    return response.json();
  }

  return async function readRepository(repoUrl) {
    const { owner, repo } = parseGitHubRepoUrl(repoUrl);
    const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
    const [details, readmeData, languages] = await Promise.all([
      getJson(base),
      getJson(`${base}/readme`, { allowNotFound: true }),
      getJson(`${base}/languages`)
    ]);

    const defaultBranch = details.default_branch || "";
    const [treeData, commitData] = await Promise.all([
      defaultBranch
        ? getJson(`${base}/git/trees/${encodeURIComponent(defaultBranch)}?recursive=1`)
        : Promise.resolve({ tree: [], truncated: false }),
      getJson(`${base}/commits?per_page=${COMMIT_LIMIT}`, { allowConflict: true })
    ]);

    const rawTree = Array.isArray(treeData?.tree) ? treeData.tree : [];
    const fileTree = rawTree.slice(0, TREE_LIMIT).map((entry) => ({
      path: entry.path,
      type: entry.type === "tree" ? "directory" : "file"
    }));
    const paths = rawTree
      .filter((entry) => entry.type === "blob")
      .map((entry) => entry.path);
    const readme = readmeData?.content
      ? Buffer.from(readmeData.content, "base64").toString("utf8").slice(0, README_LIMIT)
      : "";

    return {
      name: details.name,
      fullName: details.full_name,
      htmlUrl: details.html_url,
      description: details.description || "",
      isPrivate: Boolean(details.private),
      defaultBranch,
      readme,
      languages: languages || {},
      fileTree,
      treeTruncated: Boolean(treeData?.truncated || rawTree.length > TREE_LIMIT),
      commitMessages: Array.isArray(commitData)
        ? commitData.slice(0, COMMIT_LIMIT).map((commit) =>
          String(commit.commit?.message || "").slice(0, 500)
        )
        : [],
      media: {
        screenshots: paths.filter((file) => IMAGE_EXTENSION.test(file)).slice(0, 100),
        videos: paths.filter((file) => VIDEO_EXTENSION.test(file)).slice(0, 100)
      },
      fetchedAt: new Date()
    };
  };
}

export const readGitHubRepository = createGitHubReader();
