import json
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path


class Database:
    def __init__(self, path: Path) -> None:
        self.path = path
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._initialize()

    def connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self.path)
        connection.row_factory = sqlite3.Row
        return connection

    def _initialize(self) -> None:
        connection = self.connect()
        try:
            connection.executescript(
                """
                CREATE TABLE IF NOT EXISTS llm_usage (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    provider TEXT NOT NULL,
                    model TEXT NOT NULL,
                    month TEXT NOT NULL,
                    success INTEGER NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS app_settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS projects (
                    id TEXT PRIMARY KEY,
                    slug TEXT NOT NULL,
                    repository_url TEXT NOT NULL,
                    full_name TEXT NOT NULL UNIQUE,
                    summary_json TEXT NOT NULL,
                    contribution_json TEXT NOT NULL DEFAULT '{}',
                    status TEXT NOT NULL DEFAULT 'needs_contribution',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    finalized_at TEXT
                );

                CREATE TABLE IF NOT EXISTS cv_role_state (
                    role TEXT PRIMARY KEY,
                    active_project_keys_json TEXT NOT NULL,
                    current_version_id TEXT
                );

                CREATE TABLE IF NOT EXISTS cv_proposals (
                    id TEXT PRIMARY KEY,
                    role TEXT NOT NULL,
                    candidate_project_key TEXT NOT NULL,
                    replaced_project_key TEXT NOT NULL,
                    candidate_score INTEGER NOT NULL,
                    replaced_score INTEGER NOT NULL,
                    reason TEXT NOT NULL,
                    matched_evidence_json TEXT NOT NULL,
                    draft_bullets_json TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'pending',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS cv_versions (
                    id TEXT PRIMARY KEY,
                    role TEXT NOT NULL,
                    version_number INTEGER NOT NULL,
                    source_path TEXT NOT NULL,
                    pdf_path TEXT NOT NULL,
                    diff_path TEXT NOT NULL,
                    proposal_id TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    UNIQUE(role, version_number)
                );
                """
            )
            connection.commit()
        finally:
            connection.close()

    def initialize_cv_role(self, role: str, baseline_keys: list[str]) -> None:
        connection = self.connect()
        try:
            connection.execute(
                """
                INSERT OR IGNORE INTO cv_role_state
                (role, active_project_keys_json, current_version_id)
                VALUES (?, ?, NULL)
                """,
                (role, json.dumps(baseline_keys)),
            )
            connection.commit()
        finally:
            connection.close()

    def get_active_cv_project_keys(self, role: str) -> list[str]:
        connection = self.connect()
        try:
            row = connection.execute(
                "SELECT active_project_keys_json FROM cv_role_state WHERE role = ?",
                (role,),
            ).fetchone()
            return json.loads(row["active_project_keys_json"]) if row else []
        finally:
            connection.close()

    def create_cv_proposal(
        self,
        role: str,
        candidate_project_key: str,
        replaced_project_key: str,
        candidate_score: int,
        replaced_score: int,
        reason: str,
        matched_evidence: list[str],
        draft_bullets: list[str],
    ) -> tuple[dict, bool]:
        connection = self.connect()
        try:
            existing = connection.execute(
                """
                SELECT * FROM cv_proposals
                WHERE role = ? AND candidate_project_key = ? AND status = 'pending'
                ORDER BY created_at DESC LIMIT 1
                """,
                (role, candidate_project_key),
            ).fetchone()
            if existing:
                return self._cv_proposal_from_row(existing), False

            now = datetime.now(timezone.utc).isoformat()
            proposal_id = uuid.uuid4().hex
            connection.execute(
                """
                INSERT INTO cv_proposals (
                    id, role, candidate_project_key, replaced_project_key,
                    candidate_score, replaced_score, reason, matched_evidence_json,
                    draft_bullets_json, status, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
                """,
                (
                    proposal_id,
                    role,
                    candidate_project_key,
                    replaced_project_key,
                    candidate_score,
                    replaced_score,
                    reason,
                    json.dumps(matched_evidence, ensure_ascii=False),
                    json.dumps(draft_bullets, ensure_ascii=False),
                    now,
                    now,
                ),
            )
            row = connection.execute(
                "SELECT * FROM cv_proposals WHERE id = ?",
                (proposal_id,),
            ).fetchone()
            connection.commit()
            return self._cv_proposal_from_row(row), True
        finally:
            connection.close()

    def get_cv_proposal(self, proposal_id: str) -> dict | None:
        connection = self.connect()
        try:
            row = connection.execute(
                "SELECT * FROM cv_proposals WHERE id = ?",
                (proposal_id,),
            ).fetchone()
            return self._cv_proposal_from_row(row) if row else None
        finally:
            connection.close()

    def list_cv_proposals(self, role: str, status: str | None = None) -> list[dict]:
        connection = self.connect()
        try:
            if status:
                rows = connection.execute(
                    """
                    SELECT * FROM cv_proposals
                    WHERE role = ? AND status = ?
                    ORDER BY created_at DESC
                    """,
                    (role, status),
                ).fetchall()
            else:
                rows = connection.execute(
                    "SELECT * FROM cv_proposals WHERE role = ? ORDER BY created_at DESC",
                    (role,),
                ).fetchall()
            return [self._cv_proposal_from_row(row) for row in rows]
        finally:
            connection.close()

    def update_cv_proposal_bullets(self, proposal_id: str, bullets: list[str]) -> bool:
        now = datetime.now(timezone.utc).isoformat()
        connection = self.connect()
        try:
            cursor = connection.execute(
                """
                UPDATE cv_proposals
                SET draft_bullets_json = ?, updated_at = ?
                WHERE id = ? AND status = 'pending'
                """,
                (json.dumps(bullets, ensure_ascii=False), now, proposal_id),
            )
            connection.commit()
            return cursor.rowcount == 1
        finally:
            connection.close()

    def reject_cv_proposal(self, proposal_id: str) -> bool:
        now = datetime.now(timezone.utc).isoformat()
        connection = self.connect()
        try:
            cursor = connection.execute(
                """
                UPDATE cv_proposals SET status = 'rejected', updated_at = ?
                WHERE id = ? AND status = 'pending'
                """,
                (now, proposal_id),
            )
            connection.commit()
            return cursor.rowcount == 1
        finally:
            connection.close()

    def approve_cv_proposal(
        self,
        proposal_id: str,
        expected_active_keys: list[str],
        new_active_keys: list[str],
        version: dict,
    ) -> bool:
        connection = self.connect()
        try:
            connection.execute("BEGIN IMMEDIATE")
            proposal = connection.execute(
                "SELECT * FROM cv_proposals WHERE id = ? AND status = 'pending'",
                (proposal_id,),
            ).fetchone()
            if not proposal:
                connection.rollback()
                return False

            role_state = connection.execute(
                "SELECT active_project_keys_json FROM cv_role_state WHERE role = ?",
                (proposal["role"],),
            ).fetchone()
            if not role_state or json.loads(role_state["active_project_keys_json"]) != expected_active_keys:
                connection.rollback()
                return False

            active_keys = list(expected_active_keys)
            candidate_key = proposal["candidate_project_key"]
            replaced_key = proposal["replaced_project_key"]
            if candidate_key in active_keys or replaced_key not in active_keys:
                connection.rollback()
                return False
            active_keys[active_keys.index(replaced_key)] = candidate_key
            if active_keys != new_active_keys:
                connection.rollback()
                return False

            connection.execute(
                """
                INSERT INTO cv_versions (
                    id, role, version_number, source_path, pdf_path, diff_path,
                    proposal_id, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    version["id"],
                    proposal["role"],
                    version["version_number"],
                    version["source_path"],
                    version["pdf_path"],
                    version["diff_path"],
                    proposal_id,
                    version["created_at"],
                ),
            )
            connection.execute(
                """
                UPDATE cv_role_state
                SET active_project_keys_json = ?, current_version_id = ?
                WHERE role = ?
                """,
                (json.dumps(new_active_keys), version["id"], proposal["role"]),
            )
            connection.execute(
                """
                UPDATE cv_proposals SET status = 'approved', updated_at = ?
                WHERE id = ?
                """,
                (version["created_at"], proposal_id),
            )
            connection.commit()
            return True
        except Exception:
            connection.rollback()
            raise
        finally:
            connection.close()

    def list_cv_versions(self, role: str) -> list[dict]:
        connection = self.connect()
        try:
            rows = connection.execute(
                """
                SELECT * FROM cv_versions
                WHERE role = ?
                ORDER BY version_number DESC
                """,
                (role,),
            ).fetchall()
            return [dict(row) for row in rows]
        finally:
            connection.close()

    def get_cv_version(self, version_id: str) -> dict | None:
        connection = self.connect()
        try:
            row = connection.execute(
                "SELECT * FROM cv_versions WHERE id = ?",
                (version_id,),
            ).fetchone()
            return dict(row) if row else None
        finally:
            connection.close()

    def current_cv_version(self, role: str) -> dict | None:
        connection = self.connect()
        try:
            row = connection.execute(
                """
                SELECT versions.*
                FROM cv_role_state AS state
                JOIN cv_versions AS versions ON versions.id = state.current_version_id
                WHERE state.role = ?
                """,
                (role,),
            ).fetchone()
            return dict(row) if row else None
        finally:
            connection.close()

    @staticmethod
    def _cv_proposal_from_row(row: sqlite3.Row) -> dict:
        proposal = dict(row)
        proposal["matched_evidence"] = json.loads(proposal.pop("matched_evidence_json"))
        proposal["draft_bullets"] = json.loads(proposal.pop("draft_bullets_json"))
        return proposal

    def save_repository(self, repository_url: str, summary: dict, slug: str) -> dict:
        now = datetime.now(timezone.utc).isoformat()
        connection = self.connect()
        try:
            connection.execute(
                """
                INSERT INTO projects (
                    id, slug, repository_url, full_name, summary_json,
                    contribution_json, status, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, '{}', 'needs_contribution', ?, ?)
                ON CONFLICT(full_name) DO UPDATE SET
                    slug = excluded.slug,
                    repository_url = excluded.repository_url,
                    summary_json = excluded.summary_json,
                    updated_at = excluded.updated_at
                """,
                (
                    slug,
                    slug,
                    repository_url,
                    summary["full_name"],
                    json.dumps(summary, ensure_ascii=False),
                    now,
                    now,
                ),
            )
            row = connection.execute(
                "SELECT * FROM projects WHERE full_name = ?",
                (summary["full_name"],),
            ).fetchone()
            connection.commit()
            return self._project_from_row(row)
        finally:
            connection.close()

    def get_project(self, project_id: str) -> dict | None:
        connection = self.connect()
        try:
            row = connection.execute(
                "SELECT * FROM projects WHERE id = ?",
                (project_id,),
            ).fetchone()
            return self._project_from_row(row) if row else None
        finally:
            connection.close()

    def list_projects(self) -> list[dict]:
        connection = self.connect()
        try:
            rows = connection.execute(
                "SELECT * FROM projects ORDER BY updated_at DESC"
            ).fetchall()
            return [self._project_from_row(row) for row in rows]
        finally:
            connection.close()

    def update_project_contribution(
        self,
        project_id: str,
        contribution: dict,
        finalize: bool = False,
    ) -> bool:
        now = datetime.now(timezone.utc).isoformat()
        connection = self.connect()
        try:
            cursor = connection.execute(
                """
                UPDATE projects
                SET contribution_json = ?,
                    status = ?,
                    updated_at = ?,
                    finalized_at = ?
                WHERE id = ?
                """,
                (
                    json.dumps(contribution, ensure_ascii=False),
                    "finalized" if finalize else "draft",
                    now,
                    now if finalize else None,
                    project_id,
                ),
            )
            connection.commit()
            return cursor.rowcount == 1
        finally:
            connection.close()

    @staticmethod
    def _project_from_row(row: sqlite3.Row) -> dict:
        project = dict(row)
        project["summary"] = json.loads(project.pop("summary_json"))
        project["contribution"] = json.loads(project.pop("contribution_json"))
        return project

    def current_month_request_count(self) -> int:
        month = datetime.now(timezone.utc).strftime("%Y-%m")
        connection = self.connect()
        try:
            row = connection.execute(
                "SELECT COUNT(*) AS count FROM llm_usage WHERE month = ?",
                (month,),
            ).fetchone()
            return int(row["count"])
        finally:
            connection.close()

    def record_request(self, provider: str, model: str, success: bool) -> None:
        now = datetime.now(timezone.utc)
        connection = self.connect()
        try:
            connection.execute(
                """
                INSERT INTO llm_usage
                (provider, model, month, success, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (provider, model, now.strftime("%Y-%m"), int(success), now.isoformat()),
            )
            connection.commit()
        finally:
            connection.close()
