"""按球员生成 Gemini 战术口令；--plan / --check 只读，不请求 API。"""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import sys
import tempfile

ROOT = Path(__file__).resolve().parent
SPEC = importlib.util.spec_from_file_location("legend_tts", ROOT / "generate-legends.py")
tts = importlib.util.module_from_spec(SPEC)
sys.dont_write_bytecode = True
SPEC.loader.exec_module(tts)


def casting(key, pack, script):
    overrides = script["players"].get(key, {})
    calls = {**script["calls"], **overrides.get("calls", {})}
    if calls.keys() != script["calls"].keys() or not pack.get("voice"):
        raise ValueError(f"{key}: invalid call or missing cast voice")
    style = overrides.get("style", "清楚、简短，像在场上提醒身边的队友。")
    # 只参考这个游戏角色已经写好的台词，既不克隆真人，也不读参考句或角色名。
    examples = [rows[0]["t"] for ev in ("make", "intro") if (rows := pack["lines"].get(ev))]
    prompt = (f"篮球游戏角色 {key} 的队内沟通。{style} 不模仿现实人物。"
              + ("已有角色台词仅供语气参考，不要朗读：" + " / ".join(examples) + "。" if examples else "")
              + "只说最后一行普通话口令，不加词、不作解说：\n")
    signature = json.dumps([tts.MODEL, key, pack["voice"], prompt, calls], ensure_ascii=False)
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
                or not isinstance(e.get("n"), int) or e["n"] <= 0):
            return False
        end += e["n"]
    asset = c.get("s", "")
    if not re.fullmatch(rf"court/p/{re.escape(key)}-[0-9a-f]{{16}}\.mp3", asset):
        return False
    file = ROOT / asset
    return (end == c.get("frames") and file.is_file() and file.stat().st_size == 120 * end
            and asset.endswith(hashlib.sha256(file.read_bytes()).hexdigest()[:16] + ".mp3"))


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


def generate(args):
    index = ROOT / "manifest.json"
    manifest = json.loads(index.read_bytes())
    voices = manifest["voices"]
    script = json.loads((ROOT / "court-lines.json").read_bytes())
    keys = list(voices) if args.all else list(dict.fromkeys(args.keys))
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
    print(f"{tts.MODEL}: {len(keys) - len(pending)}/{len(keys)} complete; "
          f"{sum(len(p[1]) for p in pending)} lines pending (cache hits need no request).", flush=True)
    if args.plan or args.check or not pending:
        return int(args.check and bool(pending))

    cache = args.cache.resolve()
    if cache.is_relative_to(ROOT.parent):
        raise ValueError("Raw response cache must be outside the repository")
    if not os.environ.get("GEMINI_API_KEY") and not cache.is_dir():
        raise ValueError("GEMINI_API_KEY is not bound and no project Gemini cache is available; no request made.")
    cache.mkdir(parents=True, exist_ok=True)
    for key, calls, prompt, stamp in pending:
        pack = voices[key]
        lines, sprite = {}, bytearray()
        with tempfile.TemporaryDirectory(dir=cache) as work:
            for kind, text in calls.items():
                try:
                    pcm = tts.synthesize(text, pack["voice"], cache, f"court-{key}", model=tts.MODEL, prefix=prompt)
                except KeyError as err:
                    if err.args == ("GEMINI_API_KEY",):
                        raise ValueError("Uncached line requires GEMINI_API_KEY in the generating process.") from None
                    raise
                except (RuntimeError, ValueError) as err:
                    # 不输出原始 HTTP 正文、凭据或音频响应。
                    status = re.search(r"Gemini HTTP (\d+)", str(err))
                    raise ValueError(f"{key}/{kind}: Gemini HTTP {status[1]}" if status else
                                     f"{key}/{kind}: Gemini returned no usable audio") from None
                file = f"{key}_court_{kind}.mp3"
                data = tts.encode_clip(pcm, Path(work) / file)
                n = len(data) // 120
                lines[kind] = {"f": file, "t": text, "o": len(sprite) // 120, "n": n, "d": round(n * 0.024, 3)}
                sprite.extend(data)
        asset = f"court/p/{key}-{hashlib.sha256(sprite).hexdigest()[:16]}.mp3"
        atomic_write(ROOT / asset, sprite)
        pack["court"] = {"voice": pack["voice"], "model": tts.MODEL, "script": stamp,
                         "s": asset, "frames": len(sprite) // 120, "lines": lines}
        if not complete(key, pack, calls, stamp):
            raise ValueError(f"{key}: generated audio failed validation")
        atomic_write(index, (json.dumps(manifest, ensure_ascii=False, separators=(",", ":")) + "\n").encode())
        print(f"{key}: {asset}", flush=True)
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    which = parser.add_mutually_exclusive_group(required=True)
    which.add_argument("--keys", nargs="+", metavar="PLAYER")
    which.add_argument("--all", action="store_true")
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--plan", action="store_true")
    modes.add_argument("--check", action="store_true")
    parser.add_argument("--cache", type=Path, default=Path.home() / ".cache/pixelhoops-voice/gemini")
    try:
        sys.exit(generate(parser.parse_args()))
    except ValueError as exc:
        parser.exit(2, f"{exc}\n")
