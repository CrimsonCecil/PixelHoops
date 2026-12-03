"""离线验收打包、断点与帧校验：使用已有录音作输入夹具，不请求 Gemini、不写工程录音。"""
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
from types import SimpleNamespace

sys.dont_write_bytecode = True
source = Path(__file__).resolve().parents[1] / "vo"
spec = importlib.util.spec_from_file_location("court", source / "generate-court.py")
court = importlib.util.module_from_spec(spec)
spec.loader.exec_module(court)
with tempfile.TemporaryDirectory() as tmp:
    temp = Path(tmp)
    court.ROOT = temp / "repo" / "vo"
    court.ROOT.mkdir(parents=True)
    script = (source / "court-lines.json").read_bytes()
    (court.ROOT / "court-lines.json").write_bytes(script)
    v = json.loads((source / "manifest.json").read_bytes())["voices"]["rodman"]
    v.pop("court", None)
    index = court.ROOT / "manifest.json"
    original = json.dumps({"voices": {"rodman": v}}, ensure_ascii=False).encode()
    index.write_bytes(original)
    args = SimpleNamespace(keys=["rodman"], all=False, plan=False, check=False, cache=temp / "cache")
    args.cache.mkdir()
    row = v["lines"]["make"][0]
    audio = (source / v["s"]).read_bytes()[row["o"] * 120:(row["o"] + row["n"]) * 120]
    pcm = subprocess.run(["ffmpeg", "-v", "error", "-f", "mp3", "-i", "pipe:0", "-ar", "24000",
                          "-ac", "1", "-f", "s16le", "pipe:1"], input=audio, capture_output=True, check=True).stdout
    requests = []

    def fixture(text, voice, cache, take, *, model, prefix):
        assert take == "court-rodman" and voice == v["voice"] and model == court.tts.MODEL and "rodman" in prefix
        requests.append(text)
        if len(requests) == 2:
            raise RuntimeError("Gemini HTTP 429: test fixture")
        return pcm

    court.tts.synthesize = fixture
    try:
        court.generate(args)
    except ValueError as exc:
        assert "429" in str(exc)
    else:
        raise AssertionError("fixture should interrupt the pack")
    assert index.read_bytes() == original and not (court.ROOT / "court").exists()
    requests_before = len(requests)
    assert court.generate(args) == 0
    assert len(requests) - requests_before == len(json.loads(script)["calls"])
    built = json.loads(index.read_bytes())["voices"]["rodman"]["court"]
    assert built["voice"] == "fenrir" and built["lines"]["pickComing"]["t"] == "来，我挡！"
    requests_before = len(requests)
    assert court.generate(args) == 0 and len(requests) == requests_before
    args.check = True
    assert court.generate(args) == 0
    file = court.ROOT / built["s"]
    data = bytearray(file.read_bytes())
    data[-1] ^= 1
    file.write_bytes(data)
    assert court.generate(args) == 1
print("PASS: interrupted batch is not published; personal script, MP3 packing, resumability and corruption checks.")
