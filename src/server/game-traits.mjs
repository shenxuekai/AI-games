import {games} from '../../examples/season/games.mjs';

// Estimates refer to a typical completed run. Community uploads without known metadata stay unlabelled.
const legacy={
  'echo-express':[3,3],'mist-voyage':[3,25],
  'tide-beacon':[1,1],'bend-courier':[2,1],'dot-gardener':[2,2],
  firefly:[1,1],metronome:[2,1],spindle:[2,1],'cloud-stack':[2,2],'garden-flow':[3,3],
  'lantern-lane':[2,3],'ice-post':[2,3],'orchard-pairs':[1,1],'prism-dock':[1,2],
  'moon-math':[2,2],'paper-bridge':[1,1],'echo-isles':[2,2],'comet-stop':[2,1],
  'reef-rescue':[1,1],'pollen-wind':[2,1],'sail-code':[2,1],'honey-hive':[1,2]
};
const current=new Map(games.map(g=>[g.slug,g]));
export function describeGame(game) {
  if (!game.rankedVersion || game.ranking?.kind==='casual')return;
  const title=current.get(game.slug);
  const details=title?.ruleset===game.ruleset?[title.difficulty,title.minutes]:(game.ruleset==='v1'||game.slug==='mist-voyage'&&game.ruleset==='v2')?legacy[game.slug]:null;
  if (!details)return;
  return {difficulty:['','轻松','进阶','挑战'][details[0]],minutes:details[1]};
}
