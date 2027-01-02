"""Relative season value. Rates shrink to league context before ranking."""
from collections import defaultdict
from math import sqrt

def num(x,default=0):
    return default if x in ('NA','',None) else float(x)

def clip(x,a,b):
    return min(b,max(a,x))

def idx(r):
    return r['player_id'],int(r['season']),r['team']

def index(read,name):
    return {idx(r):r for r in read(name) if r['lg'] in ('NBA','BAA') and int(r['season'])<=2026}

def season_grades(rows,advanced,read):
    groups=defaultdict(list)
    for r in rows:
        groups[int(r['season'])].append(r)
    teams={(r['player_id'],int(r['season']),r['type']):r['number_tm']
           for r in read('End of Season Teams') if r['lg'] in ('NBA','BAA')}
    awards={(r['player_id'],int(r['season']),r['award']) for r in read('Player Award Shares') if r['winner']=='TRUE'}
    stars={(r['player_id'],int(r['season'])) for r in read('All-Star Selections') if r['lg']=='NBA'}
    grades={}
    for y,group in groups.items():
        tsa=lambda r:num(r['fga'])+.44*num(r['fta'])
        mean=sum(num(r['pts']) for r in group)/(2*sum(map(tsa,group)))
        def impact(r):
            adv=advanced.get(idx(r),{})
            games=num(r['g'])
            mp=num(r['mp'],games*22)
            # Give scoring efficiency, creation and defensive production independent weight.
            box=(num(r['pts'])+.65*num(r['trb'])+1.45*num(r['ast'])+1.7*num(r['stl'])+
                 1.55*num(r['blk'])-1.25*num(r['tov'])+.22*mp)
            efficient=num(r['pts'])-2*tsa(r)*mean
            bpm=clip(num(adv.get('bpm')),-6,12)
            ws=clip(num(adv.get('ws_48'),.1)-.1,-.16,.22)
            return (box+.76*efficient+(1.15*bpm+17*ws)*mp/36)/(games+10)**.975
        for i,r in enumerate(sorted(group,key=impact)):
            k,_,team=idx(r)
            games=num(r['g'])
            pct=i/(len(group)-1)
            weight=min(1,sqrt(games/32),sqrt(num(r['mp'],games*22)/750))
            # Keep the established 72–94 conversion so comparisons to current players
            # and manager targets reflect changes in production, not a league-wide level shift.
            value=72+weight*(5*pct+8*pct**3+9*pct**12)
            if games>=15:
                allnba=teams.get((k,y,'All-NBA'),teams.get((k,y,'All-BAA')))
                defense=teams.get((k,y,'All-Defense'))
                value=max(value,{'1st':92,'2nd':89,'3rd':87}.get(allnba,0),
                          {'1st':84,'2nd':82}.get(defense,0),85 if (k,y) in stars else 0,
                          90 if (k,y,'nba dpoy') in awards else 0,
                          96 if (k,y,'nba mvp') in awards or (k,y,'baa mvp') in awards else 0)
                if value>=90 and not allnba and (k,y) not in stars and (k,y,'nba dpoy') not in awards:
                    value=89+(value-89)*.44
            grades[idx(r)]=round(value)
    return grades,teams,awards
