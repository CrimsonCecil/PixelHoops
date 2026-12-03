"""按球员生成 Gemini 战术口令；--plan / --check 只读，不请求 API。"""
import argparse
import getpass
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import warnings

ROOT = Path(__file__).resolve().parent
RETAKES = json.loads((ROOT / "court-retakes.json").read_bytes())
COURT_RETRY_STEPS = (24, 28, 29, 30)
REVIEW_RETRY_STEPS = (*COURT_RETRY_STEPS, 31, 32)
SPEC = importlib.util.spec_from_file_location("legend_tts", ROOT / "generate-legends.py")
tts = importlib.util.module_from_spec(SPEC)
sys.dont_write_bytecode = True
SPEC.loader.exec_module(tts)
REEL_SPEC = importlib.util.spec_from_file_location("court_reel", ROOT / "court_reel.py")
reel = importlib.util.module_from_spec(REEL_SPEC)
REEL_SPEC.loader.exec_module(reel)


def casting(key, pack, script):
    role = script["players"].get(key, {})
    lines = role.get("calls", {})
    style = role.get("style", "").strip()
    if (lines.keys() != script["calls"].keys() or not style or not pack.get("voice")
            or any(not isinstance(t, str) or not t.strip() for t in lines.values())):
        raise ValueError(f"{key}: incomplete personal script, direction, or cast voice")
    calls = {kind: lines[kind] for kind in script["calls"]}
    # 只参考这个游戏角色已经写好的台词，既不克隆真人，也不读参考句或角色名。
    examples = [rows[0]["t"] for ev in ("make", "intro") if (rows := pack["lines"].get(ev))]
    prompt = (f"篮球游戏角色 {key} 的队内沟通。{style} 不模仿现实人物。"
              + ("已有角色台词仅供语气参考，不要朗读：" + " / ".join(examples) + "。" if examples else "")
              + "只说最后一行普通话口令，不加词、不作解说：\n")
    identity = [tts.MODEL, key, pack["voice"], prompt, calls]
    if key in RETAKES:
        identity.append(RETAKES[key])
    signature = json.dumps(identity, ensure_ascii=False)
    return calls, prompt, hashlib.sha256(signature.encode()).hexdigest()


def complete(key, pack, calls, stamp):
    c = pack.get("court") or {}
    if not (c.get("model") == tts.MODEL and c.get("voice") == pack["voice"] and c.get("script") == stamp):
        return False
    lines = c.get("lines", {})
    if set(lines) != set(calls):
        return False
    end = 0
    for kind, text in calls.items():
        e = lines[kind]
        if (e.get("t") != text or e.get("f") != f"{key}_court_{kind}.mp3" or e.get("o") != end
                or type(e.get("n")) is not int or not .22 <= e["n"] * .024 <= max(5.8, len(text) * .65)
                or e.get("d") != round(e["n"] * .024, 3)):
            return False
        end += e["n"]
    asset = c.get("s", "")
    if not re.fullmatch(rf"court/p/{re.escape(key)}-[0-9a-f]{{16}}\.mp3", asset):
        return False
    file = ROOT / asset
    if end != c.get("frames") or not file.is_file() or file.stat().st_size != 120 * end:
        return False
    data = file.read_bytes()
    # MPEG-2 Layer III、40 kbps、24 kHz、无 padding、单声道；Web Audio 按这些固定帧切片。
    return (asset.endswith(hashlib.sha256(data).hexdigest()[:16] + ".mp3")
            and all(data[i] == 0xff and data[i + 1] & 0xfe == 0xf2 and data[i + 2] & 0xfe == 0x54
                    and data[i + 3] & 0xc0 == 0xc0 for i in range(0, len(data), 120)))


def atomic_write(file, data):
    file.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=file.parent, delete=False) as f:
        tmp = Path(f.name)
        try:
            f.write(data)
        except BaseException:
            f.close()
            tmp.unlink(missing_ok=True)
            raise
    try:
        tmp.replace(file)
    finally:
        tmp.unlink(missing_ok=True)


def line_prompts(style, text):
    # 短口令容易被模型当成写作任务；提示只留一个要念的文本区，不让参考台词进入录音。
    return {
        24: "# AUDIO PROFILE\nA basketball teammate speaking Mandarin Chinese.\n"
            "## DIRECTOR'S NOTES\n" + style + "\n## TRANSCRIPT\n" + text,
        25: "Read this Mandarin basketball call aloud, exactly as printed:\n\n" + text,
        26: "请用普通话朗读下面引号内的台词：\n“" + text + "”",
        27: "Say with focused energy in Mandarin: " + text,
        28: "A single Mandarin voice line. Acting direction: " + style + "\nSpeak only this line:\n" + text,
        29: "配音语气：" + style + "\n请只朗读下面这句普通话：\n" + text,
        30: "Director's note (do not read): " + style + "\nMandarin dialogue:\n“" + text + "”",
        31: "Record one line of audio, shouted naturally in Mandarin. " + style + "\n<dialogue>" + text + "</dialogue>",
        32: "## 表演说明\n" + style + "\n## 仅朗读这一行\n" + text,
    }


def earlier_take(key, voice, text, style, cache):
    # 兼容跑位喊话分支的本地 Gemini 缓存。只有同一选角、台词、表演提示和球员才能命中。
    prompt = ("为篮球游戏配一名虚构演绎的队友，不模仿真人。场上与队友沟通，用自然普通话，"
              "直接、短促、清楚，不要播音腔、配乐或环境音。说话方式：" + style +
              "\n只说以下台词，一字不改，不读指令，不加称呼或语气词：\n" + text)
    body = json.dumps({"contents": [{"parts": [{"text": prompt}]}], "generationConfig": {
        "responseModalities": ["AUDIO"], "speechConfig": {"voiceConfig": {
            "prebuiltVoiceConfig": {"voiceName": voice.capitalize()}}}}}, ensure_ascii=False, separators=(",", ":")).encode()
    digest = hashlib.sha256(f"{tts.MODEL}\0{key}\0{0}\0".encode() + body).hexdigest()
    raw = cache.parent / "gemini-court" / (digest + ".json")
    return tts.cached_pcm(raw) if raw.is_file() else None


def cached_line(key, voice, kind, text, style, cache, prefix, steps, names=None, blocked=()):
    take, prompts = "court-" + key, line_prompts(style, text)
    verified = reel.cached(tts, cache, tts.MODEL, key, voice, style, kind, text)
    if verified is not None and (not blocked or hashlib.sha256(verified).hexdigest() not in blocked):
        return verified
    # 先找同角色同台词的已成功版本，包括先前的试音；换提示不应重复计费。
    for n in dict.fromkeys([*range(33), *steps]):
        _, file = tts.request_parts(text, voice, cache, take, n, tts.MODEL, prefix, prompts)
        if (file.name in names if names is not None else file.is_file()) and (pcm := tts.cached_pcm(file)) is not None:
            if not blocked or hashlib.sha256(pcm).hexdigest() not in blocked:
                return pcm
    old = earlier_take(key, voice, text, style, cache)
    return old if old is not None and (not blocked or hashlib.sha256(old).hexdigest() not in blocked) else None


def record_line(key, voice, text, style, cache, prefix, steps, transport):
    return tts.synthesize(text, voice, cache, "court-" + key, attempt=steps[0], model=tts.MODEL, prefix=prefix,
                          retry_steps=steps, transport=transport, attempt_prompts=line_prompts(style, text))


def generate(args):
    index = ROOT / "manifest.json"
    manifest = json.loads(index.read_bytes())
    voices = manifest["voices"]
    script = json.loads((ROOT / "court-lines.json").read_bytes())
    first = [k for k in ("rodman", "durant", "pgeorge", "nash", "curry") if k in voices]
    keys = list(dict.fromkeys(first + list(voices) if args.all else args.keys))
    if any(k not in voices or not re.fullmatch(r"[a-zA-Z0-9_-]+", k) for k in keys):
        raise ValueError("Unknown player key; use a key from vo/manifest.json")
    pending = []
    for key in keys:
        pack = voices[key]
        calls, prompt, stamp = casting(key, pack, script)
        if not complete(key, pack, calls, stamp):
            pending.append((key, calls, prompt, stamp))
        if not args.all:
            print(f"{key}: {pack['voice']}, {len(calls)} calls")
    total = sum(len(p[1]) for p in pending)
    print(f"{tts.MODEL}: {len(keys) - len(pending)}/{len(keys)} complete; {total} lines in incomplete packs.", flush=True)
    cache = args.cache.resolve()
    if args.plan:
        hits = held = 0
        if cache.is_dir():
            names = {p.name for p in cache.glob("*.json")}
            for key, calls, prompt, _ in pending:
                style = script["players"][key]["style"]
                for kind, text in calls.items():
                    params = key, voices[key]["voice"], kind, text, style, cache, prompt, COURT_RETRY_STEPS, names
                    pcm = cached_line(*params)
                    if pcm is not None:
                        hits += 1
                        rejected = RETAKES.get(key, {}).get(kind, ())
                        if rejected and hashlib.sha256(pcm).hexdigest() in rejected and cached_line(*params, blocked=rejected) is None:
                            held += 1
        print(f"{hits} lines have cached audio ({held} held for retake); {total - hits} lines have no audio.")
        return 0
    if args.check or not pending:
        return int(args.check and bool(pending))

    if cache.is_relative_to(ROOT.parent):
        raise ValueError("Raw response cache must be outside the repository")
    transport = getattr(args, "transport", None)
    report = getattr(args, "report", None)
    if not transport and not os.environ.get("GEMINI_API_KEY") and not cache.is_dir():
        raise ValueError("GEMINI_API_KEY is not bound and no project Gemini cache is available; no request made.")
    cache.mkdir(parents=True, exist_ok=True)
    transcribe = getattr(args, "transcribe", None)
    incomplete = []
    for key, calls, prompt, stamp in pending:
        pack = voices[key]
        voice, style = pack["voice"], script["players"][key]["style"]
        steps = getattr(args, "retry_steps", COURT_RETRY_STEPS)
        flagged = RETAKES.get(key, {})
        existing = {kind: cached_line(key, voice, kind, text, style, cache, prompt, steps,
                                      blocked=flagged.get(kind, ()))
                    for kind, text in calls.items()}
        held = {kind for kind, hashes in flagged.items() if kind in calls and existing[kind] is None
                and (old := cached_line(key, voice, kind, calls[kind], style, cache, prompt, steps)) is not None
                and hashlib.sha256(old).hexdigest() in hashes}
        missing = {kind: text for kind, text in calls.items() if not existing[kind]}
        if missing and (transcribe or getattr(args, "asr_dir", None)):
            if not transcribe:
                transcribe = reel.verifier(args.asr_dir)
            if report:
                report("group", key, "group", f"连录 {len(missing)} 句", None)
            try:
                existing.update(reel.record(tts, cache, key, voice, style, missing, transcribe, transport, atomic_write))
            except KeyError as exc:
                if exc.args != ("GEMINI_API_KEY",):
                    raise
                raise ValueError("Uncached recording requires GEMINI_API_KEY in the generating process.") from None
            except RuntimeError as exc:
                code = re.search(r"Gemini HTTP (\d+)", str(exc))
                raise ValueError(f"{key}: Gemini HTTP {code[1]}" if code else f"{key}: group recording failed") from None
        lines, sprite, unrecorded = {}, bytearray(), []
        with tempfile.TemporaryDirectory(dir=cache) as work:
            for kind, text in calls.items():
                if report:
                    report("start", key, kind, text, None)
                try:
                    pcm = existing[kind]
                    if pcm is None:
                        pcm = (reel.retake(tts, cache, key, voice, style, kind, text, transcribe, transport, atomic_write)
                               if kind in held else record_line(key, voice, text, style, cache, prompt, steps, transport))
                    if kind in flagged and hashlib.sha256(pcm).hexdigest() in flagged[kind]:
                        raise ValueError("Flagged recording cannot be published")
                except KeyError as err:
                    if err.args == ("GEMINI_API_KEY",):
                        raise ValueError("Uncached line requires GEMINI_API_KEY in the generating process.") from None
                    raise
                except (RuntimeError, ValueError) as err:
                    # 不输出原始 HTTP 正文、凭据或音频响应。
                    status = re.search(r"Gemini HTTP (\d+)", str(err))
                    on_bad = getattr(args, "on_bad_line", None)
                    if not status and (on_bad or args.all):
                        unrecorded.append(kind)
                        if on_bad:
                            on_bad(key, kind)
                        continue
                    raise ValueError(f"{key}/{kind}: Gemini HTTP {status[1]}" if status else
                                     f"{key}/{kind}: Gemini returned no usable audio") from None
                file = f"{key}_court_{kind}.mp3"
                data = tts.encode_clip(pcm, Path(work) / file)
                n = len(data) // 120
                if not .22 <= n * .024 <= max(5.8, len(text) * .65):
                    raise ValueError(f"{key}/{kind}: unexpected clip duration")
                lines[kind] = {"f": file, "t": text, "o": len(sprite) // 120, "n": n, "d": round(n * 0.024, 3)}
                sprite.extend(data)
                if report:
                    report("encoded", key, kind, text, data)
        if unrecorded:
            if args.all:
                incomplete.append(key)
                print(f"{key}: not published; review {', '.join(unrecorded)}", flush=True)
                continue
            raise ValueError(f"{key}: incomplete; no pack published ({', '.join(unrecorded)})")
        asset = f"court/p/{key}-{hashlib.sha256(sprite).hexdigest()[:16]}.mp3"
        atomic_write(ROOT / asset, sprite)
        pack["court"] = {"voice": pack["voice"], "model": tts.MODEL, "script": stamp,
                         "s": asset, "frames": len(sprite) // 120, "lines": lines}
        if not complete(key, pack, calls, stamp):
            raise ValueError(f"{key}: generated audio failed validation")
        atomic_write(index, (json.dumps(manifest, ensure_ascii=False, separators=(",", ":")) + "\n").encode())
        print(f"{key}: {asset}", flush=True)
    return int(bool(incomplete))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    which = parser.add_mutually_exclusive_group(required=True)
    which.add_argument("--keys", nargs="+", metavar="PLAYER")
    which.add_argument("--all", action="store_true")
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--plan", action="store_true")
    modes.add_argument("--check", action="store_true")
    parser.add_argument("--cache", type=Path, default=Path.home() / ".cache/pixelhoops-voice/gemini")
    parser.add_argument("--asr-dir", type=Path, metavar="LOCAL_MODEL",
                        help="同一球员的缺句连录；本地 faster-whisper 逐段核对字幕后采用，其余回到单句录制")
    parser.add_argument("--prompt-key", action="store_true", help="仅在本机交互终端无回显输入；不写入环境、命令行或配置")
    try:
        args = parser.parse_args()
        if args.prompt_key and not (args.plan or args.check):
            if not sys.stdin.isatty():
                raise ValueError("--prompt-key needs an interactive terminal")
            with warnings.catch_warnings():
                warnings.simplefilter("error", getpass.GetPassWarning)
                key = getpass.getpass("Gemini API key (hidden): ").strip()
            if not key:
                raise ValueError("No key entered; no request made")
            args.transport = tts.gemini_transport(key)
            del key
        sys.exit(generate(args))
    except (EOFError, getpass.GetPassWarning):
        parser.exit(2, "No secure terminal input available; no request made.\n")
    except ValueError as exc:
        parser.exit(2, f"{exc}\n")
