"""Rebuild the companion directory: python tools/import_places.py PATH_TO_PLACES_PARQUET ...
Requires pyarrow. See assets/places/NOTICE.txt for release and selection.
"""
from pathlib import Path
from collections import defaultdict
from math import floor
import json
import re
import sys
import pyarrow.dataset as ds

root = Path(__file__).resolve().parents[1]
dest = root / 'assets' / 'places'
dest.mkdir(exist_ok=True)
cells = set(re.findall(r'"(\d+_\d+)"',(root/'assets/region/index.js').read_text()))
groups = {
 'mechanic':{'automotive_repair','motorcycle_repair','engine_repair_service','auto_body_shop','truck_repair','transmission_repair','brake_service_and_repair','auto_restoration_service'},
 'parts':{'auto_parts_store','motorcycle_parts_store'},
 'service':{'automotive_service','oil_change_station'},
 'tyres':{'tire_dealer_and_repair','tire_shop','wheel_and_rim_repair'},
 'battery':{'car_battery_store','vehicle_battery_store'},
 'electrical':{'auto_electrical_repair'},
 'emergency':{'emergency_roadside_service'},
}
cats={tag:kind for kind,tags in groups.items() for tag in tags}
x=ds.field(('bbox','xmin')); y=ds.field(('bbox','ymin'))
where=(x>=76)&(x<81)&(y>=7.75)&(y<14)&ds.field(('taxonomy','primary')).isin(list(cats))
shards=defaultdict(list); unique=set(); sources=set()
for filename in sys.argv[1:]:
 scan=ds.dataset(filename).scanner(columns=['id','bbox','taxonomy','names','addresses','phones','confidence','operating_status','sources'],filter=where,batch_size=16000)
 for batch in scan.to_batches():
  for p in batch.to_pylist():
   lat,lon=p['bbox']['ymin'],p['bbox']['xmin']
   if f'{floor(lon*4)}_{floor(lat*4)}' not in cells: continue
   name=(p['names'] or {}).get('primary','').strip()
   src=p['sources'] or []
   if not name or not src or any(s.get('license')!='CDLA-Permissive-2.0' for s in src): continue
   if p['operating_status'] in ('permanently_closed','temporarily_closed') or (p['confidence'] or 0)<.5: continue
   kind=cats[p['taxonomy']['primary']]
   if p['id'] in unique:continue
   unique.add(p['id'])
   if kind=='parts' and re.search(r'\b(?:tyre|tire|wheel alignment)',name,re.I):kind='tyres'
   addr=(p['addresses'] or [{}])[0]
   sources.update(s['dataset'] for s in src if s.get('dataset'))
   entry=[p['id'],name,round(lat,6),round(lon,6),kind,', '.join(filter(None,[addr.get('freeform'),addr.get('locality'),addr.get('postcode')])),(p['phones'] or [''])[0]]
   shards[f'{floor(lon*2)}_{floor(lat*2)}'].append(entry)
def js(v):return json.dumps(v,ensure_ascii=False,separators=(',',':')).replace('\u2028','\\u2028').replace('\u2029','\\u2029')
for k,rows in shards.items():
 (dest/(k+'.js')).write_text('SparefixerPlaces.cells.set('+js(k)+','+js(sorted(rows))+');\n')
(dest/'index.js').write_text('const SparefixerPlaces={date:"2026-11-18",keys:new Set('+js(sorted(shards))+'),cells:new Map()};\n')
print(len(unique),'places;',len(shards),'cells;',sorted(sources))
