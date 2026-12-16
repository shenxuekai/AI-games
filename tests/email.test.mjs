import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir=mkdtempSync(join(tmpdir(),'youzuoji-mail-'));
process.env.AIGAMES_DATA_DIR=dir;
const { database }=await import('../src/server/database.mjs');
const { mailKeys,mailOptions,normalizeEmail,formatCode,issueCode,decryptJob,redeemCode }=await import('../src/server/mail-codes.mjs');
const { verificationMessage,deliverOne,transportSettings }=await import('../scripts/mail-service.mjs');
const db=database();
test.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
test.beforeEach(()=>{
  db.exec('DELETE FROM email_challenges');
  Object.assign(process.env,{MAIL_ENABLED:'true',MAIL_REGISTRATION_VERIFICATION_REQUIRED:'true',MAIL_DAILY_LIMIT:'100',MAIL_CODE_MINUTES:'10'});
});
const email='player@example.test',purpose='registration';
const issue=(time,address=email,ip='local')=>issueCode(db,{email:address,purpose},ip,null,time);
const lookup=id=>db.prepare('SELECT * FROM email_challenges WHERE id=?').get(id);
function proof(ticket) {
  const id=ticket.challenge_id;
  return {email,email_challenge_id:id,email_code:decryptJob(id,lookup(id).payload).code};
}
const redeem=(body,action=address=>address)=>redeemCode(db,body,purpose,null,action);
const limited=(s)=>e=>e.status===429&&e.retryAfter===s;

test('服务端设置、密钥文件和邮件模板',()=>{
  assert.equal(transportSettings({}),null);
  assert.equal(mailOptions({MAIL_ENABLED:'true'}).registration_verification_required,true);
  assert.throws(()=>mailOptions({MAIL_REGISTRATION_VERIFICATION_REQUIRED:'true'}));
  const env={MAIL_ENABLED:'true',MAIL_SMTP_HOST:'smtp.example.test',MAIL_SMTP_USERNAME:'sender',
    MAIL_FROM_ADDRESS:email,MAIL_SMTP_CONFIG_FILE:join(dir,'mail.env')};
  assert.throws(()=>transportSettings(env));
  writeFileSync(env.MAIL_SMTP_CONFIG_FILE,'MAIL_SMTP_HOST=smtp.example.test\nMAIL_SMTP_PASSWORD=test-only\nMAIL_FROM_NAME=ignored');
  const settings=transportSettings(env);
  assert.ok(settings.options.requireTLS&&settings.options.tls.rejectUnauthorized);
  assert.equal(settings.from.name,'游作集');
  assert.throws(()=>transportSettings({...env,MAIL_SMTP_SECURITY:'none'}));
  assert.throws(()=>transportSettings({...env,MAIL_SMTP_HOST:'other.test'}));
  assert.equal(normalizeEmail(' PLAYER@EXAMPLE.test '),email);
  for(const invalid of ['abc','two@@example.test','a..b@example.test','a@example.test\r\nTo:x@example.test'])
    assert.throws(()=>normalizeEmail(invalid));
  for(const purpose of ['registration','recovery','binding']){
    const message=verificationMessage(purpose,'042731',10);
    assert.ok(!message.subject.includes('042731'));
    for(const variant of [message.text,message.html]) {
      assert.match(variant,/042731/);assert.match(variant,/10 分钟/);assert.match(variant,/若非本人操作/);
    }
  }
});

test('保留前导零，按地址、用途、凭据和有效期校验，账号写入失败可重试',()=>{
  const ticket=issue(),id=ticket.challenge_id,row=lookup(id);
  const code=formatCode(42731);
  assert.equal(code,'042731');
  assert.ok(!JSON.stringify(ticket).includes(email)&&!Buffer.from(row.payload).includes(email));
  assert.throws(()=>decryptJob('wrong',row.payload));
  const digest=createHmac('sha256',mailKeys().mac).update(JSON.stringify(['code',id,row.email_key,purpose,null,code])).digest('hex');
  db.prepare('UPDATE email_challenges SET digest=? WHERE id=?').run(digest,id);
  const body={email,email_challenge_id:id,email_code:code};
  assert.throws(()=>redeem({...body,email:'other@example.test'}));
  assert.throws(()=>redeemCode(db,body,'recovery',null,()=>{}));
  assert.throws(()=>redeem({...body,email_code:Number(code)}));
  assert.throws(()=>redeem(body,()=>{throw new Error('rollback');}),/rollback/);
  assert.equal(lookup(id).consumed_at,null);
  assert.equal(redeem(body),email);
  assert.equal(lookup(id).payload,null);
  assert.throws(()=>redeem(body));
  const expired=proof(issue(Date.now()+61000));
  db.prepare('UPDATE email_challenges SET expires_at=?').run(Date.now());
  assert.throws(()=>redeem(expired));
});

test('重发作废旧码，五次错误作废新码并清理载荷',()=>{
  const now=Date.now();
  const old=proof(issue(now)),current=proof(issue(now+60000));
  assert.throws(()=>redeem(old));
  assert.equal(lookup(old.email_challenge_id).payload,null);
  const wrong=current.email_code==='123456'?'654321':'123456';
  for(let i=0;i<5;i++)assert.throws(()=>redeem({...current,email_code:wrong}));
  assert.throws(()=>redeem(current));
  const row=lookup(current.email_challenge_id);
  assert.equal(row.failures,5);
  assert.equal(row.delivery,'cancelled');
  assert.equal(row.payload,null);
});

test('按邮箱和 IP 限频，按北京时间跨日重置总额度',()=>{
  const now=Date.parse('2026-12-15T23:50:00+08:00');
  issue(now);
  assert.throws(()=>issue(now+1000,email.toUpperCase(),'other'),limited(59));
  for(let i=1;i<5;i++)issue(now+i*60000);
  assert.throws(()=>issue(now+300000),limited(3300));
  for(let i=0;i<25;i++)issue(now+300000,'p'+i+'@example.test');
  assert.throws(()=>issue(now+300000,'new@example.test'),limited(3300));
  process.env.MAIL_DAILY_LIMIT='30';
  assert.throws(()=>issue(now+300000,'new@example.test','other'),limited(300));
  issue(now+600000,'new@example.test','other');
});

test('临时失败最多投递三次，拒收、超时、过期和投递成功清除待发数据',async()=>{
  const now=Date.now(),id=issue(now).challenge_id;
  let calls=0;
  const fail=async()=>{calls++;throw Object.assign(new Error('private'),{responseCode:450,code:'EENVELOPE'});};
  await deliverOne(db,fail,1000,now);
  assert.equal(lookup(id).delivery,'pending');
  await deliverOne(db,fail,1000,now);
  assert.equal(calls,1);
  for(let i=0;i<3;i++)await deliverOne(db,fail,1000,now+20000+i*20000);
  assert.equal(calls,3);
  assert.equal(lookup(id).delivery,'failed');
  assert.equal(lookup(id).payload,null);
  for(const [reason,expected] of [[{responseCode:550},'permanent'],[{code:'ETIMEDOUT'},'timeout']]) {
    const key=issue(now,expected+'@example.test').challenge_id;
    await deliverOne(db,async()=>{throw reason;},1000,now);
    assert.equal(lookup(key).error_type,expected);
    assert.equal(lookup(key).delivery,expected==='permanent'?'failed':'pending');
  }
  const key=issue(now,'sent@example.test').challenge_id;
  const digits=decryptJob(key,lookup(key).payload).code;
  let sent;
  await deliverOne(db,async msg=>{sent=msg;},1000,now);
  assert.ok(sent.text.includes(digits));
  assert.equal(lookup(key).delivery,'sent');
  assert.equal(lookup(key).payload,null);
  assert.equal(await deliverOne(db,fail,1000,now+600000),false);
  assert.equal(db.prepare('SELECT count(*) n FROM email_challenges WHERE payload IS NOT NULL').get().n,0);
});

test('多个投递进程互斥领取同一任务，超时中断后才重新领取',async()=>{
  const now=Date.now(),id=issue(now).challenge_id;
  let calls=0,finish;
  const pending=new Promise(resolve=>{finish=resolve;});
  const send=async()=>{calls++;await pending;};
  const active=deliverOne(db,send,1000,now);
  assert.equal(await deliverOne(db,send,1000,now+2000),false);
  assert.equal(calls,1);
  finish();
  await active;
  assert.equal(lookup(id).delivery,'sent');
  const next=issue(now,'resume@example.test').challenge_id;
  db.prepare("UPDATE email_challenges SET delivery='sending',attempts=1,due_at=? WHERE id=?").run(now+1000,next);
  assert.equal(await deliverOne(db,send,1000,now),false);
  assert.equal(await deliverOne(db,send,1000,now+1000),true);
  assert.equal(lookup(next).attempts,2);
  assert.equal(calls,2);
});
