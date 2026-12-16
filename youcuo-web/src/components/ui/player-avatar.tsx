import { UserRound } from 'lucide-react';

export function PlayerAvatar({avatar,nickname}:{avatar?:string|null; nickname?:string}) {
  return <div className="player-avatar" aria-hidden="true">
    {avatar?<img src={avatar} alt="" width={88} height={88}/>:nickname?Array.from(nickname)[0]:<UserRound size={28}/>}
  </div>;
}
