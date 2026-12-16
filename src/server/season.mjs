import {games} from '../../examples/season/games.mjs';
import {replay} from '../../examples/season/rules.mjs';
import {digests} from '../shared/season-digests.mjs';

export const season=games.map(game=>{
  const {slug,title,category,description,instructions,unit,order,ruleset}=game;
  const {'index.html':entry,...scripts}=digests[slug].files;
  const column=order==='asc'?(slug==='tide-beacon'?'五岛步数':'调度次数'):'挑战积分';
  const input_mode=['tide-beacon','silk-road','pocket-loop','kite-step','wave-cut','orbit-window'].includes(slug)?'触屏 / 键盘':'触屏 / 鼠标';
  return {fields:{slug,title,category,input_mode,description,instructions,score_unit:unit,score_order:order,ruleset},
    ranked:{slug,board:{title:column+'榜',column,unit,scoreOrder:order,ruleset},entry,scripts,exactFiles:true,
    replay:(proof,elapsed)=>replay(slug,proof,elapsed)}};
});
