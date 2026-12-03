"""同一球员连录的可选流程：只采用能按停顿切开、且独立转写与字幕相符的片段。"""
from array import array
import hashlib
import json
import math
import re
import subprocess
import sys
import unicodedata

RATE = 24000
SLOT = 40


def normalized(text):
    return "".join(c for c in unicodedata.normalize("NFKC", text).casefold() if c.isalnum())


def segment(pcm, count):
    """返回字节区间。优先用最长的句间停顿；短句里的逗号不应变成新的动作。"""
    if count < 1 or not pcm or len(pcm) % 2 or len(pcm) > (count * 8 + 5) * RATE * 2:
        return []
    samples = array("h")
    samples.frombytes(pcm)
    if sys.byteorder != "little":
        samples.byteswap()
    hop = RATE // 100
    rms = [math.sqrt(sum(s * s for s in samples[i:i + hop]) / hop) for i in range(0, len(samples), hop)]
    floor = max(100, min(400, max(rms) * 0.035))
    active = [i for i, v in enumerate(rms) if v > floor]
    if not active:
        return []
    pauses = [(b - a - 1, a, b) for a, b in zip(active, active[1:]) if b - a - 1 >= 28]
    if len(pauses) < count - 1:
        return []
    cuts = sorted(sorted(pauses, reverse=True)[:count - 1], key=lambda gap: gap[1])
    # 区间之间不共用样本；保留短前导和自然收音，编码器仍按工程规范裁首静音。
    starts = [active[0]] + [b for _, _, b in cuts]
    ends = [a for _, a, _ in cuts] + [active[-1]]
    return [(max(0, a - 6) * hop * 2, min(len(pcm), (b + 12) * hop * 2)) for a, b in zip(starts, ends)]


def index_file(cache, model, key, voice, style, kind, text):
    identity = json.dumps(["court-reel-1", model, key, voice, style, kind, text], ensure_ascii=False).encode()
    return cache / "court-reels" / (hashlib.sha256(identity).hexdigest() + ".json")


def cached(tts, cache, model, key, voice, style, kind, text):
    index = index_file(cache, model, key, voice, style, kind, text)
    if not index.is_file():
        return None
    try:
        entry = json.loads(index.read_bytes())
    except (OSError, ValueError):
        return None
    if not isinstance(entry, dict):
        return None
    raw = entry.get("source", "")
    if not isinstance(raw, str) or not re.fullmatch(r"[a-f0-9]{64}\.json", raw) or not (cache / raw).is_file():
        return None
    pcm = tts.cached_pcm(cache / raw)
    a, b = entry.get("start"), entry.get("end")
    if (not pcm or type(a) is not int or type(b) is not int or not 0 <= a < b <= len(pcm)
            or a % 2 or b % 2 or not isinstance(entry.get("heard"), str) or normalized(entry["heard"]) != normalized(text)):
        return None
    clip = pcm[a:b]
    return clip if hashlib.sha256(clip).hexdigest() == entry.get("sha256") else None


def store_take(cache, model, key, voice, style, kind, text, raw, a, b, clip, heard, write):
    index = index_file(cache, model, key, voice, style, kind, text)
    entry = {"source": raw.name, "start": a, "end": b, "heard": heard,
             "sha256": hashlib.sha256(clip).hexdigest()}
    write(index, json.dumps(entry, ensure_ascii=False).encode())


def retake(tts, cache, key, voice, style, kind, text, transcribe, transport, write):
    """特定录音被退回后，保留原音可试听；只用核对通过的清晰重录替换。"""
    if not transcribe:
        raise ValueError("Flagged recording needs a verified retake")
    for step, prompt in ((41, "Read the following line in clear, measured Mandarin. Pronounce every syllable.\n"),
                         (42, "这是一句篮球配音。请用自然清楚的普通话，把每个字念完整：\n")):
        prompts, take = {step: "Acting direction (do not read): " + style + "\n" + prompt + text}, "court-retake-" + key
        _, raw = tts.request_parts(text, voice, cache, take, step, tts.MODEL, "", prompts)
        try:
            pcm = tts.synthesize(text, voice, cache, take, attempt=step, model=tts.MODEL, prefix="",
                                 retry_steps=(step,), transport=transport, attempt_prompts=prompts)
        except ValueError as exc:
            if str(exc) == "Gemini returned no audio after the allowed attempts":
                continue
            raise
        heard = transcribe(pcm)
        if normalized(heard) == normalized(text):
            store_take(cache, tts.MODEL, key, voice, style, kind, text, raw, 0, len(pcm), pcm, heard, write)
            return pcm
    raise ValueError("Retake needs listening review")


def record(tts, cache, key, voice, style, missing, transcribe, transport, write):
    """每名球员的缺句共享一次请求；保留原始 Gemini 响应和已核对片段在其中的位置。"""
    if not missing:
        return {}
    rows = list(missing.items())
    # 只缺一个特别短的口令时录两个 take；成功的旧句绝不再作为填充词重录。
    reads = rows if len(rows) > 1 else rows * 2
    transcript = "\n\n".join(text for _, text in reads)
    prompt = ("Record the TRANSCRIPT as separate voice lines for one Mandarin-speaking basketball teammate. "
              "Use the same voice and energy throughout. Speak only the Chinese lines, in the written order. "
              "Leave a full second of silence between lines. Do not speak headings or numbers.\n"
              "Direction: " + style + "\n\nTRANSCRIPT:\n" + transcript)
    model, take = tts.MODEL, "court-reel-" + key
    prompts = {SLOT: prompt}
    _, raw = tts.request_parts(transcript, voice, cache, take, SLOT, model, "", prompts)
    try:
        pcm = tts.synthesize(transcript, voice, cache, take, attempt=SLOT, model=model, prefix="",
                             retry_steps=(SLOT,), transport=transport, attempt_prompts=prompts)
    except ValueError as exc:
        if str(exc) == "Gemini returned no audio after the allowed attempts":
            return {}
        raise
    spans = segment(pcm, len(reads))
    if not spans and len(rows) == 1:
        spans = segment(pcm, 1)
    accepted = {}
    for (kind, text), (a, b) in zip(reads, spans):
        if kind in accepted or not .20 <= (b - a) / (2 * RATE) <= max(5.8, len(text) * .65):
            continue
        clip = pcm[a:b]
        heard = transcribe(clip)
        if normalized(heard) != normalized(text):
            continue
        store_take(cache, model, key, voice, style, kind, text, raw, a, b, clip, heard, write)
        accepted[kind] = clip
    return accepted


def verifier(directory):
    """模型文件、faster-whisper/numpy 均由录制环境提供；不下载模型，也不上传录音。"""
    if not directory.is_dir() or not (directory / "model.bin").is_file():
        raise ValueError("Pass a local faster-whisper model directory containing model.bin")
    try:
        import numpy as np
        from faster_whisper import WhisperModel
    except ImportError:
        raise ValueError("Grouped recording requires local faster-whisper and numpy") from None
    model = WhisperModel(str(directory), device="cpu", compute_type="int8", cpu_threads=6, local_files_only=True)

    def transcribe(pcm):
        raw = subprocess.run(["ffmpeg", "-v", "error", "-f", "s16le", "-ar", "24000", "-ac", "1",
                              "-i", "pipe:0", "-ar", "16000", "-f", "s16le", "pipe:1"],
                             input=pcm, capture_output=True, check=True).stdout
        speech = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768
        parts, _ = model.transcribe(speech, language="zh", beam_size=5, temperature=0,
                                    condition_on_previous_text=False, vad_filter=False,
                                    initial_prompt="简体中文。篮球、篮下、挡拆、掩护、顺下、外弹、队友、传球。")
        heard = "".join(p.text for p in parts).strip()
        if sys.platform == "win32" and heard:
            import ctypes
            buf = ctypes.create_unicode_buffer(len(heard) * 4 + 1)
            if ctypes.windll.kernel32.LCMapStringEx("zh-CN", 0x2000000, heard, len(heard), buf, len(buf), None, None, 0):
                heard = buf.value
        return heard
    return transcribe
