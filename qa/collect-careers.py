"""保存 ESPN 的 NBA 数据、NBA 官方球员档案的荣誉次数。

运行 python qa/collect-careers.py，核对输出人数与赛季，提交更新后的快照。
"""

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
    if filters.get('seasontype') != str(split) or filters.get('league', 'nba') != 'nba':
        raise ValueError('NBA split did not match the requested view')
    cats = {x['name']: x for x in raw['categories']}
    if not cats:
        return {'career': None, 'seasons': []}
    avg, total = cats['averages'], cats['totals']
    rows = avg['statistics']
    if not rows:
        return {'career': None, 'seasons': []}
    totals = {identifier(r): r for r in total['statistics']}
    if not (len(totals) == len(rows) == len(total['statistics'])):
        raise ValueError('Unexpected season rows')
    years = Counter(row['season']['year'] for row in rows)
    seasons = []
    for row in rows:
        yy, _, slug = identifier(row)
        code = TEAM_HISTORY.get(slug) or raw['teams'].get(slug, {}).get('abbreviation')
        if not code:
            code = '合计' if years[row['season']['year']] > 1 else '—'
        stats = row_stats(dict(zip(avg['labels'], row['stats'])), dict(zip(total['labels'], totals[identifier(row)]['stats'])))
        if stats['gp']:
            seasons.append({'year': yy, 'season': f'{yy - 1}-{yy % 100:02d}', 'team': LOOKUP.get(code, code), **stats})
    career = row_stats(dict(zip(avg['labels'], avg['totals'])), dict(zip(total['labels'], total['totals'])))
    if not (career['gp'] and seasons and all(career['gp'] >= row['gp'] for row in seasons)):
        raise ValueError('Missing or inconsistent career totals')
    return {'career': career, 'seasons': sorted(seasons, key=lambda row: row['year'], reverse=True)}


def collect(item):
    key, (nba_id, slug, espn_id) = item
    nba_url = f'https://www.nba.com/player/{nba_id}/{slug}'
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


if __name__ == '__main__':
    date = datetime.now(timezone(timedelta(hours=8)))
    out = Path(__file__).resolve().parents[1] / 'js' / 'career-data.js'
    players = {}
    if out.is_file():
        # 保留其他来源已经核对的赛季；默认采集仅刷新 PLAYERS 里的球员。
        previous = out.read_text(encoding='utf-8').split('    players: {\n', 1)[1].rsplit('\n    }', 1)[0]
        players = json.loads('{' + previous + '}')
    with ThreadPoolExecutor(max_workers=6) as pool:
        refreshed = dict(pool.map(collect, PLAYERS.items()))
    players.update(refreshed)
    rows = ',\n'.join(f'      {json.dumps(key)}: {json.dumps(p, ensure_ascii=True, separators=(",", ":"))}' for key, p in players.items())
    out.write_text('// PIXEL HOOPS - NBA career data (generated by qa/collect-careers.py).\n'
                   '(function () {\n  const PH = (window.PH = window.PH || {});\n  PH.careerData = {\n' +
                   f'    captured: "{date.date().isoformat()}",\n    season: {date.year + (date.month >= 9)},\n    players: {{\n{rows}\n    }}\n  }};\n}})();\n', encoding='utf-8')
    for key, p in refreshed.items():
        print(key, p['en'], 'GP', p['regular']['career']['gp'], 'awards', len(p['awards']))
