"""Daily validated NBA window and weekly atomic release. Run as the game service user."""
import argparse
import datetime as dt
import fcntl
import json
import os
import subprocess
from collections import Counter, defaultdict
from pathlib import Path
from tempfile import NamedTemporaryFile
from zoneinfo import ZoneInfo

import build
import recent

HERE = Path(__file__).resolve().parent
SHANGHAI = ZoneInfo('Asia/Shanghai')
NY = ZoneInfo('America/New_York')


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def replace(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=path.parent, delete=False) as out:
        tmp = Path(out.name)
        try:
            out.write(data)
            out.flush()
            os.fsync(out.fileno())
            tmp.replace(path)
        finally:
            tmp.unlink(missing_ok=True)


def encode(data):
    return (json.dumps(data, separators=(',', ':'), allow_nan=False)+'\n').encode()


def due(now):
    # Latest Monday 18:00 in China, including delayed startup after a reboot.
    d = (now.astimezone(SHANGHAI) - dt.timedelta(hours=18)).date()
    return d - dt.timedelta(days=d.weekday()+1)


def check_window(window, end):
    if window['end'] != str(end):
        raise ValueError('Window date does not match the scheduled release')
    _, rows = build.compile_data(window)
    if not 30 <= sum(map(len, window['schedule'].values())) <= 240:
        raise ValueError('Unexpected number of games')
    if sum(bool(row[2]) for row in rows.values()) < 1:
        raise ValueError('No usable performance signal')
    return rows


def collect(folder, now):
    end = now.astimezone(NY).date() - dt.timedelta(days=1)
    window = recent.collect(end, folder/'box', 2027)
    check_window(window, end)
    incoming = folder/'pending.json'
    if incoming.exists():
        prior = read(incoming)
        if prior['end'] > window['end']:
            raise ValueError('Older than the latest collection')
        for day, games in window['schedule'].items():
            known = prior['schedule'].get(day, [])
            if not set(known).issubset(games):
                raise ValueError('Missing previously completed games on ' + day)
    replace(incoming, encode(window))
    print('Collected through', end, 'players', len(window['totals']))


def game_ids(window):
    return [g for games in window['schedule'].values() for g in games]


def new_totals(window, cache, cutoff, seen):
    """Reconcile cached finals with the validated window before counting new games."""
    all_games, fresh = defaultdict(Counter), defaultdict(Counter)
    for day, games in window['schedule'].items():
        for game in games:
            new = day > cutoff.replace('-', '') and game not in seen
            box = recent.parse(read(cache/(game+'.json')), game, window['year'])
            for pid, row in box.items():
                counts = dict(enumerate(row))
                all_games[pid].update(counts)
                if new:
                    fresh[pid].update(counts)

    def rows(totals):
        return {pid:[counts[i] for i in range(len(recent.FIELDS))] for pid,counts in totals.items()}
    if rows(all_games) != window['totals']:
        raise ValueError('Cached games do not match the collected window')
    return rows(fresh)


def snapshot(window, end, before, cache=None):
    rows = check_window(window, end)
    ids = game_ids(window)
    if before is None:
        return dict(schema=1, base=read(HERE/'season.json')['date'], end=str(end),
                    games=len(ids), players=rows, previousEnd=None, previous={})
    prior_ids = game_ids(read(HERE/'window.json')) if before['schema']==1 else before['gameIds']
    if len(set(prior_ids)) != before['games']:
        raise ValueError('Incomplete previous schedule')
    fresh = new_totals(window, cache, before['end'], set(prior_ids))
    _, evidence = build.compile_data(window, fresh_totals=fresh)
    # The roster engine knows the on-card scale and position-specific floors.
    data = encode(dict(before=before, end=str(end), gameIds=ids, evidence=evidence))
    result = subprocess.run(['node',str(HERE/'advance.cjs')], input=data, check=True,
                            stdout=subprocess.PIPE, timeout=45)
    return json.loads(result.stdout)


def release(folder, now, seed=False, preview=False):
    target = folder/'current.json'
    baked = read(HERE/'window.json')
    first = snapshot(baked, baked['end'], None)
    previous = read(target) if target.exists() else first
    if (previous['base'] != first['base'] or previous['schema'] not in (1,2)
            or previous['end'] < first['end'] or (previous['schema']==1 and previous != first)):
        raise ValueError('Review changed season or roster basis before publishing')
    if seed:
        if target.exists():
            print('Already initialized', previous['end'])
            return
        issue = first
    else:
        end = due(now)
        if str(end) <= previous['end']:
            print('Already current through', previous['end'])
            return
        issue = snapshot(read(folder/'pending.json'), end, previous, folder/'box')
    data = encode(issue)
    report = subprocess.run(['node',str(HERE/'report.cjs')], input=data, check=True,
                            stdout=subprocess.PIPE, timeout=45).stdout
    if preview:
        print(report.decode()[:360])
        return
    if target.exists():
        replace(folder/'archive'/(previous['end']+'.json'), encode(previous))
    replace(folder/'reports'/(issue['end']+'.md'), report)
    # Only this file is served. An incomplete run never exposes partial game data.
    replace(target, data)
    print('Published', issue['end'], 'games', issue['games'], 'players', len(issue['players']))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=['collect','seed','publish'])
    parser.add_argument('--dir', type=Path, required=True)
    parser.add_argument('--preview', action='store_true')
    args = parser.parse_args()
    args.dir.mkdir(parents=True, exist_ok=True)
    with (args.dir/'.job.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        now = dt.datetime.now(SHANGHAI)
        if args.action == 'collect':
            collect(args.dir, now)
        else:
            release(args.dir, now, args.action == 'seed', args.preview)


if __name__ == '__main__':
    main()
