'use client';

import { useState, type FormEvent } from 'react';
import { Check, FileArchive, SlidersHorizontal, Upload } from 'lucide-react';
import { defaults } from '@arcade-server/board-rules.mjs';
import type { emptyVersionFields } from '@arcade-server/catalog';

type Fields=typeof emptyVersionFields;
const modes = {
  auto:['自动识别','平台已登记的原包自动匹配认证榜，其他包保留本机成绩。'],
  local:['仅本机','不开放提交，收到结算信号时更新本机最佳。'],
  casual:['休闲榜','可只发送分数。平台校验登录、对局凭证和成绩范围，公开标注未复算。'],
  sequence:['认证榜 · 顺序点击','从 1 依次点到目标个数，每个目标 1 分。记录每次成功点击的数字。'],
  path:['认证榜 · 走格子','按行从 0 编号，记录每一步到达的格子，不含起点。只能上下左右移动，抵达终点后按步数结算。'],
  pairs:['认证榜 · 翻牌配对','从 0 编号，记录每次翻开的卡位，包含未配对的尝试。全部配对后按翻牌轮次结算。'],
};
type Mode=keyof typeof modes;
const presets={
  casual:['高分榜','分','desc',0,100000],
  sequence:['点亮积分榜','分','desc',1,100],
  path:['最少步数榜','步','asc',1,2048],
  pairs:['最佳配对榜','轮','asc',1,1024],
} as const;

function BoardFields({fields,initial}:{fields:Fields;initial:Mode}) {
  const [mode,setMode]=useState<Mode>(initial);
  const preset=mode==='auto'||mode==='local'?null:presets[mode];
  return <fieldset className="upload-section" id="configure">
    <legend>03 · 配置榜单</legend>
    <label className="span-columns">成绩模式<select name="board_mode" value={mode} onChange={e=>setMode(e.target.value as Mode)}>
      {Object.entries(modes).map(([id,[label]])=><option key={id} value={id}>{label}</option>)}
    </select></label>
    <div className="board-hint span-columns"><SlidersHorizontal size={17} aria-hidden /><span>{modes[mode][1]}</span></div>
    {preset && <label className="span-columns">榜单名称<input key={mode} name="board_title" defaultValue={preset[0]} required maxLength={32}/></label>}
    <label>成绩单位<input key={mode} name="score_unit" defaultValue={preset?.[1]??fields.score_unit} maxLength={8} required /></label>
    <label>成绩排序<select key={mode} name="score_order" defaultValue={preset?.[2]??fields.score_order}>
      <option value="asc">越小越好</option><option value="desc">越大越好</option>
    </select></label>
    {preset && <>
      <label>成绩下限<input key={mode} name="board_min" type="number" min="0" max="9007199254740991" required defaultValue={preset[3]} /></label>
      <label>成绩上限<input key={mode} name="board_max" type="number" min="0" max="9007199254740991" required defaultValue={preset[4]} /></label>
    </>}
    {mode==='path' && <label className="span-columns">地图<textarea name="board_spec" rows={4} maxLength={600} defaultValue={defaults.path} required />
      <small>每行等宽，S 起点，G 终点，. 通路，# 墙。最多 20 行 20 列。</small></label>}
    {mode==='sequence' && <label>目标个数<input name="board_spec" type="number" min="2" max="100" defaultValue={defaults.sequence} required /></label>}
    {mode==='pairs' && <label className="span-columns">卡片排列<input name="board_spec" maxLength={600} defaultValue={defaults.pairs} required />
      <small>按显示顺序填写编号，空格分隔。每个编号出现两次，共 2 至 50 对。</small></label>}
    <label>赛制标识<input name="ruleset" defaultValue={fields.ruleset} pattern={'[a-z0-9\\x2d]{1,24}'} maxLength={24} required /></label>
    <small className="span-columns">同款游戏相同赛制沿用成绩。修改榜单配置或玩法后请使用新标识，例如 v2。</small>
  </fieldset>;
}

export function UploadWizard({fields,categories,inputModes,initial}:{fields:Fields;categories:string[];inputModes:string[];initial:Mode}) {
  const [file,setFile]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function upload(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if(busy) return;
    const form=e.currentTarget;
    setError('');setBusy(true);
    try {
      const result=await fetch(form.action,{method:'POST',body:new FormData(form)});
      const url=new URL(result.url);
      if (result.ok && url.origin===location.origin && url.pathname.startsWith('/admin/games/')) {
        location.assign(url.href);return;
      }
      setError(url.searchParams.get('error') || (result.status===403?'请重新登录管理后台。':'未能上传，请检查游戏包后重试。'));
    } catch {setError('网络连接暂时不可用，请重试。');}
    setBusy(false);
  }
  return <form className="admin-form studio-wizard" method="post" action="/admin/actions/upload" encType="multipart/form-data" onSubmit={upload}>
    <nav aria-label="接入步骤" className="wizard-steps">
      <a href="#package">游戏包</a><a href="#description">游戏资料</a><a href="#configure">榜单</a><span>检测与发布</span>
    </nav>
    <fieldset className="upload-section" id="package">
      <legend>01 · 选择游戏包</legend>
      <label className="file-well span-columns"><span>{file?<Check size={18}/>:<FileArchive size={18}/>} {file || '单文件 HTML 或 ZIP 压缩包'}</span>
        <input type="file" name="bundle" accept=".html,.htm,.zip,text/html,application/zip" required onChange={e=>setFile(e.target.files?.[0]?.name??'')} />
        <small>HTML 最大 2 MB，ZIP 最大 5 MB，根目录需要 index.html。</small></label>
    </fieldset>
    <fieldset className="upload-section" id="description">
      <legend>02 · 游戏资料</legend>
      <label>游戏名称<input name="title" defaultValue={fields.title} maxLength={48} required /></label>
      <label>链接标识<input name="slug" defaultValue={fields.slug} pattern={'[a-z0-9]+(?:\\x2d[a-z0-9]+)*'} maxLength={48} required /></label>
      <label>分类<select name="category" defaultValue={fields.category}>{categories.map(name=><option key={name}>{name}</option>)}</select></label>
      <label>操作方式<select name="input_mode" defaultValue={fields.input_mode}>{inputModes.map(name=><option key={name}>{name}</option>)}</select></label>
      <label className="span-columns">简介<input name="description" defaultValue={fields.description} maxLength={120} required /></label>
      <label className="span-columns">玩法说明<textarea name="instructions" defaultValue={fields.instructions} maxLength={500} rows={3} required /></label>
      <fieldset className="source-fields span-columns">
        <legend>作品来源</legend>
        <small className="span-columns">填全原作者、原作链接和收录许可，发布后会自动加入「网络收集」，同时保留所选的玩法分类。</small>
        <label>原作者<input name="source_author" defaultValue={fields.source_author} maxLength={100} /></label>
        <label>原作链接<input type="url" name="source_url" defaultValue={fields.source_url} maxLength={2048} placeholder="https://" /></label>
        <label>收录许可<input name="source_license" defaultValue={fields.source_license} maxLength={160} placeholder="例如 MIT 或作者授权" /></label>
        <label>AI 工具（选填）<input name="source_ai_tool" defaultValue={fields.source_ai_tool} maxLength={80} /></label>
      </fieldset>
    </fieldset>
    <BoardFields fields={fields} initial={initial}/>
    {error && <p role="alert" className="form-error">{error}</p>}
    <button className="button primary" disabled={busy}><Upload size={17} aria-hidden />{busy?'读取游戏包…':'上传并预览'}</button>
  </form>;
}
