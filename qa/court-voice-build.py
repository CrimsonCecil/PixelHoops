"""离线验收打包、断点与帧校验：使用已有录音作输入夹具，不请求 Gemini、不写工程录音。"""
import importlib.util
import base64
import io
import json
from pathlib import Path
import shutil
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
    roster = json.loads((source / "manifest.json").read_bytes())["voices"]
    authored = json.loads(script)
    assert set(authored["players"]) == set(roster)
    for key, pack in roster.items():
        lines, _, _ = court.casting(key, pack, authored)
        assert set(lines) == set(authored["calls"])
    v = roster["rodman"]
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

    # 真实请求结构走同一生成器：空响应有限回退，音频命中后不再发网。
    calls_to_service = []
    def transport(model, body):
        payload = json.loads(body)
        assert model == court.tts.MODEL
        assert payload["generationConfig"]["speechConfig"]["voiceConfig"]["prebuiltVoiceConfig"]["voiceName"] == "Fenrir"
        calls_to_service.append(payload["contents"][0]["parts"][0]["text"])
        court.tts.LAST_REQUEST = 0  # 测试传输不需要等待线上限速
        parts = [] if len(calls_to_service) == 1 else [{"inlineData": {
            "mimeType": "audio/L16;codec=pcm;rate=24000", "data": base64.b64encode(pcm).decode()}}]
        return io.BytesIO(json.dumps({"candidates": [{"content": {"parts": parts}}]}).encode())
    for _ in range(2):
        assert court.tts.synthesize("来，我挡！", "fenrir", args.cache, "test-rodman",
                                   prefix="角色语气：", transport=transport, retry_steps=(0, 6)) == pcm
    assert len(calls_to_service) == 2 and calls_to_service[1].startswith("Say in Mandarin")

    # 三个有清晰间隔的 take：只接受独立转写匹配的两句；错位、无停顿、不同球员不得命中。
    from array import array
    from math import sin, tau
    tones = [array("h", (int(5500 * sin(tau * hz * i / 24000)) for i in range(12000))).tobytes()
             for hz in (330, 440, 550)]
    reel_pcm = bytes(24000).join(tones)
    rlines = {"cut": "我切进去！", "roll": "我顺下！", "pop": "外弹！"}
    group_calls = []
    def reel_transport(model, body):
        group_calls.append(json.loads(body))
        assert group_calls[-1]["generationConfig"]["speechConfig"]["voiceConfig"]["prebuiltVoiceConfig"]["voiceName"] == "Fenrir"
        assert group_calls[-1]["contents"][0]["parts"][0]["text"].split("TRANSCRIPT:\n")[-1] == "\n\n".join(rlines.values())
        return io.BytesIO(json.dumps({"candidates": [{"finishReason": "STOP", "content": {"parts": [{"inlineData": {
            "mimeType": "audio/L16;codec=pcm;rate=24000", "data": base64.b64encode(reel_pcm).decode()}}]}}]}).encode())
    heard = iter(["我切进去。", "外弹！", "外弹。"])
    court.tts.LAST_REQUEST = 0
    reel = court.reel.record(court.tts, args.cache, "rodman", "fenrir", "果断", rlines,
                             lambda _: next(heard), reel_transport, court.atomic_write)
    assert len(group_calls) == 1 and set(reel) == {"cut", "pop"}
    def cached(k, kind):
        return court.reel.cached(court.tts, args.cache, court.tts.MODEL, k, "fenrir", "果断", kind, rlines[kind])
    assert cached("rodman", "cut") == reel["cut"] and not cached("rodman", "roll") and not cached("fake", "pop")
    assert not court.reel.segment(b"".join(tones), 3)
    entry = court.reel.index_file(args.cache, court.tts.MODEL, "rodman", "fenrir", "果断", "cut", rlines["cut"])
    meta = json.loads(entry.read_bytes()); meta["end"] -= 2; entry.write_text(json.dumps(meta))
    assert not cached("rodman", "cut"), "damaged or shifted audio must not be used"

    # 被退回的原音不动；新 take 也必须转写吻合，不能把第二个同样不清楚的版本写进索引。
    count = []
    def clearer_transport(model, body):
        count.append(1); court.tts.LAST_REQUEST = 0
        return io.BytesIO(json.dumps({"candidates": [{"content": {"parts": [{"inlineData": {
            "mimeType": "audio/L16;rate=24000", "data": base64.b64encode(tones[len(count) - 1]).decode()}}]}}]}).encode())
    court.tts.LAST_REQUEST = 0
    clearer = court.reel.retake(court.tts, args.cache, "rodman", "fenrir", "果断", "roll", rlines["roll"],
                                lambda p: rlines["roll"] if p == tones[1] else "别的词", clearer_transport, court.atomic_write)
    assert len(count) == 2 and clearer == tones[1] and cached("rodman", "roll") == clearer

    def fixture(text, voice, cache, take, *, attempt, model, prefix, retry_steps, transport, attempt_prompts):
        assert retry_steps == court.COURT_RETRY_STEPS
        assert attempt_prompts[attempt].endswith(text) and attempt_prompts[attempt].count("TRANSCRIPT") == 1
        assert all(authored["players"]["rodman"]["style"] in attempt_prompts[n] for n in retry_steps)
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
    # 此处验证实录验收工具本身，私有临时目录中的夹具不计为已录的球员包。
    for folder, name in (("qa", "court-recorded.cjs"), ("js", "audio.js")):
        target = court.ROOT.parent / folder / name
        target.parent.mkdir(exist_ok=True)
        shutil.copyfile(source.parent / folder / name, target)
    subprocess.run(["node", "qa/court-recorded.cjs", "rodman"], cwd=court.ROOT.parent, check=True, capture_output=True)
    file = court.ROOT / built["s"]
    data = bytearray(file.read_bytes())
    data[-1] ^= 1
    file.write_bytes(data)
    assert court.generate(args) == 1
print("PASS: verified grouped takes, cross-player isolation, partial/misaligned takes rejected, resumability and sprite integrity.")
