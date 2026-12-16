import {games} from '../../examples/originals/games.mjs';
import {replay as echo} from '../../examples/originals/echo-express/rules.mjs';
import {replay as voyage} from '../../examples/originals/mist-voyage/rules.mjs';
import {originalV1} from '../shared/original-v1.mjs';
import {digests} from '../shared/original-digests.mjs';

const {'index.html':oldEntry,...oldScripts}=originalV1['mist-voyage'].files;
export const oldVoyage={
  slug:'mist-voyage',entry:oldEntry,scripts:oldScripts,exactFiles:true,
  replay:proof=>proof?.edition===undefined?voyage(proof):null,
  board:{title:'航海声望榜',column:'航海积分',unit:'分',scoreOrder:'desc',ruleset:'v1'}
};

export const originals=games.map(fields=>{
  const {slug,score_unit:unit,score_order:scoreOrder,ruleset}=fields;
  const {'index.html':entry,...scripts}=digests[slug].files;
  const isEcho=slug==='echo-express';
  return {fields,ranked:{slug,entry,scripts,exactFiles:true,replay:isEcho?echo:voyage,
    board:{...(isEcho?{format:'echo'}:{}),title:isEcho?'时空配送榜':'航海声望榜',column:isEcho?'关 / 影 / 秒':'航海积分',unit,scoreOrder,ruleset}}};
});
