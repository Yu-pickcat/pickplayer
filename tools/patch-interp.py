import re, pathlib
p = pathlib.Path(r"D:\High-performance player\src\runtime\interp.ts")
s = p.read_text(encoding="utf-8")

# 1) 函数签名加 ctx
s = s.replace("function evalExpr(w: World, b: Block): unknown {", "function evalExpr(w: World, b: Block, ctx: Ctx): unknown {")
s = s.replace("function evalInput(w: World, b: Block, name: string): unknown {", "function evalInput(w: World, b: Block, name: string, ctx: Ctx): unknown {")
s = s.replace("function* interpretChain(w: World, actor: RuntimeActor, block: Block | null): Generator<unknown, void, unknown> {",
              "function* interpretChain(w: World, actor: RuntimeActor, block: Block | null, ctx: Ctx): Generator<unknown, void, unknown> {")
s = s.replace("function* interpretStatement(w: World, actor: RuntimeActor, b: Block): Generator<unknown, void, unknown> {",
              "function* interpretStatement(w: World, actor: RuntimeActor, b: Block, ctx: Ctx): Generator<unknown, void, unknown> {")

# 2) 调用处补 ctx
s = re.sub(r"evalInput\(w, b, ([^\n]+?)\)", lambda m: f"evalInput(w, b, {m.group(1)}, ctx)", s)
s = s.replace("evalExpr(w, v.block)", "evalExpr(w, v.block, ctx)")
s = s.replace("interpretChain(w, actor, script.body)", "interpretChain(w, actor, script.body, { args: [] })")
s = re.sub(r"interpretChain\(w, actor, ([^\n]+?)\);", lambda m: f"interpretChain(w, actor, {m.group(1)}, ctx);", s)
s = s.replace("yield* interpretStatement(w, actor, cur);", "yield* interpretStatement(w, actor, cur, ctx);")

# 3) Ctx 类型
s = s.replace("import type { RuntimeActor, World } from './world';",
              "import type { RuntimeActor, World } from './world';\n\ninterface Ctx {\n  /** 当前过程调用的实参 */\n  args: unknown[];\n}")

p.write_text(s, encoding="utf-8")
print(s.count("ctx"), "ctx occurrences")
