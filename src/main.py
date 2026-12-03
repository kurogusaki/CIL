import hashlib
import html
import json
import re
import socket
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, quote, urlencode, urlparse

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parent))

from db import Database
from cv_engine import CVEngine, CVError
from env_utils import get_env_value
from github_reader import GitHubError, GitHubReader
from llm import LLMError, OpenAICompatibleClient


ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = ROOT / "config.yaml"
ENV_PATH = ROOT / ".env"
MAX_FORM_BYTES = 64 * 1024


def load_config() -> dict:
    with CONFIG_PATH.open("r", encoding="utf-8") as handle:
        return yaml.safe_load(handle)


CONFIG = load_config()
DATABASE = Database(ROOT / "data" / "app.db")
CV = CVEngine(
    database=DATABASE,
    root=ROOT,
    master_path=ROOT / CONFIG["cv"]["master_source"],
    catalog_path=ROOT / CONFIG["cv"]["project_catalog"],
    versions_dir=ROOT / CONFIG["cv"]["versions_dir"],
    roles=CONFIG["cv"]["roles"],
    minimum_swap_improvement=CONFIG["cv"]["minimum_swap_improvement"],
)
GITHUB = GitHubReader(ENV_PATH)
LLM = OpenAICompatibleClient(
    providers=CONFIG["llm"]["providers"],
    active_provider=CONFIG["llm"]["active_provider"],
    fallback_provider=CONFIG["llm"].get("fallback_provider"),
    monthly_request_limit=CONFIG["llm"]["monthly_request_limit"],
    database=DATABASE,
    env_path=ENV_PATH,
)


def page(title: str, body: str, active_nav: str = "") -> bytes:
    navigation = [
        ("queue", "Review Queue", "/"),
        ("projects", "Projects", "/projects"),
        ("cv", "CV", "/cv"),
        ("settings", "Settings", "/settings"),
    ]
    nav_links = []
    for key, label, href in navigation:
        current = ' aria-current="page"' if key == active_nav else ""
        active_class = " is-active" if key == active_nav else ""
        nav_links.append(
            f'<a class="nav-link{active_class}" href="{href}"{current}>{label}</a>'
        )

    document = f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#fff8ee">
  <title>{html.escape(title)}</title>
  <style>
    :root {{
      color-scheme: light;
      --ink: #342d43;
      --muted: #746d7f;
      --paper: #fff8ee;
      --surface: #fffefd;
      --line: #eadfce;
      --coral: #f27b6b;
      --coral-dark: #d65c53;
      --sunshine: #ffd166;
      --mint: #c4e7cf;
      --lavender: #e6ddfa;
      --link: #5a4ba0;
      --shadow: 0 8px 22px rgba(66, 49, 49, .08);
    }}
    * {{ box-sizing: border-box; }}
    body {{
      margin: 0;
      min-height: 100vh;
      font-family: "Segoe UI", "Trebuchet MS", sans-serif;
      background:
        radial-gradient(ellipse at 4% 2%, rgba(255, 209, 102, .23), transparent 25rem),
        radial-gradient(ellipse at 96% 28%, rgba(230, 221, 250, .48), transparent 28rem),
        var(--paper);
      color: var(--ink);
      line-height: 1.55;
    }}
    .site-header {{
      background: rgba(255, 254, 253, .93);
      border-bottom: 2px solid var(--line);
      box-shadow: 0 3px 14px rgba(66, 49, 49, .05);
    }}
    .header-inner {{
      max-width: 1080px;
      min-height: 82px;
      margin: 0 auto;
      padding: .8rem 1.25rem;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1.25rem;
    }}
    .brand {{
      display: inline-flex;
      align-items: center;
      gap: .8rem;
      color: var(--ink);
      text-decoration: none;
      flex: 0 0 auto;
    }}
    .brand-copy {{ display: grid; line-height: 1.2; }}
    .brand-copy strong {{ font-size: 1rem; letter-spacing: .01em; }}
    .brand-copy small {{ margin-top: .2rem; color: var(--muted); font-size: .75rem; }}
    .buddy {{
      position: relative;
      width: 48px;
      height: 43px;
      display: grid;
      place-items: center;
      flex: 0 0 auto;
      border: 2px solid var(--ink);
      border-radius: 43% 43% 39% 39%;
      background: var(--sunshine);
      box-shadow: 3px 4px 0 var(--ink);
    }}
    .buddy::before, .buddy::after {{
      content: "";
      position: absolute;
      top: 17px;
      width: 10px;
      height: 15px;
      border: 2px solid var(--ink);
      border-radius: 9px;
      background: var(--coral);
    }}
    .buddy::before {{ left: -9px; transform: rotate(-24deg); }}
    .buddy::after {{ right: -9px; transform: rotate(24deg); }}
    .buddy-antenna {{
      position: absolute;
      top: -9px;
      left: 21px;
      width: 3px;
      height: 9px;
      border-radius: 3px;
      background: var(--ink);
    }}
    .buddy-antenna::after {{
      content: "";
      position: absolute;
      top: -5px;
      left: -3px;
      width: 8px;
      height: 8px;
      border: 2px solid var(--ink);
      border-radius: 50%;
      background: var(--coral);
    }}
    .buddy-eyes {{ display: flex; gap: 9px; margin-top: 1px; }}
    .buddy-eyes i {{
      width: 6px;
      height: 8px;
      display: block;
      border-radius: 50%;
      background: var(--ink);
    }}
    .buddy-smile {{
      position: absolute;
      left: 17px;
      bottom: 8px;
      width: 12px;
      height: 6px;
      border-bottom: 2px solid var(--ink);
      border-radius: 0 0 12px 12px;
    }}
    .primary-nav {{ display: flex; flex-wrap: wrap; justify-content: flex-end; gap: .45rem; }}
    .nav-link {{
      display: inline-flex;
      align-items: center;
      min-height: 42px;
      padding: .5rem .85rem;
      border: 2px solid transparent;
      border-radius: 999px;
      color: var(--ink);
      font-size: .92rem;
      font-weight: 650;
      text-decoration: none;
      transition: background-color .15s ease, transform .15s ease, border-color .15s ease;
    }}
    .nav-link:hover {{ background: #fff0e5; border-color: #f4c2b5; transform: translateY(-1px); }}
    .nav-link.is-active {{ background: var(--lavender); border-color: #cbbce9; }}
    main {{ max-width: 1080px; margin: 2rem auto 4rem; padding: 0 1.25rem; }}
    h1, h2, h3 {{ color: var(--ink); line-height: 1.2; }}
    h1 {{ font-size: clamp(1.7rem, 3vw, 2.25rem); margin: .25rem 0 1rem; }}
    h2 {{ font-size: 1.25rem; }}
    .card {{
      position: relative;
      background: var(--surface);
      border: 2px solid var(--line);
      border-radius: 19px;
      padding: 1.15rem 1.25rem;
      margin-bottom: 1rem;
      box-shadow: var(--shadow);
    }}
    .muted {{ color: var(--muted); }}
    .error {{
      color: #852e37;
      background: #fff0ed;
      border-color: #f0aaa0;
    }}
    a {{ color: var(--link); text-underline-offset: 3px; }}
    a:hover {{ color: var(--coral-dark); }}
    a:focus-visible, button:focus-visible, summary:focus-visible, input:focus-visible,
    textarea:focus-visible, select:focus-visible {{
      outline: 3px solid #6c5eb0;
      outline-offset: 3px;
    }}
    button {{
      min-height: 42px;
      padding: .6rem 1rem;
      border: 2px solid var(--ink);
      border-radius: 999px;
      background: var(--coral);
      color: #2f263b;
      font: inherit;
      font-weight: 700;
      box-shadow: 0 3px 0 var(--ink);
      cursor: pointer;
      transition: transform .12s ease, box-shadow .12s ease, background-color .12s ease;
    }}
    button:hover {{ background: #ff9580; transform: translateY(-1px); box-shadow: 0 4px 0 var(--ink); }}
    button:active {{ transform: translateY(2px); box-shadow: 0 1px 0 var(--ink); }}
    button[name="action"][value="approve"] {{ background: var(--mint); }}
    button[name="action"][value="approve"]:hover {{ background: #a9d8b8; }}
    button[name="action"][value="save"] {{ background: var(--lavender); }}
    button[name="action"][value="save"]:hover {{ background: #d5c7f1; }}
    button[name="action"][value="reject"] {{ background: #ffe0d8; }}
    button[name="action"][value="reject"]:hover {{ background: #ffc9bd; }}
    input[type=text], textarea, select {{
      width: 100%;
      padding: .72rem .8rem;
      margin: .35rem 0 1rem;
      border: 2px solid #d8cfdf;
      border-radius: 12px;
      background: #fff;
      color: var(--ink);
      font: inherit;
    }}
    input[type=text]:focus, textarea:focus, select:focus {{ border-color: #8d7dc0; }}
    textarea {{ min-height: 110px; resize: vertical; }}
    label {{ display: block; font-weight: 650; }}
    pre {{
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      max-height: 420px;
      overflow: auto;
      padding: 1rem;
      border-radius: 12px;
      background: #f8f4fc;
    }}
    .tag {{
      display: inline-flex;
      align-items: center;
      min-height: 34px;
      padding: .28rem .7rem;
      margin: .15rem;
      border: 1px solid #cbbce9;
      border-radius: 999px;
      background: var(--lavender);
      color: var(--ink);
      font-size: .88rem;
      font-weight: 650;
      text-decoration: none;
    }}
    a.tag:hover {{ background: #d6c9f1; border-color: #9e8acb; }}
    .split {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 1rem; }}
    .cv-preview {{ padding: .5rem .25rem; }}
    .cv-preview h3 {{ border-bottom: 2px solid var(--line); padding-bottom: .35rem; }}
    .cv-project {{ margin: .9rem 0 .25rem; }}
    .cv-bullet {{ margin-left: 1.25rem; }}
    details.card {{ padding: .9rem 1.2rem; }}
    details summary {{
      width: fit-content;
      padding: .35rem 0;
      color: var(--link);
      font-weight: 700;
      cursor: pointer;
      text-decoration: underline;
      text-underline-offset: 4px;
    }}
    details[open] summary {{ margin-bottom: .8rem; }}
    .site-footer {{ max-width: 1080px; margin: 0 auto 2rem; padding: 0 1.25rem; color: var(--muted); font-size: .82rem; }}
    @media (max-width: 720px) {{
      .header-inner {{ align-items: flex-start; flex-direction: column; }}
      .primary-nav {{ justify-content: flex-start; width: 100%; }}
      .nav-link {{ padding: .45rem .7rem; }}
      main {{ margin-top: 1.25rem; }}
    }}
    @media (prefers-reduced-motion: reduce) {{
      *, *::before, *::after {{ scroll-behavior: auto !important; transition-duration: .01ms !important; }}
    }}
  </style>
</head>
<body>
  <header class="site-header">
    <div class="header-inner">
      <a class="brand" href="/" aria-label="Career Buddy home">
        <span class="buddy" aria-hidden="true">
          <span class="buddy-antenna"></span>
          <span class="buddy-eyes"><i></i><i></i></span>
          <span class="buddy-smile"></span>
        </span>
        <span class="brand-copy">
          <strong>Career Buddy</strong>
          <small>Your projects, ready for their next step</small>
        </span>
      </a>
      <nav class="primary-nav" aria-label="Main navigation">
        {"".join(nav_links)}
      </nav>
    </div>
  </header>
  <main>{body}</main>
  <footer class="site-footer">A local workspace. Nothing is published or changed without your approval.</footer>
</body>
</html>"""
    return document.encode("utf-8")


def esc(value: object) -> str:
    return html.escape(str(value), quote=True)


def project_slug(full_name: str) -> str:
    base = re.sub(r"[^a-zA-Z0-9-]+", "-", full_name.lower()).strip("-") or "project"
    suffix = hashlib.sha256(full_name.lower().encode("utf-8")).hexdigest()[:8]
    return f"{base[:60]}-{suffix}"


def persist_project_file(project: dict) -> None:
    project_dir = ROOT / "data" / "projects" / project["slug"]
    project_dir.mkdir(parents=True, exist_ok=True)
    target = project_dir / "project.json"
    temporary = project_dir / "project.json.tmp"
    temporary.write_text(
        json.dumps(
            {
                "repository_url": project["repository_url"],
                "status": project["status"],
                "summary": project["summary"],
                "contribution": project["contribution"],
                "updated_at": project["updated_at"],
                "finalized_at": project["finalized_at"],
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    temporary.replace(target)


def render_project_list() -> str:
    projects = DATABASE.list_projects()
    if not projects:
        return "<p class=\"muted\">No projects added yet.</p>"
    cards = []
    for project in projects:
        summary = project["summary"]
        cards.append(
            f"""
<div class="card">
  <h3><a href="/projects/{esc(project["id"])}">{esc(summary["full_name"])}</a></h3>
  <p>{esc(summary.get("description") or "No repository description.")}</p>
  <p><strong>Status:</strong> {esc(project["status"].replace("_", " "))}</p>
</div>
"""
        )
    return "\n".join(cards)


def render_projects_page(error: str | None = None) -> bytes:
    message = f'<div class="card error">{esc(error)}</div>' if error else ""
    token_ready = bool(get_env_value(ENV_PATH, "GITHUB_TOKEN"))
    body = f"""
<h1>Projects</h1>
{message}
<div class="card">
  <h2>Add a GitHub repository</h2>
  <form method="post" action="/projects/fetch">
    <label for="repo_url">Repository URL</label>
    <input id="repo_url" name="repo_url" type="text" placeholder="https://github.com/owner/repository" required>
    <button type="submit">Read repository</button>
  </form>
  <p class="muted">Public repositories work without a token. Private repository access: {"configured" if token_ready else "no token detected"}.</p>
  <p class="muted">Only README text, repository metadata, language totals, file paths, image paths, and commit messages are fetched. Source files are not read or sent to a provider.</p>
</div>
<h2>Your projects</h2>
{render_project_list()}
"""
    return page("Projects", body, active_nav="projects")


def render_project_detail(project: dict, error: str | None = None, notice: str | None = None) -> bytes:
    summary = project["summary"]
    contribution = project["contribution"]
    message = f'<div class="card error">{esc(error)}</div>' if error else ""
    if notice:
        message += f'<div class="card">{esc(notice)}</div>'

    languages = summary.get("languages", {})
    language_display = ", ".join(sorted(languages)) or "Not reported"
    tags = contribution.get("tags", [])
    tag_display = " ".join(f'<span class="tag">{esc(tag)}</span>' for tag in tags)
    tree = summary.get("file_tree", [])
    tree_items = "".join(f"<li>{esc(path)}</li>" for path in tree[:100])
    if summary.get("tree_truncated") or summary.get("tree_capped"):
        tree_items += "<li class=\"muted\">Repository file listing was truncated or capped.</li>"
    screenshot_items = []
    branch = quote(summary.get("default_branch", "main"), safe="")
    for image_path in summary.get("screenshots", []):
        image_url = (
            f'https://github.com/{quote(summary["full_name"], safe="/")}'
            f'/blob/{branch}/{quote(image_path, safe="/")}'
        )
        screenshot_items.append(
            f'<li><a href="{esc(image_url)}" target="_blank" rel="noopener noreferrer">{esc(image_path)}</a></li>'
        )
    screenshot_html = "".join(screenshot_items) or "<li>No image files detected in the repository tree.</li>"
    commit_html = "".join(f"<li>{esc(message)}</li>" for message in summary.get("commit_messages", []))
    if not commit_html:
        commit_html = "<li>No commit messages were returned.</li>"

    media_value = "\n".join(contribution.get("extra_media", []))
    body = f"""
<h1>{esc(summary["full_name"])}</h1>
{message}
<div class="card">
  <p><a href="{esc(summary["url"])}" target="_blank" rel="noopener noreferrer">Open repository</a> · {esc(summary["visibility"])}</p>
  <p>{esc(summary.get("description") or "No repository description.")}</p>
  <p><strong>Languages:</strong> {esc(language_display)}</p>
  <p><strong>Default branch:</strong> {esc(summary.get("default_branch", ""))}</p>
</div>

<div class="card">
  <h2>Your role and contribution</h2>
  <form method="post" action="/projects/{esc(project["id"])}/contribution">
    <label for="role_contribution">What did you personally do? <strong>(required to finalize)</strong></label>
    <textarea id="role_contribution" name="role_contribution" required>{esc(contribution.get("role_contribution", ""))}</textarea>

    <label for="team_type">Was it solo or a team project?</label>
    <select id="team_type" name="team_type" required>
      <option value="">Choose one</option>
      <option value="solo" {"selected" if contribution.get("team_type") == "solo" else ""}>Solo</option>
      <option value="team" {"selected" if contribution.get("team_type") == "team" else ""}>Team</option>
    </select>

    <label for="results_metrics">Results or metrics (optional)</label>
    <textarea id="results_metrics" name="results_metrics">{esc(contribution.get("results_metrics", ""))}</textarea>

    <label for="tags">Tags (comma-separated, e.g. web, security, architecture)</label>
    <input id="tags" name="tags" type="text" value="{esc(", ".join(tags))}">

    <label for="extra_media">Extra screenshot or demo URLs (one per line, optional)</label>
    <textarea id="extra_media" name="extra_media">{esc(media_value)}</textarea>

    <button type="submit" name="action" value="save" formnovalidate>Save answers</button>
    <button type="submit" name="action" value="finalize">Mark as finalized</button>
  </form>
  <p class="muted">Finalizing saves this project for later CV and LinkedIn processing. It will not publish or change your CV.</p>
  {"<p><strong>Current tags:</strong> " + tag_display + "</p>" if tags else ""}
</div>

<div class="split">
  <div class="card">
    <h2>README</h2>
    <pre>{esc(summary.get("readme") or "No README was found.")}</pre>
  </div>
  <div class="card">
    <h2>Images detected</h2>
    <ul>{screenshot_html}</ul>
    <h2>Recent commit messages</h2>
    <ul>{commit_html}</ul>
  </div>
</div>
<div class="card">
  <details>
    <summary>Repository file paths ({len(tree)})</summary>
    <ul>{tree_items}</ul>
  </details>
</div>
"""
    return page(summary["full_name"], body, active_nav="projects")


def render_cv_page(
    role: str,
    error: str | None = None,
    notice: str | None = None,
) -> bytes:
    role = CV.validate_role(role)
    message = f'<div class="card error">{esc(error)}</div>' if error else ""
    if notice:
        message += f'<div class="card">{esc(notice)}</div>'
    role_links = " ".join(
        f'<a class="tag" href="/cv?role={quote(item, safe="")}">{esc(item)}</a>'
        for item in CV.roles
    )
    active = CV.get_active_projects(role)
    active_rows = []
    for project in active:
        score = CV.score_project(project, role)
        active_rows.append(
            f"""
<li><strong>{esc(project["title"])}</strong>
  <span class="muted">({score["score"]}/100; matched: {esc(", ".join(score["matched"]) or "none")})</span>
</li>
"""
        )
    candidate_rows = []
    for row in CV.get_project_score_rows(role):
        project = row["project"]
        candidate_rows.append(
            f"""
<div class="card">
  <strong>{esc(project["title"])}</strong> — {row["score"]}/100
  <p class="muted">Matched evidence: {esc(", ".join(row["matched"]) or "none")}</p>
</div>
"""
        )
    if not candidate_rows:
        candidate_rows.append(
            '<p class="muted">No finalized projects outside the current CV are ready to score. '
            'Add your contribution and mark a project finalized on the Projects screen.</p>'
        )

    proposal_cards = []
    for proposal in DATABASE.list_cv_proposals(role, status="pending"):
        candidate = CV._project_entry(proposal["candidate_project_key"])
        replaced = CV._project_entry(proposal["replaced_project_key"])
        candidate_title = candidate["title"] if candidate else proposal["candidate_project_key"]
        replaced_title = replaced["title"] if replaced else proposal["replaced_project_key"]
        check = CV.check_proposal_bullets(proposal, proposal["draft_bullets"])
        fact_status = (
            "All draft bullets match supplied project material."
            if check.supported
            else "Fact check needs attention: " + "; ".join(check.unsupported_claims)
        )
        bullet_text = "\n".join(proposal["draft_bullets"])
        proposal_cards.append(
            f"""
<div class="card" id="proposal-{esc(proposal["id"])}">
  <h3>Proposed swap: {esc(replaced_title)} → {esc(candidate_title)}</h3>
  <p>{esc(proposal["reason"])}</p>
  <p><strong>Fit:</strong> {proposal["candidate_score"]}/100 vs {proposal["replaced_score"]}/100</p>
  <p><strong>Fact check:</strong> {esc(fact_status)}</p>
  <form method="post" action="/cv/proposals/{esc(proposal["id"])}">
    <label for="bullets-{esc(proposal["id"])}">Draft entry — one claim per line. Claims must be supported by supplied material.</label>
    <textarea id="bullets-{esc(proposal["id"])}" name="bullets">{esc(bullet_text)}</textarea>
    <button type="submit" name="action" value="save">Save edits</button>
    <button type="submit" name="action" value="approve">Approve swap and create CV version</button>
    <button type="submit" name="action" value="reject">Reject</button>
  </form>
</div>
"""
        )
    if not proposal_cards:
        proposal_cards.append('<p class="muted">No pending CV swap proposals for this role.</p>')

    versions = DATABASE.list_cv_versions(role)
    version_rows = []
    for version in versions:
        version_rows.append(
            f"""
<li>Version {version["version_number"]} — {esc(version["created_at"])}
  (<a href="/cv/versions/{esc(version["id"])}/pdf">PDF</a> ·
   <a href="/cv/versions/{esc(version["id"])}/tex">LaTeX</a> ·
   <a href="/cv/versions/{esc(version["id"])}/diff">diff</a>)
</li>
"""
        )
    history = "".join(version_rows) or '<p class="muted">No approved CV versions yet.</p>'
    preview_lines = []
    first_line = True
    for line in CV.get_preview_lines(role):
        if line.startswith("[[SECTION:") and line.endswith("]]"):
            preview_lines.append(f'<h3>{esc(line[len("[[SECTION:"):-2])}</h3>')
        elif line.startswith("[[PROJECT:") and line.endswith("]]"):
            parts = line[len("[[PROJECT:"):-2].split("|", 1)
            title = esc(parts[0])
            technologies = esc(parts[1]) if len(parts) > 1 else ""
            preview_lines.append(
                f'<p class="cv-project"><strong>{title}</strong> '
                f'<em>{technologies}</em></p>'
            )
        elif line.startswith("[[SUBHEADING:") and line.endswith("]]"):
            preview_lines.append(f'<p><strong>{esc(line[len("[[SUBHEADING:"):-2])}</strong></p>')
        elif line.startswith("- "):
            preview_lines.append(f'<p class="cv-bullet">- {esc(line[2:])}</p>')
        elif line == "[[PAGEBREAK]]":
            preview_lines.append("<hr>")
        elif first_line:
            preview_lines.append(f'<h2>{esc(line)}</h2>')
            first_line = False
        else:
            preview_lines.append(f"<p>{esc(line)}</p>")

    body = f"""
<h1>CV</h1>
{message}
<div class="card">
  <p><strong>Target-role emphasis:</strong> {role_links}</p>
  <p>Current master: <a href="/cv/source">view base LaTeX</a>. Role-specific swap proposals never change it.</p>
  <ul>{"".join(active_rows)}</ul>
</div>
<details class="card">
  <summary>Show full CV preview — {esc(role)}</summary>
  <div class="cv-preview">
    {"".join(preview_lines)}
  </div>
</details>
<div class="card">
  <h2>Finalized candidate scores</h2>
  {"".join(candidate_rows)}
  <form method="post" action="/cv/proposals/generate">
    <input type="hidden" name="role" value="{esc(role)}">
    <button type="submit">Score candidates and create swap proposals</button>
  </form>
  <p class="muted">Scores are a deterministic keyword-fit heuristic, not an LLM judgment. Review the matched evidence and proposed replacement before approving.</p>
</div>
<h2>Review queue — CV swaps</h2>
{"".join(proposal_cards)}
<div class="card">
  <h2>Version history</h2>
  <ul>{history}</ul>
</div>
"""
    return page("CV", body, active_nav="cv")


def render_review_queue() -> bytes:
    proposal_cards = []
    for role in CV.roles:
        for proposal in DATABASE.list_cv_proposals(role, status="pending"):
            candidate = CV._project_entry(proposal["candidate_project_key"])
            replaced = CV._project_entry(proposal["replaced_project_key"])
            candidate_title = candidate["title"] if candidate else proposal["candidate_project_key"]
            replaced_title = replaced["title"] if replaced else proposal["replaced_project_key"]
            proposal_cards.append(
                f"""
<div class="card">
  <p class="muted">{esc(role)} CV</p>
  <h2>{esc(replaced_title)} → {esc(candidate_title)}</h2>
  <p>{proposal["candidate_score"]}/100 vs {proposal["replaced_score"]}/100</p>
  <p>{esc(proposal["reason"])}</p>
  <a href="/cv?role={quote(role, safe="")}#proposal-{esc(proposal["id"])}">Review, edit, approve, or reject</a>
</div>
"""
            )
    if not proposal_cards:
        proposal_cards.append(
            '<div class="card"><p>No CV swaps are waiting for your decision.</p>'
            '<p>After you finalize a project, any stronger role-fit swap will appear here. '
            'Nothing changes until you approve it on the CV page.</p></div>'
        )
    body = f"""
<h1>Review Queue</h1>
<p>This is your approval inbox. Review each proposed CV swap before it changes a CV.</p>
{"".join(proposal_cards)}
<div class="card">
  <h2>LinkedIn drafts</h2>
  <p>LinkedIn drafting and review actions are not implemented yet; they are planned for Phase 4.</p>
</div>
"""
    return page("Review Queue", body, active_nav="queue")


class DashboardHandler(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args) -> None:
        return

    def send_bytes(
        self,
        status: int,
        content: bytes,
        content_type: str = "text/html; charset=utf-8",
    ) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(content)

    def redirect(self, location: str) -> None:
        self.send_response(303)
        self.send_header("Location", location)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _read_form(self) -> dict[str, str]:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            raise ValueError("Invalid form length.") from None
        if length < 0 or length > MAX_FORM_BYTES:
            raise ValueError("Form data is too large.")
        raw_body = self.rfile.read(length).decode("utf-8")
        values = parse_qs(raw_body, keep_blank_values=True, max_num_fields=50)
        return {key: items[-1] for key, items in values.items()}

    def do_GET(self) -> None:
        path = urlparse(self.path).path
        if path == "/":
            self.send_bytes(200, render_review_queue())
        elif path == "/projects":
            self.send_bytes(200, render_projects_page())
        elif path.startswith("/projects/"):
            project_id = path.removeprefix("/projects/")
            project = DATABASE.get_project(project_id)
            if project:
                self.send_bytes(200, render_project_detail(project))
            else:
                self.send_bytes(404, page("Project not found", "<h1>Project not found</h1>"))
        elif path == "/cv":
            query = parse_qs(urlparse(self.path).query)
            requested_role = query.get("role", [CONFIG["cv"]["default_emphasis"]])[0]
            try:
                self.send_bytes(200, render_cv_page(requested_role))
            except CVError as exc:
                self.send_bytes(400, render_cv_page(CONFIG["cv"]["default_emphasis"], error=str(exc)))
        elif path == "/cv/source":
            try:
                source = CV.master_path.read_bytes()
            except OSError as exc:
                self.send_bytes(500, page("CV source unavailable", f"<h1>{esc(exc)}</h1>"))
                return
            self.send_bytes(200, source, "text/plain; charset=utf-8")
        elif path.startswith("/cv/versions/"):
            parts = path.strip("/").split("/")
            if len(parts) != 4:
                self.send_bytes(404, page("Not Found", "<h1>404</h1>"))
                return
            _, _, version_id, file_kind = parts
            version = DATABASE.get_cv_version(version_id)
            path_field = {"pdf": "pdf_path", "tex": "source_path", "diff": "diff_path"}.get(file_kind)
            if not version or not path_field:
                self.send_bytes(404, page("Not Found", "<h1>404</h1>"))
                return
            artifact_path = (ROOT / version[path_field]).resolve()
            try:
                artifact_path.relative_to(ROOT.resolve())
                artifact = artifact_path.read_bytes()
            except (OSError, ValueError):
                self.send_bytes(404, page("Version file unavailable", "<h1>Version file unavailable</h1>"))
                return
            content_type = {
                "pdf": "application/pdf",
                "tex": "text/plain; charset=utf-8",
                "diff": "text/plain; charset=utf-8",
            }[file_kind]
            self.send_bytes(200, artifact, content_type)
        elif path == "/settings":
            provider = CONFIG["llm"]["active_provider"]
            model = CONFIG["llm"]["providers"][provider]["model"]
            key_ready = LLM.is_provider_configured(provider)
            github_ready = bool(get_env_value(ENV_PATH, "GITHUB_TOKEN"))
            body = f"""
<h1>Settings</h1>
<div class="card">
  <p><strong>Active LLM:</strong> {esc(provider)} — {esc(model)}</p>
  <p><strong>API key:</strong> {"configured" if key_ready else "not configured"}</p>
  <p><strong>GitHub read-only token:</strong> {"configured" if github_ready else "not configured (public repositories still work)"}</p>
  <p><strong>Monthly request limit:</strong> {CONFIG["llm"]["monthly_request_limit"]}</p>
  <p><strong>Default CV emphasis:</strong> {esc(CONFIG["cv"]["default_emphasis"])}</p>
  <p class="muted">Secrets are read from .env and are never displayed.</p>
</div>
<div class="card">
  <form method="post" action="/test-llm">
    <button type="submit">Run provider test</button>
  </form>
</div>
"""
            self.send_bytes(200, page("Settings", body, active_nav="settings"))
        elif path == "/health":
            response = json.dumps({
                "status": "ok",
                "active_provider": CONFIG["llm"]["active_provider"],
                "monthly_requests": DATABASE.current_month_request_count(),
                "monthly_limit": CONFIG["llm"]["monthly_request_limit"],
            }, indent=2).encode("utf-8")
            self.send_bytes(200, response, "application/json")
        else:
            self.send_bytes(404, page("Not Found", "<h1>404</h1>"))

    def do_POST(self) -> None:
        path = urlparse(self.path).path
        try:
            form = self._read_form()
        except (ValueError, UnicodeDecodeError) as exc:
            self.send_bytes(400, page("Invalid request", f"<h1>{esc(exc)}</h1>"))
            return

        if path == "/projects/fetch":
            repository_url = form.get("repo_url", "").strip()
            try:
                summary = GITHUB.read_repository(repository_url)
                project = DATABASE.save_repository(
                    repository_url=summary["url"],
                    summary=summary,
                    slug=project_slug(summary["full_name"]),
                )
                persist_project_file(project)
            except GitHubError as exc:
                self.send_bytes(400, render_projects_page(str(exc)))
                return
            except OSError as exc:
                self.send_bytes(
                    500,
                    render_projects_page(f"Repository was read, but local project data could not be saved: {exc}"),
                )
                return
            self.redirect(f"/projects/{quote(project['id'], safe='')}")
            return

        if path == "/cv/proposals/generate":
            role = form.get("role", CONFIG["cv"]["default_emphasis"])
            try:
                created = CV.generate_proposals(role)
                notice = (
                    f"Created {created} new proposal(s)."
                    if created
                    else "No new proposals were created. There may be no finalized candidates, "
                    "or none scored above the lowest-scoring active project."
                )
                self.send_bytes(200, render_cv_page(role, notice=notice))
            except CVError as exc:
                self.send_bytes(
                    400,
                    render_cv_page(CONFIG["cv"]["default_emphasis"], error=str(exc)),
                )
            return

        if path.startswith("/cv/proposals/"):
            proposal_id = path.removeprefix("/cv/proposals/")
            proposal = DATABASE.get_cv_proposal(proposal_id)
            if not proposal:
                self.send_bytes(
                    404,
                    render_cv_page(CONFIG["cv"]["default_emphasis"], error="CV proposal not found."),
                )
                return
            role = proposal["role"]
            action = form.get("action", "")
            try:
                if action == "save":
                    result = CV.save_proposal_bullets(
                        proposal_id,
                        form.get("bullets", "").splitlines(),
                    )
                    if not result.supported:
                        raise CVError(
                            "Fact check failed for: " + "; ".join(result.unsupported_claims)
                        )
                    self.send_bytes(
                        200,
                        render_cv_page(role, notice="Draft edits saved and fact-checked."),
                    )
                    return
                if action == "approve":
                    version = CV.approve_proposal(
                        proposal_id,
                        form.get("bullets", "").splitlines(),
                    )
                    self.send_bytes(
                        200,
                        render_cv_page(
                            role,
                            notice=f"Swap approved. CV version {version['version_number']} was saved.",
                        ),
                    )
                    return
                if action == "reject":
                    if not CV.reject_proposal(proposal_id):
                        raise CVError("This proposal is no longer pending.")
                    self.send_bytes(200, render_cv_page(role, notice="Proposal rejected."))
                    return
                raise CVError("Choose Save edits, Approve swap, or Reject.")
            except CVError as exc:
                self.send_bytes(400, render_cv_page(role, error=str(exc)))
            return

        if path.startswith("/projects/") and path.endswith("/contribution"):
            project_id = path.removeprefix("/projects/").removesuffix("/contribution").strip("/")
            project = DATABASE.get_project(project_id)
            if not project:
                self.send_bytes(404, page("Project not found", "<h1>Project not found</h1>"))
                return

            action = form.get("action", "save")
            role_contribution = form.get("role_contribution", "").strip()
            team_type = form.get("team_type", "").strip()
            if team_type and team_type not in {"solo", "team"}:
                self.send_bytes(400, render_project_detail(project, "Choose either solo or team."))
                return
            if action == "finalize" and (not role_contribution or not team_type):
                self.send_bytes(
                    400,
                    render_project_detail(
                        project,
                        "Add your personal contribution and choose solo or team before finalizing.",
                    ),
                )
                return

            contribution = {
                "role_contribution": role_contribution,
                "team_type": team_type,
                "results_metrics": form.get("results_metrics", "").strip(),
                "tags": [
                    tag.strip()
                    for tag in form.get("tags", "").split(",")
                    if tag.strip()
                ],
                "extra_media": [
                    item.strip()
                    for item in form.get("extra_media", "").splitlines()
                    if item.strip()
                ],
            }
            finalized = action == "finalize"
            updated = DATABASE.update_project_contribution(project_id, contribution, finalized)
            if not updated:
                self.send_bytes(404, page("Project not found", "<h1>Project not found</h1>"))
                return
            saved_project = DATABASE.get_project(project_id)
            if saved_project is None:
                self.send_bytes(500, page("Save failed", "<h1>Could not reload the saved project.</h1>"))
                return
            try:
                persist_project_file(saved_project)
            except OSError as exc:
                self.send_bytes(
                    500,
                    render_project_detail(
                        saved_project,
                        f"Answers were saved to the database, but the project file could not be updated: {exc}",
                    ),
                )
                return
            notice = "Project marked as finalized." if finalized else "Your answers were saved."
            if finalized:
                try:
                    generated = sum(CV.generate_proposals(role) for role in CV.roles)
                    notice += f" Created {generated} CV swap proposal(s) across target roles."
                except CVError as exc:
                    self.send_bytes(
                        500,
                        render_project_detail(
                            saved_project,
                            error=f"Project was finalized, but CV evaluation failed: {exc}",
                        ),
                    )
                    return
            self.send_bytes(200, render_project_detail(saved_project, notice=notice))
            return

        if path == "/test-llm":
            messages = [
                {"role": "system", "content": "Reply with exactly: Phase 1 connection test successful."},
                {"role": "user", "content": "Confirm the provider connection."},
            ]
            try:
                result = LLM.complete(messages)
                body = f"""
<h1>LLM Test</h1>
<div class="card">
  <p><strong>Provider:</strong> {esc(result["provider"])}</p>
  <p><strong>Model:</strong> {esc(result["model"])}</p>
  <p><strong>Response:</strong> {esc(result["content"])}</p>
</div>
"""
                self.send_bytes(200, page("LLM Test", body))
            except LLMError as exc:
                body = f"<h1>LLM Test</h1><div class=\"card error\"><p>{esc(exc)}</p></div>"
                self.send_bytes(503, page("LLM Test", body))
            return
        self.send_bytes(404, page("Not Found", "<h1>404</h1>"))


class DashboardServer(ThreadingHTTPServer):
    allow_reuse_address = False

    def server_bind(self) -> None:
        exclusive_option = getattr(socket, "SO_EXCLUSIVEADDRUSE", None)
        if exclusive_option is not None:
            self.socket.setsockopt(socket.SOL_SOCKET, exclusive_option, 1)
        super().server_bind()


def main() -> None:
    app = CONFIG["app"]
    try:
        server = DashboardServer((app["host"], app["port"]), DashboardHandler)
    except OSError as exc:
        raise SystemExit(
            f"Could not start the dashboard at http://{app['host']}:{app['port']}. "
            "Another instance may already be running; stop it with Ctrl+C in its PowerShell window."
        ) from exc
    print(f"Career Showcase Assistant: http://{app['host']}:{app['port']}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
