import { redirect } from 'next/navigation';
import { UsersRound } from 'lucide-react';
import { adminPlayers } from '@/lib/backend';
import { localTime } from '@/lib/feedback';
import { firstQuery } from '@/lib/game';
import { Result, ToolsHeader, type Query } from '../tools';
import { ControlNav, PlayerPanel } from '../moderation';

export const metadata = { title:'玩家管理' };

export default async function Players({searchParams}:{searchParams:Promise<Query>}) {
  const query=await searchParams;
  const q=firstQuery(query.q), status=firstQuery(query.status);
  const data=await adminPlayers(q,status,Number(firstQuery(query.page)));
  if (!data) redirect('/admin/login?next=players');
  const filters=new URLSearchParams({q,status});
  const focus=firstQuery(query.player);
  const selected=data.items.find(item=>item.id===focus);
  filters.set('page',String(data.page));
  return <>
    <ToolsHeader title="玩家管理" description="按最近活跃时间查看玩家。停用账号将立即退出所有设备，保留历史成绩和评价。" />
    <ControlNav current="players"/>
    <Result query={query} />
    <div className="tools-stack">
      {selected && <PlayerPanel id={selected.id} search={filters.toString()}/>}
      <section className="glass admin-panel">
        <h2><UsersRound size={21} aria-hidden />玩家账号 <small>共 {data.total} 人</small></h2>
        <form className="admin-form tool-filters" action="/admin/players" method="get">
          <label>搜索昵称<input type="search" name="q" defaultValue={q} maxLength={40} placeholder="输入玩家昵称" /></label>
          <label>账号状态<select name="status" defaultValue={status}>
            <option value="">全部状态</option><option value="active">可登录</option><option value="disabled">已停用</option>
            <option value="mute">禁言中</option><option value="scores">限制上榜中</option>
          </select></label>
          <button className="button secondary">筛选</button><a href="/admin/players" className="text-link">重置</a>
        </form>
        <small>时间均为北京时间，活跃时间按分钟更新。历史账号缺少注册时间时保留为空。</small>
      </section>
      <section className="glass admin-panel account-list" aria-label="账号列表">
        {!data.items.length && <p>暂无符合条件的玩家。</p>}
        {data.items.map(item=><article key={item.id} className="account-entry">
          <div className="account-name"><div className="rating-avatar" aria-hidden>{Array.from(item.nickname)[0]}</div>
            <div><h3>{item.nickname}</h3><span className="rating-status" data-hidden={!!item.disabled}>{item.disabled?'已停用':'可登录'}</span>
              {!!item.muted && <span className="rating-status" data-hidden>禁言中</span>}
              {!!item.limited && <span className="rating-status" data-hidden>限制上榜</span>}
              <div><a className="text-link" href={'?'+filters+'&player='+item.id+'#restrictions'}>资料与限制</a></div></div>
          </div>
          <div><small>注册时间</small>{item.created?localTime(item.created):'—'}</div>
          <div><small>最近活跃</small>{item.lastSeen?localTime(item.lastSeen):'—'}</div>
          <div><small>登录开局 / 历史提交</small>{item.plays} / {item.scores}
            <div><a className="text-link" href={'/admin/leaderboards?period=history&player='+item.id}>历史成绩</a></div></div>
          <details>
            <summary>{item.disabled?'恢复账号':'停用账号'}</summary>
            <form className="admin-form" action={'/admin/manage/players?'+filters} method="post">
              <input type="hidden" name="id" value={item.id} />
              <input type="hidden" name="revision" value={item.revision} />
              {item.disabled ? <p>停用备注 · {item.reason || '未填写'}。恢复后需重新登录。</p> :
                <label>停用备注<input name="reason" maxLength={160} placeholder="选填，仅管理员可见" /></label>}
              <button className="button secondary compact" name="action" value={item.disabled?'enable':'disable'}>
                {item.disabled?'确认恢复':'确认停用'}
              </button>
            </form>
          </details>
        </article>)}
        {data.pages>1 && <nav className="pager" aria-label="玩家翻页">
          {data.page>1 && <a className="text-link" href={'?'+new URLSearchParams({q,status,page:String(data.page-1)})}>上一页</a>}
          <span>{data.page} / {data.pages}</span>
          {data.page<data.pages && <a className="text-link" href={'?'+new URLSearchParams({q,status,page:String(data.page+1)})}>下一页</a>}
        </nav>}
      </section>
    </div>
  </>;
}
