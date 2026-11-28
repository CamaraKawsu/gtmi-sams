process.env.JWT_ACCESS_SECRET='x'; process.env.JWT_REFRESH_SECRET='y';
const root=require('path').resolve(__dirname,'../..');
let counts={course:0,student:0,cohort:0}; const upd=[];
const fake={
  programme:{findFirst:async()=>({id:'P1',code:'CIT',name:'Cert IT'}),update:async(a)=>{upd.push(a.data);return {id:'P1',...a.data}}},
  course:{count:async()=>counts.course},student:{count:async()=>counts.student},cohort:{count:async()=>counts.cohort},
  auditLog:{create:async(a)=>a},$transaction:async(fn)=>fn(fake),
};
require.cache[require.resolve(root+'/src/lib/prisma')]={id:'p',filename:'p',loaded:true,exports:fake};
const jwt=require(root+'/node_modules/jsonwebtoken'),express=require(root+'/node_modules/express');
const app=express();app.use(express.json());app.use('/api/programmes',require(root+'/src/routes/programmes'));
const test=require('node:test'),assert=require('node:assert');let s,b;
test.before(()=>new Promise(r=>{s=app.listen(0,()=>{b='http://127.0.0.1:'+s.address().port;r()})}));test.after(()=>s.close());
const call=(m,p,role='ADMIN',body)=>fetch(b+p,{method:m,headers:{'Content-Type':'application/json',Authorization:'Bearer '+jwt.sign({id:'a',role},'x')},body:body&&JSON.stringify(body)});
test('edit changes name/duration/field but never the code; admin only',async()=>{
  assert.equal((await call('PATCH','/api/programmes/P1','ADMIN',{name:'Certificate in IT',durationMonths:3,fieldOfEducation:'ICT',code:'HACK'})).status,200);
  assert.deepEqual(upd[0],{name:'Certificate in IT',durationMonths:3,fieldOfEducation:'ICT'});
  assert.equal((await call('PATCH','/api/programmes/P1','LECTURER',{name:'x'})).status,403);
});
test('delete is refused while modules, classes or students exist',async()=>{
  counts={course:6,student:0,cohort:1}; const r=await call('DELETE','/api/programmes/P1'); assert.equal(r.status,409); assert.match((await r.json()).error,/6 modules, 1 class/);
  counts={course:0,student:0,cohort:0}; assert.equal((await call('DELETE','/api/programmes/P1')).status,200);
  assert.equal((await call('DELETE','/api/programmes/P1','LECTURER')).status,403);
});
test('a fee on create/edit is saved as a new fee row, not on the programme',async()=>{
  const fees=[]; fake.feeStructure={findFirst:async()=>null,create:async(a)=>{fees.push(a.data);return a.data}};
  fake.programme.create=async(a)=>({id:'P9',...a.data});
  const r=await call('POST','/api/programmes','ADMIN',{code:'VED',name:'Video Editing',durationMonths:3,fee:4000});
  assert.equal(r.status,201); assert.equal(fees[0].amount,4000); assert.equal(fees[0].programmeId,'P9'); assert.equal(fees[0].currency,'GMD');
  assert.equal('fee' in (await r.json()),false);
});
