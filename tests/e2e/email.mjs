import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { withTestSite } from './site.mjs';
import { launchBrowser, playTide, publish, setUpAdmin, tide, upload, verifyPlayerLogin } from './game-flow.mjs';

// The only destination for integration-test mail is this loopback SMTP listener.
async function receiver(t) {
  const messages=[];
  const server=createServer(socket=>{
    socket.setEncoding('utf8');
    const reply=s=>socket.write(s+'\r\n');
    let buffer='',data=null;
    reply('220 local.test SMTP');
    socket.on('data',chunk=>{
      buffer+=chunk;
      while(buffer.includes('\r\n')) {
        const end=buffer.indexOf('\r\n'),line=buffer.slice(0,end);
        buffer=buffer.slice(end+2);
        if(data!==null) {
          if(line!=='.') {data.push(line.replace(/^\.\./,'.'));continue;}
          messages.push(data.join('\r\n'));
          data=null;
          reply('250 OK');
        } else if(line.startsWith('EHLO')) reply('250-local.test\r\n250 8BITMIME');
        else if(line==='DATA') {data=[];reply('354 Continue');}
        else if(line==='QUIT') socket.end('221 Bye\r\n');
        else reply('250 OK');
      }
    });
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  return {port:String(server.address().port),messages,async code(email,index,action) {
    for(let i=0;i<100&&!messages[index];i++) await delay(100);
    const message=messages[index];
    assert.ok(message?.includes('To: '+email),'SMTP recipient');
    const match=message.match(/Content-Type: text\/plain[^\r]*\r\nContent-Transfer-Encoding: ([\w-]+)\r\n\r\n([\s\S]+?)\r\n--/i);
    assert.ok(match,'text MIME part');
    const decoded=match[1]==='base64'?Buffer.from(match[2],'base64').toString('utf8'):match[2];
    const code=decoded.match(/验证码\s+(\d{6})/)?.[1];
    assert.ok(code && decoded.includes('10 分钟') && decoded.includes(action),'mail body');
    assert.ok(message.includes('Content-Type: text/html'));
    return code;
  }};
}

test('SMTP 验证注册并提交成绩、邮箱找回、旧账号补绑及并发验证',{timeout:240000},async t=>{
  const smtp=await receiver(t);
  await withTestSite(async ({site,databaseFile,restart})=>{
    const browser=await launchBrowser();
    const db=new DatabaseSync(databaseFile);
    db.exec('PRAGMA busy_timeout=5000');
    try {
      const [admin,old,player,other]=await Promise.all(Array.from({length:4},()=>browser.newPage()));
      const post=(page,action,data)=>page.request.post(site+'/api/play/'+action,{data,headers:{Origin:site}});
      async function api(page,action,data,status=200) {
        const res=data?await post(page,action,data):await page.request.get(site+'/api/play/'+action);
        assert.equal(res.status(),status,action+' HTTP '+res.status());
        return res.json();
      }
      const address='player@example.test',legacy={nickname:'旧玩家',password:randomUUID()};
      await api(old,'register',legacy);
      await restart({MAIL_ENABLED:'true',MAIL_SMTP_SECURITY:'none',MAIL_SMTP_HOST:'127.0.0.1',MAIL_SMTP_PORT:smtp.port,
        MAIL_FROM_ADDRESS:'noreply@example.test',MAIL_REGISTRATION_VERIFICATION_REQUIRED:'true'});
      assert.deepEqual(await api(player,'email-options'),{enabled:true,registration_verification_required:true,code_expires_in:600,resend_after:60});
      await api(player,'register',{nickname:'新玩家',password:randomUUID()},400);
      await api(player,'email-code',{purpose:'binding',email:address},401);
      await api(player,'email-code',{purpose:'registration',email:'missing-domain'},400);
      await setUpAdmin(admin,site,randomUUID());
      await upload(admin,site,tide);
      await publish(admin);
      async function fill(scope,email,action) {
        const before=smtp.messages.length;
        await scope.locator('[name=email]').fill(email);
        await scope.getByRole('button',{name:'发送验证码'}).click();
        await scope.locator('.email-status').waitFor();
        const email_code=await smtp.code(email,before,action);
        await scope.locator('[name=email_code]').fill(email_code);
        return {email,email_challenge_id:await scope.locator('[name=email_challenge_id]').inputValue(),email_code};
      }
      const credentials=await playTide(player,site,async dialog=>{
        const proof=await fill(dialog,address,'注册账号');
        await api(player,'recover',{...proof,password:randomUUID()},400);
        const limited=await post(player,'email-code',{purpose:'registration',email:address.toUpperCase()});
        assert.equal(limited.status(),429);
        assert.ok(Number(limited.headers()['retry-after'])>0);
      });
      const {nickname,password}=credentials;
      assert.equal((await api(player,'account')).email,address);
      assert.ok(!JSON.stringify(await api(player,'profile')).includes(address));
      await api(other,'login',{nickname,password});
      const backup=await api(other,'account',{action:'code',nickname,current:password});
      db.exec('UPDATE email_challenges SET created_at=created_at-61000');
      await other.setViewportSize({width:360,height:760});
      await other.goto(site+'/recover');
      const proof=await fill(other,address,'找回密码');
      const next=randomUUID();
      await other.locator('input[name=password]').fill(next);
      await other.locator('input[name=confirm]').fill(next);
      assert.ok(await other.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await other.getByRole('button',{name:'重置口令',exact:true}).click();
      await other.getByText(/口令已重置/).waitFor();
      for(const page of [player,other]) await api(page,'account',null,401);
      await api(other,'recover',{...proof,password:randomUUID()},400);
      await api(other,'recover',{nickname,code:backup.code,password:randomUUID()},400);
      await api(other,'login',{nickname,password},401);
      await verifyPlayerLogin(player,site,{...credentials,password:next});
      await old.goto(site+'/account');
      const panel=old.locator('.email-panel'),email='legacy@example.test';
      const bind=await fill(panel,email,'绑定邮箱');
      await api(old,'account',{...bind,nickname:legacy.nickname,current:randomUUID(),action:'bind'},403);
      await panel.locator('input[name=current]').fill(legacy.password);
      await panel.getByRole('button',{name:'验证并绑定邮箱'}).click();
      await panel.getByText(email,{exact:true}).waitFor();
      assert.equal((await api(old,'account')).email,email);
      db.exec('UPDATE email_challenges SET created_at=created_at-61000');
      const ask=(email,purpose='registration')=>api(other,'email-code',{email,purpose},202);
      const unknown=await ask('absent@example.test','recovery'),exists=await ask(address);
      const fresh='race@example.test',ticket=await ask(fresh);
      for (const item of [unknown,exists]) assert.deepEqual({...item,challenge_id:ticket.challenge_id},ticket);
      const form={nickname,password:randomUUID(),email:fresh,email_challenge_id:ticket.challenge_id,
        email_code:await smtp.code(fresh,3,'注册账号')};
      await api(other,'register',form,409);
      const both=await Promise.all(['甲玩家','乙玩家'].map(nickname=>post(other,'register',{...form,nickname})));
      assert.deepEqual(both.map(r=>r.status()).sort(),[200,400]);
      assert.equal(smtp.messages.length,4);
      assert.equal(db.prepare('SELECT count(*) n FROM email_challenges WHERE payload IS NOT NULL').get().n,0);
      await other.goto(site+'/recover');
      await other.locator('[name=email]').fill('unknown@example.test');
      await other.getByRole('button',{name:'发送验证码'}).click();
      await other.locator('.email-status').waitFor();
      assert.ok(await other.locator('[name=email_challenge_id]').inputValue());
      await other.locator('[name=email_code]').fill('001234');
      await other.locator('[name=email]').fill('edited@example.test');
      for(const field of ['email_code','email_challenge_id']) {
        assert.equal(await other.locator('[name='+field+']').inputValue(),'');
      }
      assert.ok(await other.getByRole('button',{name:'发送验证码'}).isEnabled());
      await restart();
      assert.equal((await api(old,'account')).email,email);
    } finally {db.close();await browser.close();}
  });
});
