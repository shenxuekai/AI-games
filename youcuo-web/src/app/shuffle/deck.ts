import type { Game } from '@/lib/game';

export function shuffle(games:Game[],avoid?:string) {
  const deck=games.slice();
  for (let i=deck.length-1;i>0;i--) {
    const j=Math.floor(Math.random()*(i+1));
    [deck[i],deck[j]]=[deck[j],deck[i]];
  }
  if (deck.length>1 && deck[0].slug===avoid) {
    const j=1+Math.floor(Math.random()*(deck.length-1));
    [deck[0],deck[j]]=[deck[j],deck[0]];
  }
  return deck;
}
