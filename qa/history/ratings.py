"""Build final game attributes offline. No network calls or player-name lookups at runtime."""
from collections import Counter, defaultdict
import csv, json
from pathlib import Path
from math import sqrt
from grades import idx, index, num, clip, season_grades

here=Path(__file__).parent
fields='three mid lay dunk spd acc hnd str def blk stl vert sta close sdunk post intD oreb dreb hook flo fade ft drawFoul'.split()
team_fields='pac piq vis siq iq hlp ppc hands'.split()
scout=json.loads((here/'scouting.json').read_text())
combine={r['key']:r for r in csv.DictReader((here.parent/'footwork/combine.csv').open())}
jump={r['key']:r for r in csv.DictReader((here/'vertical.csv').open())}

# Existing hand-designed cards retain their signature strengths, including pre-tracking players.
legacy_years=dict(kobe=2006,shaq=2000,barkley=1993,iverson=2001,carter=2001,yao=2007,
                  mutombo=1995,rallen=2001,nash=2006,ginobili=2008,rodman=1992,bwallace=2004,
                  rip=2006,tmac=2003)
legacy_adjust=dict(shaq=dict(ovr=98,spd=72,acc=70,vert=85),kobe=dict(ovr=97,dunk=91,vert=91),
    tmac=dict(ovr=95,dunk=95,vert=96),nash=dict(ovr=95),yao=dict(defense=53,sdunk=94),
    mutombo=dict(defense=58,sdunk=94),bwallace=dict(ovr=90,defense=81),rodman=dict(ovr=91),
    iverson=dict(ovr=95),rip=dict(ovr=87),rallen=dict(dunk=80,vert=82),barkley=dict(ovr=96))
# Specific peak estimates for major players whose grade otherwise misses their two-way role.
peak_grades={'lebron':99,'jokic':98,'curry':98,'giannis':98,'durant':97,'harden':97,
             'luka':96,'kawhi':96,'klay':91,'draymond':90,'ad':95,'embiid':97,
             'hgriffbl01':92,'hhowardw01':95,'hpaulch01':96,'hkempsh01':91,
             'hwestbru01':96,'hrosede01':95,'hewingpa01':95,'hwaltobi01':95,
             'hunselwe01':93,'hcowenda01':94,'hreedwi01':94,'hbowenbr01':84,
             'hgasolma01':91,'hgasolpa01':91,'hwalljo01':91,'hparketo01':91,
             'hnoahjo01':89,'hwebbech01':93,'hbarryri01':95,'hmikange01':96}

def mix(a,b,w):
    return a+(b-a)*clip(w,0,1)

def encode(v):
    # Fixed-width printable characters. Zero and 100 are valid, unlike a missing field.
    return ''.join(chr(35+round(clip(v[k],0,99 if k in team_fields+['ft','drawFoul'] else 100)))
                   for k in fields+team_fields)

class Ratings:
    def __init__(self,read,rows,identity,infos,position,legacy):
        self.identity,self.infos,self.position=identity,infos,position
        self.advanced=index(read,'Advanced')
        self.shooting=index(read,'Player Shooting')
        self.pbp=index(read,'Player Play By Play')
        self.grade,self.teams,self.awards=season_grades(rows,self.advanced,read)
        self.defense=Counter(k for k,y,t in self.teams if t=='All-Defense')
        self.legacy={k:{**v,**{('def' if f=='defense' else f):n for f,n in legacy_adjust.get(k,{}).items()}}
                     for k,v in legacy.items()}
        self.peak={}
        self.rows={idx(r):r for r in rows}
        self.rates=defaultdict(list)
        for r in rows:
            k,y,t=idx(r)
            self.rates[k].append(r)
        assert not set(scout)-set(map(identity,self.rates)),set(scout)-set(map(identity,self.rates))
        for k,rs in self.rates.items():
            key=identity(k)
            # In a tie prefer a full season to a short stint.
            best=max(rs,key=lambda r:(self.grade[idx(r)],num(r['mp']),num(r['pts'])))
            if key in self.legacy:
                year=legacy_years.get(key) or int(legacy[key]['season'][:4])+1
                choices=[r for r in rs if int(r['season'])==year]
                if choices: best=max(choices,key=lambda r:num(r['mp']))
            preferred={'hgriffbl01':2014,'lebron':2013,'curry':2016,'giannis':2020,'durant':2014,
                       'harden':2019,'kawhi':2017,'klay':2016,'draymond':2016,'jokic':2024}
            if key in preferred:
                best=next(r for r in rs if int(r['season'])==preferred[key])
            self.peak[k]=best
            override=self.legacy.get(key,{}).get('ovr',peak_grades.get(key))
            if override:
                for r in rs: self.grade[idx(r)]=min(override,self.grade[idx(r)])
                self.grade[idx(best)]=override
        self.values={idx(r):self.estimate(r) for r in rows}

    def estimate(self,r):
        k,y,t=idx(r)
        key=self.identity(k)
        info=self.infos[k]
        pos=self.position(r)
        guard,big=pos<2,pos>=3
        g=max(1,num(r['g']))
        mp=num(r['mp'],g*22)
        ovr=self.grade[idx(r)]
        quality=ovr-76
        age=num(r['age'],26)
        decline=max(0,age-28)
        height=num(info['ht_in_in'],78)
        mass=num(info['wt'],210+5*(height-78))
        reach=height-78
        adv=self.advanced.get(idx(r),{})
        shot=self.shooting.get(idx(r),{})
        pbp=self.pbp.get(idx(r),{})
        def per(f,prior=0,source=r):
            return (36*num(source.get(f),prior*mp/36)+prior*320)/(mp+320)
        def stat(f,prior):
            return mix(prior,num(adv.get(f),prior),mp/(mp+440))
        def pct(f,a,prior,n):
            return (num(r[f])+n*prior)/(num(r[a])+n)
        # Priors for missing seasons are not zero. Small-sample shots borrow nearby years.
        near=[w for w in self.rates[k] if w!=r and abs(int(w['season'])-y)<=2]
        def prior(f,a,p,n):
            return (sum(num(w[f]) for w in near)+n*p)/(sum(num(w[a]) for w in near)+n)
        fta=per('fta',3)
        pts=per('pts',13)
        assists=per('ast',3 if guard else 1.7)
        astpct=stat('ast_percent',assists*4.6)
        stl=per('stl',1.2 if guard else .85)
        blk=per('blk',1.2 if big else .36)
        drb=stat('drb_percent',per('trb',8 if big else 4)*1.95)
        orb=stat('orb_percent',per('trb',8 if big else 4)*(.98 if big else .72))
        usage=stat('usg_percent',10+.58*pts)
        dbpm=stat('dbpm',0)
        foul=pct('ft','fta',prior('ft','fta',.69 if big else .77,90),45)
        vol=per('x3pa',.15 if big else .55)
        rate=pct('x3p','x3pa',prior('x3p','x3pa',.31+.27*(foul-.7),110),85)
        if y<1980:
            three=clip(52+82*(foul-.70)+(6 if guard else -10 if big else 0)+.4*quality,23,83)
        else:
            outside=68+139*(rate-.32)+min(10,vol*1.62)+16*(foul-.75)
            baseline=clip(37+78*(foul-.7)+(13 if guard else -12 if big else 4),12,73)
            three=mix(baseline,outside,min(1,vol/2.8)**.61)
        volume=num(r['fga'])
        def zone(names,prior,n):
            attempts=makes=0
            for name in names:
                att=volume*num(shot.get('percent_fga_from_x'+name+'_range'))
                attempts+=att
                makes+=att*num(shot.get('fg_percent_from_x'+name+'_range'),prior)
            return (makes+n*prior)/(attempts+n),36*attempts/(mp+300)
        midrate,midvol=zone(['10_16','16_3p'],.39,105)
        rim,rimvol=zone(['0_3'],.61,85)
        short,shortvol=zone(['3_10'],.4,75)
        mid=64+69*(foul-.72)+.65*quality
        if shot:
            mid=mix(mid,71+110*(midrate-.4)+min(11,midvol*1.55)+24*(foul-.74),.76)
            mid-=max(0,1.25-midvol)*12
            mid+=clip(.33*quality,-2,6)*min(1,midvol/3)
        two=pct('x2p','x2pa',.5,150)
        close=64+38*(two-.48)+.55*pts+36*(short-.4)+min(5,shortvol)+.40*quality+(4 if big else 0)
        selfmade=1-num(shot.get('percent_assisted_x2p_fg'),.65 if big else .46)
        lay=53+.66*pts+1.1*fta+9*selfmade+29*(rim-.6)+min(6,rimvol)+(4 if guard else -2 if big else 0)+.19*quality
        # Separate passing, creation, ball security and finishing. High touches do not imply elite accuracy.
        lost=per('lost_ball_turnover',.6,pbp)
        bad=per('bad_pass_turnover',.9,pbp)
        control=clip(4*(.55-lost)+.12*(usage-18),-4,4)
        hnd=([73,68,62,51,41][pos]+.28*astpct+.35*(usage-15)+8*selfmade+control)
        vis=42+1.06*astpct+1.4*assists
        pac=51+.69*astpct+1.86*assists+clip((assists*.27-bad)*4,-6,6)+.23*quality
        piq=.6*pac+.34*vis+5+.25*quality
        # Power and movement. The combine is an early-career signal with a capped effect.
        c=combine.get(key,{})
        j=jump.get(key,{})
        sprint=clip((3.3+.022*reach-num(c.get('sprint'),3.3+.022*reach))*24,-6,6)
        length=clip(num(j.get('span'),height+4)-height-4,-6,6)
        strength=clip(num(j.get('bench'),10)-10,-9,14)
        speed=73-1.12*reach-.064*(mass-215)+.34*quality+.85*(stl-1)-1.12*decline+sprint
        acc=speed+(.20*(usage-19))+2*control/3-.23*decline
        power=65+.32*(mass-210)+.52*reach+.32*quality+.45*strength
        vert=71-.86*reach+.28*quality+2.2*(blk-.7)-1.08*decline
        if j.get('max'):
            vert=mix(vert,78+2.25*(num(j['max'])-34)-1.32*decline,.67)
        # Use actual made dunks per 36, share of attempts, creation and height. A high
        # assisted share on a tall center favors standing dunks over off-dribble finishes.
        d36=0
        if shot and shot.get('num_of_dunks') not in ('NA','',None):
            dunks=num(shot['num_of_dunks'])
            d36=(36*dunks+200*(.44 if big else .12))/(mp+200)
            share=num(shot['percent_dunks_of_fga'])*mp/(mp+260)
            burst=min(1.1,sqrt(d36/1.7))
            vert+=clip((burst-.34)*18-1.2*reach,-5,13)
            dunk=30+47*burst+min(7,share*54)+10*selfmade+.40*(vert-72)-max(reach,0)*1.1
            sdunk=23+34*burst+3.1*reach+min(10,share*62)+(8 if big else 0)+.16*(power-60)
        else:
            dunk=clip([34,48,60,66,64][pos]+.63*quality+1.25*(fta-3)+.5*(vert-70)-decline,12,87)
            if y<1970: dunk-=14
            sdunk=clip([22,27,42,60,66][pos]+.58*quality+1.7*reach+.22*(power-70)-decline,8,89)
        if j.get('standing'):
            sdunk+=clip((num(j['standing'])-29)*.68,-4,5)
        post=([31,39,52,64,66][pos]+.64*quality+.28*(power-65)+.38*(pts-13)-1.15*vol)
        hook=post+(4 if big else -5)+24*(short-.4)
        fade=.67*mid+.28*post+.26*quality
        flo=43+14*selfmade+.77*pts+(8 if guard else 0)+min(8,shortvol*2)+47*(short-.4)
        block=34+1.95*reach+14*blk+1.95*stat('blk_percent',2*blk)+length
        steal=33+18*stl+4.9*stat('stl_percent',1.35*stl)
        perimeter=65-1.03*reach+.27*quality+4.2*dbpm+6*(stl-1)+.32*length-.6*decline
        paint=53+1.89*reach+.18*(power-64)+3.15*dbpm+4.1*blk+.34*drb+.49*length
        recognition=self.teams.get((k,y,'All-Defense'))
        if self.defense[k]:
            floor=(87 if recognition=='1st' else 84 if recognition else 78)+min(9,self.defense[k]*1.6)
            if not big: perimeter=max(perimeter,floor-1.3*max(0,decline-4))
            else: paint=max(paint,floor-1.3*max(0,decline-4))
        if (k,y,'nba dpoy') in self.awards:
            if big: paint=max(97,paint)
            else: perimeter=max(97,perimeter)
        stamina=61+min(39,mp/g)*.78+.16*quality
        v=dict(three=three,mid=mid,lay=lay,dunk=dunk,spd=speed,acc=acc,hnd=hnd,str=power,
               **{'def':perimeter},blk=block,stl=steal,vert=vert,sta=stamina,close=close,sdunk=sdunk,
               post=post,intD=paint,oreb=30+4.45*orb,dreb=29+2.26*drb,hook=hook,flo=flo,fade=fade,
               ft=99*foul,drawFoul=45+5.8*fta,pac=pac,piq=piq,vis=vis,siq=67+.64*quality+61*(stat('ts_percent',.54)-.54),
               iq=59+.62*quality+.35*mp/g+.65*assists,hlp=33+.29*paint+.24*perimeter+2.6*dbpm,
               ppc=25+.44*steal+.24*perimeter+.17*quality,hands=48+.24*close+.15*hnd+.23*quality)
        # Age and season separation for signature traits. A late bench stint cannot inherit peak explosion.
        best=self.peak[k]
        gap=max(0,self.grade[idx(best)]-ovr)
        years=max(0,age-max(28,num(best['age'],26)))
        anchors=self.legacy.get(key,scout.get(key,{}))
        for f,n in anchors.items():
            if f not in v: continue
            physical=f in ('spd','acc','vert','dunk','sdunk')
            drop=(1.6*years if physical else .18*years)+gap*(.55 if physical else .34)
            weight=1 if best is r else clip(1-.036*gap-(.075 if physical else .024)*years,.14,.96)
            if f in ('three','mid','ft','dunk','sdunk','oreb','dreb') and best is not r and shot:
                weight*=.67
            if physical and best is not r and age<=28 and shot and f in ('dunk','sdunk'):
                weight=max(weight,.79 if d36>.6 else .32)
            v[f]=mix(v[f],n-drop,weight)
        for f in v:
            # Avoid top grades from small rate samples. Known peak specialties may exceed the soft ceiling.
            ceiling=100 if f in anchors or f=='ft' else min(98,82+mp/155)
            if f=='dunk' and f not in anchors:
                ceiling=min(ceiling,86+max(0,vert-75)*.48)
            if f=='sdunk' and f not in anchors:
                ceiling=min(ceiling,90+max(0,power-72)*.4)
            v[f]=clip(v[f],8 if f in ('dunk','sdunk','three','blk') else 25,ceiling)
        return v
