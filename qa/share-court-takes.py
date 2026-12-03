"""Share Gemini recordings with the older court-callouts draft, including its distinct lines."""
import argparse
import hashlib
import html
import importlib.util
import json
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
FIRST = ("lebron", "curry", "reaves")
NAMES = {"lebron": "勒布朗·詹姆斯", "curry": "斯蒂芬·库里", "reaves": "奥斯汀·里夫斯"}
LABEL = dict(zip(("cut", "screen", "open", "seal", "roll", "corner", "goCut", "goCorner", "useScreen", "pickComing", "pop"),
                 ("空切", "掩护就位", "空位要球", "篮下卡位", "顺下", "底角要球", "叫队友空切", "叫队友去底角", "借掩护", "主动来挡", "外弹")))


def load(name, source):
    spec = importlib.util.spec_from_file_location(name, source)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class Batch:
    def __init__(self, other, cache, main=None, root=ROOT):
        sys.dont_write_bytecode = True
        self.root, self.other, self.cache = root, other, cache
        self.main = main or load("pick_court", root / "vo/generate-court.py")
        self.legacy = load("previous_court", other / "qa/generate-court-voices.py")
        if self.legacy.MODEL != self.main.tts.MODEL:
            raise ValueError("Court drafts must use the same Gemini model")
        self.script_path = root / "vo/court-lines.json"
        self.role_path = other / "qa/court-cast.json"
        self.script = json.loads(self.script_path.read_bytes())
        self.roles = json.loads(self.role_path.read_bytes())["players"]
        self.directory = other / "vo/court"
        self.legacy_cache = cache.parent / "gemini-court"

    def inspect(self, key, index):
        voice, jobs = self.legacy.prepare(self.other, [key], False, self.legacy_cache, 0, index=index)[key]
        pack = json.loads((self.root / "vo/manifest.json").read_bytes())["voices"][key]
        if pack["voice"] != voice:
            raise ValueError(f"{key}: the drafts cast different voices")
        calls, prefix, stamp = self.main.casting(key, pack, self.script)
        style, old_style = self.script["players"][key]["style"], self.roles[key]["style"]
        released = self.legacy.approved_parts(self.directory, index, {key: (voice, jobs)})
        sprite = self.main.complete(key, pack, calls, stamp) and (self.root / "vo" / pack["court"]["s"]).read_bytes()
        rows = {}
        for kind, text, _, target, take in jobs:
            common = text == calls[kind]
            row = rows[kind] = {"text": text, "common": common, "source": target.stem, "take": take}
            if target in released:
                row.update(mp3=released[target], origin="legacy-pack",
                           original=index["voices"][key]["lines"][kind].get("audioSource"))
            elif target.is_file():
                row.update(pcm=self.legacy.unpack(json.loads(target.read_bytes())), origin="legacy-cache")
            elif common and sprite:
                part = pack["court"]["lines"][kind]
                row.update(mp3=sprite[120 * part["o"]:120 * (part["o"] + part["n"])], origin="shared-pack")
            else:
                blocked = self.main.RETAKES.get(key, {}).get(kind, ()) if common else ()
                args = (style, prefix) if common else (old_style, "")
                pcm = self.main.cached_line(key, voice, kind, text, args[0], self.cache, args[1],
                                            self.main.COURT_RETRY_STEPS, blocked=blocked)
                if pcm is not None:
                    row.update(pcm=pcm, origin="shared-cache" if common else "legacy-only")
        return voice, rows, index["voices"].get(key)

    @staticmethod
    def ready(row):
        return bool(row.get("pcm") or row.get("mp3"))

    def stage(self, key, transport=None, transcribe=None, report=lambda *_: None):
        # Never call Gemini for a shared line here. The main queue owns it, including its retries.
        index = self.legacy.published(self.directory)
        voice, rows, published = self.inspect(key, index)
        if published and all(r.get("origin") == "legacy-pack" for r in rows.values()):
            return False
        missing = {k: r["text"] for k, r in rows.items() if not r["common"] and not self.ready(r)}
        if transport and missing:
            tts, reel = self.main.tts, self.main.reel
            style = self.roles[key]["style"]
            if transcribe:
                try:
                    report(key, "linked-group", f"补录旧版的 {len(missing)} 句")
                    reel.record(tts, self.cache, key, voice, style, missing, transcribe, transport, self.main.atomic_write)
                except ValueError:
                    pass  # A declined or unusable reel cannot stand in for individual takes.
                voice, rows, _ = self.inspect(key, index)
            for kind, text in missing.items():
                row = rows[kind]
                if self.ready(row):
                    continue
                report(key, kind, text)
                try:
                    row.update(pcm=self.main.record_line(key, voice, text, style, self.cache, "",
                                                        self.main.COURT_RETRY_STEPS, transport), origin="legacy-only")
                except ValueError:
                    continue
        if any(not self.ready(r) for r in rows.values()):
            return False
        sprite, lines = bytearray(), {}
        for kind, row in rows.items():
            data = row.get("mp3") or self.legacy.encode(row["pcm"])
            n = len(data) // 120
            if len(data) % 120 or not .22 <= n * .024 <= max(5.8, len(row["text"]) * .65):
                raise ValueError(f"{key}/{kind}: invalid shared clip")
            lines[kind] = {"o": len(sprite) // 120, "n": n, "t": row["text"], "source": row["source"], "take": row["take"]}
            # 'source' identifies the target script revision; this field records the actual reuse.
            origin = row.get("original") if row["origin"] == "legacy-pack" else row["origin"]
            if origin and origin != "legacy-cache":
                lines[kind]["audioSource"] = origin
            sprite.extend(data)
        digest = hashlib.sha256(sprite).hexdigest()[:16]
        meta = {"voice": voice, "s": f"court/{key}.{digest}.mp3", "lines": lines}
        branch = subprocess.run(["git", "branch", "--show-current"], cwd=self.other,
                                capture_output=True, check=True).stdout.strip()
        if branch != b"codex/court-callouts" or self.roles != json.loads(self.role_path.read_bytes())["players"]:
            raise ValueError("The court-callouts worktree or script changed during recording")
        self.legacy.publish(self.directory, {key: (meta, sprite)}, index)
        return True

    def snapshot(self, out=None):
        index = self.legacy.published(self.directory)
        status = {}
        sections = []
        for key in FIRST:
            voice, rows, published = self.inspect(key, index)
            missing = {k: r["text"] for k, r in rows.items() if not self.ready(r)}
            status[key] = {"voice": voice, "ready": len(rows) - len(missing), "missing": missing,
                           "pack": published["s"] if published and all(r.get("origin") == "legacy-pack" for r in rows.values()) else None}
            if out is None:
                continue
            block = []
            for kind, row in rows.items():
                label = html.escape(LABEL[kind] + " · " + row["text"])
                if self.ready(row):
                    digest = hashlib.sha256(row.get("mp3") or row["pcm"]).hexdigest()[:12]
                    file = out / "合并试听音频" / f"{key}-{kind}-{digest}.mp3"
                    if not file.is_file():
                        self.main.atomic_write(file, row.get("mp3") or self.legacy.encode(row["pcm"]))
                    media = f'<audio controls preload="none" aria-label="{label}" src="合并试听音频/{file.name}"></audio>'
                else:
                    media = '<span class="pending">待录</span>'
                block.append(f'<div class="track"><span>{label}</span>{media}</div>')
            sections.append(f'<section><h2>{NAMES[key]} <small>{voice.title()} · {status[key]["ready"]}/11</small></h2>'
                            + "".join(block) + "</section>")
        if out is not None:
            ready = sum(r["ready"] for r in status.values())
            page = f'''<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>詹姆斯、库里、里夫斯 · 跑位喊话</title>
<style>:root{{color-scheme:dark;font:16px/1.5 system-ui;color:#eaf2ee;background:#111c22}}
main{{max-width:760px;margin:auto;padding:32px 14px}}h1{{font-size:clamp(26px,5vw,40px);line-height:1.15}}
section{{margin-top:20px;background:#1d2c34;padding:12px 15px;border-radius:6px;border-top:2px solid #edc475}}
.track{{border-top:1px solid #41505a;padding:7px 0;display:flex;justify-content:space-between;gap:10px;align-items:center}}
small,.pending,a{{color:#97dcc5}}audio{{width:min(50%,250px);height:32px}}progress{{width:100%;accent-color:#6acfaa}}</style>
<main><h1>三位球员的跑位喊话</h1><p>实录 {ready}/33 句。两边同一球员的同一句台词共用一条录音。</p>
<progress max="33" value="{ready}"> {ready} / 33 </progress>
<p><a href="../主动挡拆提示/Gemini批量录制/批量配音进度.html">查看共用录制队列 ↗</a></p>
{"".join(sections)}</main><script>document.addEventListener('play',e=>{{if(e.target.tagName==='AUDIO')document.querySelectorAll('audio').forEach(a=>{{if(a!==e.target)a.pause()}})}},true)</script>'''
            self.main.atomic_write(out / "詹姆斯-库里-里夫斯-录制试听.html", page.encode())
            self.main.atomic_write(out / "合并录制状态.json", json.dumps(status, ensure_ascii=False, indent=2).encode())
        return status


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--other", type=Path, required=True, help="checkout on codex/court-callouts")
    cli.add_argument("--cache", type=Path, default=Path.home() / ".cache/pixelhoops-voice/gemini")
    cli.add_argument("--audition", type=Path, help="refresh the local listening page and JSON")
    args = cli.parse_args()
    state = Batch(args.other.resolve(), args.cache.resolve()).snapshot(args.audition)
    print(json.dumps(state, ensure_ascii=True, indent=2))
