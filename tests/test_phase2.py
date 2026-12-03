import base64
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from urllib.error import HTTPError
from unittest.mock import Mock, patch
from urllib.parse import urlencode
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from db import Database
from github_reader import GitHubError, GitHubReader, parse_repository_url
from privacy import PrivacyError, validate_prompt_payload
import main as dashboard


class GitHubReaderTests(unittest.TestCase):
    def test_parse_repository_url_accepts_git_suffix_and_rejects_other_hosts(self) -> None:
        self.assertEqual(
            parse_repository_url("https://github.com/example/demo.git"),
            ("example", "demo"),
        )
        with self.assertRaises(GitHubError):
            parse_repository_url("https://example.com/example/demo")

    def test_private_token_is_read_from_env_without_being_logged(self) -> None:
        with tempfile.TemporaryDirectory() as tempdir:
            env_path = Path(tempdir) / ".env"
            env_path.write_text('GITHUB_TOKEN="test-token-value"\n', encoding="utf-8")
            reader = GitHubReader(env_path)
            response = Mock()
            response.__enter__ = Mock(return_value=response)
            response.__exit__ = Mock(return_value=False)
            response.read.return_value = b"{}"

            with patch("urllib.request.urlopen", return_value=response) as urlopen_mock:
                reader._get_json("/repos/example/private")

            request = urlopen_mock.call_args.args[0]
            self.assertEqual(request.get_header("Authorization"), "Bearer test-token-value")

    def test_read_repository_collects_metadata_without_source_contents(self) -> None:
        with tempfile.TemporaryDirectory() as tempdir:
            reader = GitHubReader(Path(tempdir) / ".env")
            readme = base64.b64encode(b"# Demo project").decode("ascii")
            reader._get_json = Mock(side_effect=[
                {
                    "full_name": "example/demo",
                    "name": "demo",
                    "html_url": "https://github.com/example/demo",
                    "description": "A test project",
                    "default_branch": "main",
                    "private": False,
                },
                {"encoding": "base64", "content": readme},
                {"Python": 200, "HTML": 100},
                {
                    "truncated": False,
                    "tree": [
                        {"path": "README.md"},
                        {"path": "src/main.py"},
                        {"path": "assets/demo.png"},
                    ],
                },
                [{
                    "commit": {"message": "Add demo\n\nDetails omitted"},
                }],
            ])

            summary = reader.read_repository("https://github.com/example/demo")

        self.assertEqual(summary["readme"], "# Demo project")
        self.assertEqual(summary["languages"], {"Python": 200, "HTML": 100})
        self.assertEqual(summary["screenshots"], ["assets/demo.png"])
        self.assertEqual(summary["commit_messages"], ["Add demo"])
        self.assertEqual(summary["file_tree"], ["README.md", "src/main.py", "assets/demo.png"])


class ProjectStorageTests(unittest.TestCase):
    def test_project_contribution_and_finalized_status_persist(self) -> None:
        with tempfile.TemporaryDirectory() as tempdir:
            database = Database(Path(tempdir) / "app.db")
            summary = {
                "full_name": "example/demo",
                "name": "demo",
                "url": "https://github.com/example/demo",
                "readme": "Readme",
                "languages": {"Python": 1},
                "file_tree": ["README.md"],
                "screenshots": [],
                "commit_messages": ["Initial commit"],
            }
            project = database.save_repository(
                "https://github.com/example/demo",
                summary,
                "example-demo-12345678",
            )
            contribution = {
                "role_contribution": "Built the API",
                "team_type": "solo",
                "results_metrics": "",
                "tags": ["web"],
                "extra_media": [],
            }
            self.assertTrue(
                database.update_project_contribution(project["id"], contribution, finalize=True)
            )
            saved = database.get_project(project["id"])

        self.assertEqual(saved["status"], "finalized")
        self.assertEqual(saved["contribution"], contribution)
        self.assertIsNotNone(saved["finalized_at"])

    def test_cloud_payload_rejects_source_code_fields(self) -> None:
        with self.assertRaises(PrivacyError):
            validate_prompt_payload({"README": "text", "source_code": "private code"})


class ProjectsRouteTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tempdir = tempfile.TemporaryDirectory()
        self.root = Path(self.tempdir.name)
        self.database = Database(self.root / "app.db")
        self.original_database = dashboard.DATABASE
        self.original_github = dashboard.GITHUB
        self.original_cv = dashboard.CV
        self.original_root = dashboard.ROOT
        dashboard.DATABASE = self.database
        dashboard.ROOT = self.root
        dashboard.GITHUB = Mock()
        dashboard.CV = Mock()
        dashboard.CV.roles = ["Software Engineering", "Cybersecurity", "Other CSEN"]
        dashboard.CV.generate_proposals.return_value = 0
        dashboard.GITHUB.read_repository.return_value = {
            "full_name": "example/demo",
            "name": "demo",
            "url": "https://github.com/example/demo",
            "description": "Demo repository",
            "default_branch": "main",
            "visibility": "public",
            "readme": "# Demo",
            "languages": {"Python": 100},
            "file_tree": ["README.md", "main.py"],
            "tree_truncated": False,
            "tree_capped": False,
            "screenshots": [],
            "commit_messages": ["Initial commit"],
        }
        self.server = dashboard.DashboardServer(("127.0.0.1", 0), dashboard.DashboardHandler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.base_url = f"http://127.0.0.1:{self.server.server_port}"

    def tearDown(self) -> None:
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2)
        dashboard.DATABASE = self.original_database
        dashboard.GITHUB = self.original_github
        dashboard.CV = self.original_cv
        dashboard.ROOT = self.original_root
        self.tempdir.cleanup()

    def test_import_requires_contribution_before_finalizing(self) -> None:
        with urlopen(f"{self.base_url}/projects") as response:
            self.assertIn(b"Add a GitHub repository", response.read())

        payload = urlencode({"repo_url": "https://github.com/example/demo"})
        request = Request(
            f"{self.base_url}/projects/fetch",
            data=payload.encode("utf-8"),
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            method="POST",
        )
        with urlopen(request) as response:
            self.assertIn(b"example/demo", response.read())

        project = self.database.list_projects()[0]
        incomplete = urlencode({"action": "finalize", "role_contribution": "", "team_type": ""})
        request = Request(
            f"{self.base_url}/projects/{project['id']}/contribution",
            data=incomplete.encode("utf-8"),
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            method="POST",
        )
        try:
            urlopen(request)
        except HTTPError as exc:
            self.assertEqual(exc.code, 400)
            exc.close()
        else:
            self.fail("Finalization without personal contribution should be rejected.")
        self.assertEqual(self.database.get_project(project["id"])["status"], "needs_contribution")

        completed = urlencode({
            "action": "finalize",
            "role_contribution": "Implemented the interface",
            "team_type": "solo",
            "results_metrics": "",
            "tags": "web, architecture",
            "extra_media": "",
        })
        request = Request(
            f"{self.base_url}/projects/{project['id']}/contribution",
            data=completed.encode("utf-8"),
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            method="POST",
        )
        with urlopen(request) as response:
            self.assertIn(b"Project marked as finalized", response.read())

        saved = self.database.get_project(project["id"])
        self.assertEqual(saved["status"], "finalized")
        self.assertTrue((self.root / "data" / "projects" / project["slug"] / "project.json").exists())

    def test_dashboard_server_rejects_second_listener_on_same_port(self) -> None:
        with self.assertRaises(OSError):
            dashboard.DashboardServer(
                self.server.server_address,
                dashboard.DashboardHandler,
            )


if __name__ == "__main__":
    unittest.main()
