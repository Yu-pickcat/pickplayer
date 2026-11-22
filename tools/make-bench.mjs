/** 生成基准作品（.bcmkn）：快排 20 万项 / 递归 fib / 列表压测 / 字符串压测。
 *  用法：node tools/make-bench.mjs [outDir] */

import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.resolve(ROOT, process.argv[2] ?? 'public/samples/bench');

let idc = 0;
const blk = (type, o = {}) => ({ type, id: `b${++idc}`, inputs: {}, statements: {}, fields: {}, next: null, ...o });
const num = (v) => blk('math_number', { fields: { NUM: String(v) } });
const text = (v) => blk('text', { fields: { TEXT: v } });
const vget = (id) => blk('variables_get', { fields: { variable: id } });
const vset = (id, val) => blk('variables_set', { fields: { variable: id }, inputs: { value: val } });
const change = (id, val, method = 'increase') => blk('change_variables', { fields: { variable: id, method }, inputs: { value: val } });
const bin = (a, b, op) => blk('math_arithmetic', { fields: { OPERATOR: op }, inputs: { A: a, B: b } });
const cmp = (a, b, op) => blk('logic_compare', { fields: { OP: op }, inputs: { A: a, B: b } });
const iff = (cond, then, other = null) => blk('controls_if', { inputs: { IF0: cond }, statements: { DO0: then, ELSE: other } });
const loopN = (times, body) => blk('repeat_n_times', { inputs: { times }, statements: { DO: body } });
const travel = (from, to, by, name, body) => blk('traverse_number', {
  inputs: { from, to, by, value: blk('traverse_number_param', { fields: { TEXT: name } }) },
  statements: { DO: body },
});
const listRef = (id) => blk('list', { fields: { list: id } });
const append = (id, val) => blk('list_append', { inputs: { list: listRef(id), list_item_value: val } });
const item = (id, idx) => blk('list_item', { inputs: { list: listRef(id), list_index: idx } });
const replace = (id, idx, val) => blk('replace_list_item', { fields: { item: 'any' }, inputs: { list: listRef(id), list_index: idx, list_item_value: val } });
const del = (id, mode, idx) => blk('delete_list_item', { fields: { item: mode }, inputs: { list: listRef(id), list_index: idx } });
const length = (id) => blk('list_length', { inputs: { list: listRef(id) } });
const indexOf = (id, val) => blk('list_index_of', { inputs: { list: listRef(id), list_item_value: val } });
const param = (name) => blk('procedures_2_parameter', { fields: { param_name: name } });
const lget = (name) => blk('traverse_number_value', { fields: { TEXT: name } });
const callRet = (proc, args) => blk('procedures_2_callreturn', {
  fields: { NAME: proc.name },
  mutation: `<mutation def_id="${proc.id}"></mutation>`,
  inputs: Object.fromEntries(proc.params.map((p, i) => [p.id, args[i]])),
});
const callNo = (proc, args) => blk('procedures_2_callnoreturn', {
  fields: { NAME: proc.name },
  mutation: `<mutation def_id="${proc.id}"></mutation>`,
  inputs: Object.fromEntries(proc.params.map((p, i) => [p.id, args[i]])),
});
const ret = (val) => blk('procedures_2_return_value', { inputs: { VALUE: val } });
const log = (val) => blk('console_log', { inputs: { console_log: val } });
const join = (parts) => blk('text_join', { inputs: Object.fromEntries(parts.map((p, i) => [`ADD${i}`, p])) });
const strLen = (s) => blk('text_length', { inputs: { text: s } });
const strSel = (s, i) => blk('text_select', { inputs: { text: s, start_index: i } });

/** 串起语句链 */
function chain(list) {
  const items = list.filter(Boolean);
  for (let i = 0; i < items.length - 1; i++) items[i].next = items[i + 1];
  return items[0] ?? null;
}

function project(name, scripts, procedures, vars, lists) {
  return {
    projectName: name,
    toolType: 'KN',
    stageSize: { width: 480, height: 360 },
    styles: { stylesDict: {} },
    audios: { audiosDict: {} },
    variables: { variablesDict: Object.fromEntries(vars.map((v) => [v.id, { id: v.id, name: v.name, value: v.value, isGlobal: true }])) },
    lists: { listsDict: Object.fromEntries(lists.map((l) => [l.id, { id: l.id, name: l.name, value: [] }])) },
    broadcasts: { broadcastsDict: {} },
    procedures: { proceduresDict: procedures },
    scenes: {
      currentSceneId: 's1',
      scenesDict: {
        s1: { id: 's1', name: '场景1', actorIds: ['a1'], currentStyleId: '', styles: [], nekoBlockJsonList: [] },
      },
    },
    actors: {
      actorsDict: {
        a1: {
          id: 'a1', name: '角色1', position: { x: 0, y: 0 }, scale: 100, rotation: 0, visible: true,
          styles: [], currentStyleId: '', nekoBlockJsonList: scripts,
        },
      },
    },
  };
}

function script(body) {
  return blk('on_running_group_activated', { statements: { DO: body } });
}

function procDef(id, name, params, body) {
  return {
    id, name,
    params: params.map((p) => ({ id: p.id, name: p.name, type: p.type ?? 'Number' })),
    nekoBlockJsonList: [blk('procedures_2_defnoreturn', { fields: { NAME: name }, statements: { DO: body } })],
  };
}

// ---------- B1：快排 200000 项 ----------
// 递归安全结构：partition 内无递归（全局 i/tmp 安全）；枢轴位置 p 经 qsort3 的参数传递（帧局部）
const N = 200000;
const qsort = {
  id: 'qsort',
  name: '快速排序',
  params: [{ id: 'lo', name: 'lo' }, { id: 'hi', name: 'hi' }],
};
const partition = {
  id: 'partition',
  name: '分区',
  params: [{ id: 'lo', name: 'lo' }, { id: 'hi', name: 'hi' }],
};
const qsort3 = {
  id: 'qsort3',
  name: '递归两段',
  params: [{ id: 'lo', name: 'lo' }, { id: 'hi', name: 'hi' }, { id: 'p', name: 'p' }],
};
// 线性同余随机：seed = (seed * 1103515245 + 12345) % 2147483648
const rnd = () => vset('seed', blk('math_modulo', {
  inputs: { A: bin(bin(vget('seed'), num(1103515245), 'MUL'), num(12345), 'ADD'), B: num(2147483648) },
}));

const partBody = chain([
  rnd(),
  vset('pi', bin(param('lo'), blk('math_modulo', {
    inputs: { A: vget('seed'), B: bin(bin(param('hi'), param('lo'), 'SUB'), num(1), 'ADD') },
  }), 'ADD')),
  // 把随机枢轴换到 hi 位置
  vset('tmp', item('L', vget('pi'))),
  replace('L', vget('pi'), item('L', param('hi'))),
  replace('L', param('hi'), vget('tmp')),
  vset('pivot', item('L', param('hi'))),
  vset('i', bin(param('lo'), num(1), 'SUB')),
  travel(param('lo'), bin(param('hi'), num(1), 'SUB'), num(1), 'j', iff(
    cmp(item('L', lget('j')), vget('pivot'), 'LT'),
    chain([
      change('i', num(1)),
      vset('tmp', item('L', vget('i'))),
      replace('L', vget('i'), item('L', lget('j'))),
      replace('L', lget('j'), vget('tmp')),
    ]),
  )),
  change('i', num(1)),
  vset('tmp', item('L', vget('i'))),
  replace('L', vget('i'), item('L', param('hi'))),
  replace('L', param('hi'), vget('tmp')),
  ret(vget('i')),
]);

const qbody = iff(cmp(param('lo'), param('hi'), 'LT'),
  callNo(qsort3, [param('lo'), param('hi'), callRet(partition, [param('lo'), param('hi')])]));

const q3body = chain([
  callNo(qsort, [param('lo'), bin(param('p'), num(1), 'SUB')]),
  callNo(qsort, [bin(param('p'), num(1), 'ADD'), param('hi')]),
]);

const b1 = project(
  'bench-quicksort-200k',
  [script(chain([
    del('L', 'all', num(1)),
    loopN(num(N), chain([
      rnd(),
      append('L', blk('math_modulo', { inputs: { A: vget('seed'), B: num(N) } })),
    ])),
    callNo(qsort, [num(1), length('L')]),
    log(join([
      text('first='), item('L', num(1)),
      text('|mid='), item('L', num(Math.floor(N / 2))),
      text('|last='), item('L', num(N)),
      text('|n='), length('L'),
      text('|sum='), bin(bin(item('L', num(1)), item('L', num(Math.floor(N / 2))), 'ADD'), item('L', num(N)), 'ADD'),
    ])),
  ]))],
  {
    qsort: procDef('qsort', '快速排序', qsort.params, qbody),
    partition: procDef('partition', '分区', partition.params, partBody),
    qsort3: procDef('qsort3', '递归两段', qsort3.params, q3body),
  },
  [
    { id: 'seed', name: 'seed', value: 20261122 },
    { id: 'i', name: 'i' },
    { id: 'pi', name: 'pi' },
    { id: 'tmp', name: 'tmp' },
    { id: 'pivot', name: 'pivot' },
  ],
  [{ id: 'L', name: 'L' }],
);

// ---------- B2：递归 fib(24) ----------
const fib = { id: 'fib', name: '斐波那契', params: [{ id: 'n', name: 'n' }] };
const fibBody = chain([
  iff(cmp(param('n'), num(2), 'LT'), ret(param('n'))),
  ret(bin(callRet(fib, [bin(param('n'), num(1), 'SUB')]), callRet(fib, [bin(param('n'), num(2), 'SUB')]), 'ADD')),
]);
const b2 = project(
  'bench-recursion-fib',
  [script(chain([
    vset('r', callRet(fib, [num(24)])),
    log(join([text('fib24='), vget('r')])),
  ]))],
  { fib: procDef('fib', '斐波那契', fib.params, fibBody) },
  [{ id: 'r', name: 'r' }],
  [],
);

// ---------- B3：列表压测 ----------
const b3 = project(
  'bench-list-ops',
  [script(chain([
    del('Q', 'all', num(1)),
    loopN(num(200000), chain([
      append('Q', vget('i')),
      iff(cmp(length('Q'), num(100000), 'GT'), del('Q', 'last', num(1))),
      change('i', num(1)),
    ])),
    log(join([
      text('len='), length('Q'),
      text('|first='), item('Q', num(1)),
      text('|last='), item('Q', length('Q')),
      text('|idx='), indexOf('Q', num(199999)),
    ])),
  ]))],
  {},
  [{ id: 'i', name: 'i' }],
  [{ id: 'Q', name: 'Q' }],
);

// ---------- B4：字符串压测 ----------
const b4 = project(
  'bench-string-ops',
  [script(chain([
    vset('s', text('abcdefghij')),
    loopN(num(200000), chain([
      change('total', strLen(vget('s'))),
      change('tail', strLen(strSel(vget('s'), num(3)))),
      change('i', num(1)),
    ])),
    log(join([text('total='), vget('total'), text('|tail='), vget('tail'), text('|len='), vget('i')])),
  ]))],
  {},
  [{ id: 'i', name: 'i' }, { id: 'total', name: 'total' }, { id: 'tail', name: 'tail' }, { id: 's', name: 's' }],
  [],
);

await mkdir(OUT, { recursive: true });
for (const [file, data] of Object.entries({ 'bench-quicksort-200k': b1, 'bench-recursion-fib': b2, 'bench-list-ops': b3, 'bench-string-ops': b4 })) {
  const p = path.join(OUT, `${file}.bcmkn`);
  await writeFile(p, JSON.stringify(data), 'utf8');
  console.log(`${p}  ${(JSON.stringify(data).length / 1024).toFixed(1)} KB`);
}
