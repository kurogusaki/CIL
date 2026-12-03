import sys
import tempfile
import threading
import unittest
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from cv_engine import CVEngine, CVError
from db import Database
from fact_check import fact_check_claims
import main as dashboard


ROOT = Path(__file__).resolve().parents[1]


class FactCheckTests(unittest.TestCase):
    def test_claims_must_be_supported_by_source_text(self) -> None:
        result = fact_check_claims(
            ["Implemented authentication and encryption."],
            ["Implemented authentication and encryption for the project."],
        )
        self.assertTrue(result.supported)

        result = fact_check_claims(
            ["Reduced latency by 50%."],
            ["Implemented authentication and encryption for the project."],
        )
        self.assertFalse(result.supported)
        self.assertEqual(result.unsupported_claims, ["Reduced latency by 50%."])


class CVEngineTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tempdir = tempfile.TemporaryDirectory()
        self.root = Path(self.tempdir.name)
        self.master_path = self.root / "cv.tex"
        self.master_path.write_bytes((ROOT / "data" / "base_cv" / "cv.tex").read_bytes())
        self.database = Database(self.root / "app.db")
        self.engine = CVEngine(
            database=self.database,
            root=self.root,
            master_path=self.master_path,
            catalog_path=ROOT / "data" / "base_cv" / "projects.json",
            versions_dir=self.root / "versions",
            roles=["Software Engineering", "Cybersecurity", "Other CSEN"],
            minimum_swap_improvement=1,
        )

    def tearDown(self) -> None:
        self.tempdir.cleanup()

    def _add_finalized_security_project(self) -> dict:
        summary = {
            "full_name": "example/secure-demo",
            "name": "Secure Demo",
            "url": "https://github.com/example/secure-demo",
            "description": "A web application with authentication and encryption.",
            "readme": "A web application with authentication and encryption.",
            "languages": {"Python": 200},
            "file_tree": ["README.md", "src/app.py"],
            "screenshots": [],
            "commit_messages": ["Add secure web application"],
        }
        project = self.database.save_repository(
            summary["url"],
            summary,
            "secure-demo-12345678",
        )
        contribution = {
            "role_contribution": "Implemented authentication and encryption.",
            "team_type": "solo",
            "results_metrics": "",
            "tags": ["security", "web"],
            "extra_media": [],
        }
        self.database.update_project_contribution(project["id"], contribution, finalize=True)
        return self.database.get_project(project["id"])

    def test_security_fit_uses_only_configured_evidence_terms(self) -> None:
        project = self._add_finalized_security_project()
        entry = self.engine._project_entry(project["id"])
        score = self.engine.score_project(entry, "Cybersecurity")
        self.assertGreaterEqual(score["score"], 50)
        self.assertIn("authentication", score["matched"])
        self.assertIn("encryption", score["matched"])

    def test_only_finalized_candidates_receive_proposals(self) -> None:
        project = self._add_finalized_security_project()
        project["status"] = "draft"
        self.database.update_project_contribution(project["id"], project["contribution"], finalize=False)
        self.assertEqual(self.engine.generate_proposals("Cybersecurity"), 0)

    def test_approval_creates_pdf_diff_source_and_changes_active_cv(self) -> None:
        before_master = self.master_path.read_bytes()
        project = self._add_finalized_security_project()
        self.assertEqual(self.engine.generate_proposals("Cybersecurity"), 1)
        proposal = self.database.list_cv_proposals("Cybersecurity", "pending")[0]
        version = self.engine.approve_proposal(proposal["id"])

        saved = self.database.get_cv_version(version["id"])
        self.assertIsNotNone(saved)
        pdf_path = self.root / saved["pdf_path"]
        source_path = self.root / saved["source_path"]
        diff_path = self.root / saved["diff_path"]
        self.assertEqual(pdf_path.read_bytes()[:5], b"%PDF-")
        self.assertIn("Secure Demo", source_path.read_text(encoding="utf-8"))
        self.assertTrue(diff_path.read_text(encoding="utf-8").startswith("--- previous.tex"))
        self.assertIn(project["id"], self.database.get_active_cv_project_keys("Cybersecurity"))
        self.assertEqual(self.master_path.read_bytes(), before_master)

    def test_unsupported_edited_claim_cannot_be_approved(self) -> None:
        project = self._add_finalized_security_project()
        self.engine.generate_proposals("Cybersecurity")
        proposal = self.database.list_cv_proposals("Cybersecurity", "pending")[0]
        with self.assertRaisesRegex(CVError, "Fact check failed"):
            self.engine.approve_proposal(
                proposal["id"],
                ["Implemented authentication and encryption.", "Reduced latency by 50%."],
            )
        self.assertEqual(
            self.database.get_active_cv_project_keys("Cybersecurity"),
            ["os_scheduler", "student_platform", "smart_desk", "jackaroo"],
        )


class CVRouteTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tempdir = tempfile.TemporaryDirectory()
        self.root = Path(self.tempdir.name)
        self.master_path = self.root / "cv.tex"
        self.master_path.write_bytes((ROOT / "data" / "base_cv" / "cv.tex").read_bytes())
        self.database = Database(self.root / "app.db")
        self.engine = CVEngine(
            database=self.database,
            root=self.root,
            master_path=self.master_path,
            catalog_path=ROOT / "data" / "base_cv" / "projects.json",
            versions_dir=self.root / "versions",
            roles=["Software Engineering", "Cybersecurity", "Other CSEN"],
        )
        self.original_database = dashboard.DATABASE
        self.original_cv = dashboard.CV
        self.original_root = dashboard.ROOT
        dashboard.DATABASE = self.database
        dashboard.CV = self.engine
        dashboard.ROOT = self.root

        summary = {
            "full_name": "example/secure-demo",
            "name": "Secure Demo",
            "url": "https://github.com/example/secure-demo",
            "description": "A web application with authentication and encryption.",
            "readme": "A web application with authentication and encryption.",
            "languages": {"Python": 200},
            "file_tree": ["README.md", "src/app.py"],
            "screenshots": [],
            "commit_messages": ["Add secure web application"],
        }
        project = self.database.save_repository(
            summary["url"],
            summary,
            "secure-demo-12345678",
        )
        self.project_id = project["id"]
        self.database.update_project_contribution(
            self.project_id,
            {
                "role_contribution": "Implemented authentication and encryption.",
                "team_type": "solo",
                "results_metrics": "",
                "tags": ["security", "web"],
                "extra_media": [],
            },
            finalize=True,
        )
        self.server = dashboard.DashboardServer(("127.0.0.1", 0), dashboard.DashboardHandler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.base_url = f"http://127.0.0.1:{self.server.server_port}"

    def tearDown(self) -> None:
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2)
        dashboard.DATABASE = self.original_database
        dashboard.CV = self.original_cv
        dashboard.ROOT = self.original_root
        self.tempdir.cleanup()

    def _post_form(self, path: str, values: dict[str, str]):
        data = urlencode(values).encode("utf-8")
        request = Request(
            f"{self.base_url}{path}",
            data=data,
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            method="POST",
        )
        return urlopen(request)

    def test_cv_role_switch_proposal_approval_and_download(self) -> None:
        with urlopen(f"{self.base_url}/cv?role=Cybersecurity") as response:
            page = response.read()
        self.assertIn(b"Cybersecurity", page)
        self.assertIn(b"Secure Demo", page)
        self.assertIn(b"Career Buddy", page)
        self.assertIn(b'class="buddy" aria-hidden="true"', page)
        self.assertIn(b'aria-current="page">CV</a>', page)
        self.assertIn(b"<details class=\"card\">", page)
        self.assertIn(b"Show full CV preview", page)
        self.assertNotIn(b"<details class=\"card\" open>", page)

        with self._post_form(
            "/cv/proposals/generate",
            {"role": "Cybersecurity"},
        ) as response:
            self.assertIn(b"Proposed swap", response.read())
        proposal = self.database.list_cv_proposals("Cybersecurity", "pending")[0]
        with urlopen(f"{self.base_url}/") as response:
            queue_page = response.read()
        self.assertIn(b'aria-current="page">Review Queue</a>', queue_page)
        self.assertIn(b"Nothing is published or changed without your approval.", queue_page)
        self.assertIn(b"Review, edit, approve, or reject", queue_page)
        self.assertIn(f"#proposal-{proposal['id']}".encode("ascii"), queue_page)

        with self._post_form(
            f"/cv/proposals/{proposal['id']}",
            {
                "action": "approve",
                "bullets": "Implemented authentication and encryption.",
            },
        ) as response:
            self.assertIn(b"Swap approved", response.read())
        version = self.database.current_cv_version("Cybersecurity")
        with urlopen(f"{self.base_url}/cv/versions/{version['id']}/pdf") as response:
            self.assertEqual(response.headers.get_content_type(), "application/pdf")
            self.assertEqual(response.read(5), b"%PDF-")


if __name__ == "__main__":
    unittest.main()
