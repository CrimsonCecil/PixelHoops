"""Build the NBA lane drill adjustments from the reviewed snapshot. Requires NumPy."""
import argparse
import csv
import json
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parent
TARGET = ROOT.parents[1] / 'js' / 'r2k.js'
START = '// PH combine adjustments (qa/footwork/build.py)'
END = '// End PH combine adjustments'


def fit(rows, features):
    design = np.array([features(r) for r in rows])
    lane = np.array([float(r['lane']) for r in rows])
    coef, _, rank, _ = np.linalg.lstsq(design, lane, rcond=None)
    if rank != design.shape[1]:
        raise ValueError('Incomplete calibration sample')
    return coef, lane, design @ coef


def adjustments():
    with (ROOT / 'combine.csv').open(encoding='utf-8') as f:
        rows = list(csv.DictReader(f))
    if len({r['key'] for r in rows}) != len(rows):
        raise ValueError('Duplicate player')
    repeats = [r for r in rows if r['previous_lane']]
    coef, _, _ = fit(repeats, lambda r: [1, float(r['prior']), float(r['previous_lane'])])
    # 用复测的条件斜率限制一次体测的权重。保留折返成绩供独立检验。
    reliability = coef[2]
    if not 0 < reliability < 1:
        raise ValueError('Review the repeat measurements')
    result = {}
    for group, cap in [('current', 4), ('history', 3)]:
        pool = [r for r in rows if r['group'] == group]
        # 直线快、年代和身高能解释的部分从绕桩成绩中扣除，只修正意外快慢。
        _, observed, expected = fit(pool, lambda r: [
            1, float(r['prior']), float(r['height_in']) - 78,
            float(r['sprint']), (int(r['year']) - 2015) / 10])
        prior = np.array([int(r['prior']) for r in pool])
        scale = reliability * prior.std() / observed.std()
        change = np.clip(np.rint((expected - observed) * scale), -cap, cap)
        delta = np.clip(prior + change, prior.min(), prior.max()).astype(int) - prior
        result.update((r['key'], int(d)) for r, d in zip(pool, delta))
        print(group, len(pool), 'changed', np.count_nonzero(delta), 'range', delta.min(), delta.max())
    if len(result) != len(rows):
        raise ValueError('Unknown group')
    return {k: d for k, d in sorted(result.items()) if d}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    data = adjustments()
    before, rest = TARGET.read_text(encoding='utf-8').split(START)
    old, after = rest.split(END)
    block = '\n// NBA 联合试训绕桩修正，单位为百分制分数。与 2K 原始表分开保存。\nwindow.PH.combineAgility = ' + json.dumps(data, indent=2) + ';\n'
    if args.check:
        if block != old:
            raise SystemExit('Regenerate the lane drill adjustments')
    else:
        TARGET.write_text(before + START + block + END + after, encoding='utf-8')


if __name__ == '__main__':
    main()
