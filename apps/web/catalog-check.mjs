import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import catalog from './catalog.json' with {type:'json'};
import {createServer} from 'node:http';
import fs from 'node:fs';
const server=createServer((req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 if(path==='/api/products')return res.end(JSON.stringify({mode:'catalog',docs:catalog.map((v,i)=>({...v,id:i+1}))}));
 const file='dist'+path+(path.endsWith('/')?'index.html':'');
 if(!fs.existsSync(file)){res.writeHead(404);return res.end()}
 res.setHeader('content-type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':'image/webp');
 res.end(fs.readFileSync(file));
}).listen(8922,'127.0.0.1');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
try {
for(const width of [375,1440]){
const p=await browser.newPage({viewport:{width,height:880}});
p.setDefaultTimeout(4000);
const errors=[];
p.on('pageerror',e=>errors.push(e.message));
const root='http://127.0.0.1:8922';
p.on('request',r=>{if(!r.url().startsWith(root+'/') || r.method()!=='GET') errors.push(r.method())});
await p.goto(root+'/?checkout=success');
await p.locator('.product').first().waitFor();
assert.equal(await p.getByRole('button',{name:/カート|注文|決済/}).count(),0);
assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
await p.locator('.card').first().click();
const save=p.getByRole('button',{name:'お気に入りに追加',exact:true});
await save.click();
await p.reload();
await p.getByRole('button',{name:'お気に入りに保存済み',exact:true}).waitFor();
assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
for(const path of ['terms','privacy','tokushoho']){
 await p.goto(root+'/'+path+'/');
 assert(!/テスト決済|Stripe|デモストア/.test(await p.locator('main').innerText()));
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
}
assert.deepEqual(errors,[]);
console.log(width,'ok');
await p.close();
}
}finally{server.close(); await browser.close()}
