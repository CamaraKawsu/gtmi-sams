process.env.JWT_ACCESS_SECRET='x'; process.env.JWT_REFRESH_SECRET='y';
const root=require('path').resolve(__dirname,'../..');
const argon2=require(root+'/node_modules/argon2');
let user; const audits=[];
const fake={
  user:{findFirst:async()=>user,update:async({data})=>{user={...user,...data};return user;}},
  auditLog:{create:async(a)=>{audits.push(a);return a}},
  $transaction:async(fn)=>fn(fake),
};
require.cache[require.resolve(root+'/src/lib/prisma')]={id:'p',filename:'p',loaded:true,exports:fake};
const express=require(root+'/node_modules/express'),cp=require(root+'/node_modules/cookie-parser');
const {requireAuth}=require(root+'/src/middleware/auth');
const app=express();app.use(express.json());app.use(cp());
app.use('/api/auth',require(root+'/src/routes/auth'));
app.get('/api/students',requireAuth,(q,r)=>r.json({ok:true}));
const test=require('node:test'),assert=require('node:assert');let s,b;
test.before(()=>new Promise(r=>{s=app.listen(0,()=>{b='http://127.0.0.1:'+s.address().port;r()})}));test.after(()=>s.close());
const post=(p,body,tok)=>fetch(b+p,{method:'POST',headers:{'Content-Type':'application/json',...(tok?{Authorization:'Bearer '+tok}:{})},body:JSON.stringify(body)});
test('first sign-in: flagged, locked to change-password, then free',async()=>{
  user={id:'U1',email:'a@x.gm',fullName:'A',role:'LECTURER',isActive:true,mustChangePassword:true,passwordHash:await argon2.hash('Temp-pass1')};
  const l=await(await post('/api/auth/login',{email:'a@x.gm',password:'Temp-pass1'})).json();
  assert.equal(l.user.mustChangePassword,true);
  const blocked=await fetch(b+'/api/students',{headers:{Authorization:'Bearer '+l.accessToken}});
  assert.equal(blocked.status,403); assert.equal((await blocked.json()).code,'PASSWORD_CHANGE_REQUIRED');
  assert.equal((await post('/api/auth/change-password',{currentPassword:'wrong',newPassword:'Brand-new9'},l.accessToken)).status,400);
  for (const bad of ['short1','onlyletters','12345678','Temp-pass1']) assert.equal((await post('/api/auth/change-password',{currentPassword:'Temp-pass1',newPassword:bad},l.accessToken)).status,400,bad);
  const ok=await post('/api/auth/change-password',{currentPassword:'Temp-pass1',newPassword:'Brand-new9'},l.accessToken);
  assert.equal(ok.status,200); const t=(await ok.json()).accessToken;
  assert.equal(user.mustChangePassword,false);
  assert.equal((await fetch(b+'/api/students',{headers:{Authorization:'Bearer '+t}})).status,200);
  assert.equal((await post('/api/auth/login',{email:'a@x.gm',password:'Brand-new9'})).status,200);
  assert.equal((await post('/api/auth/login',{email:'a@x.gm',password:'Temp-pass1'})).status,401);
  assert.ok(audits.some(a=>a.data?.action==='PASSWORD_CHANGE'||a.action==='PASSWORD_CHANGE'||JSON.stringify(a).includes('PASSWORD_CHANGE')));
});
