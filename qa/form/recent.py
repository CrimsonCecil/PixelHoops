"""Read the last 14 completed NBA dates, cache only finals and reject incomplete feeds."""
import argparse
import concurrent.futures as futures
import datetime as dt
import json
import subprocess
import time
from collections import Counter, defaultdict
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent
HOST = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/'
FIELDS = 'GP MIN PTS FGM FGA FG3M FG3A FTM FTA OREB DREB AST TOV STL BLK'.split()


def fetch(part):
    # A fresh pipe per attempt prevents partial responses being concatenated.
    for attempt in range(3):
        try:
            raw = subprocess.check_output(['curl', '-fsSL', '--connect-timeout', '12', '--max-time', '45', HOST + part])
            return json.loads(raw)
        except (subprocess.CalledProcessError, json.JSONDecodeError):
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def parse(d, game, year):
    header = d['header']
    require(str(header['id']) == game and header['season']['year'] == year and header['season']['type'] == 2, game)
    teams = d['boxscore']['players']
    require(len(teams) == 2, game)
    result = {}
    for team in teams:
        table = team['statistics'][0]
        minutes = 0
        for row in table['athletes']:
            if row.get('didNotPlay') or not row.get('stats'):
                continue
            key = row['athlete']['id']
            line = dict(zip(table['labels'], row['stats']))
            if line.get('MIN') in (None, '--', 'DNP', ''):
                continue
            values = [1, int(line['MIN'].split(':')[0]), int(line['PTS'])]
            for col in ['FG', '3PT', 'FT']:
                values.extend(int(x) for x in line[col].split('-'))
            values.extend(int(line[c]) for c in ['OREB', 'DREB', 'AST', 'TO', 'STL', 'BLK'])
            require(key not in result and len(values) == len(FIELDS) and min(values) >= 0 and
                    values[2] == 2*values[3]+values[5]+values[7] and
                    all(values[i] <= values[i+1] for i in (3,5,7)), 'Invalid box score ' + game)
            result[key] = values
            minutes += values[1]
        require(225 <= minutes <= 400, 'Incomplete minutes ' + game)
    return result


def collect(end, cache, year):
    cache.mkdir(parents=True, exist_ok=True)
    days = [(end-dt.timedelta(days=i)).strftime('%Y%m%d') for i in reversed(range(14))]
    def board(day):
        data = fetch('scoreboard?dates=' + day)
        require(data['leagues'][0]['abbreviation'] == 'NBA', day)
        games = []
        for e in data['events']:
            if e['season']['type'] != 2 or e['season']['year'] != year:
                continue
            status = e['status']['type']
            if status['name'] in ('STATUS_POSTPONED', 'STATUS_CANCELED'):
                continue
            require(status['completed'] and e['id'].isdigit(), 'Not final ' + e['id'])
            games.append(e['id'])
        return games
    def totals(game):
        path = cache/(game+'.json')
        d = json.loads(path.read_text()) if path.exists() else fetch('summary?event=' + game)
        result = parse(d, game, year)
        if not path.exists():
            temp = path.with_suffix('.part')
            temp.write_text(json.dumps(d, separators=(',', ':')))
            temp.replace(path)
        return result
    sums = defaultdict(Counter)
    with futures.ThreadPoolExecutor(max_workers=4) as pool:
        schedule = dict(zip(days, pool.map(board, days)))
        games = [g for items in schedule.values() for g in items]
        require(len(set(games)) == len(games) and len(games) >= 30, 'Incomplete schedule or off-season')
        print(len(games), 'finals', schedule, flush=True)
        for box in pool.map(totals, games):
            for player, stats in box.items():
                sums[player].update(dict(zip(FIELDS,stats)))
    return dict(end=str(end), year=year, schedule=schedule, fields=FIELDS,
                totals={key:[sums[key][f] for f in FIELDS] for key in sorted(sums)})


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--end', type=dt.date.fromisoformat, default=dt.datetime.now(ZoneInfo('America/New_York')).date()-dt.timedelta(days=1))
    parser.add_argument('--cache', type=Path, default=Path.home()/'.cache/pixelhoops/box')
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--season', type=int, default=2027)
    args = parser.parse_args()
    data = collect(args.end, args.cache, args.season)
    args.output.write_text(json.dumps(data,separators=(',',':'))+'\n')
    print(len(data['totals']), 'players')
