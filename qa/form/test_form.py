import copy
import json
import unittest
from pathlib import Path

import build


class FormTests(unittest.TestCase):
    def setUp(self):
        self.window = json.loads(Path(__file__).with_name('window.json').read_text())
        self.ref = dict.fromkeys(self.window['fields'], 0)
        self.ref.update(GP=10, MIN=300, FGA=100, FGM=50, FG3A=45, FG3M=15)
        self.hot = dict(self.ref, FG3M=45, FGM=80, AST=80, OREB=90)

    def test_minimum_sample(self):
        for gp, minutes in [(0, 0), (2, 64), (4, 47)]:
            self.assertEqual(build.recent_changes(self.ref, dict(self.hot, GP=gp, MIN=minutes)), {})
        self.assertEqual(build.recent_changes(dict(self.ref, MIN=89), self.hot), {})
        self.assertEqual(build.recent_changes(self.ref, self.ref), {})

    def test_limits(self):
        change = build.recent_changes(self.ref, self.hot)
        self.assertEqual(change, {'three': 2, 'oreb': 2, 'pac': 2})
        self.assertEqual(build.recent_changes(self.hot, self.ref), {k: -v for k,v in change.items()})
        self.assertNotIn('three', build.recent_changes(self.ref, dict(self.hot, FG3A=9, FG3M=9)))
        self.assertEqual(build.recent_changes(self.ref, dict(self.hot, FG3A=23, FG3M=23))['three'], 1)

    def test_independent_evidence(self):
        directions = build.weekly_directions
        self.assertEqual(directions(self.ref,self.hot,self.hot)['three'], 1)
        self.assertEqual(directions(self.hot,self.ref,self.ref)['three'], -1)
        self.assertEqual(directions(self.ref,self.ref,self.ref)['three'], 0)
        self.assertNotIn('three', directions(self.ref,self.hot,self.ref))
        self.assertNotIn('three', directions(self.ref,self.hot,dict(self.ref,FG3M=0)))
        self.assertNotIn('three', directions(self.ref,self.hot,dict(self.hot,FG3A=4,FG3M=4)))
        self.assertNotIn('three', directions(self.ref,dict(self.hot,FG3A=9,FG3M=9),self.hot))
        self.assertEqual(directions(self.ref,self.hot,dict(self.hot,MIN=15)), {})
        self.assertEqual(directions(self.ref,dict(self.hot,GP=2),self.hot), {})

    def test_fail_closed(self):
        build.compile_data(self.window)
        for kind in ['duplicate', 'missing', 'points', 'minutes', 'empty', 'season']:
            w = copy.deepcopy(self.window)
            day = next(d for d, games in w['schedule'].items() if games)
            if kind == 'duplicate':
                w['schedule'][day].append(w['schedule'][day][0])
            elif kind == 'missing':
                del w['schedule'][day]
            elif kind == 'empty':
                w['totals'].clear()
            elif kind == 'season':
                w['year'] += 1
            else:
                next(iter(w['totals'].values()))[2 if kind == 'points' else 1] += 2000
            with self.assertRaises(ValueError, msg=kind):
                build.compile_data(w)


if __name__ == '__main__':
    unittest.main()
