"""按 PixelHoops 的声音帧格式，从詹姆斯自己的两套原录音重建比赛和战术语音。"""
import argparse
import copy
import hashlib
import json
import math
from pathlib import Path
import subprocess
import tempfile

VOICE = "alnilam"
MODEL = "gemini-2.5-flash-preview-tts"
MIX = "lebron-veteran-v1"
FRAME, SECONDS = 120, .024
FILTER = (
    "highpass=f=60,rubberband=tempo=0.97:pitch=0.84:transients=mixed:detector=soft:"
    "phase=laminar:window=standard:formant=shifted:pitchq=quality,"
    "bass=g=1.5:f=180:w=0.8,treble=g=-1.5:f=3600:w=0.8,"
    "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05"
)


def fixed_frames(data):
    return bool(data) and len(data) % FRAME == 0 and all(
        data[i:i + 2] == b"\xff\xf3" and data[i + 2] & 0xfe == 0x54 and data[i + 3] & 0xc0 == 0xc0
        for i in range(0, len(data), FRAME))


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as file:
        tmp = Path(file.name)
        file.write(data)
    try:
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def ffmpeg(data, form, args, level="error"):
    opts = ["-ar", "24000", "-ac", "1"] if form == "s16le" else []
    result = subprocess.run(["ffmpeg", "-hide_banner", "-v", level, "-f", form, *opts, "-i", "pipe:0", *args],
                            input=data, capture_output=True, check=True)
    return result.stdout, result.stderr.decode(errors="replace")


def retone(data):
    pcm, _ = ffmpeg(data, "mp3", ["-af", FILTER, "-ar", "24000", "-ac", "1", "-f", "s16le", "pipe:1"])
    _, report = ffmpeg(pcm, "s16le", ["-af", "loudnorm=print_format=json", "-f", "null", "-"], "info")
    report, _ = json.JSONDecoder().raw_decode(report[report.rfind("{"):])
    gain = min(-20.7 - float(report["input_i"]), -4 - float(report["input_tp"]))
    if not math.isfinite(gain):
        raise ValueError("Silent or invalid remaster")
    result, _ = ffmpeg(pcm, "s16le", ["-af", f"volume={gain}dB", "-c:a", "libmp3lame", "-b:a", "40k",
                                  "-write_xing", "0", "-id3v2_version", "0", "-map_metadata", "-1",
                                  "-f", "mp3", "pipe:1"])
    if not fixed_frames(result):
        raise ValueError("The remaster must retain fixed size MP3 frames")
    return result


def sprite(root, pack, lines, directory):
    raw = (root / pack["s"]).read_bytes()
    # 旧比赛包尾部还有两个未入索引的编码器收尾帧；战术包没有这类帧。
    expected = pack["frames"] * FRAME
    sizes = {expected, expected + 2 * FRAME} if pack["s"] == "p/lebron.mp3" else {expected}
    if len(raw) not in sizes or not fixed_frames(raw):
        raise ValueError("Invalid original sprite")
    start = 0
    out = bytearray()
    for row in sorted(lines, key=lambda entry: entry["o"]):
        end = start + row["n"]
        if row["o"] != start or not start < end <= pack["frames"]:
            raise ValueError("Non-contiguous voice ranges")
        data = retone(raw[FRAME * start:FRAME * end])
        n = len(data) // FRAME
        if not 0.8 * row["n"] <= n <= 1.20 * row["n"]:
            raise ValueError(f"Unexpected duration for {row['f']}")
        row.update(o=len(out) // FRAME, n=n, d=round(n * SECONDS, 3))
        out.extend(data)
        start = end
    if start != pack["frames"]:
        raise ValueError("Unreferenced frames in original sprite")
    hash16 = hashlib.sha256(out).hexdigest()[:16]
    pack.update(s=f"{directory}/lebron-{hash16}.mp3", frames=len(out) // FRAME, mix=MIX)
    return out


def read(path):
    return json.loads(path.read_bytes())


def build(dest, base, court):
    index = read(dest)
    current = index["voices"]["lebron"]
    source = read(base)["voices"]["lebron"]
    calls = copy.deepcopy(read(court)["voices"]["lebron"]["court"])
    if (current["voice"] != VOICE or source["voice"] != VOICE or source["s"] != "p/lebron.mp3"
            or calls["voice"] != VOICE or calls["model"] != MODEL or calls.get("mix") or len(calls["lines"]) != 11):
        raise ValueError("Expected the original Alnilam events and 11 Alnilam court takes")
    regular = {event: [dict(row) for row in rows] for event, rows in source["lines"].items()}
    flatten = [r for rows in regular.values() for r in rows]
    if len(flatten) != 62:
        raise ValueError("Unexpected original game voice inventory")
    player = {**current, "s": source["s"], "frames": source["frames"], "lines": regular}
    regular_sprite = sprite(dest.parent, player, flatten, "p")
    court_sprite = sprite(court.parent, calls, list(calls["lines"].values()), "court/p")
    player["court"] = calls
    for package, data in ((player, regular_sprite), (calls, court_sprite)):
        write(dest.parent / package["s"], data)
        print(f'{package["s"]}: {package["frames"]} frames')
    index["voices"]["lebron"] = player
    write(dest, (json.dumps(index, ensure_ascii=False, separators=(",", ":")) + "\n").encode())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-manifest", type=Path, default=Path(__file__).resolve().parent / "manifest.json")
    parser.add_argument("--base-manifest", type=Path, required=True, help="调音前的比赛语音清单")
    parser.add_argument("--court-manifest", type=Path, required=True, help="含原始战术包的同模型清单")
    args = parser.parse_args()
    build(args.output_manifest, args.base_manifest, args.court_manifest)
