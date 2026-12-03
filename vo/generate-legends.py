"""Generate legend sprites with Gemini TTS; requires FFmpeg and GEMINI_API_KEY."""

import argparse
import base64
import hashlib
import json
import math
import os
from pathlib import Path
import subprocess
import time
import urllib.error
import urllib.request

VOICES = {
    "tmac": "charon", "nash": "orus", "rip": "iapetus",
    "rodman": "fenrir", "bwallace": "algenib", "rallen": "schedar",
    "ginobili": "zubenelgenubi", "iverson": "umbriel", "carter": "alnilam",
}
MODEL = "gemini-2.5-flash-preview-tts"
PROMPT = "用自然的普通话说出以下台词，只说台词，不要读出指令，不要添加任何内容：\n"
PROMPTS = {
    "nash": "你是退役NBA控卫史蒂夫·纳什，在比赛里自信、轻松、带点笑意地说话，语气自然有起伏，像真人聊天，不要播音腔。只说台词：\n",
}
LAST_REQUEST = 0.0


class GeminiNoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def gemini_transport(key):
    opener = urllib.request.build_opener(GeminiNoRedirect())

    def send(model, body):
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        request = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"})
        request.add_unredirected_header("x-goog-api-key", key)
        return opener.open(request, timeout=180)

    return send


def request_parts(text, voice, cache, take, attempt, model, prefix, attempt_prompts=None):
    if attempt_prompts and attempt in attempt_prompts:
        prompt = attempt_prompts[attempt]
    elif attempt < 6:
        prompt = prefix + text
    elif attempt < 12:
        prompt = "Say in Mandarin, only the following line: " + text + " "
    elif attempt < 18:
        prompt = text + " "
    else:
        prompt = "Read this Chinese basketball game voice line aloud naturally:\n" + text + "。"
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {
                "voiceName": voice.capitalize(),
            }}},
        },
    }
    body = json.dumps(payload, ensure_ascii=False).encode()
    variant = str(take) if attempt == 0 else f"{take}-retry" if attempt == 1 else f"{take}-retry-{attempt}"
    digest = hashlib.sha256(model.encode() + body + variant.encode()).hexdigest()
    return body, cache / f"{digest}.json"


def cached_pcm(raw):
    response = json.loads(raw.read_bytes())
    candidates = response.get("candidates") or []
    if response.get("promptFeedback", {}).get("blockReason") or any(
            c.get("finishReason") in ("SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "RECITATION") for c in candidates):
        raise ValueError("Gemini declined the line")
    if not candidates or candidates[0].get("finishReason", "STOP") != "STOP":
        return None
    audio = [p["inlineData"] for p in candidates[0].get("content", {}).get("parts", []) if "inlineData" in p]
    def fixed_pcm(a):
        fields = [v.strip().lower() for v in a.get("mimeType", "").split(";")]
        return fields[0] == "audio/l16" and "rate=24000" in fields and not any(
            v.startswith("channels=") and v != "channels=1" for v in fields)
    if not audio or not all(fixed_pcm(a) for a in audio):
        return None
    pcm = b"".join(base64.b64decode(a["data"], validate=True) for a in audio)
    return pcm if pcm and len(pcm) % 2 == 0 else None


def cache_response(raw, data):
    tmp = raw.with_suffix(".tmp-" + str(os.getpid()))
    try:
        tmp.write_bytes(data)
        tmp.replace(raw)
    finally:
        tmp.unlink(missing_ok=True)


def synthesize(text, voice, cache, take, attempt=0, model=MODEL, prefix=PROMPT, transport=None, retry_steps=None, attempt_prompts=None):
    global LAST_REQUEST
    body, raw = request_parts(text, voice, cache, take, attempt, model, prefix, attempt_prompts)
    if not raw.exists():
        send = transport or gemini_transport(os.environ["GEMINI_API_KEY"])
        for http_attempt in range(3):
            try:
                time.sleep(max(0, 8 - (time.monotonic() - LAST_REQUEST)))
                LAST_REQUEST = time.monotonic()
                with send(model, body) as response:
                    result = response.read()
                cache_response(raw, result)
                break
            except urllib.error.HTTPError as error:
                detail = error.read().decode()
                if error.code == 400 and retry_steps and "model tried to generate text" in detail.lower():
                    cache_response(raw, b'{"transportStatus":400,"reason":"non_audio","candidates":[]}')
                    break
                if error.code == 429 and http_attempt < 2:
                    if "per_day" in detail or "PerDay" in detail:
                        raise RuntimeError(f"Gemini HTTP {error.code}: daily quota") from None
                    details = json.loads(detail).get("error", {}).get("details", [])
                    retry = next((d.get("retryDelay") for d in details
                                  if d.get("@type", "").endswith("RetryInfo")), None)
                    if retry and float(retry.rstrip("s")) <= 120:
                        print(f"Gemini HTTP 429; retrying in {retry}", flush=True)
                        time.sleep(float(retry.rstrip("s")) + 2)
                        continue
                raise RuntimeError(f"Gemini HTTP {error.code}") from None
    pcm = cached_pcm(raw)
    if pcm is None:
        following = next((i for i in retry_steps if i > attempt), None) if retry_steps is not None else (attempt + 1 if attempt < 23 else None)
        if following is not None:
            return synthesize(text, voice, cache, take, attempt=following, model=model, prefix=prefix, transport=transport, retry_steps=retry_steps, attempt_prompts=attempt_prompts)
        raise ValueError("Gemini returned no audio after the allowed attempts")
    return pcm


def encode_clip(pcm, clip):
    """Measure, then apply fixed gain; 24 kHz mono, 40 kbps, 120-byte MP3 frames."""
    trim = "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05"
    source = ["ffmpeg", "-hide_banner", "-f", "s16le", "-ar", "24000", "-ac", "1", "-i", "pipe:0"]
    analysis = subprocess.run(source + ["-af", trim + ",loudnorm=print_format=json", "-f", "null", "-"],
                              input=pcm, capture_output=True, check=True).stderr.decode()
    # 有的 FFmpeg 版本会在 loudnorm 的 JSON 后继续打印进度行。
    measured, _ = json.JSONDecoder().raw_decode(analysis[analysis.rindex("{"):])
    gain = min(-20.7 - float(measured["input_i"]), -4 - float(measured["input_tp"]))
    if not math.isfinite(gain):
        raise ValueError("Silent Gemini recording")
    subprocess.run(source + ["-loglevel", "error", "-y", "-af", trim + f",volume={gain}dB",
                             "-ac", "1", "-ar", "24000", "-c:a", "libmp3lame", "-b:a", "40k",
                             "-write_xing", "0", "-id3v2_version", "0", "-map_metadata", "-1", str(clip)],
                   input=pcm, check=True)
    data = clip.read_bytes()
    if not data or len(data) % 120:
        raise ValueError(f"{clip.name}: not fixed 120-byte MP3 frames")
    return data


def generate(args):
    root = Path(__file__).resolve().parent
    if args.cache.resolve().is_relative_to(root.parent):
        raise ValueError("Raw response cache must be outside the repository")
    args.cache.mkdir(parents=True, exist_ok=True)
    manifest_path = root / "manifest.json"
    manifest = json.loads(manifest_path.read_text())
    takes_path = root / "gemini-takes.json"
    takes = json.loads(takes_path.read_text()) if takes_path.exists() else {}
    for key in args.keys:
        pack = manifest["voices"][key]
        sprite = bytearray()
        for entries in pack["lines"].values():
            for entry in entries:
                take = takes.get(entry["f"], args.take) if args.take == 0 else args.take
                pcm = synthesize(entry["t"], VOICES[key], args.cache, take, model=args.model,
                                 prefix=PROMPTS.get(key, PROMPT))
                clip = args.cache / entry["f"]
                data = encode_clip(pcm, clip)
                entry.update(d=round(len(data) // 120 * 0.024, 3),
                             o=len(sprite) // 120, n=len(data) // 120)
                sprite.extend(data)
                print(f"{key}: {entry['f']} {entry['d']}s", flush=True)
        pack["voice"] = VOICES[key]
        pack["frames"] = len(sprite) // 120
        (root / pack["s"]).write_bytes(sprite)
        manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", default=MODEL)
    parser.add_argument("--cache", type=Path, default=Path.home() / ".cache/pixelhoops-voice/gemini")
    parser.add_argument("--keys", nargs="+", choices=VOICES, default=list(VOICES))
    parser.add_argument("--take", type=int, default=0, help="Cache variant for regenerating failed takes")
    generate(parser.parse_args())
