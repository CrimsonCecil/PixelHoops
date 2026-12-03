"""Offline tests; temporary synthetic tones are never written to the game checkout."""

import argparse
import base64
import hashlib
import importlib.util
import io
import json
import math
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest
import urllib.error
from contextlib import redirect_stdout
from unittest.mock import patch

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("court_generator", Path(__file__).with_name("generate-court-voices.py"))
gen = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gen)


def write_json(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False), encoding="utf-8")


class CourtGenerator(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root, self.cache = Path(temp.name) / "篮球", Path(temp.name) / "缓存"
        source = {"a": {"voice": "puck"}, "b": {"voice": "puck"}}
        self.cast = {k: {"style": k + " 的个人节奏", "lines": {kind: "来接球！" for kind in gen.KINDS}}
                     for k in source}
        write_json(self.root / "vo/manifest.json", {"voices": source})
        write_json(self.root / "qa/court-cast.json", {"players": self.cast})
        self.args = argparse.Namespace(cache=self.cache, take=0, keys=["a", "b"], all=False,
                                       dry_run=False, cache_only=True, retake_kind=None)
        # No test may use the network or query the credential.
        get = gen.os.environ.get
        def safe_get(name, *args):
            if name == "GEMINI_API_KEY":
                raise AssertionError("no credentials during offline QA")
            return get(name, *args)
        network = patch("urllib.request.urlopen", side_effect=AssertionError("no network during offline QA"))
        environment = patch("os.environ.get", side_effect=safe_get)
        for guard in (network, environment):
            guard.start()
            self.addCleanup(guard.stop)

    def test_preview_and_incomplete_batch_do_not_write(self):
        self.args.dry_run = True
        with redirect_stdout(io.StringIO()):
            gen.main(self.args, self.root)
        self.assertFalse(self.cache.exists())
        self.args.dry_run = False
        with self.assertRaisesRegex(ValueError, "Incomplete cache"), redirect_stdout(io.StringIO()):
            gen.main(self.args, self.root)
        self.assertFalse((self.root / "vo/court").exists())
        jobs = gen.prepare(self.root, ["a", "b"], False, self.cache, 0)
        a = jobs["a"][1][0]
        b = jobs["b"][1][0]
        self.assertNotEqual(a[3], b[3], "sharing a preset must not collapse two actors' takes")
        self.assertIn("a 的个人节奏", json.loads(a[2])["contents"][0]["parts"][0]["text"])
        self.assertIn("b 的个人节奏", json.loads(b[2])["contents"][0]["parts"][0]["text"])

    def test_transport_retry_keeps_style_and_daily_limit_does_not_disclose_response(self):
        # Stub the entire transport and credential lookup; no physical request.
        body = gen.request_body("我来挡！", "orus", "沉稳、简短")
        raw = b"\x01\x02" * 100
        success = {"candidates": [{"content": {"parts": [{"inlineData": {
            "mimeType": "audio/L16;rate=24000", "data": base64.b64encode(raw).decode()}}]}}]}
        replies = [io.BytesIO(json.dumps({"candidates": [{"finishReason": "OTHER"}]}).encode()),
                   io.BytesIO(json.dumps(success).encode())]
        self.cache.mkdir()
        output = self.cache / "record.json"
        with (patch("os.environ.get", return_value="offline-test-placeholder"),
              patch("urllib.request.urlopen", side_effect=replies) as endpoint,
              patch("time.monotonic", return_value=50), patch("time.sleep") as sleep):
            self.assertEqual(gen.Gemini(False).audio(body, output), raw)
            self.assertEqual([call.args[0].data for call in endpoint.call_args_list], [body, body])
            sleep.assert_called_once_with(8)
        self.assertEqual(gen.Gemini(True).audio(body, output), raw)
        error = urllib.error.HTTPError("offline", 429, "Too Many Requests", None,
                                          io.BytesIO(b"PerDay; private-error-details"))
        missing = self.cache / "missing.json"
        with (patch("os.environ.get", return_value="offline-test-placeholder"),
              patch("urllib.request.urlopen", side_effect=error) as endpoint,
              self.assertRaisesRegex(ValueError, "daily quota reached") as failure):
            gen.Gemini(False).audio(body, missing)
        endpoint.assert_called_once()
        self.assertNotIn("private-error-details", str(failure.exception))
        self.assertFalse(missing.exists())

    @unittest.skipUnless(shutil.which("ffmpeg"), "needs ffmpeg to confirm actual MP3 bytes")
    def test_complete_sprite_then_failed_batch_preserves_published_version(self):
        self.args.keys = ["a"]
        self.cast["a"]["lines"] = {k: k + "，来接球！" for k in gen.KINDS}
        write_json(self.root / "qa/court-cast.json", {"players": self.cast})
        jobs = gen.prepare(self.root, ["a", "b"], False, self.cache, 0)
        for i, (_, _, _, path, _) in enumerate(jobs["a"][1]):
            pcm = b"".join(struct.pack("<h", int(3500 * math.sin(2 * math.pi * (230 + 15 * i) * f / 24000)))
                           for f in range(15000))
            write_json(path, {"candidates": [{"finishReason": "STOP", "content": {"parts": [{"inlineData": {
                "mimeType": "audio/L16;codec=pcm;rate=24000", "data": base64.b64encode(pcm).decode()}}]}}]})
        with redirect_stdout(io.StringIO()):
            gen.main(self.args, self.root)
        manifest_path = self.root / "vo/court/manifest.json"
        first_manifest = manifest_path.read_bytes()
        index = json.loads(first_manifest)
        self.assertEqual(index["model"], gen.MODEL)
        self.assertEqual(set(index["voices"]), {"a"})
        pack = index["voices"]["a"]
        self.assertEqual(pack["voice"], "puck")
        sprite = (self.root / "vo" / pack["s"]).read_bytes()
        self.assertEqual(pack["s"], f"court/a.{hashlib.sha256(sprite).hexdigest()[:16]}.mp3")
        cursor = 0
        for kind in gen.KINDS:
            clip = pack["lines"][kind]
            self.assertEqual((clip["t"], clip["o"]), (self.cast["a"]["lines"][kind], cursor))
            cursor += clip["n"]
            part = sprite[clip["o"] * 120:cursor * 120]
            decoded = subprocess.run(["ffmpeg", "-v", "error", "-f", "mp3", "-i", "pipe:0",
                                      "-f", "s16le", "pipe:1"], input=part, capture_output=True, check=True)
            self.assertGreater(len(decoded.stdout), 24000)
        self.assertEqual(cursor * 120, len(sprite))
        for _, _, _, path, _ in jobs["b"][1]:
            write_json(path, {"candidates": [{"finishReason": "OTHER"}]})
        self.args.keys = ["a", "b"]
        with self.assertRaisesRegex(ValueError, "Invalid cached audio"), redirect_stdout(io.StringIO()):
            gen.main(self.args, self.root)
        self.assertEqual(manifest_path.read_bytes(), first_manifest)
        self.assertFalse(list((self.root / "vo/court").glob("b.*.mp3")))

        # On another machine the original raw files may be gone. Only the roll
        # needs a new recording; the other ten must remain byte-for-byte identical.
        different_tone = jobs["a"][1][-1][3].read_bytes()
        for _, _, _, path, _ in jobs["a"][1]:
            path.unlink(missing_ok=True)
        self.args.keys, self.args.retake_kind, self.args.take = ["a"], "roll", 1
        with self.assertRaisesRegex(ValueError, "Incomplete cache"), redirect_stdout(io.StringIO()):
            gen.main(self.args, self.root)
        self.assertEqual(manifest_path.read_bytes(), first_manifest)
        retake_jobs = gen.prepare(self.root, ["a"], False, self.cache, 1, "roll")
        new_raw = next(p for k, _, _, p, _ in retake_jobs["a"][1] if k == "roll")
        new_raw.write_bytes(different_tone)
        with redirect_stdout(io.StringIO()):
            gen.main(self.args, self.root)
        new_pack = json.loads(manifest_path.read_bytes())["voices"]["a"]
        new_sprite = (self.root / "vo" / new_pack["s"]).read_bytes()
        for kind in gen.KINDS:
            old, new = pack["lines"][kind], new_pack["lines"][kind]
            old_clip = sprite[old["o"]*120:(old["o"]+old["n"])*120]
            new_clip = new_sprite[new["o"]*120:(new["o"]+new["n"])*120]
            self.assertEqual(old_clip == new_clip, kind != "roll")
            self.assertEqual(new["take"], int(kind == "roll"))
        default_jobs = gen.prepare(self.root, ["a"], False, self.cache, 0)
        self.assertEqual(next(p for k, _, _, p, _ in default_jobs["a"][1] if k == "roll"), new_raw)


if __name__ == "__main__":
    unittest.main()
