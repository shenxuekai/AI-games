'use client';

import { Dices } from 'lucide-react';
import { useRouter } from 'next/navigation';

export function RandomGame({ slugs, except, continuous=false }: { slugs: string[]; except?: string; continuous?: boolean }) {
  const router = useRouter();
  const choices = slugs.filter(slug=>slug !== except);
  if (!choices.length) return null;
  return <button className="button random-game" onClick={()=>{
    if (continuous) {
      router.push('/shuffle?play=1'+(except?'&skip='+encodeURIComponent(except):''));
      return;
    }
    const pick = choices[Math.floor(Math.random()*choices.length)];
    router.push('/games/' + pick);
  }}><Dices size={18} aria-hidden />{continuous?'随心连玩':'随机玩一款'}</button>;
}
