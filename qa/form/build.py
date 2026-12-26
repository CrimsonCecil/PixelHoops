"""Rebuild the published NBA roster. Source inputs are numeric snapshots, never executable JS."""
import argparse
import datetime as dt
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent
JS = ROOT.parents[1]/'js'
MARK = '// PH season snapshot (qa/form/build.py)'
FORM = '// PH rolling form (qa/form/build.py)'
FIELDS = 'three lay close hnd stl blk oreb dreb'.split()
ACTIVE = 'ovr three mid lay dunk spd acc hnd str def blk stl vert sta close sdunk post intD oreb dreb hook flo fade'.split()
# PG / SG / SF / PF / C. A new player starts with a playable role, even if not yet in a box score.
ROLES = {
    '控球后卫': [72,72,70,72,42,78,78,77,49,64,32,60,66,78,68,24,33,43,34,48,14,61,42],
    '得分后卫': [72,74,69,72,57,76,75,71,53,64,36,58,69,78,70,31,38,46,37,50,19,54,45],
    '小前锋': [72,72,67,70,65,72,72,65,62,65,47,57,71,77,71,45,47,56,48,57,29,46,46],
    '大前锋': [72,67,64,69,70,67,66,58,73,61,60,54,70,76,74,68,62,66,62,66,50,37,39],
    '中锋': [72,32,55,68,74,60,59,48,78,54,70,47,67,76,76,75,68,73,71,72,61,29,27],
}
# Gameplay art presets. Body measurements come from team rosters, not a change in recent form.
STYLES = {
    'afro':'asa newell|josh minott|noa essengue|jett howard|cam whitmore|dalton knecht|cody williams|johni broome|cameron carr|terance mann|joshua jefferson',
    'braids':'dorian finney smith|dereck lively ii|jalen wilson|jalen slawson|nick richards|deandre jordan|mouhamed gueye|tre mann|shaedon sharpe|marcus sasser|isaiah crawford|jaylin williams',
    'curlfade':'ben simmons|jalen pickett|kobe bufkin|jaden hardy|bronny james|brandon williams|jett howard|tyus jones|jordan hawkins|liam mcneeley|jordan miller|tre donaldson|tobias harris',
    'buzz':'taurean prince|kyle anderson|larry nance jr|kevon looney|tacko fall|oscar tshiebwe|anthony gill|kyle filipowski|devin carter|ousmane dieng|tolu smith|isaac jones',
    'swept':'zach collins|josh dix|tyler bilodeau|maxime raynaud|johnny furphy|carson cooper|nikola topic|liam mcneeley|graham ike|grant nelson|drew timme|simone fontecchio',
    'locks':'mark williams|bruce thornton|jordan miller|trendon watford|jaylin sellers|kevin porter jr|justin edwards|daron holmes ii|gary trent jr|jaron pierre jr',
}
def keys(names):
    return set(names.replace(' ','').split('|'))


def paint(k):
    if k=='drewpeterson':return dict(style='short',skin='#ebc3a7',hair='#32251f',beard='stubble')
    if k=='tyrekekey':return dict(style='curlfade',skin='#bd815e',hair='#171214',beard='')
    style = next((s for s, names in STYLES.items() if k in keys(names)), 'short')
    tones = [
        ('#e7b58b','henri veesaar|tyler bilodeau|grant nelson|ben saraf|liam mcneeley|hannes steinbach|zach collins|tarik biberovic|johnny furphy|nick martinelli|quinten post|richie saunders|simone fontecchio|vladislav goldin|bogoljub markovic|pete nance|cormac ryan|rocco zikarsky|dalton knecht|tyler nickel|brooks barnhizer|josh dix|nikola topic|colin castleton|pat spencer|drew timme|branden carlson|vit krejci|micah potter|sean pedulla|maxime raynaud|nate bittle|kyle filipowski|svimykhailiuk|tristan vukcevic|carson cooper|lawson lovering|donte divincenzo'),
        ('#c18b64','ben simmons|kyle anderson|tyus jones|jordan mclaughlin|ryan nembhard|chaz lanier|jaylin williams|devin carter|larry nance jr|kris murray|tobias harris|dillon mitchell|yanic konan niederhauser|karim lopez|gabe vincent|noah penda|dereck lively ii|trayce jackson davis|daron holmes ii|christian anderson|jalen pickett|ben sheppard|p j hall|malachi smith|kobe brown|cam christie'),
        ('#603c2b','tacko fall|oscar tshiebwe|moussa cisse|duop reath|tobe awaka|mark williams|taurean prince|ousmane dieng|mouhamed gueye|khalifa diop|baba miller|noa essengue|tolu smith|ugonna onyenso|mohamed diawara|jonas aidoo|james wiseman|jericho sims|amari williams|malik dia|felix okpara|thomas sorber|ernest udeh jr|tidjane salaun|moses moody'),
    ]
    skin = next((tone for tone,names in tones if k in keys(names)), '#88563c')
    beard = 'full' if k in keys('deandre jordan|jaesean tate|taurean prince|svi mykhailiuk|tobias harris|gabe vincent|nick richards|drew timme|larry nance jr|pat spencer|zach collins|kevon looney') else 'stubble' if k in keys('tyus jones|dorian finney smith|ben simmons|kyle anderson|donte divincenzo|jordan mclaughlin|gary trent jr|simone fontecchio') else ''
    hair = '#79452b' if k=='dontedivincenzo' else '#493326' if skin=='#e7b58b' else '#1c1414'
    return dict(style=style,skin=skin,hair=hair,beard=beard)


def bound(x, lo, hi):
    return max(lo,min(hi,round(x)))


def mix(stats, last):
    # Carry up to 450 minutes of discounted prior-season evidence into a small sample.
    w = min(.4,450/max(1,last['MIN'])) * max(.25,1-stats['MIN']/900)
    return {k:v+w*last[k] for k,v in stats.items()}


def rates(s):
    m = s['MIN']
    def per(field, avg):
        return (36*s[field]+180*avg)/(m+180)
    def shot(made,att,base,n):
        return (made+n*base)/(att+n)
    th = shot(s['FG3M'],s['FG3A'],.355,72)
    two = shot(s['FGM']-s['FG3M'],s['FGA']-s['FG3A'],.54,90)
    passes = per('AST',3.5) - .65*per('TOV',1.9)
    return dict(three=bound(77+105*(th-.355)+1.4*(per('FG3A',5)-5),52,94),
                lay=bound(76+87*(two-.54),58,94),close=bound(77+87*(two-.54),60,94),
                hnd=bound(67+4.4*(passes-2.25),47,92),stl=bound(60+21*(per('STL',1.2)-1.2),42,93),
                blk=bound(48+21*(per('BLK',.8)-.6),31,94),oreb=bound(47+10*(per('OREB',1.5)-1),31,94),
                dreb=bound(55+6.8*(per('DREB',5)-4),39,94))


def position(key,p,s):
    h = p['inches']
    if key=='tyrekekey':return '得分后卫'
    if key in ('bensimmons','tyusjones','ryannembhard','nikolatopic'): return '控球后卫'
    if p['position']=='C' or key in ('kevonlooney','markwilliams','derecklivelyii'):return '中锋'
    if p['position']=='G':return '控球后卫' if h<=74 or s['AST']*36>max(90,s['MIN'])*5.2 else '得分后卫'
    return '大前锋' if h>=81 or p['pounds']>=233 else '小前锋'


def card(key,p,s):
    pos=position(key,p,s)
    r=dict(zip(ACTIVE,ROLES[pos]))
    m=s['MIN']
    evidence=min(.95,m/(m+120))
    for f,v in rates(s).items():
        influence = .82 if f in ('three','oreb','dreb','stl') else .45
        if f=='three' and s['FG3A']<8:
            continue
        if f=='three' and s['FG3A']>=22:
            r[f]=v
        else:r[f]=round(r[f]+(v-r[f])*evidence*influence)
    h,w=p['inches'],p['pounds']
    big=pos in ('中锋','大前锋')
    r['str']=bound(r['str']+(w-2.6*h)*.21,43,92)
    r['intD']=bound(r['intD']+(h-80)*.95+.16*(r['blk']-55),42,89)
    r['def']=bound(r['def']+.26*(r['stl']-56)-max(0,h-84),49,79)
    r['spd']=bound(r['spd']-.8*(h-80)-.10*(w-212),46,86)
    r['acc']=bound(.65*r['spd']+.35*r['acc'],46,86)
    r['dunk']=bound(r['dunk']+.8*(h-80),35,81)
    r['ovr']=bound(71+math.sqrt(m/35)+.09*(s['PTS']*36/max(180,m)-12)*evidence,71,79)
    # Distinct rotation specialities that box scores cannot identify reliably.
    specials={
        'shaedonsharpe':dict(ovr=82,dunk=92,vert=94,spd=82,lay=83,mid=76,hnd=76),
        'derecklivelyii':dict(ovr=80,blk=83,intD=81,sdunk=87,dunk=84),
        'markwilliams':dict(ovr=80,blk=80,intD=77,sdunk=87,oreb=83,dreb=82),
        'tobiasharris':dict(ovr=79,mid=82,post=76,lay=79),
        'bensimmons':dict(ovr=76,three=22,mid=40,defense=79,intD=75,hnd=79,dunk=78,str=74),
        'dontedivincenzo':dict(ovr=80,three=84,stl=77,defense=75),
        'mosesmoody':dict(ovr=78,three=80,defense=74),
        'tyusjones':dict(ovr=76,hnd=84,three=78),
        'tackofall':dict(sdunk=89,blk=84,spd=45,acc=43,three=14),
        'kevonlooney':dict(oreb=85,dreb=81,post=64,three=24),
        'kevinporterjr':dict(ovr=80,hnd=84,spd=78,lay=82),
        'kyleanderson':dict(hnd=72,defense=73,intD=73,spd=58),
        'dorianfinneysmith':dict(ovr=77,defense=78,intD=69,three=77),
        'deandrejordan':dict(three=13,sdunk=84,oreb=76,dreb=79),
        'daltonknecht':dict(three=80,dunk=76),'garytrentjr':dict(three=81,stl=72),
    }
    r.update(specials.get(key,{}))
    if "defense" in r:r["def"]=r.pop("defense")
    if r['three']>=77:desc='外线拉开，接球寻找三分机会'
    elif r['blk']>=72:desc='守住篮下，掩护后顺下终结'
    elif r['dunk']>=81:desc='加速攻筐，寻找起跳空间'
    elif r['hnd']>=76:desc='控球推进，突破后分球'
    elif big:desc='内线卡位，争抢二次进攻'
    elif r['def']>=68:desc='盯防侧翼，抢断后推反击'
    else:desc='无球切入，接球后快速转移'
    badge=[b for b,f,n in [('deadeye','three',78),('rim','blk',71),('bully','str',82),('clamps','def',74),('poster','dunk',83),('tight','hnd',79)] if r[f]>=n][:3]
    full=p['newCard']
    name=full.split('·')[-1]
    if name in ['詹姆斯','乔丹','霍华德','波特','哈里斯','威廉姆斯','琼斯','米切尔','卡特','史密斯','安德森','默里','曼','米勒','科林斯','布朗','约翰逊']:
        name=full.split('·')[0][-2:]+'·'+name
    name={'drewpeterson':'德鲁·彼得森','bronnyjames':'布朗尼','deandrejordan':'小乔丹','derecklivelyii':'莱夫利','traycejacksondavis':'TJD','dorianfinneysmith':'芬尼-史密斯'}.get(key,name)
    out=dict(key=key,team=p['team'],name=name,full=full,pos=pos,num=p['num'],desc=desc,h=round(h*.0254,4),bw=round(max(.78,min(1.4,w/222)),3),wing=1,
             badges=badge,form='quick' if r['three']>=77 else 'high' if big else 'std',dpk='big' if pos=='中锋' else 'wing' if '前锋' in pos else 'std',
             sig=[r[f]/100 for f in ['hook','flo','fade']],ext=[r[f] for f in ACTIVE[14:20]],**paint(key))
    out.update({f:r[f]/100 for f in ACTIVE[1:14]})
    out['ovr']=r['ovr']
    ast=r['hnd'] if key not in ('bensimmons','tyusjones','kyleanderson') else 87
    passing=[ast,bound(ast+.8,42,90),bound(ast-5,40,88),r['ovr']-4,r['ovr']-9,round((r['def']+r['intD'])/2)+5,r['stl'],r['ovr']]
    ft=bound((s['FTM']+(26 if big else 31))/(s['FTA']+40)*99,45,92)
    return out,passing,[ft,bound(51+3*s['FTA']*36/max(140,m),50,82)]


def signals(ref, now, *, fresh=False):
    """Zero is neutral. Omitted fields lack enough evidence, including DNPs."""
    minutes=now['MIN']
    games_min, minutes_min, shots_min = (1, 16, 5) if fresh else (3, 48, 10)
    if now['GP']<games_min or minutes<minutes_min or ref['MIN']<90:
        return {}
    def pct(s,k):
        n=s['FG3A'] if k=='three' else s['FGA']-s['FG3A']
        y=s['FG3M'] if k=='three' else s['FGM']-s['FG3M']
        return y/max(1,n),n
    def per(s,f):
        return 36*s[f]/s['MIN']
    out={}
    for f in ('three','close'):
        v,n=pct(now,f)
        base,count=pct(ref,f)
        if n>=shots_min and count>=25:
            limit=1 if n<35 else 2
            out[f]=bound(18*(v-base)*n/(n+30),-limit,limit)
    # Assists and turnovers represent passing, never directly boost dribble speed.
    for f,stat,scale in [('oreb','OREB',1.5),('dreb','DREB',1.1),('stl','STL',1.7),('blk','BLK',1.8),('pac','AST',1.15)]:
        diff=per(now,stat)-per(ref,stat)
        if f=='pac':
            diff-=.75*(per(now,'TOV')-per(ref,'TOV'))
        out[f]=bound(diff*scale*minutes/(minutes+130),-2,2)
    return out


def recent_changes(ref, now):
    # Retain the immutable first release and its original two-point scale.
    return {k:v for k,v in signals(ref,now).items() if v}


def weekly_directions(ref, now, fresh):
    """Require independent confirmation from newly completed games."""
    full = signals(ref, now)
    new = signals(ref, fresh, fresh=True)
    def sign(n):
        return (n > 0) - (n < 0)
    return {k:sign(v) for k,v in full.items() if k in new and sign(v)==sign(new[k])}


def pack(obj):
    return json.dumps(obj,separators=(',',':'),ensure_ascii=False)


def table(obj):
    return '{\n'+',\n'.join('  '+pack(k)+':'+pack(v) for k,v in obj.items())+'\n}'


def compile_data(window, *, fresh_totals=None):
    source=json.loads((ROOT/'season.json').read_text())
    stamp,cols,fields=(source.pop(k) for k in ('date','columns','fields'))
    end=dt.date.fromisoformat(window['end'])
    days=[(end-dt.timedelta(days=i)).strftime('%Y%m%d') for i in range(14)]
    ids=[g for v in window['schedule'].values() for g in v]
    if (window['year']!=2027 or set(days)!=set(window['schedule']) or len(set(ids))!=len(ids)
        or not all(type(g) is str and g.isdigit() for g in ids)
        or len(ids)<30 or window['fields']!=fields or len(source)!=531):
        raise ValueError('Incomplete or wrong season')
    measurements,tags,passing,ft,identity,cards,targets,recent={},{},{},{},{},[],{},{}
    seen=set()
    for key,row in source.items():
        if len(row) != len(cols):
            raise ValueError('Incomplete roster row ' + key)
        p=dict(zip(cols,row))
        pid=str(p['espn'])
        if pid in seen:raise ValueError(pid)
        seen.add(pid)
        def stats(vals):
            if vals is None or vals == []:
                return dict.fromkeys(fields, 0)
            if not isinstance(vals, list) or len(vals)!=len(fields) or any(type(x)!=int or x<0 for x in vals):
                raise ValueError(key)
            data = dict(zip(fields, vals))
            if (data['PTS'] != 2*data['FGM'] + data['FG3M'] + data['FTM']
                or data['FG3M'] > data['FGM'] or data['FG3A'] > data['FGA']
                or data['FG3M'] > data['FG3A'] or data['FTM'] > data['FTA']
                or data['FGM'] - data['FG3M'] > data['FGA'] - data['FG3A']):
                raise ValueError('Invalid box score for ' + key)
            return data
        cur,last,now=(stats(x) for x in [p['current'],p['prior'],window['totals'].get(pid)])
        if pid in window['totals'] and (not 1 <= now['GP'] <= 14 or now['MIN']>now['GP']*72):
            raise ValueError('Invalid minutes for ' + key)
        s=mix(cur,last)
        if p['newCard']:
            h,w=p['inches'],p['pounds']
            measurements[key]=[h,w]
            bmi=703*w/(h*h)
            tags[key]='lean' if bmi<23 else 'balanced' if bmi<25.2 else 'muscular' if bmi<28 else 'heavy'
            data,passing[key],ft[key]=card(key,p,s)
            cards.append(data)
        else:
            identity[key]=dict(team=p['team'],num=p['num'])
            if cur['MIN']>=90:
                r=rates(s)
                # A low-volume non-shooting big should not gain a perimeter shot through shrinkage.
                targets[key]=[min(100,round(cur['MIN']/5))]+[r[f] if f!='three' or s['FG3A']>=30 else None for f in FIELDS]
        if now['GP']:
            changes = (recent_changes(s,now) if fresh_totals is None else
                       weekly_directions(s,now,stats(fresh_totals.get(pid))))
            recent[key]=[now['GP'],now['MIN'],changes]
    if len(recent)<200:raise ValueError('Insufficient matched players')
    def assign(name,obj):
        return 'Object.assign(window.PH.'+name+', '+table(obj)+');\n'
    generated='window.PH.RX.players.push(\n'+',\n'.join('  '+pack(c) for c in cards)+'\n);\n'
    generated+=assign('RX.review.identity',identity)
    generated+='window.PH.RX.season = {asOf:'+pack(stamp)+',fields:'+pack(FIELDS)+',targets:'+table(targets)+'};\n'
    # Selection metadata is independent of progression tiers and weekly ratings.
    lookup = {key:[row[0],int(row[8]==0 and not row[11] and row[3]!='FA')] for key,row in source.items()}
    generated+='window.PH.RX.directory = '+table(lookup)+';\n'
    generated+=FORM+'\nwindow.PH.RX.recent = {end:'+pack(str(end))+',games:'+str(len(ids))+',players:'+table(recent)+'};\n'
    return {'roster':generated,'measurements':assign('measurements',measurements)+assign('buildTags',tags),
            'r5':assign('R5.P',passing),'r2k':assign('R2K.FT',ft)},recent


def run(path,apply=False,check=False):
    raw=path.read_text()
    win=json.loads(raw)
    parts,rows=compile_data(win)
    print(win['end'],len(rows),'matched,',sum(bool(r[2]) for r in rows.values()),'changed')
    changes={}
    for file,block in parts.items():
        dst=JS/(file+'.js')
        orig=dst.read_text()
        if orig.count(MARK)!=1:raise ValueError('Missing or duplicate generated section in '+file)
        prefix,old=orig.split(MARK)
        endmark='// End PH season snapshot'
        suffix=old.partition(endmark)[2]
        if endmark not in old:raise ValueError('Missing generated section end in '+file)
        result=prefix+MARK+'\n'+block+endmark+suffix
        if orig!=result:changes[dst]=result
    if check and changes:raise ValueError('Outdated generated files: '+str(list(changes)))
    if apply:
        current=ROOT/'window.json'
        if win['end']<json.loads(current.read_text())['end']:raise ValueError('Stale snapshot')
        for file,text in changes.items():
            stage=file.with_suffix('.next')
            stage.write_text(text)
            stage.replace(file)
        if current!=path.resolve():current.write_text(raw)
    return rows


if __name__=='__main__':
    cli=argparse.ArgumentParser()
    cli.add_argument('--window',type=Path,default=ROOT/'window.json')
    mode=cli.add_mutually_exclusive_group()
    mode.add_argument('--apply',action='store_true')
    mode.add_argument('--check',action='store_true')
    opt=cli.parse_args()
    rows=run(opt.window,opt.apply,opt.check)
    if not opt.apply and not opt.check:
        for k,row in rows.items():
            if row[2]:print(k,*row)
