import { resultText } from '@arcade-ranking';
import { notFound } from 'next/navigation';
import { Award, ArrowUpRight, Trophy } from 'lucide-react';
import { publicCard } from '@arcade-server/account';
import { PlayerAvatar } from '@/components/ui/player-avatar';
import { Share } from '@/components/ui/share';
import { ReportButton } from '@/components/ui/report';
import { firstQuery } from '@/lib/game';

export const metadata={title:'玩家主页',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';

export default async function PlayerPage({params,searchParams}:{
  params:Promise<{id:string}>;searchParams:Promise<{game?:string;ruleset?:string}>;
}) {
  const {id}=await params;
  const card=publicCard(id);
  if (!card) notFound();
  const query=await searchParams;
  const slug=firstQuery(query.game);
  const focus=slug?card.ranks.find(g=>g.slug===slug && g.ruleset===firstQuery(query.ruleset)):null;
  if (slug && !focus) notFound();
  const path='/players/'+id;
  return <section className="wrap inner-page player-space">
    <header className="glass player-banner">
      <PlayerAvatar avatar={card.avatar} nickname={card.nickname}/>
      <div><small>{focus?'玩家成绩':'玩家主页'}</small><h1>{card.nickname}</h1><p>{card.bio}</p></div>
      <div className="studio-actions">
        <Share label="分享主页" path={path} text={card.nickname+' 的游作集主页'}/>
        <ReportButton subject={{source:'profile',name:card.nickname,publicId:id,key:card.reportKey}}/>
      </div>
    </header>
    {focus && <section className="glass admin-panel player-podium">
      <small>{focus.casual?'休闲榜 · 未复算对局':'认证榜 · 服务端复算'} · 当前个人最佳</small>
      <h2>{focus.title}</h2><strong>{resultText(focus,focus.score)}</strong>
      <p>总榜第 {focus.rank} 名 · {focus.ruleset}</p>
      <div className="studio-actions">
        <a className="button primary" href={'/games/'+focus.slug}>我也来挑战 <ArrowUpRight size={17}/></a>
        <a className="text-link" href={path}>查看完整主页</a>
        {focus.reportKey && <ReportButton subject={{source:'score',game:focus.slug,name:card.nickname,
          period:'overall',key:focus.reportKey,publicId:id}}/>}
      </div>
    </section>}
    {!focus && <>
      <section className="glass admin-panel">
        <h2><Award size={20}/>已解锁成就 <small>{card.badges.length} 枚</small></h2>
        <div className="public-awards">{card.badges.map(b=><span key={b}><Award size={17}/>{b}</span>)}</div>
        {!card.badges.length && <p>还没有解锁成就。</p>}
      </section>
      <section className="glass admin-panel">
        <h2><Trophy size={20}/>个人最佳 <small>{card.ranks.length} 款</small></h2>
        {!card.ranks.length && <p>暂无当前赛制的上榜成绩。</p>}
        <div className="rank-grid">{card.ranks.map(item=>
          <a className="rank-tile" key={item.slug} href={path+'?game='+item.slug+'&ruleset='+item.ruleset}>
            <strong>{item.title}</strong><span>总榜第 {item.rank} 名 · {resultText(item,item.score)}</span>
            <small>{item.casual?'休闲榜 · 未复算':'认证榜'} · 查看成绩 ↗</small>
          </a>)}</div>
      </section>
    </>}
  </section>;
}
