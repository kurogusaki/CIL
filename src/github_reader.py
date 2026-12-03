import base64
import binascii
import json
import re
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from env_utils import get_env_value


API_ROOT = "https://api.github.com"
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"}
MAX_README_CHARS = 50000
MAX_TREE_ENTRIES = 500
MAX_COMMITS = 20


class GitHubError(RuntimeError):
    pass


def parse_repository_url(url: str) -> tuple[str, str]:
    parsed = urllib.parse.urlparse(url.strip())
    if parsed.scheme not in {"https", "http"} or parsed.netloc.lower() not in {
        "github.com",
        "www.github.com",
    }:
        raise GitHubError("Enter a GitHub repository URL such as https://github.com/owner/repository.")

    segments = [segment for segment in parsed.path.split("/") if segment]
    if len(segments) != 2:
        raise GitHubError("Use a repository URL with exactly an owner and repository name.")

    owner, repository = segments
    if repository.endswith(".git"):
        repository = repository[:-4]
    valid_segment = re.compile(r"^[A-Za-z0-9_.-]+$")
    if (
        not valid_segment.fullmatch(owner)
        or not valid_segment.fullmatch(repository)
        or owner in {".", ".."}
        or repository in {".", ".."}
    ):
        raise GitHubError("The GitHub repository URL contains an invalid owner or repository name.")
    return owner, repository


class GitHubReader:
    def __init__(self, env_path: Path, timeout: int = 20) -> None:
        self.env_path = env_path
        self.timeout = timeout

    def _get_json(self, path: str, optional: bool = False) -> dict | list | None:
        headers = {
            "Accept": "application/vnd.github+json",
            "User-Agent": "CareerShowcaseAssistant/1.0",
            "X-GitHub-Api-Version": "2022-11-28",
        }
        token = get_env_value(self.env_path, "GITHUB_TOKEN")
        if token:
            headers["Authorization"] = f"Bearer {token}"

        request = urllib.request.Request(f"{API_ROOT}{path}", headers=headers)
        try:
            with urllib.request.urlopen(request, timeout=self.timeout) as response:
                return json.loads(response.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                if optional:
                    return None
                raise GitHubError(
                    "Repository not found or not accessible. For a private repository, check that GITHUB_TOKEN in .env has read-only repository access."
                ) from None
            if exc.code == 401:
                raise GitHubError(
                    "GitHub rejected the token. Check GITHUB_TOKEN in .env and its repository access."
                ) from None
            if exc.code == 403:
                raise GitHubError(
                    "GitHub denied the request. The token may lack repository access, or the API rate limit may be reached."
                ) from None
            raise GitHubError(f"GitHub returned HTTP {exc.code}.") from None
        except urllib.error.URLError as exc:
            raise GitHubError(f"Could not connect to GitHub: {exc.reason}") from None
        except (json.JSONDecodeError, UnicodeDecodeError):
            raise GitHubError("GitHub returned a response that could not be read.") from None

    def read_repository(self, url: str) -> dict:
        owner, repository = parse_repository_url(url)
        encoded_owner = urllib.parse.quote(owner, safe="")
        encoded_repo = urllib.parse.quote(repository, safe="")
        prefix = f"/repos/{encoded_owner}/{encoded_repo}"

        repo_info = self._get_json(prefix)
        if not isinstance(repo_info, dict):
            raise GitHubError("GitHub returned unexpected repository information.")
        branch = str(repo_info.get("default_branch") or "main")
        encoded_branch = urllib.parse.quote(branch, safe="")

        readme = self._read_readme(prefix)
        languages = self._get_json(f"{prefix}/languages")
        tree_response = self._get_json(f"{prefix}/git/trees/{encoded_branch}?recursive=1")
        commits = self._get_json(f"{prefix}/commits?per_page={MAX_COMMITS}")
        if not isinstance(languages, dict) or not isinstance(tree_response, dict):
            raise GitHubError("GitHub returned unexpected repository metadata.")
        tree_entries = tree_response.get("tree", [])
        if not isinstance(tree_entries, list):
            tree_entries = []

        paths = [
            item["path"]
            for item in tree_entries[:MAX_TREE_ENTRIES]
            if isinstance(item, dict) and isinstance(item.get("path"), str)
        ]
        images = [
            path
            for path in paths
            if Path(path).suffix.lower() in IMAGE_EXTENSIONS
        ]
        commit_messages = []
        if isinstance(commits, list):
            for item in commits[:MAX_COMMITS]:
                if not isinstance(item, dict):
                    continue
                commit = item.get("commit", {})
                message = commit.get("message", "") if isinstance(commit, dict) else ""
                if isinstance(message, str) and message.strip():
                    commit_messages.append(message.splitlines()[0][:500])

        return {
            "full_name": str(repo_info.get("full_name") or f"{owner}/{repository}"),
            "name": str(repo_info.get("name") or repository),
            "url": str(repo_info.get("html_url") or url.strip()),
            "description": str(repo_info.get("description") or ""),
            "default_branch": branch,
            "visibility": "private" if repo_info.get("private") else "public",
            "readme": readme,
            "languages": {str(name): int(count) for name, count in languages.items()},
            "file_tree": paths,
            "tree_truncated": bool(tree_response.get("truncated")),
            "tree_capped": len(tree_entries) > MAX_TREE_ENTRIES,
            "screenshots": images,
            "commit_messages": commit_messages,
        }

    def _read_readme(self, prefix: str) -> str:
        response = self._get_json(f"{prefix}/readme", optional=True)
        if response is None:
            return ""
        if not isinstance(response, dict) or response.get("encoding") != "base64":
            return ""
        content = response.get("content")
        if not isinstance(content, str):
            return ""
        try:
            decoded = base64.b64decode(content).decode("utf-8", errors="replace")
        except (ValueError, binascii.Error):
            return ""
        return decoded[:MAX_README_CHARS]
