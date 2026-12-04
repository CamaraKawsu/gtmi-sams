process.env.GEO_LOOKUP='off';
process.env.JWT_ACCESS_SECRET='x'; process.env.JWT_REFRESH_SECRET='y';
const root=require('path').resolve(__dirname,'../..');
const now=Date.now();
const adm={id:'u1',fullName:'demo administrator',email:'demo.admin@gtmi.demo',role:'ADMIN'};
const rows=[
  {action:'LOGIN',createdAt:new Date(now-1000),ipAddress:'1.2.3.4',afterJson:{device:'Chrome on Windows'},actor:adm},
  {action:'LOGIN_FAILED',createdAt:new Date(now-5000),ipAddress:'5.6.7.8',afterJson:{email:'nobody@x.com'},actor:null},
  {action:'LOGIN',createdAt:new Date(now-90000000),ipAddress:'9.9.9.9',afterJson:null,actor:adm},
];
const fake={auditLog:{findMany:async()=>rows}};
require.cache[require.resolve(root+'/src/lib/prisma')]={id:'p',filename:'p',loaded:true,exports:fake};
const jwt=require(root+'/node_modules/jsonwebtoken'),express=require(root+'/node_modules/express');
const app=express();app.use(express.json());app.use('/api/audit',require(root+'/src/routes/audit'));
const test=require('node:test'),assert=require('node:assert');let s,b;
test.before(()=>new Promise(r=>{s=app.listen(0,()=>{b='http://127.0.0.1:'+s.address().port;r()})}));test.after(()=>s.close());
const call=(role)=>fetch(b+'/api/audit/access',{headers:{Authorization:'Bearer '+jwt.sign({id:'a',role},'x')}});
test('access history: per-person summary, newest first, failed attempts kept, admin only',async()=>{
  assert.equal((await call('LECTURER')).status,403);
  const d=await (await call('ADMIN')).json();
  assert.equal(d.summary.signInsLast24h,1); assert.equal(d.summary.failedLast24h,1); assert.equal(d.summary.people,1);
  assert.equal(d.users[0].signIns,2); assert.equal(d.users[0].lastIp,'1.2.3.4'); assert.equal(d.users[0].lastDevice,'Chrome on Windows');
  assert.equal(d.events.length,3); assert.equal(d.events[1].ok,false); assert.equal(d.events[1].who,'nobody@x.com');
});
test('device label is short and never the full user-agent',()=>{
  const {deviceLabel}=require(root+'/src/lib/device');
  assert.equal(deviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36 Edg/120'),'Edge on Windows');
  assert.equal(deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit Safari/604'),'Safari on iOS');
  assert.equal(deviceLabel(''),'Unknown device');
});
