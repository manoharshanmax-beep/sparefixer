import {mkdirSync,writeFileSync,readFileSync,cpSync,rmSync} from 'node:fs';
import {dirname} from 'node:path';
import * as seo from './server/seo.mjs';
import data from './data.js';
import shared from './seo-shared.js';

const out='dist';
rmSync(out,{recursive:true,force:true});
mkdirSync(out);
for(const name of ['assets','mechanics.js','mechanics.css','data.js','seo-shared.js','script.js','style.css']) cpSync(name,out+'/'+name,{recursive:true});
const template=readFileSync('index.html','utf8');
const paths=new Set([...seo.indexablePaths(),'/shop','/sellers',...data.categories.map(shared.categoryPath),
  ...data.products.map(shared.productPath),...data.sellers.map(s=>'/seller/'+s.id),...shared.PRIVATE_ROUTES.map(p=>'/'+p)]);
function save(path,body) {
  const file=out+path;
  mkdirSync(dirname(file),{recursive:true});
  writeFileSync(file,body);
}
for(const path of paths){
  const route=seo.resolve(path);
  if(route.status!==200 || route.canonical!==path) throw Error('Invalid route '+path);
  save((path==='/'?'/index':path)+'.html',seo.renderPage(template,route).replace('window.SF_PATH_MODE=true;', 'window.SF_STATIC=true;window.SF_PATH_MODE=true;'));
}
save('/404.html',seo.notFoundHtml(seo.resolve('/missing')));
save('/sitemap.xml',seo.sitemapXml());
save('/robots.txt',seo.robotsTxt());
const feed=seo.merchantFeed();
if(feed)save('/feeds/google-merchant.xml',feed);
console.log(paths.size,'pages built,',seo.indexablePaths().length,'in sitemap');
