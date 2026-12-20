"""保存 ESPN 的 NBA 数据、NBA 官方球员档案的荣誉次数。

运行 python qa/collect-careers.py，核对输出人数与赛季，提交更新后的快照。
"""

import argparse
import json
import re
import unicodedata
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.request import Request, urlopen


# 游戏 key -> (NBA ID 与 slug, ESPN ID)。覆盖默认 3V3 阵容和几个补充样例。
PLAYERS = {
    'curry': (201939, 'stephen-curry', 3975),
    'lebron': (2544, 'lebron-james', 1966),
    'jokic': (203999, 'nikola-jokic', 3112335),
    'edwards': (1630162, 'anthony-edwards', 4594268),
    'durant': (201142, 'kevin-durant', 3202),
    'giannis': (203507, 'giannis-antetokounmpo', 3032977),
    'ijackson': (1630543, 'isaiah-jackson', 4432170),
    'yao': (2397, 'yao-ming', 1722),
    'kobe': (977, 'kobe-bryant', 110),
    'shaq': (406, 'shaquille-oneal', 614),
    'wemby': (1641705, 'victor-wembanyama', 5104157),
    'luka': (1629029, 'luka-doncic', 3945274),
}
LEGENDS = {
    'barkley': (787, 'charles-barkley', 37),
    'tmac': (1503, 'tracy-mcgrady', 532),
    'iverson': (947, 'allen-iverson', 366),
    'carter': (1713, 'vince-carter', 136),
    'mutombo': (87, 'dikembe-mutombo', 588),
    'rallen': (951, 'ray-allen', 9),
    'nash': (959, 'steve-nash', 592),
    'ginobili': (1938, 'manu-ginobili', 272),
    'rodman': (23, 'dennis-rodman', 726),
    'bwallace': (1112, 'ben-wallace', 885),
    'rip': (1888, 'richard-hamilton', 294),
}
ESPN = 'https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes/'
LOOKUP = {'GS': 'GSW', 'NO': 'NOP', 'NY': 'NYK', 'SA': 'SAS', 'WSH': 'WAS', 'UTAH': 'UTA'}
TEAM_HISTORY = {'seattle-supersonics': 'SEA', 'new-jersey-nets': 'NJN', 'new-orleans-hornets': 'NOH'}
FIELDS = ('GP', 'PTS', 'REB', 'AST', 'STL', 'BLK', 'FG%', '3P%', 'FT%')


def read(url):
    req = Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    with urlopen(req, timeout=9) as res:
        return res.read().decode('utf-8')


def normal(name):
    chars = unicodedata.normalize('NFKD', name).lower()
    return re.sub('[^a-z]', '', chars)


def number(raw):
    try:
        n = float(raw.replace(',', '').replace('%', ''))
        return int(n) if n.is_integer() else n
    except (AttributeError, ValueError, OverflowError):
        return None


def row_stats(avg, total):
    out = {'gp': number(avg['GP']), 'avg': {}, 'total': {}}
    for label in FIELDS[1:]:
        if label.endswith('%'):
            pair = {'FG%': 'FG', '3P%': '3PT', 'FT%': 'FT'}[label]
            attempts = number(total.get(pair, '').split('-')[-1])
            value = number(total.get(label)) if attempts else None
            out['avg'][label] = out['total'][label] = value
        else:
            out['avg'][label] = number(avg.get(label))
            out['total'][label] = number(total.get(label))
    return out


def identifier(row):
    return int(row['season']['year']), row.get('teamId'), row.get('teamSlug')


def read_split(espn_id, split):
    raw = json.loads(read(f'{ESPN}{espn_id}/stats?seasontype={split}'))
    filters = {x['name']: x['value'] for x in raw['filters']}
    # 没有季后赛记录时 ESPN 会返回常规赛，必须核对选项后才能认定为空。
    options = next((f.get('options', []) for f in raw['filters'] if f['name'] == 'seasontype'), [])
    if split == 3 and filters.get('seasontype') == '2' and filters.get('league') == 'nba' and \
            {str(x['value']) for x in options} == {'2'}:
        return {'career': None, 'seasons': []}
    if filters.get('seasontype') != str(split) or filters.get('league', 'nba') != 'nba':
        raise ValueError('NBA split did not match the requested view')
    cats = {x['name']: x for x in raw['categories']}
    if not cats:
        return {'career': None, 'seasons': []}
    avg, total = cats['averages'], cats.get('totals', {'labels': [], 'statistics': [], 'totals': []})
    rows = avg['statistics']
    if not rows:
        return {'career': None, 'seasons': []}
    totals = {identifier(r): r for r in total['statistics']}
    if len(totals) != len(total['statistics']) or not totals.keys() <= {identifier(r) for r in rows}:
        raise ValueError('Unexpected season rows')
    years = Counter(row['season']['year'] for row in rows)
    seasons = []
    for row in rows:
        yy, _, slug = identifier(row)
        code = TEAM_HISTORY.get(slug) or raw['teams'].get(slug, {}).get('abbreviation')
        if not code:
            code = '合计' if years[row['season']['year']] > 1 else '—'
        # 仅有场均的赛季不反推总数与出手次数，缺项在表格中显示为横线。
        recorded = totals.get(identifier(row), {}).get('stats', [])
        stats = row_stats(dict(zip(avg['labels'], row['stats'])), dict(zip(total['labels'], recorded)))
        if stats['gp']:
            seasons.append({'year': yy, 'season': f'{yy - 1}-{yy % 100:02d}', 'team': LOOKUP.get(code, code), **stats})
    career = row_stats(dict(zip(avg['labels'], avg['totals'])), dict(zip(total['labels'], total['totals'])))
    if not (career['gp'] and seasons and all(career['gp'] >= row['gp'] for row in seasons)):
        raise ValueError('Missing or inconsistent career totals')
    return {'career': career, 'seasons': sorted(seasons, key=lambda row: row['year'], reverse=True)}


def collect(item):
    key, (nba_id, slug, espn_id) = item
    nba_url = f'https://www.nba.com/player/{nba_id}/{slug}'
    if nba_id is None:
        raise ValueError('Missing NBA ID')
    html = read(nba_url)
    props = re.search(r'<script id="__NEXT_DATA__" type="application/json">(.*?)</script>', html, re.S)
    nba = json.loads(props.group(1))['props']['pageProps']['player']
    info = nba['info']
    espn = json.loads(read(f'{ESPN}{espn_id}'))['athlete']
    if int(info['PERSON_ID']) != nba_id or int(espn['id']) != espn_id or normal(info['DISPLAY_FIRST_LAST']) != normal(espn['displayName']):
        raise ValueError(f'Player identity mismatch for {key}')
    awards = [[a['name'], int(a['count'])] for a in nba['awards'] if int(a['count']) > 0]
    return key, {
        'en': info['DISPLAY_FIRST_LAST'], 'active': espn.get('active') is True,
        'nba': nba_url, 'espn': f'https://www.espn.com/nba/player/stats/_/id/{espn_id}/{slug}',
        'awards': awards, 'regular': read_split(espn_id, 2), 'postseason': read_split(espn_id, 3),
    }


def espn_only(item, expected):
    # 联盟主页还未收录时，仅使用通过名单姓名和 ESPN ID 双重校验的赛季资料。
    _, (_, slug, espn_id) = item
    athlete = json.loads(read(f'{ESPN}{espn_id}'))['athlete']
    if int(athlete['id']) != espn_id or normal(athlete['displayName']) != normal(expected):
        raise ValueError('ESPN identity mismatch')
    regular = read_split(espn_id, 2)
    if not regular['career']:
        raise ValueError('No NBA seasons')
    return {
        'en': athlete['displayName'], 'active': athlete.get('active') is True,
        'espn': f'https://www.espn.com/nba/player/stats/_/id/{espn_id}/{slug}',
        'awards': [], 'regular': regular, 'postseason': read_split(espn_id, 3),
    }


def fill_roster(players, cache, date):
    roster = json.loads(Path(__file__).with_name('form').joinpath('season.json').read_text(encoding='utf8'))
    jobs = {**PLAYERS, **LEGENDS}
    for key, row in roster.items():
        if key in ('columns', 'fields', 'date'):
            continue
        name, espn, nba = row[:3]
        ascii_name = unicodedata.normalize('NFKD', name).encode('ascii', 'ignore').decode()
        slug = re.sub('[^a-z0-9]+', '-', ascii_name.lower()).strip('-')
        jobs[key] = nba, slug, espn

    if cache:
        cache.mkdir(exist_ok=True, parents=True)

    def fetch(key):
        path = cache / (key + '.json') if cache else None
        try:
            if path and path.exists():
                p = json.loads(path.read_text(encoding='utf8'))
            else:
                try:
                    _, p = collect((key, jobs[key]))
                except (OSError, ValueError, KeyError, TypeError):
                    if key not in roster:
                        raise
                    p = espn_only((key, jobs[key]), roster[key][0])
                p['captured'] = date
            if not p['regular']['career']:
                raise ValueError('No regular season data')
            if key in roster and normal(p['en']) != normal(roster[key][0]):
                raise ValueError('Roster identity mismatch')
            if path and not path.exists():
                path.write_text(json.dumps(p), encoding='utf8')
            return key, p
        except (OSError, ValueError, KeyError, TypeError) as e:
            print('Skipped', key, str(e)[:100])
            return key, None

    with ThreadPoolExecutor(max_workers=5) as pool:
        return {k: p for k, p in pool.map(fetch, sorted(jobs.keys() - players.keys())) if p}


if __name__ == '__main__':
    cli = argparse.ArgumentParser()
    cli.add_argument('--fill-roster', action='store_true', help='按名单补齐未收录的球员，保留已有快照')
    cli.add_argument('--cache', type=Path, help='存放已核对的单人快照，允许中断后续采')
    args = cli.parse_args()
    date = datetime.now(timezone(timedelta(hours=8)))
    out = Path(__file__).resolve().parents[1] / 'js' / 'career-data.js'
    players = {}
    if out.is_file():
        # 保留其他来源已经核对的赛季；默认采集仅刷新 PLAYERS 里的球员。
        old = out.read_text(encoding='utf-8')
        previous = old.split('    players: {\n', 1)[1].rsplit('\n    }', 1)[0]
        players = json.loads('{' + previous + '}')
    if args.fill_roster:
        refreshed = fill_roster(players, args.cache, date.date().isoformat())
    else:
        with ThreadPoolExecutor(max_workers=6) as pool:
            refreshed = dict(pool.map(collect, PLAYERS.items()))
    for p in players.values():
        p.setdefault('captured', re.search(r'captured: "([0-9-]+)"', old)[1])
    players.update(refreshed)
    rows = ',\n'.join(f'      {json.dumps(key)}: {json.dumps(p, ensure_ascii=True, separators=(",", ":"))}' for key, p in players.items())
    out.write_text('// PIXEL HOOPS - NBA career data (generated by qa/collect-careers.py).\n'
                   '(function () {\n  const PH = (window.PH = window.PH || {});\n  PH.careerData = {\n' +
                   f'    captured: "{date.date().isoformat()}",\n    season: {date.year + (date.month >= 9)},\n    players: {{\n{rows}\n    }}\n  }};\n}})();\n', encoding='utf-8')
    for key, p in refreshed.items():
        print(key, 'GP', p['regular']['career']['gp'], 'awards', len(p['awards']))
