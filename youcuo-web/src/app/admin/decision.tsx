'use client';

import { useState } from 'react';
import { Check } from 'lucide-react';

export type Choice={value:string;label:string;revision:string;hint:string};
export function DecisionForm({choices,to,id,report=false}:{choices:Choice[];to:string;id:string|number;report?:boolean}) {
  const [action,setAction]=useState('');
  const choice=choices.find(item=>item.value===action);
  return <form className="admin-form decision-form" method="post" action={to}>
    <input type="hidden" name="id" value={id}/>
    <input type="hidden" name="revision" value={choice?.revision||''}/>
    <label>处理方式<select name="action" required value={action} onChange={e=>setAction(e.target.value)}>
      <option value="">选择要执行的操作</option>
      {choices.map(item=><option key={item.value} value={item.value}>{item.label}</option>)}
    </select></label>
    {(action==='mute'||action==='scores') && <label>限制时长<select name="hours" defaultValue="24">
      <option value="1">1 小时</option><option value="24">1 天</option><option value="72">3 天</option>
      <option value="168">7 天</option><option value="720">30 天</option>
    </select></label>}
    <label>内部处理说明<input name="reason" placeholder="仅管理员可见，最多 160 字" required maxLength={160}/></label>
    <button className="button primary compact" disabled={!choice}><Check size={16}/>
      {report?'确认处理':choice?'确认'+choice.label:'确认执行'}</button>
    <small className="span-columns" aria-live="polite">{choice?.hint||'操作会写入管理日志。'}{report?' 处理后会通知举报人。':''}</small>
  </form>;
}
