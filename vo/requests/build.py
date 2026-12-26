"""Rebuild the checked-in court voices from PixelHoops recordings; FFmpeg 24 kHz/40 kbps.

The Nash/George review takes are preserved byte-for-byte at the start of the
checked-in sprite. No speech service or credentials are used by this build.
"""
import argparse
from array import array
import hashlib
import json
import math
from pathlib import Path
import subprocess
import sys


HERE = Path(__file__).resolve().parent
VO = HERE.parent
RATE = 24000


def ff(args, data):
    return subprocess.run(["ffmpeg", "-hide_banner", *args], input=data, capture_output=True, check=True)


def pcm(clip):
    raw = ff(["-v", "error", "-f", "mp3", "-i", "pipe:0", "-ar", str(RATE), "-ac", "1", "-f", "s16le", "pipe:1"], clip).stdout
    wave = array("h")
    wave.frombytes(raw)
    if sys.byteorder != "little":
        wave.byteswap()
    return wave


def cut(wave, left, right):
    wave = wave[round(left * RATE):round(right * RATE) if right else len(wave)]
    # Trim surplus codec silence at edits, keep breaths and the ends of consonants.
    block = RATE // 200
    levels = [math.sqrt(sum(s*s for s in wave[i:i+block]) / block) for i in range(0, len(wave), block)]
    active = [i for i, val in enumerate(levels) if val > max(40, max(levels) * .012)]
    if not active:
        raise ValueError("No voice in cut")
    wave = wave[max(0, (active[0]-3)*block):min(len(wave), (active[-1]+7)*block)]
    fade = min(len(wave)//2, round(.006*RATE))
    for i in range(fade):
        wave[i] = round(wave[i]*i/fade)
        wave[-i-1] = round(wave[-i-1]*i/fade)
    return wave


def encode(parts, lead=.015):
    wave = array("h", [0])*round(RATE*lead)
    for i, part in enumerate(parts):
        if i:
            wave.extend(array("h", [0])*round(RATE*.085))
        wave.extend(part)
    if sys.byteorder != "little":
        wave.byteswap()
    raw = wave.tobytes()
    common = ["-f", "s16le", "-ar", str(RATE), "-ac", "1", "-i", "pipe:0"]
    result = ff([*common, "-af", "loudnorm=print_format=json", "-f", "null", "-"], raw).stderr.decode()
    measured, _ = json.JSONDecoder().raw_decode(result[result.rfind("{"):])
    gain = min(-20.7-float(measured["input_i"]), -4-float(measured["input_tp"]))
    if not math.isfinite(gain):
        raise ValueError("Unmeasurable cut")
    return ff(["-v", "error", *common, "-af", f"volume={gain}dB", "-ar", str(RATE), "-ac", "1",
               "-c:a", "libmp3lame", "-b:a", "40k", "-write_xing", "0", "-id3v2_version", "0",
               "-map_metadata", "-1", "-f", "mp3", "pipe:1"], raw).stdout


# Every joined phrase belongs to the same speaker. Values are seconds in the
# decoded original clip, never byte offsets in the concatenated MP3.
EDITS = {
    "q_kyrie": ("球给我吧！", [("kyrie_steal_1", 0, .96)]),
    "q_mcd": ("球先交给我！", [("mcdaniels_steal_1", 1.29, None)]),
    "q_first": ("先找我准没错！", [("delarrea_clutch_2", 1.34, None)]),
    "q_tmac": ("这球我来。", [("tmac_dom_1", .80, None)]),
    "q_curry": ("我手感开了，传！", [("curry_dom_2", 0, 1.13), ("curry_court_open", .64, None)]),
    "q_james": ("先看看我！", [("lebron_block_2", 1.22, None)]),
    "q_flight": ("给我，老詹起飞！", [("lebron_court_seal", 0, .52), ("lebron_dunk_1", 0, 1.00)]),
    # Legacy slot: keep the shared sprite stable for cached games. The catalog points to the standalone retake.
    "q_pg": ("播客开麦，传！", [("pgeorge_taunt_2", 1.26, 2.35), ("pg_open", .84, None)]),
    "q_joker": ("找我，我顺手传。", [("jokic_block_0", 1.47, None), ("jokic_steal_0", 1.16, None)]),
    "q_rip": ("接球就投！", [("rip_dom_1", 1.08, None)]),
    "q_nash": ("抬头看看，传吧！", [("nash_taunt_0", 0, 1.13), ("nash_open", .67, None)]),
    "q_kd": ("球来。", [("durant_court_open", .76, None)]),
    "q_butler": ("球先给我。", [("butler_taunt_0", 2.2, None)]),
    "q_coffee": ("球先给我，咖啡香闻到了？", [("butler_taunt_0", 2.2, None), ("butler_taunt_0", 0, 2.10)]),
    "q_process": ("相信过程，交给我！", [("embiid_clutch_0", 1.57, None)]),
    "q_giveme": ("交给我！", [("embiid_clutch_0", 2.83, None)]),
    "q_boozer": ("我在这儿！", [("boozer_block_2", 0, .95)]),
    "q_dosunmu": ("球给我！", [("dosunmu_steal_0", 0, .72)]),
    "q_laravia": ("球给我！", [("laravia_steal_0", 0, .76)]),
    "q_clowney": ("球给我！", [("clowney_steal_0", 0, .90)]),
    "q_dqueen": ("球给我！", [("dqueen_steal_2", 0, .78)]),
    "q_julianc": ("球给我！", [("julianc_steal_0", .60, 1.43)]),
    "q_kyshawn": ("球先给我！", [("kyshawn_steal_2", 1.16, None)]),
}

# New court calls are standalone, so adding them never repacks shipped requests.
MOMENTS = {
    "bam-switch": ("换防到位！", [("bam_stop_0", .23, 1.74)]),
    "achiuwa-switch": ("换防到位！", [("achiuwa_block_1", 0, 1.10)]),
    "jsmith-switch": ("我换防到位！", [("jsmith_stop_0", 0, 1.10)]),
    "jarace-switch": ("我换防到位！", [("jarace_stop_0", 0, 1.19)]),
    "dwade-cut": ("我切进来！", [("dwade_make_0", 0, 1.02)]),
    "tmurphy-cut": ("我切进来！", [("tmurphy_make_0", 0, .92)]),
    "knueppel-cut": ("我切篮下！", [("knueppel_make_1", 0, .99)]),
    "sga-pass-reply": ("你接稳！", [("sga_three_2", 2.07, None)]),
    "tatum-pass-reply": ("接好了！", [("tatum_three_0", 1.37, None)]),
    "trae-pass-reply": ("你接好了！", [("trae_dom_0", 1.62, None)]),
    "nash-catch-reply": ("好球！", [("nash_win_0", 0, .99)]),
    "lavine-break-run": ("快攻走起！", [("lavine_steal_0", 1.93, None)]),
    "daniels-break-run": ("快下反击走起！", [("daniels_steal_2", 1.09, None)]),
    "mitchell-break-run": ("我先下快攻！", [("mitchell_steal_2", 1.07, None)]),
    "bona-get-back": ("你快回防！", [("bona_make_1", 1.67, None)]),
    "sga-get-back": ("你先回防！", [("sga_three_0", 2.06, None)]),
    "jallen-get-back": ("护筐归我！", [("jallen_block_0", .60, 1.69)]),
    "durant-clear-ball": ("拉到外线。", [("durant_court_pop", .23, None)]),
    "lebron-screen-warn": ("掩护！", [("lebron_court_screen", 0, .569)]),
    "goodwin-box-call": ("我卡好位！", [("goodwin_make_1", 0, .76)]),
    "bam-contest-stop": ("我守住了！", [("bam_stop_2", 0, 1.10)]),
    "giannis-contest-stop": ("我守住了！", [("giannis_stop_0", 0, .96)]),
    "pgeorge-contest-stop": ("你这球别播。", [("pgeorge_stop_0", 1.59, None)]),
    "sionjames-body-hold": ("我顶住了！", [("sionjames_clutch_2", 0, 1.40)]),
    "luka-body-hold": ("我站住了！", [("luka_stop_1", .25, 1.12)]),
    "camara-body-hold": ("你撞不开我。", [("camara_taunt_1", 0, 1.19)]),
    "randle-body-hold": ("我守这一步！", [("randle_stop_0", 0, 1.04)]),
    "lebron-body-hold": ("这条路我封了！", [("lebron_stop_0", 1.04, None)]),
    "lebron-body-drive": ("你拦不住！", [("lebron_dunk_1", 1.43, None)]),
    "pjw-body-drive": ("撞开你了！", [("pjw_dunk_0", 1.50, None)]),
    "castle-body-drive": ("我冲进来！", [("castle_make_0", 0, 1.17)]),
    "preed-body-drive": ("我挤进来！", [("preed_make_0", 0, 1.28)]),
}


def bake(key, take, srcs, voices, lead=.015):
    parts = []
    for src, start, end in take:
        file, off, count = srcs[src]
        raw = file.read_bytes() if isinstance(file, Path) else file
        parts.append(cut(pcm(raw[120*off:120*(off+count)]), start, end))
    encoded = encode(parts, lead)
    assert encoded and len(encoded)%120 == 0
    casts = {voices[src] for src, _, _ in take}
    if len(casts) != 1:
        raise ValueError(f"{key}: do not join different cast voices")
    return encoded, casts.pop()


def build_moments(srcs, voices):
    clips = {}
    for key, (caption, take) in MOMENTS.items():
        encoded, voice = bake(key, take, srcs, voices)
        path = f"requests/takes/{key}-{hashlib.sha256(encoded).hexdigest()[:16]}.mp3"
        (VO/path).write_bytes(encoded)
        clips[key+".mp3"] = dict(s=path, o=0, n=len(encoded)//120, t=caption, voice=voice)
    return clips


def build_outcomes(srcs, voices):
    edits = json.loads((HERE/"outcome-edits.json").read_bytes())
    sprite = bytearray()
    clips, packs = {}, {}
    for voice, events in edits.items():
        if events.keys() != {"contestStop", "bodyHold", "bodyDrive", "miss"}:
            raise ValueError(f"{voice}: incomplete outcome pack")
        pack = packs[voice] = {}
        for event, (source, left, right, caption, *limits) in events.items():
            f = f"base-{voice}-{event.lower()}.mp3"
            # Leave room for the Web Audio start offset so the first consonant survives.
            encoded, cast = bake(f, [(source, left, right)], srcs, voices, lead=.080)
            if cast != voice:
                raise ValueError(f"{f}: wrong cast {cast}")
            # Some edits are followed by the first phoneme of the next sentence.
            # Shorten playback only, keeping the full sprite and later offsets intact.
            frames = len(encoded) // 120
            if limits:
                cut, = limits
                if frames != cut["encodedFrames"] or not 0 < cut["playFrames"] < frames:
                    raise ValueError(f"{f}: duration changed, check the auditioned end cut")
                frames = cut["playFrames"]
            clips[f] = dict(o=len(sprite)//120, n=frames, t=caption, voice=voice)
            pack[event] = [f]
            sprite.extend(encoded)
    path = f"requests/outcomes-{hashlib.sha256(sprite).hexdigest()[:16]}.mp3"
    (VO/path).write_bytes(sprite)
    return {f: dict(s=path, **row) for f, row in clips.items()}, packs


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--review", type=Path, help="original Gemini audition folder (only needed to reimport sources)")
    parser.add_argument("--moments-only", action="store_true", help="only regenerate court calls and outcome packs")
    args = parser.parse_args()
    manifest = json.loads((VO/"manifest.json").read_bytes())
    srcs = {}
    voices = {}
    for p in manifest["voices"].values():
        for b in (p, p.get("court", {}), p.get("pick", {})):
            for rows in b.get("lines", {}).values():
                for it in rows if isinstance(rows, list) else [rows]:
                    srcs[it["f"][:-4]] = (VO/b["s"], it["o"], it["n"])
                    voices[it["f"][:-4]] = p["voice"]
    catfile = HERE/"catalog.json"
    catalog = json.loads(catfile.read_bytes())
    # Mastered replacements are served as-is, without repacking the other players' audio.
    retakes = {f: row for f, row in catalog["clips"].items() if row["s"].startswith("requests/takes/")}
    retakes.update(build_moments(srcs, voices))
    outcomes, catalog["outcomes"] = build_outcomes(srcs, voices)
    if args.moments_only:
        catalog["clips"] = {f: row for f, row in catalog["clips"].items() if not row["s"].startswith("requests/outcomes-")}
        catalog["clips"].update(retakes)
        catalog["clips"].update(outcomes)
        catfile.write_text(json.dumps(catalog, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
        print(len(MOMENTS), "standalone calls,", len(outcomes), "base outcome lines")
        return
    if args.review:
        approved = {r["mp3"]: r for r in json.loads((args.review/"样音清单.json").read_bytes())}
        sourcepack = bytearray()
        info = {}
        for k, stem in {"pg_open":"pgeorge-open", "pg_seal":"pgeorge-seal", "pg_roll":"pgeorge-roll",
                        "pg_cut":"pgeorge-cut", "nash_open":"nash-open", "nash_pop":"nash-pop"}.items():
            f = stem+".mp3"
            raw = (args.review/f).read_bytes()
            assert hashlib.sha256(raw).hexdigest() == approved[f]["sha256"] and len(raw)%120 == 0
            info[k] = dict(o=len(sourcepack)//120, n=len(raw)//120, t=approved[f]["caption"])
            sourcepack.extend(raw)
        (HERE/"sources.json").write_text(json.dumps(info, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    else:
        info = json.loads((HERE/"sources.json").read_bytes())
        file = VO/catalog["clips"][next(iter(info))+".mp3"]["s"]
        sourcepack = file.read_bytes()[:120*sum(it["n"] for it in info.values())]
    sprite = bytearray(sourcepack)
    for k, it in info.items():
        srcs[k] = (sourcepack, it["o"], it["n"])
        owner = "pgeorge" if k.startswith("pg_") else "nash"
        it["voice"] = voices[k] = manifest["voices"][owner]["voice"]
    for key, (caption, take) in EDITS.items():
        encoded, voice = bake(key, take, srcs, voices)
        info[key] = dict(o=len(sprite)//120, n=len(encoded)//120, t=caption, voice=voice)
        sprite.extend(encoded)
    out = "calls-"+hashlib.sha256(sprite).hexdigest()[:16]+".mp3"
    (HERE/out).write_bytes(sprite)
    catalog["clips"] = {k+".mp3": dict(s="requests/"+out, **it) for k,it in info.items()}
    catalog["clips"].update(retakes)
    catalog["clips"].update(outcomes)
    catfile.write_text(json.dumps(catalog, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    print(out, len(sprite), "bytes,", len(info), "clips")


if __name__ == "__main__":
    main()
