"""Build the runtime face table from this player's approved art or three sets of landmarks."""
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


def export(out, table, chosen):
    fitted = {k: fit(v) for k, v in table.items() if k not in chosen}
    # Keep the approved wide-set eyes and square jaw intact across future bakes.
    if 'lebron' in fitted:
        fitted['lebron'] = [.49, .475, .218, .55, .65, .79, .76, 0, 0, 0, 0, 0]
    selected = {k: {slot: table[k][slot]} for k, slot in chosen.items()}
    for filename, variants in [('bound-roster.js', table), ('bound-defaults.js', selected)]:
        content = {'defaults': chosen, 'variants': variants, 'fitted': fitted}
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
