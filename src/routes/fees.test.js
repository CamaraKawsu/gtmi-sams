process.env.JWT_ACCESS_SECRET='x'; process.env.JWT_REFRESH_SECRET='y';
const root=require('path').resolve(__dirname,'../..');
const SID='11111111-1111-4111-8111-111111111111', FID='22222222-2222-4222-8222-222222222222', OTHER='33333333-3333-4333-8333-333333333333';
const made=[];
const fake={
  student:{
    findFirst:async()=>({programmeId:'P1'}),
    findMany:async({where})=>where.deletedAt!==null?[{id:'dead',matricNumber:'X',firstName:'Deleted',lastName:'Person',payments:[],scholarships:[],cohort:null},{id:SID,matricNumber:'CTE/01/26/001',firstName:'ebrima',lastName:'JALLOW',payments:[],scholarships:[],cohort:null}]:[{id:SID,matricNumber:'CTE/01/26/001',firstName:'ebrima',lastName:'JALLOW',payments:[{amount:1750}],scholarships:[],cohort:{code:'CTE-2026-01'}}],
  },
  feeStructure:{
    findFirst:async({where})=>('deletedAt' in where ? (()=>{throw new Error('FeeStructure has no deletedAt column');})() : where.id===OTHER?{programmeId:'P2'}:where.id===FID?{id:FID,programmeId:'P1',amount:3500}:{id:FID,amount:3500}),
  },
  payment:{create:async(a)=>{made.push(a.data);return {id:'pay1',...a.data};}},
  auditLog:{create:async(a)=>a},$transaction:async(fn)=>fn(fake),
};
require.cache[require.resolve(root+'/src/lib/prisma')]={id:'p',filename:'p',loaded:true,exports:fake};
const jwt=require(root+'/node_modules/jsonwebtoken'),express=require(root+'/node_modules/express');
const app=express();app.use(express.json());app.use('/api/fees',require(root+'/src/routes/fees'));
const test=require('node:test'),assert=require('node:assert');let s,b;
test.before(()=>new Promise(r=>{s=app.listen(0,()=>{b='http://127.0.0.1:'+s.address().port;r()})}));test.after(()=>s.close());
const call=(m,p,role='ADMIN',body)=>fetch(b+p,{method:m,headers:{'Content-Type':'application/json',Authorization:'Bearer '+jwt.sign({id:'a',role},'x')},body:body&&JSON.stringify(body)});
const pay={studentId:SID,feeStructureId:FID,amount:1750,branch:'Ecobank',paidAt:'2026-12-02T12:00:00.000Z',receiptNo:'R10',bankRec:'S10'};
test('admin records a payment; it is saved with the bank, receipt and who recorded it',async()=>{
  const r=await call('POST','/api/fees/payments','ADMIN',pay); assert.equal(r.status,201);
  assert.equal(made[0].branch,'Ecobank'); assert.equal(made[0].receiptNo,'R10'); assert.equal(made[0].recordedBy,'a');
});
test('a fee from another programme is refused, and lecturers cannot record payments',async()=>{
  assert.equal((await call('POST','/api/fees/payments','ADMIN',{...pay,feeStructureId:OTHER})).status,400);
  assert.equal((await call('POST','/api/fees/payments','LECTURER',pay)).status,403);
  assert.equal((await call('POST','/api/fees/payments','ADMIN',{...pay,amount:-5})).status,400);
});
test('fees screen data: names in proper case, fee id for the form, balance computed',async()=>{
  const r=await call('GET','/api/fees/dashboard?programmeId=P1'); assert.equal(r.status,200); const d=await r.json();
  assert.equal(d.students.length,1,'deleted students never appear'); assert.equal(d.feeStructureId,FID); assert.equal(d.students[0].name,'Ebrima Jallow'); assert.equal(d.students[0].balance,1750); assert.equal(d.students[0].cohort,'CTE-2026-01');
});
