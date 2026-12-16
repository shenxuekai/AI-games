'use client';

import { ArrowDown, ArrowUp, Check, Plus, X } from 'lucide-react';
import { useState } from 'react';
import type { editorialData } from '@arcade-server/editorial';

type Data=ReturnType<typeof editorialData>;
export function ShelfEditor({item,games,limit,palettes}:{item?:Data['shelves'][number];games:Data['games'];
  limit:number;palettes:Record<string,string>}) {
  const [list,setList]=useState(item?.members??[]);
  const [query,setQuery]=useState('');
  const names=new Map(games.map(g=>[g.slug,g]));
  const toggle=(slug:string)=>setList(old=>old.includes(slug)?old.filter(s=>s!==slug):[...old,slug]);
  function move(index:number,by:number) {
    const copy=[...list];
    [copy[index],copy[index+by]]=[copy[index+by],copy[index]];
    setList(copy);
  }
  const options=games.filter(g=>!g.hidden && !list.includes(g.slug) && (g.title+' '+g.slug).toLowerCase().includes(query.trim().toLowerCase()));
  return <form className="admin-form shelf-editor" method="post" action="/admin/manage/collections">
    <input type="hidden" name="action" value="edit"/>
    <input type="hidden" name="id" value={item?.id??''}/>
    <input type="hidden" name="revision" value={item?.revision??''}/>
    <div className="shelf-fields">
      <label>名称<input name="title" required maxLength={30} defaultValue={item?.title} placeholder="如「周末解谜集」"/></label>
      <label>栏目类型<select name="kind" defaultValue={item?.kind??'collection'}><option value="topic">专题</option><option value="collection">合集</option></select></label>
      <label>封面配色<select name="palette" defaultValue={item?.palette??'sky'}>
        {Object.entries(palettes).map(([id,label])=><option value={id} key={id}>{label}</option>)}
      </select></label>
      <label>展示顺序<select name="position" defaultValue={item?.position??limit}>
        {Array.from({length:limit},(_,i)=><option value={i+1} key={i}>第 {i+1} 位</option>)}
      </select></label>
    </div>
    <label>一句话介绍<input name="description" defaultValue={item?.description} maxLength={96} required placeholder="向玩家介绍这组游戏"/></label>
    <div className="member-picker">
      <div>
        <h3>已选游戏 · {list.length} / 60</h3>
        <small>排在前面的作品会出现在封面。下架作品自动隐藏。</small>
        <ol>{list.map((slug,i)=>{
          const game=names.get(slug),label=game?.title??slug;
          return <li key={slug}>
            <input type="hidden" name="member" value={slug}/>
            <span>{i+1}. {label}{!game?' · 未收录':game.hidden?' · 已下架':''}</span>
            <button type="button" aria-label={'上移'+label} disabled={i===0} onClick={()=>move(i,-1)}><ArrowUp size={16}/></button>
            <button type="button" aria-label={'下移'+label} disabled={i===list.length-1} onClick={()=>move(i,1)}><ArrowDown size={16}/></button>
            <button type="button" aria-label={'移除'+label} onClick={()=>toggle(slug)}><X size={16}/></button>
          </li>;
        })}</ol>
      </div>
      <div>
        <label>添加游戏<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="按游戏名称或标识筛选"
          onKeyDown={e=>{if(e.key==='Enter')e.preventDefault();}}/></label>
        <div className="pick-options">
          {options.map(g=><button type="button" key={g.slug} disabled={list.length>=60} onClick={()=>toggle(g.slug)}><Plus size={14}/>{g.title}</button>)}
          {!options.length && <small>没有更多匹配的游戏。</small>}
        </div>
      </div>
    </div>
    <div className="case-head"><label className="shelf-publish"><input name="visible" type="checkbox" value="yes" defaultChecked={!!item?.visible}/>公开展示</label>
      <button className="button primary compact"><Check size={17}/>{item?'保存编排':'创建栏目'}</button>
    </div>
  </form>;
}
