process.env.JWT_ACCESS_SECRET='x'; process.env.JWT_REFRESH_SECRET='y';
const root=require('path').resolve(__dirname,'../..');
const SID='11111111-1111-4111-8111-111111111111', R1='aaaaaaaa-1111-4111-8111-111111111111', R2='bbbbbbbb-1111-4111-8111-111111111111', R3='cccccccc-1111-4111-8111-111111111111';
const bands=[{minScore:96,maxScore:100,letter:'A+',award:'DISTINCTION',isPass:true},{minScore:80,maxScore:89,letter:'B',award:'PASS',isPass:true},{minScore:0,maxScore:79,letter:'F',award:'FAIL',isPass:false}];
const reg=(id,title,total,letter)=>({id,offering:{course:{code:'M'+id.slice(0,2),title},components:[{id:'a',isExam:false},{id:'e',isExam:true}],gradingScheme:{bands}},scores:[],result:{totalScore:total,letterGrade:letter}});
let programmeCode='CIT';
const regs=()=>[reg(R1,'Computer Basics',86,'B'),reg(R2,'Operating Systems',70,'F'),reg(R3,'Spreadsheets',50,'F')];
const fees=[]; 
const fake={
  student:{findFirst:async()=>({id:SID,programme:{code:programmeCode,feeStructures:[{amount:3500}]}})},
  registration:{findMany:async()=>regs()},
  remedialFee:{findMany:async()=>fees,create:async(a)=>{const r={id:'rf'+fees.length,...a.data};fees.push(r);return r;}},
  auditLog:{create:async(a)=>a},$transaction:async(fn)=>fn(fake),
};
require.cache[require.resolve(root+'/src/lib/prisma')]={id:'p',filename:'p',loaded:true,exports:fake};
const jwt=require(root+'/node_modules/jsonwebtoken'),express=require(root+'/node_modules/express');
const app=express();app.use(express.json());app.use('/api/fees',require(root+'/src/routes/fees'));
const test=require('node:test'),assert=require('node:assert');let s,b;
test.before(()=>new Promise(r=>{s=app.listen(0,()=>{b='http://127.0.0.1:'+s.address().port;r()})}));test.after(()=>s.close());
const post=(body,role='ADMIN')=>fetch(b+'/api/fees/remedial-payments',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+jwt.sign({id:'a',role},'x')},body:JSON.stringify(body)});
const base={studentId:SID,branch:'Ecobank',paidAt:'2026-12-03T12:00:00.000Z',receiptNo:'R77',bankRec:'S77'};
test('a resit fee must match a published fail, be the exact fee, and not be paid twice',async()=>{
  assert.equal((await post({...base,kind:'RESIT',registrationId:R2,amount:500},'LECTURER')).status,403);
  assert.equal((await post({...base,kind:'RESIT',registrationId:R1,amount:500})).status,400); // R1 passed: nothing to pay
  assert.equal((await post({...base,kind:'RESIT',registrationId:R3,amount:500})).status,400); // R3 is a repeat, not a resit
  const short=await post({...base,kind:'RESIT',registrationId:R2,amount:300}); assert.equal(short.status,400); assert.match((await short.json()).error,/D 500/);
  const ok=await post({...base,kind:'RESIT',registrationId:R2,amount:500}); assert.equal(ok.status,201);
  assert.equal(fees[0].registrationId,R2); assert.equal(fees[0].recordedBy,'a');
  assert.equal((await post({...base,kind:'RESIT',registrationId:R2,amount:500})).status,409); // already paid
});
test('CIT repeat is D1,000 per module; CTE repeat is the whole course at the full fee, once',async()=>{
  const cit=await post({...base,kind:'REPEAT_MODULE',registrationId:R3,amount:1000}); assert.equal(cit.status,201);
  fees.length=0; programmeCode='CTE';
  assert.equal((await post({...base,kind:'REPEAT_COURSE',amount:1000})).status,400); // not D1,000 for CTE
  const cte=await post({...base,kind:'REPEAT_COURSE',amount:3500}); assert.equal(cte.status,201);
  assert.equal(fees[0].registrationId,null);
  assert.equal((await post({...base,kind:'REPEAT_COURSE',amount:3500})).status,409);
});
