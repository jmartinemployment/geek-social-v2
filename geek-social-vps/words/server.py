"""words: speech to text for Geek-Social-v2's media server.

faster-whisper, model `small` in int8 on the CPU, baked into the image so nothing is downloaded at start. It runs only while the
media server has something to transcribe: the media server starts it, waits for Docker to report it healthy, and stops it when its
queue is empty. The model is loaded before the server listens, so the health check passing means it is ready.

Routes:
  GET  /health      -> 200 {"ok": true}
  POST /transcribe  {"path": "/srv/geek-social-media/<workspace>/<media>"}
                    -> 200 {"segments": [{"startMs", "endMs", "text"}], "durationMs", "language"}
The file is read from the shared folder (mounted read-only); only a path of the form <root>/<uuid>/<uuid> is accepted. One
transcription runs at a time. Every failure is answered with its reason, never with an empty transcript.
"""

import json
import os
import re
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
MAX_BODY_BYTES = 4096


class Refusal(Exception):
    """A request words will not run, with the HTTP status that says why."""

    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def resolve_media(root, path):
    """The real file a request names: exactly <root>/<workspace uuid>/<media uuid>, a regular file. Anything else is refused."""
    if not isinstance(path, str) or not path:
        raise Refusal(400, "The request names no file.")
    real_root = os.path.realpath(root)
    candidate = os.path.realpath(path)
    relative = os.path.relpath(candidate, real_root)
    parts = relative.split(os.sep)
    if len(parts) != 2 or not UUID.match(parts[0]) or not UUID.match(parts[1]):
        raise Refusal(400, "The path is not a file in a workspace's folder.")
    if not os.path.isfile(candidate):
        raise Refusal(404, "There is no such file.")
    return candidate


class Transcriber:
    """The model, used by one transcription at a time."""

    def __init__(self, model):
        self._model = model
        self._lock = threading.Lock()

    def transcribe(self, path):
        with self._lock:
            segments, info = self._model.transcribe(path, vad_filter=True, beam_size=5)
            kept = []
            previous_start = 0
            # The segments are a generator: the decoding happens here, as they are read.
            for segment in segments:
                text = segment.text.strip()
                if not text:
                    continue
                start = max(previous_start, int(round(segment.start * 1000)))
                end = max(start + 1, int(round(segment.end * 1000)))
                kept.append({"startMs": start, "endMs": end, "text": text})
                previous_start = start
            return {"segments": kept, "durationMs": int(round(info.duration * 1000)), "language": info.language}


def is_undecodable(error):
    """A file that has no audio words can read: PyAV's own errors, which faster-whisper lets through."""
    return type(error).__module__.startswith("av")


def make_handler(root, transcriber, log=lambda message: print(message, file=sys.stderr, flush=True)):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, format, *args):  # noqa: A002 - the base class names it so
            log(f"{self.address_string()} {format % args}")

        def answer(self, status, body):
            data = json.dumps(body).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):  # noqa: N802 - the base class names it so
            if self.path == "/health":
                self.answer(200, {"ok": True})
            else:
                self.answer(404, {"error": "No such route."})

        def do_POST(self):  # noqa: N802 - the base class names it so
            if self.path != "/transcribe":
                self.answer(404, {"error": "No such route."})
                return
            try:
                length = int(self.headers.get("Content-Length", "0"))
                if length <= 0 or length > MAX_BODY_BYTES:
                    raise Refusal(400, "The request is not a small JSON body.")
                try:
                    body = json.loads(self.rfile.read(length))
                except ValueError as error:
                    raise Refusal(400, "The request is not JSON.") from error
                path = resolve_media(root, body.get("path") if isinstance(body, dict) else None)
                self.answer(200, transcriber.transcribe(path))
            except Refusal as refusal:
                self.answer(refusal.status, {"error": str(refusal)})
            except Exception as error:  # noqa: BLE001 - every failure is answered with its reason and logged, never hidden
                status = 422 if is_undecodable(error) else 500
                log(f"transcription failed: {type(error).__name__}: {error}")
                self.answer(status, {"error": f"{type(error).__name__}: {error}"})

    return Handler


def main():
    from faster_whisper import WhisperModel

    root = os.environ.get("MEDIA_ROOT", "/srv/geek-social-media")
    threads = int(os.environ.get("WHISPER_THREADS", "3"))
    model = WhisperModel(
        os.environ.get("WHISPER_MODEL", "small"),
        device="cpu",
        compute_type="int8",
        cpu_threads=threads,
        download_root="/models",
        local_files_only=True,
    )
    server = ThreadingHTTPServer(("0.0.0.0", int(os.environ.get("PORT", "8091"))), make_handler(root, Transcriber(model)))
    print(f"words is listening with model {os.environ.get('WHISPER_MODEL', 'small')} on {threads} threads", file=sys.stderr, flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
