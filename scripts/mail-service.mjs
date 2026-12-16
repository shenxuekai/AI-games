import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import nodemailer from 'nodemailer';
import { atomic,decryptJob,mailKeys,mailOptions,normalizeEmail,positive } from '../src/server/mail-codes.mjs';

const copy={
  registration:['欢迎来到游作集','注册账号','在注册页输入下方验证码，即可验证邮箱。注册后，你可以收藏游戏、提交成绩，和其他玩家一起挑战排行榜。'],
  recovery:['重置游作集登录口令','找回密码','我们收到了重置登录口令的请求。请在找回口令页面输入下方验证码，再设置新口令。重置成功后，所有设备都会退出登录。'],
  binding:['为游作集账号绑定邮箱','绑定邮箱','请在账号设置中输入下方验证码，完成邮箱绑定。以后忘记登录口令时，可以通过这个邮箱找回。'],
};
export function verificationMessage(purpose,code,minutes) {
  const [title,action,intro]=copy[purpose];
  const subject='【游作集】'+action+'验证码';
  const expiry='验证码自申请起 '+minutes+' 分钟内有效，仅限本次'+action+'使用。';
  const safety='请勿将验证码转发给他人。若非本人操作，请忽略这封邮件。';
  const text=[title,intro,'验证码  '+code,expiry,safety,'游作集 · AI 网页小游戏'].join('\n\n');
  const html=`<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8"><body style="margin:0;background:#f3f5ff;color:#192543;font:16px/1.75 Arial,'Microsoft YaHei',sans-serif">
<div style="padding:28px 12px"><div style="background:white;border:1px solid #dee3f4;border-radius:18px;padding:26px;max-width:490px;margin:auto">
<div style="font-size:19px;font-weight:bold;color:#4a36b8">游作集 <span style="font-size:12px;letter-spacing:2px">AI ARCADE</span></div>
<h1 style="font-size:23px;margin:22px 0 8px">${title}</h1>
<p style="color:#465771;margin:0 0 18px">${intro}</p>
<div style="text-align:center;background:#f0eeff;color:#4331ab;border-radius:14px;padding:17px 0">
<div style="font-size:13px">${action}验证码</div><strong style="font:700 32px/1.5 monospace;letter-spacing:5px">${code}</strong>
</div><p style="font-size:14px">${expiry}</p>
<p style="border-top:1px solid #e6eaf5;padding-top:16px;margin:20px 0 0;font-size:13px;color:#5a6882">${safety}</p></div></div>
</body></html>`;
  return {subject,text,html};
}

export function transportSettings(env=process.env) {
  if (!mailOptions(env).enabled) return null;
  if ((env.MAIL_PROVIDER||'smtp')!=='smtp') throw new Error('MAIL_PROVIDER 必须为 smtp。');
  positive(env.MAIL_DAILY_LIMIT,100,10000000,'MAIL_DAILY_LIMIT');
  const host=env.MAIL_SMTP_HOST?.trim(),user=env.MAIL_SMTP_USERNAME;
  const security=env.MAIL_SMTP_SECURITY||'starttls';
  const port=positive(env.MAIL_SMTP_PORT,security==='tls'?465:587,65535,'MAIL_SMTP_PORT');
  const timeout=1000*positive(env.MAIL_TIMEOUT_SECONDS,10,60,'MAIL_TIMEOUT_SECONDS');
  let pass=env.MAIL_SMTP_PASSWORD;
  if(env.MAIL_SMTP_CONFIG_FILE && !pass) {
    let source;
    try { source=parseEnv(readFileSync(env.MAIL_SMTP_CONFIG_FILE,'utf8')); }
    catch { throw new Error('无法读取服务端 SMTP 配置文件。'); }
    if (source.MAIL_SMTP_HOST && source.MAIL_SMTP_HOST!==host) throw new Error('SMTP 配置与发信主机不一致。');
    pass=source.MAIL_SMTP_PASSWORD;
  }
  const local=security==='none' && ['127.0.0.1','::1'].includes(host) && !user && !pass;
  if(!host || (!local && (!user || !pass || !['tls','starttls'].includes(security)))) {
    throw new Error('请核对 MAIL_SMTP_HOST、用户名、密码和加密方式。');
  }
  const name=env.MAIL_FROM_NAME||'游作集';
  if(/[\r\n]/.test(name)) throw new Error('MAIL_FROM_NAME 无效。');
  const from={name,address:normalizeEmail(env.MAIL_FROM_ADDRESS)};
  const options={host,port,secure:security==='tls',requireTLS:security==='starttls',ignoreTLS:local,
    tls:{rejectUnauthorized:true,minVersion:'TLSv1.2'},auth:local?undefined:{user,pass},
    connectionTimeout:timeout,greetingTimeout:timeout,socketTimeout:timeout,dnsTimeout:timeout,
    disableFileAccess:true,disableUrlAccess:true,logger:false,debug:false};
  return {from,options,timeout};
}

const day=86400000;
function claim(db,now,lease) {
  return atomic(db,()=>{
    db.prepare('DELETE FROM email_challenges WHERE created_at<?').run(now-2*day);
    db.prepare('UPDATE email_challenges SET invalidated_at=? WHERE payload IS NOT NULL AND expires_at<=?').run(now,now);
    db.prepare("UPDATE email_challenges SET delivery='failed',payload=NULL,error_type='timeout',invalidated_at=? WHERE payload IS NOT NULL AND due_at<=? AND attempts>=3").run(now,now);
    return db.prepare(`
      UPDATE email_challenges SET delivery='sending',attempts=attempts+1,due_at=?
      WHERE id=(SELECT id FROM email_challenges WHERE payload IS NOT NULL AND due_at<=?
        AND expires_at>? AND consumed_at IS NULL AND invalidated_at IS NULL ORDER BY due_at LIMIT 1)
      RETURNING id,payload,purpose,created_at,expires_at,attempts
    `).get(now+lease,now,now);
  });
}

function failureType(error) {
  // A temporary SMTP reply can also carry a generic envelope or authentication error.
  if(error.responseCode>=400 && error.responseCode<500) return 'temporary';
  if(error.responseCode>=500 || ['EAUTH','EENVELOPE','ETLS','EPAYLOAD'].includes(error.code)) return 'permanent';
  return error.code==='ETIMEDOUT'?'timeout':'temporary';
}

export async function deliverOne(db,send,timeout,now=Date.now()) {
  const job=claim(db,now,timeout*6+30000);
  if(!job) return false;
  let errorType=null;
  try {
    let data;
    try { data=decryptJob(job.id,job.payload); }
    catch { throw Object.assign(new Error('无法读取待投递内容'),{code:'EPAYLOAD'}); }
    const message=verificationMessage(job.purpose,data.code,(job.expires_at-job.created_at)/60000);
    await send({to:data.email,...message});
  } catch(error) {errorType=failureType(error);}
  const finished=Date.now(),due=finished+job.attempts*5000;
  const retry=errorType && errorType!=='permanent' && job.attempts<3 && due<job.expires_at;
  const state=retry?'pending':errorType?'failed':'sent';
  db.prepare(`
    UPDATE email_challenges SET delivery=?,error_type=?,due_at=?,payload=CASE WHEN ? THEN payload ELSE NULL END,
      invalidated_at=CASE WHEN ? THEN ? ELSE invalidated_at END
    WHERE id=? AND attempts=? AND delivery='sending'
  `).run(state,errorType,due,Number(!!retry),Number(state==='failed'),finished,job.id,job.attempts);
  return true;
}

export function startMailer(db,settings) {
  if(!settings) return;
  mailKeys();
  const client=nodemailer.createTransport(settings.options);
  let running=false,cleanupAt=0;
  async function tick() {
    if(running) return;
    running=true;
    try {
      const now=Date.now();
      if (now<cleanupAt && !db.prepare('SELECT 1 FROM email_challenges WHERE payload IS NOT NULL AND (due_at<=? OR expires_at<=?) LIMIT 1').get(now,now)) return;
      cleanupAt=now+60000;
      const send=msg=>client.sendMail({from:settings.from,...msg});
      for(let n=0;n<5 && await deliverOne(db,send,settings.timeout);n++) { /* bounded batch */ }
    } catch { console.error('邮件队列暂时不可用，请检查数据库与发信配置。'); }
    finally {running=false;}
  }
  const timer=setInterval(tick,750);
  timer.unref();
  void tick();
  return timer;
}
