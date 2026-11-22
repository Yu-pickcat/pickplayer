/** Node 直跑体检：对每个作品调 auditProject，输出档位与每条降级积木（不走浏览器）。 */
import { parseBcmkn, sniff } from '../src/formats/bcmkn';
import { parseK4 } from '../src/formats/k4';
import { auditProject } from '../src/core/audit';

export function auditOne(json: unknown) {
  const kind = sniff(json);
  const p = kind === 'k4' || kind === 'k3' ? parseK4(json) : parseBcmkn(json);
  const a = auditProject(p);
  return {
    name: p.name,
    tier: a.tier,
    blocks: a.metrics.blocks,
    scripts: a.metrics.scripts,
    compiled: a.metrics.compiled,
    unknown: a.metrics.unknownTypes,
    approx: a.metrics.approxTypes,
    fallback: a.metrics.fallbackScripts,
    forbidden: a.metrics.forbiddenTypes,
    detail: a.findings.map((f) => `${f.label}: ${f.detail}`),
  };
}
