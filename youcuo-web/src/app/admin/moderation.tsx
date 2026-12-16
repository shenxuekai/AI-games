import { Flag,ScrollText,Trophy,UsersRound } from 'lucide-react';
import { labels,playerState,type Decision } from '@arcade-server/conduct';
import { localTime } from '@/lib/feedback';
import { PlayerAvatar } from '@/components/ui/player-avatar';
import { DecisionForm,type Choice } from './decision';

const links=[
  ['leaderboards','排行榜管理',Trophy],['reports','举报中心',Flag],
  ['players','玩家管理',UsersRound],['logs','操作日志',ScrollText]
] as const;
export function ControlNav({current}:{current:string}) {
  return <nav className="control-nav" aria-label="玩家与榜单管理">{links.map(([key,label,Icon])=>
    <a key={key} href={'/admin/'+key} aria-current={key===current?'page':undefined}><Icon size={16}/>{label}</a>
  )}</nav>;
}

export function Pages({params,data}:{params:URLSearchParams;data:{page:number;pages:number}}) {
  function href(n:number) {
    const copy=new URLSearchParams(params);
    copy.set('page',String(n));
    return '?'+copy;
  }
  if (data.pages<2) return null;
  return <nav className="pager" aria-label="记录翻页">
    {data.page>1 && <a className="text-link" href={href(data.page-1)}>上一页</a>}
    <span>{data.page} / {data.pages}</span>
    {data.page<data.pages && <a className="text-link" href={href(data.page+1)}>下一页</a>}
  </nav>;
}

type State=ReturnType<typeof playerState>;
export function option(value:Decision,hint:string,revision=''):Choice {
  return {value,label:labels[value],hint,revision};
}
export function choicesFor(state:State,scope:'direct'|'profile'|'other') {
  const options:Choice[]=[];
  const now=Date.now(),direct=scope==='direct';
  if (scope!=='other') {
    if (state.avatar) options.push(option('avatar','将移除当前头像，无法撤销。',state.cardRev));
    if (state.bio) options.push(option('bio','将清空当前简介，无法撤销。',state.cardRev));
  }
  if (state.muteUntil>now) {
    if (direct) options.push(option('unmute','立即恢复发布权限。',state.muteRev));
  } else if (!state.disabled) options.push(option('mute','暂停发布和修改评价、公开资料，仍可删除内容和关闭主页。',state.muteRev));
  if (state.scoreUntil>now) {
    if (direct) options.push(option('unscores','立即恢复提交成绩的权限。',state.scoreRev));
  } else if (!state.disabled) options.push(option('scores','暂停提交新成绩，保留既有成绩和试玩权限。',state.scoreRev));
  if (!state.disabled) options.push(option('disable','所有设备将立即退出登录，公开主页暂停展示，历史成绩仍保留。',state.accountRev));
  else if (direct) options.push(option('enable','恢复账号后需要重新登录。',state.accountRev));
  return options;
}

export function PlayerSummary({state,showCard=false}:{state:State;showCard?:boolean}) {
  const now=Date.now();
  return <div className="moderation-person">
    {showCard && <PlayerAvatar nickname={state.nickname} avatar={state.avatar}/>}
    <div><strong>{state.nickname}</strong>
      <span className="rating-status" data-hidden={!!state.disabled}>{state.disabled?'已停用':'账号正常'}</span>
      {state.muteUntil>now && <small>禁言至 {localTime(state.muteUntil)}</small>}
      {state.scoreUntil>now && <small>限制上榜至 {localTime(state.scoreUntil)}</small>}
      {showCard && <p className="message-copy">{state.publicId?state.bio||'未设置简介':'没有公开资料'}</p>}
    </div>
  </div>;
}
export function playerLink(id:string,name:string) {
  return '/admin/players?'+new URLSearchParams({player:id,q:name})+'#restrictions';
}
export function PlayerPanel({id,search}:{id:string;search:string}) {
  const state=playerState(id);
  return <section className="glass admin-panel case-focus" id="restrictions">
    <div className="case-head"><h2>公开资料与账号限制</h2>
      <a href={'?'+search} className="text-link">收起</a></div>
    <PlayerSummary state={state} showCard/>
    <div className="admin-actions">
      <a className="text-link" href={'/admin/leaderboards?period=history&player='+id}>历史成绩 ↗</a>
      <a className="text-link" href={'/admin/logs?q='+encodeURIComponent(state.nickname)}>处理记录 ↗</a>
      {state.publicId && <a className="text-link" href={'/players/'+state.publicId}>查看主页 ↗</a>}
    </div>
    <DecisionForm id={id} choices={choicesFor(state,'direct')} to={'/admin/manage/players?'+search+'&player='+id}/>
  </section>;
}
