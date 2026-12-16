import { redirect } from 'next/navigation';
import { Download, Braces } from 'lucide-react';
import { templateName } from '@arcade-server/game-template.mjs';
import { adminSession } from '@/lib/backend';
import { ToolsHeader } from '../tools';
import { Prompt } from './prompt';

export const metadata = { title: 'AI 游戏接入标准' };

import { aiPrompt as prompt } from '@arcade-server/studio-kit.mjs';

export default async function Integration() {
  if (!(await adminSession()).signedIn) redirect('/admin/login?next=integration');
  return <>
    <ToolsHeader title="AI 游戏接入标准" description="生成可试玩的起始模板，交给 AI 改编，再上传游戏包检查通信。" />
    <div className="tools-stack">
      <div className="admin-columns">
        <section className="glass admin-panel spotlight-panel">
          <h2><Braces size={21} aria-hidden />生成游戏模板</h2>
          <p>示例玩法是按顺序点亮六颗星，每颗 1 分。可直接上传，成绩选择「分」「越大越好」。</p>
          <form method="get" action="/admin/integration/template" className="admin-form">
            <label>模板标题<input name="title" defaultValue={templateName} maxLength={48} required /></label>
            <div className="admin-actions">
              <button name="format" value="html" className="button primary"><Download size={16} aria-hidden />生成 HTML</button>
              <button name="format" value="zip" className="button secondary"><Download size={16} aria-hidden />生成 ZIP</button>
            </div>
            <small>ZIP 将 SDK、游戏逻辑和页面拆分为三个文件，方便复用。</small>
          </form>
        </section>
        <Prompt text={prompt} />
      </div>
      <section className="glass admin-panel">
        <h2>AI 开发工具包</h2>
        <p>内含 SDK、提示词、接入说明和三款可独立运行的 HTML 游戏。解压后任选一款上传，选择对应模板即可在预览中复算。</p>
        <div className="rank-grid">{[['星序花园','顺序点击 · 6 个目标','sequence'],['晨光小径','走格子 · 3 行 4 列','path'],['贝壳寻双','翻牌配对 · 3 对','pairs']].map(([name,detail,id])=>
          <a className="rank-tile" key={id} href={'/admin?sample=kit-'+id}><strong>{name}</strong><small>{detail} · {id}.html</small><span className="text-link">填入资料与榜单 ↗</span></a>)}</div>
        <div><a className="button primary" href="/admin/integration/template?format=kit" download><Download size={16}/>下载开发工具包</a></div>
      </section>
      <section className="glass admin-panel integration-guide">
        <h2>通信协议 · youxia v1</h2>
        <p>SDK 负责向播放器发送消息，只在当前游戏窗口和指定的主站之间通信。</p>
        <h3>可选云存档</h3>
        <p>本站原创 ZIP 可在根目录放入工具包里的 <code>youzuoji-save.js</code> 并引入脚本。在 ready 后调用 <code>await YouzuojiSave.load()</code> 恢复进度，在检查点调用 <code>YouzuojiSave.save(进度对象)</code>。每款游戏上限 48 KiB，游戏自己处理字段和版本迁移。</p>
        <p>游客保存在当前浏览器，登录后自动同步。预览不会读取或写入正式存档。上榜仍需玩家主动提交成绩。</p>
        <div className="rank-grid">
          <div className="rank-tile"><code>Youzuoji.ready()</code><strong>01 · 游戏就绪</strong><small>初始化完成后发送 ready。</small></div>
          <div className="rank-tile"><code>Youzuoji.start()</code><strong>02 · 开始一局</strong><small>每一局开始时发送 started。</small></div>
          <div className="rank-tile"><code>Youzuoji.finish(value, proof)</code><strong>03 · 结算成绩</strong><small>发送 finished。重玩时从开局开始。</small></div>
        </div>
        <p>HTML 上限 2 MB。ZIP 上限 5 MB，解压后不超过 15 MB，最多 256 项，入口为根目录的 index.html。</p>
        <p>上传后选择「试玩预览」，完成一局。普通 HTML 可以只试玩。接入结算可记录本机最佳。休闲榜只检查成绩范围。认证榜支持平台已登记的游戏和三种复算模板。</p>
        <div className="admin-actions">
          <a className="text-link" href="/admin?sample=star-garden">填入模板资料并上传 →</a>
          <a className="text-link" href="/admin">上传其他游戏 →</a>
        </div>
      </section>
    </div>
  </>;
}
