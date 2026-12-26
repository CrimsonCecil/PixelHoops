"""Build historical identities and season appearances from local NBA/BAA CSV facts."""
import argparse
import subprocess
import csv,json,collections,unicodedata,re
from pathlib import Path
here=Path(__file__).resolve().parent
repo=here.parents[1]
args=argparse.ArgumentParser()
args.add_argument('source',type=Path,help='Directory with unpacked NBA stats CSVs')
args.add_argument('--export',type=Path)
opt=args.parse_args()
def read(f):
 with open(opt.source/(f+'.csv'),encoding='utf-8-sig') as fd:
  yield from csv.DictReader(fd)
def norm(s):
 return re.sub('[^a-z0-9]','',unicodedata.normalize('NFKD',s.lower()).replace('ć','c').replace('ł','l').replace('č','c').replace('đ','d').replace('ø','o'))
totals=[r for r in read('Player Totals') if r['lg'] in ('BAA','NBA') and int(r['season'])<=2027 and r['team'] not in ('TOT','2TM','3TM','4TM','5TM','6TM')]
infos={r['player_id']:r for r in read('Player Career Info')};players=collections.defaultdict(list)
for r in totals:players[r['player_id']].append(r)
lookup=collections.defaultdict(set)
for k,rs in players.items():
 for row in rs:lookup[norm(row['player'])].add(k)
old=json.loads(subprocess.check_output(['node','-e', '''
const P=require('./qa/replay-record.cjs').load(),S=require('./qa/form/season.json');
global.window={PH:P};require('./js/career-data.js');
console.log(JSON.stringify(P.game.ROSTER.filter(k=>!P.game.ARCH[k].historical).map(k=>({
  key:k,name:S[k]?.[0]||P.careerData.players[k]?.en,team:P.game.ARCH[k].team
}))))'''],cwd=repo))
aliases={'butler':'Jimmy Butler','ggjackson':'GG Jackson II','holland':'Ron Holland','robwilliams':'Robert Williams','christiananderson':'Christian Anderson Jr.','daronholmesii':'DaRon Holmes','clayton':'Walter Clayton'}
existing={}
for p in old:
 n=norm(aliases.get(p['key'],p['name']))
 if lookup[n]:
  k=max(lookup[n],key=lambda k:int(infos[k]['to']))
  assert k not in existing
  existing[k]=p['key']
  if p['team']!='LEG':assert int(infos[k]['to'])>=2025, p
hs={k for k in players if infos[k]['hof']=='TRUE'}
stars=collections.Counter(x['player_id'] for x in read('All-Star Selections') if x['lg']=='NBA')
elite=collections.Counter(x['player_id'] for x in read('End of Season Teams') if x['type']=='All-NBA')
awards=collections.defaultdict(set)
for x in read('Player Award Shares'):
 if x['winner']=='TRUE':awards[x['player_id']].add(x['award'])
topnames=json.load(open(here/'anniversary.json'))
hall={next(iter(lookup[norm('Tiny Archibald' if n=='Nate Archibald' else n)])) if n!='Patrick Ewing' else 'ewingpa01' for n in topnames}
def num(x,alt=0):
 return float(x) if x not in (None,'NA','') else alt
def rank(x):
 g=max(1,num(x['g']));mp=num(x['mp'],g*20)
 return (num(x['pts'])+.65*num(x['trb'])+1.4*num(x['ast'])+1.4*num(x['blk'])+1.6*num(x['stl'])+.25*mp)/(g+13)**.98
def core_legend(k):
 return k in hall or (k in hs and sum(num(r['g']) for r in players[k])>=250) or stars[k]>=5 or elite[k]>=3 or bool(awards[k]&{'nba dpoy','nba mvp'})
# A second path for postseason, defensive and reserve standouts. No rating bonus.
# NBA Finals MVPs not already selected by core_legend or in the base roster (1981, 2015).
finals={'maxwece01','iguodan01'}
sixth=collections.Counter(x['player_id'] for x in read('Player Award Shares') if x['winner']=='TRUE' and x['award']=='nba smoy')
all_defense=collections.Counter(x['player_id'] for x in read('End of Season Teams') if x['lg']=='NBA' and x['type']=='All-Defense')
def legend(k):
 return core_legend(k) or k in finals or sixth[k]>=2 or all_defense[k]>=5 or (stars[k]>=3 and elite[k]>=1)
def proto(k):
 info=infos[k];r=max(players[k],key=rank);p=r['pos'] if r['pos']!='NA' else {'F':'SF','G':'PG','C':'C'}.get(info['pos'][0],'SF')
 fields='g mp pts trb ast stl blk x3pa x3p fg fga ft fta'.split()
 return dict(key='h'+k,full=info['player'],en=info['player'],name=info['player'],team='LEG',peakTeam=r['team'],peakYear=int(r['season']),historical=True,legend=legend(k),h=round(int(info['ht_in_in'])*.0254,4),pos={'SF':'小前锋','PF':'大前锋','SG':'得分后卫','PG':'控球后卫','C':'中锋'}[p],stats=[int(r[f]) if r[f]!='NA' else None for f in fields])

def encode(obj):
 return json.dumps(obj,ensure_ascii=False,separators=(',',':'),allow_nan=False)
names=json.loads((here/'names.json').read_text())
numbers=json.loads((here/'numbers.json').read_text())
def identity(pid): return existing.get(pid,'h'+pid)
posNames=['控球后卫','得分后卫','小前锋','大前锋','中锋']
def position(row):
 pos=row['pos']
 if pos=='NA':
  info=infos[row['player_id']]
  pos={'C':'C','F':'PF' if int(info['ht_in_in'])>=80 else 'SF','G':'PG'}.get(info['pos'][0],'SF')
 return ['PG','SG','SF','PF','C'].index(pos)
def rating(row):
 """Relative to the season. All short samples shrink toward the bench."""
 k=row['player_id'];year=int(row['season']);games=num(row['g'])
 pct=percentiles[year][k,row['team']]
 exposure=min(1,(games/28)**.5)
 tier=72+exposure*(5*pct+8*pct**3+9*pct**12)
 if games>=15 and row['team']!='TOT':
  if (year,k) in asYear: tier=max(tier,86 if pct>.72 else 80)
  if (year,k) in allYear: tier=max(tier,92 if allYear[year,k]=='1st' else 88)
  if (year,k) in mvps: tier=max(tier,96)
 return min(97,round(tier))
asYear={(int(r['season']),r['player_id']) for r in read('All-Star Selections') if r['lg']=='NBA'}
allYear={(int(r['season']),r['player_id']):r['number_tm'] for r in read('End of Season Teams') if r['type'] in ('All-NBA','All-BAA')}
mvps={(int(r['season']),r['player_id']) for r in read('Player Award Shares') if r['award'] in ('nba mvp','baa mvp') and r['winner']=='TRUE'}
defense={(int(r['season']),r['player_id']):r['number_tm'] for r in read('End of Season Teams') if r['type']=='All-Defense'}
dpoy={(int(r['season']),r['player_id']) for r in read('Player Award Shares') if r['award']=='nba dpoy' and r['winner']=='TRUE'}
def grade(row):
 # Add defensive honors after choosing a representative year. Never infer defense from missing box scores.
 key=(int(row['season']),row['player_id'])
 floor=88 if key in dpoy else {'1st':84,'2nd':82}.get(defense.get(key),0)
 return max(rating(row),floor if num(row['g'])>=15 else 0)
years=collections.defaultdict(list)
for r in totals:years[int(r['season'])].append(r)
percentiles={y:{(r['player_id'],r['team']):i/(len(rs)-1) for i,r in enumerate(sorted(rs,key=rank))} for y,rs in years.items()}
shirts=lambda id,k:numbers.get(id,{}).get(k)
allcards=[];people=[]
for k,rs in players.items():
 if k in existing:continue
 info=infos[k];p=proto(k);best=max(rs,key=lambda x:(rating(x),rank(x)))
 y=int(best['season']);ab=best['team'];pts=grade(best)
 if k in hall:pts=max(pts,92)
 elif core_legend(k) and (stars[k] or elite[k] or awards[k]&{'nba dpoy','nba mvp'}):pts=max(pts,87)
 p.update(peakYear=y,peakTeam=ab,ovr=pts,pos=posNames[position(best)])
 p['stats']=[int(best[f]) if best[f]!='NA' else None for f in 'g mp pts trb ast stl blk x3pa x3p fg fga ft fta'.split()]
 aliases=names.get(p['key'],[p['en'],p['en'].split(' ')[-1]])
 p.update(full=aliases[0],name=aliases[1])
 mass=None if info['wt']=='NA' else int(info['wt'])
 flags=int(p['legend'])+2*int(k in hall)+4*int(k in hs)
 card=[p['key'],p['en'],*aliases[:2],aliases[2:],int(info['ht_in_in']),mass,y,ab,shirts(str(y)+ab,k),position(best),p['stats'],pts,flags]
 allcards.append(card);people.append(p)
teams=collections.defaultdict(list)
for r in totals:
 y=int(r['season']);ab=r['team'];k=r['player_id'];id=str(y)+ab
 if y>=2027:continue
 teams[id].append([identity(k),grade(r),position(r),shirts(id,k)]+[int(r[f]) if r[f]!='NA' else None for f in ('g','mp','pts','trb','ast','gs')])
# Only add verified appearances absent from the regular-season roster for this club.
# Totals are games, minutes, points, rebounds and assists. Keep the bench floor for tiny samples.
for entry in json.loads((here/'playoffs.json').read_text()):
 id,k=entry['club'],entry['playerId']
 y,ab=int(id[:4]),id[4:]
 key=identity(k)
 pos=['PG','SG','SF','PF','C'].index(entry['pos'])
 no=entry['number'];line=entry['totals']
 assert id in teams and len(line)==5 and line[0]>0 and all(row[0]!=key for row in teams[id]),(id,k)
 if 'profile' in entry:
  info=entry['profile'];en=info['name'];stats=info['stats']
  assert k not in players and not lookup.get(norm(en)) and stats[:5]==line and len(stats)==13
  full,short,*extra=names[key]
  allcards.append([key,en,full,short,extra,info['inches'],info['pounds'],y,ab,no,pos,stats,72,0,'po'])
  people.append(dict(key=key,full=full,name=short,en=en,historical=True,legend=False,team='LEG',peakTeam=ab,
                     peakYear=y,ovr=72,pos=posNames[pos],stats=stats,h=round(info['inches']*.0254,4)))
 else:
  assert k in players,k
 teams[id].append([key,72,pos,no,*line,entry.get('gs'),'po'])
assert len({p['key'] for p in people})==len(people)
for id,roster in teams.items():
 assert len(roster)>=5 and len(set(p[0] for p in roster))==len(roster),id
 roster.sort(key=lambda x:(-(x[5] or x[4]),-x[1],x[0]))
assert set(names).issubset(p['key'] for p in people)
assert all(not any(c in n for c in '<>&"') for p in people for n in (p['full'],p['name']))
assert all(s is None or (isinstance(s,str) and s.isdigit()) for rows in teams.values() for _,_,_,s,*_ in rows)
assert len(hall)==76 and len(teams)==1724 and len(players)==5163
assert len({identity(k) for k in players})==len(players)
data=dict(season=2026,cards=allcards,clubs=teams,top=sorted(identity(k) for k in hall))
path=repo/'js/history-data.js'
path.write_text('// Pixel Hoops · 历史赛季与球员索引，由 qa/history/build.py 生成。\nwindow.PH.historyData='+encode(data)+';\n')
if opt.export:opt.export.write_text(encode(people))
print(len(old),len(people),len(teams),sum(len(v) for v in teams.values()),len(names),path.stat().st_size)
