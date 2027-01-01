"""uv run --with duckdb qa/build-charge-samples.py <本地 parquet 目录>
数据 https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/nba_stats_hustle
只用完整常规赛 totals，文件名年份为赛季结束年。每个球员每年只取一次。
"""
import json
from pathlib import Path
import re
import subprocess
import sys
import unicodedata
import duckdb

# 传奇卡、译名/后缀差异和跨年代重名。仅校准身份，不设评分。
aliases = {
    1713:'carter', 1717:'dirk', 1718:'pierce', 1938:'ginobili', 2546:'melo', 2548:'wade',
    201600:'hasikom01', 202694:'hmorrima03', 203493:'hbullore01', 203948:'hobryajo01',
    1626171:'portis', 1627735:'hbaldwwa01', 1626205:'hhuntevi01', 1628475:'hwillima05',
    1628476:'hwaltode01', 1628510:'hwhitean01', 1628249:'hcreekmi01', 1628385:'hgilesha01',
    1628982:'hfrazime01', 1628995:'hknoxke01', 1629053:'hedwarvi01', 1629244:'hreynoca01',
    1626187:'hfrazimi01', 1628968:'hbowenbr02', 1629668:'hnorveza01', 1630214:'htillmxa01',
    1630286:'hscotttr01', 1631219:'hbutlejo01', 1630562:'hhurtma01', 1631257:'hsamueje01',
    1641877:'hmensana01', 1641998:'hjemistr01', 1642385:'hcuiyo01', 1642380:'hbalad01',
    1630314:'brandonwilliams', 1631466:'hwillije02', 1631098:'hdavisjo06', 1628994:'hkingge03',
    1628455:'hjamesmi02', 2399:'hdunlemi02', 201945:'hhendege02', 202130:'hwillire02'
}

def norm(s):
    return re.sub('[^a-z0-9]', '', unicodedata.normalize('NFD', s or '').lower())

root = Path(__file__).resolve().parents[1]
cards = json.loads(subprocess.check_output(['node', '-e', """
require('./qa/brain-patience.cjs');
console.log(JSON.stringify(Object.values(PH.game.ARCH).map(a=>[a.key,a.en||PH.RX.directory[a.key]?.[0],a.peakYear])));
"""], cwd=root))
valid = {k for k, _, _ in cards}
names = {}
for k, name, year in cards:
    if name and (not year or int(year) >= 2000):
        names.setdefault(norm(name), set()).add(k)
totals = {}
for year in range(2017, 2027):
    path = Path(sys.argv[1]) / f'leaguehustlestatsplayer_regular-season_totals_{year}.parquet'
    seen = set()
    for season, pid, name, mins, count in duckdb.read_parquet(str(path)).project(
            'season,player_id,player_name,min,charges_drawn').fetchall():
        pid = int(pid)
        assert int(season) == year and pid not in seen and mins >= 0 and count >= 0
        seen.add(pid)
        keys = {aliases[pid]} if pid in aliases else names.get(norm(name), set())
        assert len(keys) == 1, (pid, name, keys)
        key = next(iter(keys))
        row = totals.setdefault(key, [pid, 0, 0])
        assert key in valid and row[0] == pid, (pid, name, key)
        row[1] += int(mins)
        row[2] += int(count)
print(len(totals), sum(v[1] for v in totals.values()), sum(v[2] for v in totals.values()))
target = root / 'js/roster.js'
marker = '// NBA Hustle 2016–17 至 2025–26 常规赛 [NBA ID, 分钟, Charges Drawn]，由 qa/build-charge-samples.py 生成。'
rows = [f'  "{k}":{json.dumps(totals[k], separators=(",",":"))}' for k in sorted(totals)]
prefix, found, rest = target.read_text().partition(marker)
suffix = '\n'
if found:
    assert rest.startswith('\nwindow.PH.RX.chargeSamples = {\n')
    _, end, suffix = rest.partition('\n};')
    assert end
target.write_text(prefix.rstrip() + '\n\n' + marker + '\nwindow.PH.RX.chargeSamples = {\n' +
                  ',\n'.join(rows) + '\n};' + suffix)
