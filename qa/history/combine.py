"""python3 qa/history/combine.py '/path/to/draftcombinestats_*.parquet' (requires duckdb)."""
import csv, sys
from pathlib import Path
import duckdb

here = Path(__file__).parent
measurements = duckdb.execute("""select player_id,season-1,standing_vertical_leap,max_vertical_leap,
    wingspan,bench_press from read_parquet(?,union_by_name=true)""", [sys.argv[1]]).fetchall()
data = {(str(pid),str(year)):v for pid,year,*v in measurements}
with (here/'vertical.csv').open('w') as out:
    writer = csv.writer(out,lineterminator='\n')
    writer.writerow(['key','standing','max','span','bench'])
    for r in csv.DictReader((here.parent/'footwork/combine.csv').open()):
        if (r['player_id'],r['year']) in data:
            writer.writerow([r['key'],*data[r['player_id'],r['year']]])
