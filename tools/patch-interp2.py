import re, pathlib
p = pathlib.Path(r"D:\High-performance player\src\runtime\interp.ts")
s = p.read_text(encoding="utf-8")

def repl(m):
    line = m.group(0)
    if "script.body" in line:
        return line
    inner = m.group(1)
    return "{ const __r = yield* interpretChain(w, actor, " + inner + ", ctx); if (__r instanceof ProcReturn) return __r; }"

s = re.sub(r"yield\* interpretChain\(w, actor, ([^\n;]+), ctx\);", repl, s)
p.write_text(s, encoding="utf-8")
print(s.count("ProcReturn) return __r"), "propagations")
