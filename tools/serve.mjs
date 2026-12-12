/**
 * PickPlayer 本地服务：一条命令起播放器 + 两个转发口
 *   /pp-api/…   转发源站作品接口（源站只放行 Origin=https://player.codemao.cn，浏览器里直连会 403）
 *   /pp-pick/…  转发 PICKCAT 接口（把作品页 uuid 换成源站作品 ID）
 * 用法：node tools/serve.mjs [端口]，然后打开 http://127.0.0.1:8787/?work=<作品ID或PICKCAT作品页uuid>
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const PORT = Number(process.argv[2] ?? 8787);
const ROOT = 'dist';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.bcmkn': 'application/octet-stream',
  '.woff2': 'font/woff2',
};

async function relay(res, target, headers) {
  try {
    const r = await fetch(target, { headers });
    const buf = Buffer.from(await r.arrayBuffer());
    res.writeHead(r.status, {
      'content-type': r.headers.get('content-type') ?? 'application/octet-stream',
      'access-control-allow-origin': '*',
      'cache-control': 'no-store',
    });
    res.end(buf);
  } catch (e) {
    res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
    res.end(`转发失败：${String((e && e.message) || e)}`);
  }
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const p = decodeURIComponent(u.pathname);

  if (p.startsWith('/pp-api/')) {
    const target = 'https://api-creation.codemao.cn' + p.slice('/pp-api'.length) + u.search;
    return relay(res, target, { Origin: 'https://player.codemao.cn', Referer: 'https://player.codemao.cn/' });
  }
  if (p.startsWith('/pp-pick/')) {
    const target = 'https://pickcat.dao3.fun' + p.slice('/pp-pick'.length) + u.search;
    return relay(res, target, { Accept: 'application/json' });
  }

  // 本地样本目录（?sample=/works/xxx.json 用），只读托管，方便批量自测
  if (p.startsWith('/works/')) {
    const f = path.join('works', p.slice('/works/'.length));
    if (fs.existsSync(f) && fs.statSync(f).isFile()) {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      return fs.createReadStream(f).pipe(res);
    }
    res.writeHead(404);
    return res.end('not found');
  }

  // 静态文件（默认 index.html）
  let file = path.join(ROOT, p === '/' ? 'index.html' : p.replace(/^\/+/, ''));
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(ROOT, 'index.html');
  if (!fs.existsSync(file)) {
    res.writeHead(404);
    return res.end('not found');
  }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`PickPlayer 已启动： http://127.0.0.1:${PORT}/?work=<作品ID或PICKCAT作品页uuid>`);
  console.log(`例：http://127.0.0.1:${PORT}/?work=01a1e472-e59b-7187-86bd-911036810704`);
});
