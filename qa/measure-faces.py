"""用 PlayerFormLab 的眼距坐标系测量名单。定妆照和逐点数据只留在实验室缓存。"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
from pathlib import Path
import subprocess
from urllib.request import urlopen

import cv2
import mediapipe as mp
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
# 名单中缺少编号的历史球员及新秀，按官方球员页核对。
EXTRA_NBA = {
    'rafaelcastro': 1643572, 'barkley': 787, 'tmac': 1503, 'iverson': 947,
    'carter': 1713, 'mutombo': 87, 'rallen': 951, 'nash': 959, 'ginobili': 1938,
    'rodman': 23, 'bwallace': 1112, 'rip': 1888,
}
COLLEGE = {
    'johnukomadu': 'ekusports.com/images/2023/8/16/Ukomadu_John__2023-24_Web_.jpg',
    'jadenakins': 'msuspartans.com/images/2024/10/12/Akins_Jaden_2425_HoHCr.jpg',
}


def roster():
    script = r"""
    global.window = global;
    for (const n of ['tune','ptype','render','roster','measurements','r5','game','career-data']) require('./js/'+n+'.js');
    const season = require('./qa/form/season.json');
    console.log(JSON.stringify(PH.game.ROSTER.map(key => {
      const career = PH.careerData.players[key], s = season[key];
      const nba = s?.[2] || +career?.nba?.match(/player\/(\d+)/)?.[1];
      const espn = s?.[1] || +career?.espn?.match(/id\/(\d+)/)?.[1];
      return [key, nba, espn];
    })));
    """
    return json.loads(subprocess.check_output(['node', '-e', script], cwd=ROOT))


def candidates(row, lab):
    key, nba, espn = row
    nba = nba or EXTRA_NBA.get(key)
    espn = espn or {'kidd': 429, 'rip': 294}.get(key)
    work = lab/'work'/'hoops'
    real = lab/'work'/'real'
    if key in COLLEGE:
        path = COLLEGE[key]
        yield 'https://dxbhsrqyrr690.cloudfront.net/sidearm.nextgen.sites/'+path, work/('college-'+key+'.jpg')
    if nba:
        local = real/f'{key}-nba-1040.png'
        yield f'https://cdn.nba.com/headshots/nba/latest/1040x760/{nba}.png', local if local.is_file() else work/f'{nba}.png'
    if espn:
        local = real/f'{key}-espn.png'
        yield f'https://a.espncdn.com/i/headshots/nba/players/full/{espn}.png', local if local.is_file() else work/f'espn-{espn}.png'


def fetch(url, path):
    if path.exists():
        return
    try:
        with urlopen(url, timeout=12) as f:
            data = f.read()
        if data.startswith((b'\x89PNG', b'\xff\xd8')) or data[8:12] == b'WEBP':
            path.write_bytes(data)
    except OSError as e:
        print(url, e, flush=True)


def detect(detector, path):
    # 与 PlayerFormLab/tools/compare_faces.py 相同。先消掉缩放、平移及头部横滚。
    image = cv2.imread(str(path), cv2.IMREAD_COLOR_RGB)
    if image is None:
        raise ValueError('无法解码')
    face = detector.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=image))
    if not face.face_landmarks:
        raise ValueError('未检测到面部')
    h, w = image.shape[:2]
    points = np.array([[p.x*w, p.y*h] for p in face.face_landmarks[0]])
    left, right = points[[468, 473]]
    dist = np.linalg.norm(right-left)
    if dist < 60:
        raise ValueError('瞳距分辨率不足')
    axis = (right-left)/dist
    q = (points-(right+left)/2) @ np.array([axis, [-axis[1], axis[0]]]).T / dist
    if abs(q[1, 0]) > .30 or abs(q[152, 0]) > .32 or not 1.2 < q[152, 1] < 2.4:
        raise ValueError('转角或俯仰过大')
    return q


def measurements(q):
    # 对应 fit_roster.py 的 pack()。相对宽度均除以颧宽，纵向相对位置以眼到颏为 1。
    x, y = q.T
    left = [234, 93, 132, 58, 172, 136, 150, 149, 176, 148, 152]
    right = [454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152]
    widths, chin = x[right]-x[left], y[152]
    w = widths[0]
    depths = (y[left]+y[right])/(2*chin)
    jaw = np.interp([.45, .68, .85, .95], depths, widths/w)
    values = [
        w/(chin-y[10]), -y[10]/(chin-y[10]), 1/w, (x[133]-x[33]+x[263]-x[362])/(2*w),
        (y[145]-y[159]+y[374]-y[386])/2, -(y[105]+y[334])/2,
        (y[107]+y[336]-y[63]-y[293])/2, y[2]/chin, (x[327]-x[98])/w,
        (y[13]+y[14])/(2*chin), (x[291]-x[61])/w, (y[13]+y[14]-y[61]-y[291])/2,
        *jaw, abs(x[1]),
        # 唇隙、上下唇厚度之和、内外眼角高差、鼻尖到底、左右嘴角高差、眉厚。
        # 这些局部距离按瞳距归一化，不随头宽变化。
        y[14]-y[13], y[17]-y[14]+y[13]-y[0], (y[133]+y[362]-y[33]-y[263])/2,
        y[2]-y[1], y[61]-y[291], (y[52]+y[282]-y[105]-y[334])/2,
    ]
    return np.rint(np.asarray(values)*1000).astype(int).tolist()


def models(lab):
    """提取 V4 模型的正侧身比例和三视图额角、鼻尖相对于眼窝的前突量。"""
    bodies = json.loads((lab/'metrics/body.json').read_text())
    contours = json.loads((lab/'references/outlines.json').read_text())
    out = {}
    for key, versions in bodies.items():
        b = versions['v4']
        front, _, side = contours[key]
        ftop = min(y for _, y in front['top'])
        fheight = max(y for _, y in front['jaw'])-ftop
        top = min(y for _, y in side['top'])
        height = max(y for _, y in side['jaw'])-top
        x, y = np.asarray(side['left']).T
        orbit = np.interp(.50, (y-top)/height, x)
        tip = min(x[(y-top > height*.55) & (y-top < height*.69)])
        shape = {k: b[k] for k in ('height', 'heads', 'headWidth', 'shoulder', 'chest', 'waist',
                                    'chestDepth', 'waistDepth', 'upper', 'thigh', 'calf', 'knee')}
        shape['nose'] = round(float((orbit-tip)/height), 3)
        if 'hairline' in front:
            x, y = np.asarray(front['hairline']).T
            line = np.interp([.11, .24, .38, .50, .62, .76, .89], (x-x.min())/np.ptp(x), (y-ftop)/fheight)
            shape['hairline'] = line.round(3).tolist()
        out[key] = shape
    return out


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--lab', type=Path, default=ROOT.parent/'PlayerFormLab')
    p.add_argument('--fetch', action='store_true', help='按名单编号补充缺失的公开照片')
    opt = p.parse_args()
    lab = opt.lab.resolve()
    work = lab/'work'/'hoops'
    work.mkdir(parents=True, exist_ok=True)
    rows = roster()
    sources = {r[0]: list(candidates(r, lab)) for r in rows}
    if opt.fetch:
        with ThreadPoolExecutor(6) as pool:
            list(pool.map(lambda pairs: fetch(*pairs[0]), (v for v in sources.values() if v)))
    vision = mp.tasks.vision
    options = vision.FaceLandmarkerOptions(
        base_options=mp.tasks.BaseOptions(model_asset_path=str(lab/'work'/'face.task')),
        num_faces=1, min_face_detection_confidence=.30, min_face_presence_confidence=.28)
    results, faces, seen = {}, {}, {}
    with vision.FaceLandmarker.create_from_options(options) as detector:
        for key, pairs in sources.items():
            for i, (url, path) in enumerate(pairs):
                if opt.fetch and i:
                    fetch(url, path)
                if not path.exists():
                    continue
                try:
                    q = detect(detector, path)
                except (RuntimeError, ValueError) as e:
                    print(key, path.name, e)
                    continue
                digest = sha256(path.read_bytes()).hexdigest()
                if digest in seen:
                    raise ValueError(f'重复照片 {key} 和 {seen[digest]}，请核对编号')
                seen[digest] = key
                results[key] = dict(url=url, sha256=digest, points=q.round(4).tolist())
                faces[key] = measurements(q)
                break
    missing = set(sources)-set(faces)
    print('测得', len(faces), '无正脸', sorted(missing))
    if missing-{'erving'}:
        raise ValueError('缺少参考，请检查缓存。保留已有参数。')
    (work/'measured.json').write_text(json.dumps(results, separators=(',', ':')))
    target = ROOT/'qa'/'face-measurements.json'
    # 每人一行，方便复查增量。
    lines = [f'    "{k}": {json.dumps(faces[k], separators=(",", ":"))}' for k in sorted(faces)]
    target.write_text('{\n  "models": '+json.dumps(models(lab), sort_keys=True)+',\n  "faces": {\n'+',\n'.join(lines)+'\n  }\n}\n')


if __name__ == '__main__':
    main()
