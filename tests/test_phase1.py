import io
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from urllib.error import HTTPError
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from db import Database
from llm import LLMError, OpenAICompatibleClient


class Phase1Tests(unittest.TestCase):
    def setUp(self) -> None:
        self.tempdir = tempfile.TemporaryDirectory()
        self.database = Database(Path(self.tempdir.name) / "test.db")
        self.env_path = Path(self.tempdir.name) / ".env"
        self.env_path.write_text("OPENAI_API_KEY=test-key\n", encoding="utf-8")
        self.client = OpenAICompatibleClient(
            providers={
                "openai": {
                    "base_url": "https://api.openai.com/v1",
                    "api_key_env": "OPENAI_API_KEY",
                    "model": "gpt-test",
                },
                "gemini": {
                    "base_url": "https://gemini.example/v1",
                    "api_key_env": "GEMINI_API_KEY",
                    "model": "gemini-test",
                },
            },
            active_provider="openai",
            fallback_provider="gemini",
            monthly_request_limit=100,
            database=self.database,
            env_path=self.env_path,
        )

    def tearDown(self) -> None:
        os.environ.pop("OPENAI_API_KEY", None)
        os.environ.pop("GEMINI_API_KEY", None)
        self.tempdir.cleanup()

    def test_payload_preview_does_not_modify_messages(self) -> None:
        messages = [{"role": "user", "content": "README excerpt"}]
        preview = self.client.payload_preview(messages)
        self.assertEqual(preview["messages"], messages)

    def test_quoted_env_key_is_detected_without_exposing_it(self) -> None:
        self.env_path.write_text('OPENAI_API_KEY="private-test-value"\n', encoding="utf-8")
        self.assertTrue(self.client.is_provider_configured("openai"))

    def test_monthly_guard_stops_provider_call(self) -> None:
        for _ in range(100):
            self.database.record_request("openai", "gpt-test", True)
        with self.assertRaisesRegex(LLMError, "Monthly request limit"):
            self.client.complete([{"role": "user", "content": "hello"}])

    def test_missing_key_does_not_call_provider(self) -> None:
        self.env_path.write_text("", encoding="utf-8")
        os.environ.pop("OPENAI_API_KEY", None)
        os.environ.pop("GEMINI_API_KEY", None)
        with patch("urllib.request.urlopen") as urlopen:
            with self.assertRaisesRegex(LLMError, "OPENAI_API_KEY"):
                self.client.complete([{"role": "user", "content": "hello"}])
            urlopen.assert_not_called()

    def test_bad_request_shows_redacted_provider_details_without_fallback(self) -> None:
        response_body = json.dumps({
            "error": {
                "message": "Unsupported value for temperature; invalid key sk-proj-TESTSECRET123456789",
                "param": "temperature",
                "code": "unsupported_value",
            }
        }).encode("utf-8")
        http_error = HTTPError(
            "https://api.openai.com/v1/chat/completions",
            400,
            "Bad Request",
            {},
            io.BytesIO(response_body),
        )

        with patch("urllib.request.urlopen", side_effect=http_error) as urlopen:
            with self.assertRaises(LLMError) as raised:
                self.client.complete([{"role": "user", "content": "hello"}])

        self.assertIn("Unsupported value for temperature", str(raised.exception))
        self.assertIn("param=temperature", str(raised.exception))
        self.assertNotIn("TESTSECRET", str(raised.exception))
        urlopen.assert_called_once()


if __name__ == "__main__":
    unittest.main()
