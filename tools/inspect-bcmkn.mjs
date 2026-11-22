// 探针：打印 .bcmkn 真实结构，供解析器设计用
import { readFileSync } from 'node:fs';
const p = process.argv[2];
const j = JSON.parse(readFileSync(p, 'utf8'));
const keys = Object.keys(j);
console.log('TOP KEYS:', keys.join(', '));
console.log('stageSize', JSON.stringify(j.stageSize), 'toolType', j.toolType, 'version', j.version);
const scenes = j.scenes?.scenesDict ?? {};
const actors = j.actors?.actorsDict ?? {};
const styles = j.styles?.stylesDict ?? {};
console.log('\nSCENES:', Object.keys(scenes).length);
for (const [id, s] of Object.entries(scenes)) {
  console.log(' scene', id, 'keys=', Object.keys(s).join('|'));
  console.log('  ', JSON.stringify({name: s.name, actorIds: s.actorIds, styleId: s.styleId, backdrop: s.backdrop}).slice(0, 300));
}
console.log('\nACTORS:', Object.keys(actors).length);
for (const [id, a] of Object.entries(actors)) {
  const b = a.nekoBlockJsonList ?? [];
  console.log(` actor ${id} name=${a.name} keys=${Object.keys(a).join('|')} blocks=${b.length} styles=${JSON.stringify(a.styleIds ?? a.currentStyleId ?? null)}`);
  console.log('   pos', JSON.stringify(a.position), 'scale', a.scale, 'rot', a.rotation, 'visible', a.visible);
  if (b[0]) console.log('   hat:', b[0].type, 'inputs:', Object.keys(b[0].inputs ?? {}).join(','), 'stmts:', Object.keys(b[0].statements ?? {}).join(','));
}
console.log('\nSTYLES:', Object.keys(styles).length);
for (const [id, s] of Object.entries(styles).slice(0, 3)) console.log(' style', id, JSON.stringify(s).slice(0, 240));
console.log('\nVARS:', Object.keys(j.variables?.variablesDict ?? {}).length, JSON.stringify(Object.entries(j.variables?.variablesDict ?? {}).slice(0, 3)));
console.log('BROADCASTS:', Object.keys(j.broadcasts?.broadcastsDict ?? {}).length, JSON.stringify(Object.entries(j.broadcasts?.broadcastsDict ?? {}).slice(0, 3)));
console.log('PROCS:', Object.keys(j.procedures?.proceduresDict ?? {}).length);
console.log('AUDIOS:', Object.keys(j.audios?.audiosDict ?? {}).length);
