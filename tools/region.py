"""Build the optional regional fallback from a Tamil Nadu OSM PBF. pip install osmium shapely.
Usage: python tools/region.py INPUT.osm.pbf
The live locator searches worldwide; only the bundled outage fallback is regional.
"""
import hashlib
import json
import sys
from collections import defaultdict
from datetime import datetime, timezone
from math import floor
from pathlib import Path
import osmium
from shapely.geometry import LineString
from shapely.ops import clip_by_rect

root = Path(__file__).resolve().parents[1]
dest = root / "assets" / "region"
dest.mkdir(exist_ok=True)
source = Path(sys.argv[1])
cells = defaultdict(lambda: {"roads": [], "labels": []})
shops = []
places = []
postcodes = defaultdict(list)
tiers = {
    "motorway": 0, "trunk": 0, "primary": 1, "secondary": 2, "tertiary": 3,
    "motorway_link": 1, "trunk_link": 1, "primary_link": 2, "secondary_link": 3,
}
def compact(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")).replace('\u2028','\\u2028').replace('\u2029','\\u2029')
def cell(x,y):
    return f"{x}_{y}"
def candidate(t):
    return (t.get("shop") in {"car_parts","car_repair","car_service","motorcycle_parts","motorcycle_repair",
        "motorcycle_service","vehicle_service","vehicle_repair","vehicle_parts","auto_parts","tyres","tires",
        "tyre_repair","car_battery","vehicle_battery","auto_battery","batteries"}
        or t.get("craft") in {"car_repair","motorcycle_repair","auto_electrician","vehicle_electrician"}
        or t.get("emergency") in {"road_service","breakdown_service","roadside_assistance"}
        or t.get("amenity") in {"roadside_assistance","breakdown_service"}
        or any(tag.k.startswith(("service:vehicle:","service:motorcycle:")) for tag in t))
def record(t,typ,ident,lat,lon):
    needed={"name","name:en","shop","craft","amenity","emergency","battery","access","disused","abandoned","phone","contact:phone","opening_hours"}
    tags={tag.k:tag.v for tag in t if tag.k in needed or tag.k.startswith(("addr:","service:vehicle:","service:motorcycle:"))}
    shops.append({"type":typ,"id":ident,"lat":round(lat,6),"lon":round(lon,6),"tags":tags})
class Extract(osmium.SimpleHandler):
    def node(self,n):
        if not len(n.tags): return
        postal=n.tags.get("addr:postcode") or n.tags.get("postal_code")
        if postal and len(postal)==6 and postal.isdigit():
            postcodes[postal].append((n.location.lat,n.location.lon))
        if n.tags.get("place") in ("city","town","suburb","village") and n.tags.get("name"):
            lon,lat=n.location.lon,n.location.lat
            places.append([n.tags.get("name:en") or n.tags.get("name"), n.tags.get("name:ta") or "", n.tags.get("place"),round(lat,5),round(lon,5)])
            cells[cell(floor(lon*4),floor(lat*4))]["labels"].append([round(lat,4),round(lon,4),n.tags.get("name:en") or n.tags.get("name"),n.tags.get("place")])
        if candidate(n.tags):
            record(n.tags,"node",n.id,n.location.lat,n.location.lon)
    def way(self,w):
        tier=tiers.get(w.tags.get("highway"))
        poi=candidate(w.tags)
        if tier is None and not poi: return
        points=[(n.lon,n.lat) for n in w.nodes if n.location.valid()]
        if len(points)<2: return
        geom=LineString(points)
        x,y,X,Y=geom.bounds
        if poi: record(w.tags,"way",w.id,(y+Y)/2,(x+X)/2)
        if tier is None: return
        line=geom.simplify(.00015,preserve_topology=False)
        for cx in range(floor(4*x),floor(4*X)+1):
            for cy in range(floor(4*y),floor(4*Y)+1):
                piece=clip_by_rect(line,cx/4,cy/4,(cx+1)/4,(cy+1)/4)
                segments=[piece] if piece.geom_type=="LineString" else getattr(piece,"geoms",[])
                for segment in segments:
                    if segment.geom_type!="LineString" or segment.is_empty: continue
                    encoded=[round(v*10000) for lon,lat in segment.coords for v in (lat,lon)]
                    cells[cell(cx,cy)]["roads"].append([tier,encoded])
with osmium.io.Reader(str(source)) as reader:
    timestamp=reader.header().get("osmosis_replication_timestamp")
if not timestamp:
    timestamp=datetime.now(timezone.utc).strftime("%Y-%m-%d")+" (extraction date)"
Extract().apply_file(str(source),locations=True,idx="flex_mem")
# Use a representative mapped address per PIN to locate its search area.
for postal,points in sorted(postcodes.items()):
    ordered=sorted(points)
    lat,lon=ordered[len(ordered)//2]
    places.append([postal,"","PIN",round(lat,5),round(lon,5)])
(dest/"places.js").write_text("SparefixerRegion.places="+compact(places)+";\n")
for key,data in cells.items():
    (dest/(key+".js")).write_text("SparefixerRegion.cells.set("+compact(key)+","+compact(data)+");\n")
(dest/"index.js").write_text("const SparefixerRegion = {date:"+compact(timestamp[:10])+", keys:new Set("+compact(sorted(cells))+"), cells:new Map()};\n")
(dest/"shops.js").write_text("SparefixerRegion.shops=SparefixerOSM.businesses("+compact(shops)+");\n")
print(len(shops),"candidate records,",len(cells),"map cells;",timestamp,hashlib.file_digest(source.open("rb"),"sha256").hexdigest(),flush=True)
