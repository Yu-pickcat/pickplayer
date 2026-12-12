import { readFileSync } from 'node:fs';
const on = JSON.parse(readFileSync('.tmp-on.json', 'utf8'));
const errs = Object.entries(on).filter(([, v]) => v.startsWith('ERR'));
console.log('编译失败脚本', errs.length);
errs.slice(0, 5).forEach(([k, v]) => console.log(k, v.slice(0, 120)));
const setVar = Object.values(on).filter((v) => v.includes('setVar(')).length;
const changeVar = Object.values(on).filter((v) => v.includes('changeVar(')).length;
console.log('含 setVar 的脚本', setVar, '含 changeVar', changeVar);