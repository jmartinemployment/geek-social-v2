"""words' HTTP handling, with the model replaced: run with `python3 -m unittest test_server` in this folder."""

import json
import os
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from types import SimpleNamespace

from server import Transcriber, make_handler, resolve_media, Refusal

WORKSPACE = "11111111-2222-4333-8444-555555555555"
MEDIA = "66666666-7777-4888-9999-aaaaaaaaaaaa"


class FakeModel:
    def __init__(self, segments=None, error=None):
        self.segments = segments if segments is not None else []
        self.error = error
        self.paths = []

    def transcribe(self, path, **_options):
        self.paths.append(path)
        if self.error:
            raise self.error
        return iter(self.segments), SimpleNamespace(duration=12.5, language="en")


class FakeAvError(Exception):
    pass


FakeAvError.__module__ = "av.error"


class WordsTest(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp()
        os.makedirs(os.path.join(self.root, WORKSPACE))
        self.file = os.path.join(self.root, WORKSPACE, MEDIA)
        with open(self.file, "wb") as handle:
            handle.write(b"\0\0\0\0")
        self.logs = []

    def serve(self, model):
        server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(self.root, Transcriber(model), self.logs.append))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.shutdown)
        return f"http://127.0.0.1:{server.server_address[1]}"

    def post(self, base, body):
        data = json.dumps(body).encode()
        request = urllib.request.Request(f"{base}/transcribe", data=data, headers={"Content-Type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(request) as response:
                return response.status, json.loads(response.read())
        except urllib.error.HTTPError as error:
            return error.code, json.loads(error.read())

    def test_health_says_ready(self):
        base = self.serve(FakeModel())
        with urllib.request.urlopen(f"{base}/health") as response:
            self.assertEqual(json.loads(response.read()), {"ok": True})

    def test_a_file_is_answered_as_its_segments_in_milliseconds_without_empty_ones(self):
        model = FakeModel([
            SimpleNamespace(start=0.0, end=1.25, text=" Close faster. "),
            SimpleNamespace(start=1.25, end=1.5, text="  "),
            SimpleNamespace(start=1.5, end=1.5, text="Now."),
        ])
        status, body = self.post(self.serve(model), {"path": self.file})
        self.assertEqual(status, 200)
        self.assertEqual(body, {
            "segments": [{"startMs": 0, "endMs": 1250, "text": "Close faster."}, {"startMs": 1500, "endMs": 1501, "text": "Now."}],
            "durationMs": 12500,
            "language": "en",
        })
        self.assertEqual(model.paths, [os.path.realpath(self.file)])

    def test_a_path_outside_a_workspaces_folder_is_refused_before_the_model_is_asked(self):
        model = FakeModel()
        base = self.serve(model)
        for path in ["/etc/passwd", os.path.join(self.root, WORKSPACE), os.path.join(self.root, WORKSPACE, MEDIA, "..", "..", "x"), "", None]:
            status, body = self.post(base, {"path": path})
            self.assertEqual(status, 400, path)
            self.assertIn("error", body)
        self.assertEqual(model.paths, [])

    def test_a_missing_file_is_not_found(self):
        status, _ = self.post(self.serve(FakeModel()), {"path": os.path.join(self.root, WORKSPACE, "77777777-7777-4777-8777-777777777777")})
        self.assertEqual(status, 404)

    def test_a_file_with_no_audio_it_can_read_is_422_with_the_reason(self):
        status, body = self.post(self.serve(FakeModel(error=FakeAvError("Invalid data found when processing input"))), {"path": self.file})
        self.assertEqual(status, 422)
        self.assertIn("Invalid data", body["error"])
        self.assertTrue(any("transcription failed" in line for line in self.logs))

    def test_any_other_failure_is_500_with_the_reason_never_an_empty_transcript(self):
        status, body = self.post(self.serve(FakeModel(error=RuntimeError("out of memory"))), {"path": self.file})
        self.assertEqual(status, 500)
        self.assertIn("out of memory", body["error"])

    def test_a_link_out_of_the_folder_is_followed_and_refused(self):
        link = os.path.join(self.root, WORKSPACE, "88888888-8888-4888-8888-888888888888")
        os.symlink("/etc/hosts", link)
        with self.assertRaises(Refusal):
            resolve_media(self.root, link)


if __name__ == "__main__":
    unittest.main()
