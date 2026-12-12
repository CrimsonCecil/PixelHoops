"""合并选稿、原画地标和按瞳距归一化的正脸测量。仅生成像素绘制参数。"""
import json
from pathlib import Path
from statistics import median


def fit(slots):
    # A stray grin or an oblique reference should not define the resting face.
    face = [median(col) for col in zip(*(slots[s][:23] for s in 'ABC'))]
    # Make small differences survive pixel rounding. Cap offsets before projection.
    def adjust(index, center, scale, lo, hi):
        value = center + scale * (face[index] - center)
        face[index] = round(max(lo, min(value, hi)), 3)

    adjust(0, .47, 1.65, .405, .552)  # eye spacing
    adjust(1, .465, 2.8, .44, .493)   # eye line
    adjust(2, .224, 1.55, .179, .239)
    adjust(4, .655, 1.9, .616, .679)
    adjust(5, .795, 1.4, .755, .812)
    adjust(6, .828, 1.6, .70, .928)
    # Reserve facial hair for the player's roster attributes. Reduce the tilt of
    # hairlines from turned faces, keeping temple recession and the central peak.
    face[10] = 0
    original = face.copy()
    for i in range(12, 19):
        face[i] = round(.65 * face[i] + .2 * original[30-i], 3)
    face[19] = round(.5 * face[19], 3)
    return face


def clamp(x, lo, hi):
    return max(lo, min(hi, x))


def pack(values, art):
    # 坐标及比例以千分之一存储，见 measure-faces.py。保留眼距、眼线与口鼻之间的关系。
    (aspect, forehead, span, eye, opening, brow, slope, nose, base, mouth, width,
     curve, cheek, jaw, chin, tip, yaw) = [v/1000 for v in values[:17]]
    ey = clamp(.47 + .55*(forehead-.30), .437, .498)
    face = [clamp(.48 + 1.95*(span-.46), .405, .555), ey,
            clamp(.213 + 1.55*(eye-.192), .18, .245), clamp(.6 + 2*(.36-brow), .39, .8),
            clamp(ey + (1-ey)*nose, .61, .69), clamp(ey + (1-ey)*mouth, .736, .81),
            clamp(2*width, .69, 1.01), 0, 0, 0, 0, 0,
            .06, .014, 0, 0, 0, .014, .06, clamp(.30-forehead, -.04, .045),
            clamp(curve*.31, -.035, .04), .64, .52]
    confidence = clamp(1 - 2.4*yaw, .34, 1)
    if art:
        # 只校准位置和尺度。原画保留发际线、胡须、表情及配色。
        for i in range(7):
            art[i] += (face[i]-art[i]) * confidence * .55
        face = art
    # 紧凑的全角度轮廓表。前两项为头宽、高缩放，接着为四段下颌宽度和鼻底宽度（百分比）。
    # 最后三项为眉峰方向、眼裂开度（千分比）、眉骨与上眼睑间距微调。
    def pct(value, lo, hi):
        return round(100*clamp(value, lo, hi))
    shape = [pct(1+(aspect-.852)*confidence*1.32, .90, 1.10),
             pct(1+(.852-aspect)*confidence*.77, .94, 1.06),
             pct(cheek, .90, 1), pct(jaw, .73, .98), pct(chin, .50, .83), pct(tip, .28, .54),
             pct(.164+1.14*(base-.27), .11, .235), round(clamp((slope+.03)*21, -1, 1)),
             round(clamp((opening-.113)*360, -13, 13)), round(clamp((brow-.36)*19, -2, 2))]
    return [round(val, 3) for val in face], shape


# 默认神态是美术选择。比赛中的专注神情可以和定妆照里的笑容不同。
EXPRESSIONS = {
    'grin': 'mccain edwards magicjohnson maxey haliburton isiah',
    'smile': 'curry giannis nash wade erving',
    'right': 'shaq luka sga iverson',
    'left': 'jordan carter',
    'level': 'yao kawhi duncan tmac lebron kareem harden bird wemby kobe',
    'stern': 'durant jokic garnett bwallace butler',
}
ART_DIRECTION = {k: expr for expr, players in EXPRESSIONS.items() for k in players.split()}


def traits(key, values):
    # 照片里能直接量出的唇线和开口，转头明显时不采信单侧弧度。
    curve, yaw = values[11], values[16]
    gap, lips, tilt, tip, asymmetry, brow = values[17:]
    if curve >= 80 and gap >= 90:
        mouth = 'grin'
    elif curve >= 45:
        mouth = 'smile'
    elif curve >= 5 and yaw < 85 and abs(asymmetry) >= 27:
        mouth = 'right' if asymmetry > 0 else 'left'
    elif curve <= -22:
        mouth = 'stern'
    else:
        mouth = 'level'
    # 鼻翼宽度和鼻尖深度分别决定正面轮廓与转折。三档局部笔触独立量化。
    nose = 'broad' if values[8] >= 282 else 'bridge' if tip >= 120 else 'round' if tip < 98 else 'straight'

    def step(v, low, high):
        return -1 if v < low else 1 if v > high else 0

    return [ART_DIRECTION.get(key, mouth), step(tilt, 2, 22), nose,
            step(lips, 236, 314), step(brow, 72, 79)]


def export(out, table, chosen):
    inputs = json.loads(Path(__file__).with_name('face-measurements.json').read_text('utf8'))
    fitted = {k: fit(v) for k, v in table.items() if k not in chosen}
    forms, features = {}, {}
    for key, values in inputs['faces'].items():
        face, forms[key] = pack(values, fitted.get(key))
        features[key] = traits(key, values)
        if key not in chosen:
            fitted[key] = face
    # 欧文博士的照片为大角度侧脸，轮廓按通过审核的长脸 A 稿保留。
    if 'erving' in chosen and 'erving' not in forms:
        forms['erving'] = [100, 100, 95, 84, 59, 36, 17, 0, 0, 0]
        features['erving'] = [ART_DIRECTION['erving'], 0, 'straight', 0, 0]
    # Keep the approved wide-set eyes and square jaw intact across future bakes.
    if 'lebron' in fitted:
        forms['lebron'][2:6] = [100, 97, 91, 82]
        fitted['lebron'] = [.49, .475, .218, .55, .65, .79, .76, 0, 0, 0, 0, 0]
    selected = {k: {slot: table[k][slot]} for k, slot in chosen.items()}
    for filename, variants in [('bound-roster.js', table), ('bound-defaults.js', selected)]:
        content = {'defaults': chosen, 'variants': variants, 'fitted': fitted,
                   'forms': forms, 'traits': features, 'models': inputs['models']}
        target = out / filename
        tmp = target.with_suffix('.pending')
        tmp.write_text('// Pixel Hoops - generated bound appearance profiles.\n'
                       'window.PH=window.PH||{};window.PH.boundRoster=' +
                       json.dumps(content, separators=(',', ':'), sort_keys=True) + ';\n', 'utf8')
        tmp.replace(target)


if __name__ == '__main__':
    out = Path(__file__).resolve().parents[1] / 'js'
    source = (out / 'bound-roster.js').read_text('utf8')
    data = json.loads(source.split('window.PH.boundRoster=', 1)[1].rstrip(';\n'))
    export(out, data['variants'], data['defaults'])
