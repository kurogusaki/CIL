import difflib
import json
import re
import uuid
from datetime import datetime, timezone
from html import escape
from pathlib import Path

from db import Database
from fact_check import FactCheckResult, fact_check_claims


class CVError(RuntimeError):
    pass


ROLE_RULES = {
    "Software Engineering": [
        ("web development", ("web development", "website", "web application", "web platform"), 15),
        ("frontend", ("frontend", "front end", "front-end"), 12),
        ("backend", ("backend", "back end", "back-end", "server side"), 12),
        ("client-server", ("client server", "client-server"), 10),
        ("software engineering", ("software engineering", "software design"), 12),
        ("architecture", ("architecture", "system design"), 8),
        ("agile", ("agile", "sprint planning", "user stories"), 7),
        ("programming", ("java", "python", "javascript", "c++", "programming"), 7),
        ("algorithms", ("algorithm", "data structure", "scheduling"), 8),
        ("database", ("database", "sql"), 6),
        ("gui", ("gui", "user interface", "interface"), 5),
        ("team", ("team", "collaborated", "collaboration"), 4),
        ("authentication", ("authentication", "login", "user account", "registration"), 5),
    ],
    "Cybersecurity": [
        ("cybersecurity", ("cybersecurity", "cyber security", "security"), 22),
        ("authentication", ("authentication", "access control"), 17),
        ("encryption", ("encryption", "cryptography", "cryptographic"), 20),
        ("vulnerability analysis", ("vulnerability", "penetration test", "security testing"), 20),
        ("secure coding", ("secure coding", "secure software", "security hardening"), 18),
        ("network security", ("network security", "firewall", "packet analysis"), 17),
        ("credentials", ("password", "credential", "login", "user account"), 8),
        ("threat research", ("threat", "malware", "keylogger"), 8),
        ("security tools", ("security tool", "incident response", "forensics"), 12),
    ],
    "Other CSEN": [
        ("operating systems", ("operating system", "process scheduler", "process scheduling"), 15),
        ("algorithms", ("algorithm", "data structure"), 11),
        ("memory and synchronization", ("memory management", "mutex", "synchronization"), 12),
        ("hardware", ("hardware", "fpga", "vhdl", "embedded"), 15),
        ("sensors and control", ("sensor", "control system", "automation"), 10),
        ("networking", ("network", "client server", "client-server"), 10),
        ("architecture", ("architecture", "computer architecture"), 8),
        ("programming", ("java", "python", "javascript", "c++", "programming"), 8),
        ("software interfaces", ("gui", "user interface", "website", "web application"), 5),
        ("databases", ("database", "sql"), 6),
    ],
}


def _read_group(text: str, position: int) -> tuple[str, int] | None:
    while position < len(text) and text[position].isspace():
        position += 1
    if position >= len(text) or text[position] != "{":
        return None

    depth = 1
    start = position + 1
    position += 1
    while position < len(text):
        character = text[position]
        if character == "{" and (position == 0 or text[position - 1] != "\\"):
            depth += 1
        elif character == "}" and (position == 0 or text[position - 1] != "\\"):
            depth -= 1
            if depth == 0:
                return text[start:position], position + 1
        position += 1
    return None


def _replace_command(text: str, command: str, count: int, formatter) -> str:
    marker = f"\\{command}"
    position = 0
    pieces = []
    while True:
        start = text.find(marker, position)
        if start < 0:
            pieces.append(text[position:])
            return "".join(pieces)
        after_marker = start + len(marker)
        if after_marker < len(text) and (text[after_marker].isalnum() or text[after_marker] == "_"):
            pieces.append(text[position:after_marker])
            position = after_marker
            continue

        cursor = after_marker
        arguments = []
        for _ in range(count):
            argument = _read_group(text, cursor)
            if argument is None:
                break
            value, cursor = argument
            arguments.append(value)
        if len(arguments) != count:
            pieces.append(text[position:after_marker])
            position = after_marker
            continue

        pieces.append(text[position:start])
        pieces.append(formatter(*arguments))
        position = cursor


def latex_escape(text: str) -> str:
    replacements = {
        "\\": r"\textbackslash{}",
        "&": r"\&",
        "%": r"\%",
        "$": r"\$",
        "#": r"\#",
        "_": r"\_",
        "{": r"\{",
        "}": r"\}",
        "~": r"\textasciitilde{}",
        "^": r"\textasciicircum{}",
    }
    return "".join(replacements.get(character, character) for character in text)


def latex_to_pdf_lines(source: str) -> list[str]:
    body = source.split(r"\begin{document}", 1)[-1].split(r"\end{document}", 1)[0]
    body = re.sub(r"(?<!\\)%.*", "", body)
    body = body.replace(r"\newpage", "\n[[PAGEBREAK]]\n")
    body = _replace_command(
        body,
        "section",
        1,
        lambda title: f"\n[[SECTION:{title}]]\n",
    )
    body = re.sub(
        r"\\item\s*\\textbf\{([^{}]*)\}\s*\\hfill\s*\\textit\{([^{}]*)\}",
        lambda match: f"\n[[PROJECT:{match.group(1)}|{match.group(2)}]]\n",
        body,
    )
    body = _replace_command(
        body,
        "resumeSubheading",
        4,
        lambda first, second, third, fourth: (
            f"\n[[SUBHEADING:{first} | {second}]]\n{third} | {fourth}\n"
        ),
    )
    body = _replace_command(body, "resumeItem", 1, lambda item: f"\n- {item}\n")
    body = _replace_command(
        body,
        "href",
        2,
        lambda _url, label: label,
    )
    for command in ("textbf", "textit", "textsc"):
        body = _replace_command(body, command, 1, lambda value: value)

    body = re.sub(r"\\vspace\{[^{}]*\}", "", body)
    body = re.sub(r"\\begin\{[^{}]+\}(?:\[[^\]]*\])?", "\n", body)
    body = re.sub(r"\\end\{[^{}]+\}", "\n", body)
    body = body.replace(r"\item", "\n- ")
    body = body.replace(r"\hfill", " | ")
    body = body.replace(r"\\", "\n")
    body = re.sub(r"\\[A-Za-z]+\*?", "", body)
    for escaped, character in (
        (r"\&", "&"),
        (r"\%", "%"),
        (r"\$", "$"),
        (r"\#", "#"),
        (r"\_", "_"),
        (r"\{", "{"),
        (r"\}", "}"),
    ):
        body = body.replace(escaped, character)
    body = body.replace("$|$", "|").replace("$", "").replace("{", "").replace("}", "")
    return [line.strip() for line in body.splitlines() if line.strip()]


class CVEngine:
    def __init__(
        self,
        database: Database,
        root: Path,
        master_path: Path,
        catalog_path: Path,
        versions_dir: Path,
        roles: list[str],
        minimum_swap_improvement: int = 1,
    ) -> None:
        self.database = database
        self.root = root
        self.master_path = master_path
        self.catalog_path = catalog_path
        self.versions_dir = versions_dir
        self.roles = roles
        self.minimum_swap_improvement = minimum_swap_improvement
        catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
        self.baseline_projects = catalog["baseline_projects"]
        self.baseline_by_key = {
            project["key"]: project
            for project in self.baseline_projects
        }
        for role in self.roles:
            self.database.initialize_cv_role(
                role,
                [project["key"] for project in self.baseline_projects],
            )

    def validate_role(self, role: str) -> str:
        if role not in self.roles:
            raise CVError("Choose one of the configured CV target roles.")
        return role

    def _project_entry(self, key: str) -> dict | None:
        if key in self.baseline_by_key:
            project = dict(self.baseline_by_key[key])
            project["key"] = key
            project["evidence"] = [
                project["title"],
                *project["technologies"],
                *project["tags"],
                *project["bullets"],
            ]
            return project

        saved = self.database.get_project(key)
        if not saved:
            return None
        summary = saved["summary"]
        contribution = saved["contribution"]
        technologies = sorted(summary.get("languages", {}).keys())
        bullets = self._contribution_bullets(contribution)
        evidence = [
            summary.get("full_name", ""),
            summary.get("name", ""),
            summary.get("description", ""),
            summary.get("readme", ""),
            *technologies,
            *summary.get("file_tree", []),
            *summary.get("commit_messages", []),
            *contribution.get("tags", []),
            contribution.get("role_contribution", ""),
            contribution.get("results_metrics", ""),
        ]
        return {
            "key": key,
            "title": summary.get("name") or summary.get("full_name") or key,
            "technologies": technologies,
            "tags": contribution.get("tags", []),
            "bullets": bullets,
            "evidence": [item for item in evidence if item],
            "status": saved["status"],
        }

    @staticmethod
    def _contribution_bullets(contribution: dict) -> list[str]:
        bullets = [
            line.strip()
            for line in contribution.get("role_contribution", "").splitlines()
            if line.strip()
        ]
        bullets.extend(
            line.strip()
            for line in contribution.get("results_metrics", "").splitlines()
            if line.strip()
        )
        return bullets

    def score_project(self, project: dict, role: str) -> dict:
        self.validate_role(role)
        searchable = " ".join(
            str(item)
            for item in [
                project.get("title", ""),
                *project.get("technologies", []),
                *project.get("tags", []),
                *project.get("evidence", []),
            ]
        ).casefold()
        matched = []
        score = 0
        for label, aliases, weight in ROLE_RULES[role]:
            if any(alias.casefold() in searchable for alias in aliases):
                matched.append(label)
                score += weight
        return {"score": min(score, 100), "matched": matched}

    def get_active_projects(self, role: str) -> list[dict]:
        role = self.validate_role(role)
        active = []
        for key in self.database.get_active_cv_project_keys(role):
            project = self._project_entry(key)
            if project:
                active.append(project)
        return active

    def get_finalized_projects(self) -> list[dict]:
        projects = []
        for saved in self.database.list_projects():
            if saved["status"] == "finalized":
                project = self._project_entry(saved["id"])
                if project:
                    projects.append(project)
        return projects

    def get_project_score_rows(self, role: str) -> list[dict]:
        role = self.validate_role(role)
        active_keys = set(self.database.get_active_cv_project_keys(role))
        rows = []
        for project in self.get_finalized_projects():
            if project["key"] in active_keys:
                continue
            fit = self.score_project(project, role)
            rows.append({"project": project, **fit})
        return sorted(rows, key=lambda row: row["score"], reverse=True)

    def get_preview_lines(self, role: str) -> list[str]:
        active_keys = self.database.get_active_cv_project_keys(self.validate_role(role))
        return latex_to_pdf_lines(self.render_source(active_keys))

    def generate_proposals(self, role: str) -> int:
        role = self.validate_role(role)
        active_keys = self.database.get_active_cv_project_keys(role)
        active_projects = [
            project
            for key in active_keys
            if (project := self._project_entry(key)) is not None
        ]
        if not active_projects:
            raise CVError("There are no active CV projects to compare against.")

        active_scores = [
            (project, self.score_project(project, role))
            for project in active_projects
        ]
        replaced, replaced_fit = min(
            active_scores,
            key=lambda item: (item[1]["score"], item[0]["title"]),
        )

        created = 0
        for candidate in self.get_finalized_projects():
            if candidate["key"] in active_keys:
                continue
            candidate_fit = self.score_project(candidate, role)
            if candidate_fit["score"] - replaced_fit["score"] < self.minimum_swap_improvement:
                continue
            reason = (
                f"Deterministic keyword-fit heuristic: {candidate_fit['score']}/100 "
                f"versus {replaced_fit['score']}/100 for the lowest-scoring active project. "
                f"Candidate evidence matched: {', '.join(candidate_fit['matched']) or 'none'}."
            )
            _, was_created = self.database.create_cv_proposal(
                role=role,
                candidate_project_key=candidate["key"],
                replaced_project_key=replaced["key"],
                candidate_score=candidate_fit["score"],
                replaced_score=replaced_fit["score"],
                reason=reason,
                matched_evidence=candidate_fit["matched"],
                draft_bullets=candidate["bullets"],
            )
            created += int(was_created)
        return created

    def check_proposal_bullets(self, proposal: dict, bullets: list[str]) -> FactCheckResult:
        candidate = self._project_entry(proposal["candidate_project_key"])
        if not candidate or candidate.get("status") != "finalized":
            raise CVError("The proposed project is no longer finalized.")
        if not bullets:
            return fact_check_claims([""], candidate["evidence"])
        return fact_check_claims(bullets, candidate["evidence"])

    def save_proposal_bullets(self, proposal_id: str, bullets: list[str]) -> FactCheckResult:
        proposal = self.database.get_cv_proposal(proposal_id)
        if not proposal or proposal["status"] != "pending":
            raise CVError("This proposal is no longer pending.")
        normalized = [line.strip() for line in bullets if line.strip()]
        result = self.check_proposal_bullets(proposal, normalized)
        if not result.supported:
            return result
        if not self.database.update_cv_proposal_bullets(proposal_id, normalized):
            raise CVError("The proposal changed before the edited draft could be saved.")
        return result

    def reject_proposal(self, proposal_id: str) -> bool:
        return self.database.reject_cv_proposal(proposal_id)

    def approve_proposal(self, proposal_id: str, edited_bullets: list[str] | None = None) -> dict:
        proposal = self.database.get_cv_proposal(proposal_id)
        if not proposal or proposal["status"] != "pending":
            raise CVError("This proposal is no longer pending.")
        if edited_bullets is not None:
            result = self.save_proposal_bullets(proposal_id, edited_bullets)
            if not result.supported:
                raise CVError(
                    "Fact check failed for: " + "; ".join(result.unsupported_claims)
                )
            proposal = self.database.get_cv_proposal(proposal_id)
            if proposal is None:
                raise CVError("The proposal could not be reloaded.")

        result = self.check_proposal_bullets(proposal, proposal["draft_bullets"])
        if not result.supported:
            raise CVError(
                "Fact check failed for: " + "; ".join(result.unsupported_claims)
            )

        role = self.validate_role(proposal["role"])
        candidate = self._project_entry(proposal["candidate_project_key"])
        replaced = self._project_entry(proposal["replaced_project_key"])
        if not candidate or not replaced or candidate.get("status") != "finalized":
            raise CVError("The candidate or replaced project is no longer available.")

        candidate_score = self.score_project(candidate, role)["score"]
        replaced_score = self.score_project(replaced, role)["score"]
        if candidate_score - replaced_score < self.minimum_swap_improvement:
            raise CVError(
                "The saved proposal is stale: the candidate no longer scores better. "
                "Regenerate proposals before approving."
            )

        active_keys = self.database.get_active_cv_project_keys(role)
        if (
            proposal["candidate_project_key"] in active_keys
            or proposal["replaced_project_key"] not in active_keys
        ):
            raise CVError(
                "The active CV changed after this proposal was created. "
                "Regenerate proposals before approving."
            )
        new_active_keys = list(active_keys)
        new_active_keys[new_active_keys.index(proposal["replaced_project_key"])] = (
            proposal["candidate_project_key"]
        )
        source = self.render_source(new_active_keys)
        previous = self.database.current_cv_version(role)
        if previous:
            previous_source_path = self.root / previous["source_path"]
            try:
                old_source = previous_source_path.read_text(encoding="utf-8")
            except OSError as exc:
                raise CVError(f"Could not read the previous CV version: {exc}") from exc
            next_number = previous["version_number"] + 1
        else:
            old_source = self.master_path.read_text(encoding="utf-8")
            next_number = 1

        version_id = uuid.uuid4().hex
        created_at = datetime.now(timezone.utc).isoformat()
        timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        role_slug = re.sub(r"[^a-z0-9]+", "-", role.casefold()).strip("-")
        version_dir = self.versions_dir / role_slug
        version_dir.mkdir(parents=True, exist_ok=True)
        basename = f"{timestamp}-v{next_number}-{version_id[:8]}"
        source_path = version_dir / f"{basename}.tex"
        pdf_path = version_dir / f"{basename}.pdf"
        diff_path = version_dir / f"{basename}.diff"
        temporary_paths = [
            source_path.with_suffix(".tex.tmp"),
            pdf_path.with_suffix(".pdf.tmp"),
            diff_path.with_suffix(".diff.tmp"),
        ]
        relative_paths = [
            path.relative_to(self.root).as_posix()
            for path in (source_path, pdf_path, diff_path)
        ]
        diff_text = "\n".join(
            difflib.unified_diff(
                old_source.splitlines(),
                source.splitlines(),
                fromfile="previous.tex",
                tofile=f"{basename}.tex",
                lineterm="",
            )
        ) + "\n"

        created_files = []
        approved = False
        try:
            temporary_paths[0].write_text(source, encoding="utf-8")
            self._render_pdf(source, temporary_paths[1])
            temporary_paths[2].write_text(diff_text, encoding="utf-8")
            for temporary, target in zip(temporary_paths, (source_path, pdf_path, diff_path)):
                temporary.replace(target)
                created_files.append(target)

            version = {
                "id": version_id,
                "version_number": next_number,
                "source_path": relative_paths[0],
                "pdf_path": relative_paths[1],
                "diff_path": relative_paths[2],
                "created_at": created_at,
            }
            approved = self.database.approve_cv_proposal(
                proposal_id,
                active_keys,
                new_active_keys,
                version,
            )
            if not approved:
                raise CVError(
                    "The proposal became stale before approval. No CV change was applied."
                )
        finally:
            for path in temporary_paths:
                if path.exists():
                    path.unlink()
            if not approved:
                for path in created_files:
                    if path.exists():
                        path.unlink()

        return self.database.get_cv_version(version_id) or version

    def render_source(self, project_keys: list[str]) -> str:
        source = self.master_path.read_text(encoding="utf-8")
        start = source.find(r"\section{Projects}")
        end = source.find(r"\section{Technical Skills}", start + 1)
        if start < 0 or end < 0:
            raise CVError("The LaTeX master is missing the Projects or Technical Skills section.")

        project_lines = [
            r"\section{Projects}",
            "",
            r"\begin{itemize}[leftmargin=*]",
            "",
        ]
        for key in project_keys:
            project = self._project_entry(key)
            if not project:
                raise CVError(f"Could not load active CV project: {key}")
            technologies = ", ".join(project.get("technologies", []))
            project_lines.append(
                rf"\item \textbf{{{latex_escape(project['title'])}}} \hfill "
                rf"\textit{{{latex_escape(technologies)}}}"
            )
            project_lines.append(r"\begin{itemize}")
            for bullet in project.get("bullets", []):
                project_lines.append(
                    rf"\resumeItem{{{latex_escape(bullet)}}}"
                )
            project_lines.extend([r"\end{itemize}", ""])
        project_lines.extend([r"\end{itemize}", "", ""])
        return source[:start] + "\n".join(project_lines) + source[end:]

    @staticmethod
    def _render_pdf(source: str, output_path: Path) -> None:
        try:
            from reportlab.lib import colors
            from reportlab.lib.enums import TA_CENTER
            from reportlab.lib.pagesizes import letter
            from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
            from reportlab.lib.units import inch
            from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer
        except ImportError as exc:
            raise CVError("PDF export dependency missing. Run: python -m pip install -r requirements.txt") from exc

        styles = getSampleStyleSheet()
        title_style = ParagraphStyle(
            "CVTitle",
            parent=styles["Title"],
            fontName="Helvetica-Bold",
            fontSize=17,
            leading=20,
            alignment=TA_CENTER,
            spaceAfter=5,
        )
        contact_style = ParagraphStyle(
            "CVContact",
            parent=styles["Normal"],
            fontName="Helvetica",
            fontSize=8,
            leading=10,
            alignment=TA_CENTER,
            spaceAfter=9,
        )
        section_style = ParagraphStyle(
            "CVSection",
            parent=styles["Heading2"],
            fontName="Helvetica-Bold",
            fontSize=11,
            leading=13,
            textColor=colors.HexColor("#17202a"),
            spaceBefore=8,
            spaceAfter=4,
        )
        project_style = ParagraphStyle(
            "CVProject",
            parent=styles["Normal"],
            fontName="Helvetica-Bold",
            fontSize=9.5,
            leading=12,
            spaceBefore=5,
            spaceAfter=1,
        )
        subheading_style = ParagraphStyle(
            "CVSubheading",
            parent=styles["Normal"],
            fontName="Helvetica-Bold",
            fontSize=9,
            leading=11,
            spaceBefore=3,
            spaceAfter=2,
        )
        body_style = ParagraphStyle(
            "CVBody",
            parent=styles["BodyText"],
            fontName="Helvetica",
            fontSize=8.5,
            leading=10.5,
            spaceAfter=2,
        )
        bullet_style = ParagraphStyle(
            "CVBullet",
            parent=body_style,
            leftIndent=13,
            firstLineIndent=-9,
            spaceAfter=2,
        )

        story = []
        first_content = True
        for line in latex_to_pdf_lines(source):
            if line == "[[PAGEBREAK]]":
                story.append(PageBreak())
            elif line.startswith("[[SECTION:") and line.endswith("]]"):
                title = line[len("[[SECTION:"):-2]
                story.append(Paragraph(escape(title), section_style))
            elif line.startswith("[[PROJECT:") and line.endswith("]]"):
                content = line[len("[[PROJECT:"):-2].split("|", 1)
                title = escape(content[0])
                technology = escape(content[1]) if len(content) > 1 else ""
                right = f'<font name="Helvetica-Oblique">{technology}</font>'
                story.append(Paragraph(f"{title}<br/>{right}", project_style))
            elif line.startswith("[[SUBHEADING:") and line.endswith("]]"):
                story.append(
                    Paragraph(
                        f"<b>{escape(line[len('[[SUBHEADING:'):-2])}</b>",
                        subheading_style,
                    )
                )
            elif line.startswith("- "):
                story.append(Paragraph(f"- {escape(line[2:])}", bullet_style))
            else:
                story.append(
                    Paragraph(
                        escape(line),
                        title_style if first_content else contact_style,
                    )
                )
                first_content = False

        document = SimpleDocTemplate(
            str(output_path),
            pagesize=letter,
            leftMargin=0.65 * inch,
            rightMargin=0.65 * inch,
            topMargin=0.55 * inch,
            bottomMargin=0.55 * inch,
            title="Yahia A. Fawzallah - CV",
            author="Yahia A. Fawzallah",
        )

        def draw_page_number(canvas, doc) -> None:
            canvas.saveState()
            canvas.setFont("Helvetica", 8)
            canvas.setFillColor(colors.HexColor("#667085"))
            canvas.drawRightString(letter[0] - 0.65 * inch, 0.3 * inch, str(doc.page))
            canvas.restoreState()

        document.build(story, onFirstPage=draw_page_number, onLaterPages=draw_page_number)

