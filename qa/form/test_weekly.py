import datetime as dt
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import weekly


class WeeklyTests(unittest.TestCase):
    def test_overlap(self):
        # A rescheduled game with an already used ID must not count a second time.
        schedule = {'20261211':['1'], '20261212':['2','3']}
        fields = len(weekly.recent.FIELDS)
        window = dict(schedule=schedule, totals={'p':[3]*fields}, year=2027)
        with tempfile.TemporaryDirectory() as folder, patch.object(weekly.recent,'parse',return_value={'p':[1]*fields}):
            cache = Path(folder)
            for game in ('1','2','3'):
                (cache/(game+'.json')).write_text('{}')
            self.assertEqual(weekly.new_totals(window,cache,'2026-12-11',{'2'}),{'p':[1]*fields})
            self.assertEqual(weekly.new_totals(window,cache,'2026-12-11',{'2','3'}),{})
            window['totals']['p'][0] += 1
            with self.assertRaises(ValueError):
                weekly.new_totals(window,cache,'2026-12-11',set())

    def test_clocks(self):
        t = dt.datetime(2026, 12, 14, 18, tzinfo=weekly.SHANGHAI)
        self.assertEqual(str(weekly.due(t)), '2026-12-13')
        self.assertEqual(str(weekly.due(t-dt.timedelta(seconds=1))), '2026-12-06')
        self.assertEqual(str(weekly.due(t+dt.timedelta(days=2))), '2026-12-13')
        with tempfile.TemporaryDirectory() as folder, patch.object(weekly.recent,'collect',side_effect=ValueError) as fetch:
            with self.assertRaises(ValueError):
                weekly.collect(Path(folder),t-dt.timedelta(hours=2))
            self.assertEqual(str(fetch.call_args.args[0]),'2026-12-13')

    def test_atomic_release(self):
        roster = [weekly.HERE/'season.json', weekly.build.JS/'roster.js']
        original = {path: path.read_bytes() for path in roster}
        now = dt.datetime(2026, 12, 14, 18, tzinfo=weekly.SHANGHAI)
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            target, pending = root/'current.json', root/'pending.json'
            weekly.release(root, now, seed=True)
            old = target.read_bytes()
            window = weekly.read(weekly.HERE/'window.json')
            pending.write_bytes(weekly.encode(window))
            with self.assertRaises(ValueError):
                weekly.release(root, now)
            self.assertEqual(old,target.read_bytes())
            # Synthetic next window only in a disposable directory.
            window['end'] = '2026-12-13'
            window['schedule'] = {(dt.datetime.strptime(k,'%Y%m%d')+dt.timedelta(days=2)).strftime('%Y%m%d'):v
                                  for k,v in window['schedule'].items()}
            season = weekly.read(weekly.HERE/'season.json')
            player = str(season['jokic'][season['columns'].index('espn')])
            del window['totals'][player]
            pending.write_bytes(weekly.encode(window))
            with self.assertRaises(FileNotFoundError):
                weekly.release(root,now)  # missing box data
            with patch.object(weekly,'new_totals',return_value=window['totals']):
                with patch.object(weekly.subprocess,'run',side_effect=RuntimeError):
                    with self.assertRaises(RuntimeError):
                        weekly.release(root, now)
                self.assertEqual(old,target.read_bytes())
                weekly.release(root,now)
            published = weekly.read(target)
            self.assertEqual(published['schema'],2)
            self.assertEqual(published['previousEnd'],'2026-12-11')
            self.assertIn('jokic',published['previous'])
            self.assertEqual(published['players']['jokic'],[0,0,published['previous']['jokic']])
            self.assertNotIn('约基奇',(root/'reports/2026-12-13.md').read_text())
            self.assertEqual((root/'archive/2026-12-11.json').read_bytes(),old)
            weekly.release(root,now)
            self.assertEqual(weekly.read(target),published)
            self.assertEqual(len(list((root/'reports').glob('*.md'))),2)
            with self.assertRaises(ValueError):
                weekly.release(root,now+dt.timedelta(days=7))
            self.assertEqual(weekly.read(target),published)
            for path, data in original.items():
                self.assertEqual(path.read_bytes(), data, str(path))


if __name__ == '__main__':
    unittest.main()
