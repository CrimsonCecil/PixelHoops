"""Build a selected set of per-player court callouts using the project's Gemini Flash voice.

  py -3 qa/generate-court-voices.py --keys lebron curry reaves --dry-run
  py -3 qa/generate-court-voices.py --keys lebron curry reaves
  py -3 qa/generate-court-voices.py --keys lebron --retake-kind roll --take 1
  py -3 qa/generate-court-voices.py --all --cache-only

Only live generation reads GEMINI_API_KEY from the environment. A dry run neither
contacts Google nor writes files. Successful takes are cached outside the checkout.
"""

import argparse
import base64
import binascii
import hashlib
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request


ROOT = Path(__file__).resolve().parents[1]
MODEL = "gemini-2.5-flash-preview-tts"
KINDS = ("cut", "screen", "open", "seal", "roll", "corner", "goCut", "goCorner",
         "useScreen", "pickComing", "pop")
FRAME = 120  # 24 ms, MPEG-2 Layer III, 24 kHz, mono, 40 kbps
TRIM = "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05"


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def atomic_write(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as out:
        tmp = Path(out.name)
        try:
            out.write(data)
        except BaseException:
            out.close()
            tmp.unlink(missing_ok=True)
            raise
    try:
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def request_body(text, voice, style):
    prompt = ("为篮球游戏配一名虚构演绎的队友，不模仿真人。场上与队友沟通，用自然普通话，"
              "直接、短促、清楚，不要播音腔、配乐或环境音。说话方式：" + style +
              "\n只说以下台词，一字不改，不读指令，不加称呼或语气词：\n" + text)
    obj = {"contents": [{"parts": [{"text": prompt}]}], "generationConfig": {
        "responseModalities": ["AUDIO"], "speechConfig": {"voiceConfig": {
            "prebuiltVoiceConfig": {"voiceName": voice.capitalize()}}}}}
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode()


def published(directory):
    path = directory / "manifest.json"
    index = read_json(path) if path.exists() else {"model": MODEL, "voices": {}}
    if index.get("model") != MODEL or not isinstance(index.get("voices"), dict):
        raise ValueError("Existing court voice manifest uses a different model or schema.")
    return index


def prepare(root, keys, all_players, cache, take, retake_kind=None, index=None):
    actors = read_json(root / "vo/manifest.json")["voices"]
    cast = read_json(root / "qa/court-cast.json")["players"]
    index = published(root / "vo/court") if index is None else index
    if all_players and set(actors) != set(cast):
        raise ValueError("--all requires the cast to cover the full voice roster.")
    selected = sorted(cast) if all_players else list(dict.fromkeys(keys))
    if not selected:
        raise ValueError("Select at least one player.")
    jobs = {}
    for key in selected:
        if not re.fullmatch(r"[a-z0-9]+", key) or key not in actors or key not in cast:
            raise ValueError(f"Unknown or uncast player: {key}")
        voice, role = actors[key]["voice"], cast[key]
        if (not isinstance(voice, str) or not re.fullmatch("[a-z]+", voice) or
                not isinstance(role.get("style"), str) or not role["style"].strip() or
                set(role.get("lines", {})) != set(KINDS)):
            raise ValueError(f"{key}: expected a Gemini voice, a style and all 11 lines.")
        lines = []
        for kind in KINDS:
            text = role["lines"][kind]
            if not isinstance(text, str) or not text.strip() or text != text.strip() or "\n" in text:
                raise ValueError(f"{key}/{kind}: invalid line.")
            body = request_body(text, voice, role["style"])
            previous = index["voices"].get(key, {}).get("lines", {}).get(kind, {}).get("take", 0)
            chosen = take if take and (not retake_kind or kind == retake_kind) else previous
            if type(chosen) is not int or chosen < 0:
                raise ValueError(f"{key}/{kind}: invalid published take number.")
            fingerprint = hashlib.sha256(f"{MODEL}\0{key}\0{chosen}\0".encode() + body).hexdigest()
            lines.append((kind, text, body, cache / (fingerprint + ".json"), chosen))
        jobs[key] = (voice, lines)
    return jobs


def approved_parts(directory, index, jobs):
    """Reuse only bytes whose player, script, style, voice, take and file hash still match."""
    parts = {}
    for key, (voice, lines) in jobs.items():
        pack = index["voices"].get(key, {})
        match = re.fullmatch(r"court/" + key + r"\.([a-f0-9]{16})\.mp3", pack.get("s", ""))
        if not match or pack.get("voice") != voice:
            continue
        path = directory / Path(pack["s"]).name
        if not path.is_file():
            continue
        sprite = path.read_bytes()
        if hashlib.sha256(sprite).hexdigest()[:16] != match[1]:
            raise ValueError(f"Existing hash-named sprite is corrupt: {path.name}")
        for kind, text, _, cached, _ in lines:
            item = pack.get("lines", {}).get(kind, {})
            if item.get("source") != cached.stem or item.get("t") != text:
                continue
            o, n = item.get("o"), item.get("n")
            if type(o) is not int or type(n) is not int or o < 0 or n <= 0 or (o + n) * FRAME > len(sprite):
                raise ValueError(f"Invalid published audio range: {key}/{kind}")
            parts[cached] = sprite[o * FRAME:(o + n) * FRAME]
    return parts


def unpack(response):
    """Gemini TTS returns little-endian signed PCM despite its audio/L16 MIME label."""
    candidates = response.get("candidates") if isinstance(response, dict) else None
    if not isinstance(candidates, list) or not candidates or not isinstance(candidates[0], dict):
        raise ValueError("Gemini returned no audio candidate.")
    candidate = candidates[0]
    if candidate.get("finishReason", "STOP") != "STOP":
        raise ValueError("No complete audio take.")
    chunks = []
    for part in candidate.get("content", {}).get("parts", []):
        if "inlineData" not in part:
            continue
        item = part["inlineData"]
        mime = item.get("mimeType", "").lower().replace(" ", "").split(";")
        params = dict(x.split("=", 1) for x in mime[1:] if "=" in x)
        if (mime[0] not in ("audio/l16", "audio/pcm") or params.get("rate") != "24000" or
                params.get("channels", "1") != "1"):
            raise ValueError("Gemini did not return mono 24 kHz PCM.")
        chunks.append(base64.b64decode(item["data"], validate=True))
    pcm = b"".join(chunks)
    if not pcm or len(pcm) % 2:
        raise ValueError("No complete PCM samples.")
    return pcm


class Gemini:
    def __init__(self, cache_only):
        self.cache_only = cache_only
        self.last = None

    def audio(self, body, cached):
        if cached.is_file():
            try:
                return unpack(read_json(cached))
            except (ValueError, KeyError, TypeError, IndexError, binascii.Error):
                raise ValueError(f"Invalid cached audio: {cached.name}; remove it before retrying.") from None
        if self.cache_only:
            raise ValueError(f"Cache miss ({cached.name}); --cache-only never contacts Gemini.")
        api_key = os.environ.get("GEMINI_API_KEY")
        if not api_key:
            raise ValueError("Missing GEMINI_API_KEY in the process environment; no live request was made.")
        req = urllib.request.Request(
            f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent",
            data=body, headers={"Content-Type": "application/json", "x-goog-api-key": api_key})
        for attempt in range(3):
            if self.last is not None:
                time.sleep(max(0, 8 - (time.monotonic() - self.last)))
            self.last = time.monotonic()
            try:
                with urllib.request.urlopen(req, timeout=180) as res:
                    response = json.load(res)
            except urllib.error.HTTPError as exc:
                status = exc.code
                detail = exc.read(32768).decode("utf-8", errors="replace")
                if status == 429:
                    if "perday" in detail.lower() or "per_day" in detail.lower():
                        raise ValueError("Gemini daily quota reached. Resume with the same command after reset.") from None
                    wait = re.search(r'"retryDelay"\s*:\s*"([\d.]+)s"', detail)
                    if attempt < 2 and wait and float(wait[1]) <= 120:
                        time.sleep(float(wait[1]) + 2)
                        continue
                raise ValueError(f"Gemini HTTP {status}; generation stopped. Successful takes remain cached.") from None
            except (OSError, ValueError):
                raise ValueError("Gemini connection or response failed; generation stopped.") from None
            choices = response.get("candidates") if isinstance(response, dict) else None
            if (choices and isinstance(choices, list) and isinstance(choices[0], dict)
                    and choices[0].get("finishReason") == "OTHER" and attempt < 2):
                continue  # Keep the player's style, script and voice intact on retry.
            pcm = unpack(response)
            atomic_write(cached, json.dumps(response, separators=(",", ":")).encode())
            return pcm
        raise ValueError("Gemini returned no usable audio.")


def encode(pcm):
    inp = ["ffmpeg", "-hide_banner", "-f", "s16le", "-ar", "24000", "-ac", "1", "-i", "pipe:0"]
    out = subprocess.run(inp + ["-af", TRIM + ",loudnorm=print_format=json", "-f", "null", "-"],
                         input=pcm, capture_output=True, check=True)
    report = out.stderr.decode(errors="replace")
    measured, _ = json.JSONDecoder().raw_decode(report[report.rfind("{"):])
    peak, loudness = float(measured["input_tp"]), float(measured["input_i"])
    if not math.isfinite(peak):
        raise ValueError("Silent take after trimming.")
    # An utterance shorter than the EBU gating window may have no integrated LUFS.
    gain = min(-20.7 - loudness, -4 - peak) if math.isfinite(loudness) else -4 - peak
    data = subprocess.run(inp + ["-v", "error", "-af", TRIM + f",volume={gain}dB", "-ac", "1",
                          "-ar", "24000", "-c:a", "libmp3lame", "-b:a", "40k", "-write_xing", "0",
                          "-id3v2_version", "0", "-map_metadata", "-1", "-f", "mp3", "pipe:1"],
                          input=pcm, capture_output=True, check=True).stdout
    if not data or len(data) % FRAME or any(
            data[i:i+2] != b"\xff\xf3" or data[i+2] & 0xFE != 0x54 or
            data[i+3] >> 6 != 3 for i in range(0, len(data), FRAME)):
        raise ValueError("Unexpected MP3 frame format; refusing to publish.")
    return data


def publish(directory, packages, expected):
    directory.mkdir(parents=True, exist_ok=True)
    manifest = directory / "manifest.json"
    lock = directory / ".generate-court.lock"
    try:
        lock.touch(exist_ok=False)
    except FileExistsError:
        raise ValueError("Another publication owns the court index lock; check before retrying.") from None
    try:
        index = published(directory)
        if any(index["voices"].get(key) != expected["voices"].get(key) for key in packages):
            raise ValueError("Another run updated a selected player. Resume to preserve its approved takes.")
        for key, (meta, data) in packages.items():
            target = directory / Path(meta["s"]).name
            if target.exists():
                if target.read_bytes() != data:
                    raise ValueError(f"Existing hash-named sprite is corrupt: {target.name}")
            else:
                atomic_write(target, data)
            index["voices"][key] = meta
        # All full sprites exist before the single replace visible to the game.
        atomic_write(manifest, (json.dumps(index, ensure_ascii=False, indent=2) + "\n").encode())
    finally:
        lock.unlink(missing_ok=True)


def main(args, root=ROOT):
    cache = args.cache.resolve()
    if cache.is_relative_to(root.resolve()) or args.take < 0:
        raise ValueError("Use a cache outside the checkout and a non-negative take number.")
    retake_kind = args.retake_kind
    if retake_kind and (args.all or args.take == 0):
        raise ValueError("--retake-kind requires explicit --keys and a positive --take number.")
    directory = root / "vo/court"
    index = published(directory)
    jobs = prepare(root, args.keys, args.all, cache, args.take, retake_kind, index)
    approved = approved_parts(directory, index, jobs)
    paths = {p for _, lines in jobs.values() for _, _, _, p, _ in lines}
    hits = {p for p in paths if p not in approved and p.is_file()}
    missing = paths - hits - approved.keys()
    other_missing = {p for _, lines in jobs.values() for k, _, _, p, _ in lines
                     if retake_kind and k != retake_kind and p in missing}
    print(f"{MODEL}: {len(jobs)} players, {len(paths)} takes, {len(approved)} approved, "
          f"{len(hits)} cached, {len(missing)} uncached.")
    if args.dry_run:
        if not args.all:
            for key, (voice, lines) in jobs.items():
                print(f"  {key}: {voice.capitalize()}, {len(lines)} callouts")
        if other_missing:
            print(f"A live single-line retake needs {len(other_missing)} other takes restored first.")
        print("Dry run: no requests, credentials or output writes.")
        return
    if other_missing:
        raise ValueError("Single-line retake requires all other lines in the approved sprite or raw cache; nothing requested.")
    if args.cache_only and missing:
        raise ValueError("Incomplete cache; --cache-only never contacts Gemini. Nothing published.")
    if len(approved) < len(paths) and not shutil.which("ffmpeg"):
        raise ValueError("FFmpeg is required to encode the packs.")
    if missing:
        cache.mkdir(parents=True, exist_ok=True)
    gemini, packages = Gemini(args.cache_only), {}
    for key, (voice, entries) in jobs.items():
        sprite, lines = bytearray(), {}
        for kind, text, body, cached, take in entries:
            print(f"{key}/{kind} ({voice})", flush=True)
            data = approved.get(cached) or encode(gemini.audio(body, cached))
            lines[kind] = {"o": len(sprite) // FRAME, "n": len(data) // FRAME, "t": text,
                           "take": take, "source": cached.stem}
            sprite.extend(data)
        digest = hashlib.sha256(sprite).hexdigest()[:16]
        meta = {"voice": voice, "s": f"court/{key}.{digest}.mp3", "lines": lines}
        packages[key] = (meta, sprite)
    publish(directory, packages, index)
    print(f"Published {len(packages)} complete player voice packs.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    who = parser.add_mutually_exclusive_group(required=True)
    who.add_argument("--keys", "--players", nargs="+", metavar="PLAYER")
    who.add_argument("--all", action="store_true", help="explicitly select the entire roster")
    parser.add_argument("--dry-run", "--plan", action="store_true")
    parser.add_argument("--cache-only", action="store_true", help="publish only if all selected takes are cached")
    parser.add_argument("--cache", type=Path, default=Path.home() / ".cache/pixelhoops-voice/gemini-court")
    parser.add_argument("--take", type=int, default=0, help="positive for a new variant; 0 follows each approved take")
    parser.add_argument("--retake-kind", choices=KINDS, help="only redo this line; preserve the other ten takes")
    try:
        main(parser.parse_args())
    except (ValueError, OSError, KeyError, subprocess.CalledProcessError) as exc:
        sys.exit(f"Court voice generation stopped: {exc}")
