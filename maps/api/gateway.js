import worker from '../worker.js'
const limits=new Map()
const LIMITER={limit({key}){
 const now=Date.now()
 if(limits.size>5000)for(const [k,v] of limits)if(v.until<now)limits.delete(k)
 let entry=limits.get(key)
 if(!entry||entry.until<now){entry={n:0,until:now+60000};limits.set(key,entry)}
 return {success:++entry.n<=30}
}}
export default async function handler(req,res){
 const env={LIMITER,SITE:process.env.SITE||'https://'+(process.env.VERCEL_URL||'maps.sparefixer.com'),
 OVERPASS:'https://maps.mail.ru/osm/tools/overpass/api/interpreter',GEOCODER:'https://photon.komoot.io/api/',
 DRIVE:'https://router.project-osrm.org/{action}/v1/driving',WALK:'https://routing.openstreetmap.de/routed-foot/{action}/v1/driving',
 TILES:'https://tile.openstreetmap.org/{z}/{x}/{y}.png'}
 for(const k of ['SUPABASE_URL','PUBLIC_KEY','EVENT_KEY','OVERPASS','GEOCODER','DRIVE','WALK','MOTORCYCLE','TILES','CREDIT'])if(process.env[k])env[k]=process.env[k]
 const path='/'+String(req.query.path||'').split('/').map(x=>encodeURIComponent(x)).join('/')
 if(!/^\/(api|mechanics|shops|bike-repair|spare-parts)\/|^\/sitemap\.xml$/.test(path))return res.status(404).end()
 const request=new Request('https://maps.invalid'+path,{method:req.method,headers:{'content-type':req.headers['content-type']||'','cf-connecting-ip':req.headers['x-vercel-forwarded-for']||req.socket.remoteAddress||'unknown'},body:req.method==='POST'?(typeof req.body==='string'?req.body:JSON.stringify(req.body)):undefined})
 const r=await worker.fetch(request,env)
 res.statusCode=r.status
 r.headers.forEach((v,k)=>res.setHeader(k,v))
 res.end(Buffer.from(await r.arrayBuffer()))
}
