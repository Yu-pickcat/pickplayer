/**
 * GitHub 设备码登录（等价于 gh auth login --web，只是能在无终端环境里跑）
 * 运行后打印一次性 code，用户在 https://github.com/login/device 输入并授权，
 * 脚本轮询拿到 token → 写入 .gh-token → 交给 gh auth login --with-token
 * 用法：node tools/gh-device.mjs
 */
import fs from 'node:fs';

const CLIENT_ID = '178c6fc778ccc68e1d6a'; // GitHub CLI 的公开 OAuth client id
const SCOPE = 'repo read:org workflow';

const codeRes = await fetch('https://github.com/login/device/code', {
  method: 'POST',
  headers: { Accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ client_id: CLIENT_ID, scope: SCOPE }),
});
const codeJson = await codeRes.json();
if (!codeJson.device_code) {
  console.log('拿不到设备码：', JSON.stringify(codeJson).slice(0, 300));
  process.exit(1);
}
console.log('════════ GitHub 登录 ════════');
console.log(`打开： ${codeJson.verification_uri}`);
console.log(`输入： ${codeJson.user_code}`);
console.log(`（${Math.round(codeJson.expires_in / 60)} 分钟内有效）`);
console.log('══════════════════════════════');

const interval = Math.max(Number(codeJson.interval ?? 5), 5) * 1000;
const deadline = Date.now() + Number(codeJson.expires_in ?? 900) * 1000;

while (Date.now() < deadline) {
  await new Promise((r) => setTimeout(r, interval));
  let j = null;
  try {
    const r = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: CLIENT_ID,
        device_code: codeJson.device_code,
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      }),
    });
    j = await r.json();
  } catch (e) {
    // 网络抖动（ECONNRESET 等）不算失败，继续等
    console.log(`轮询重试（${String((e && e.message) || e).slice(0, 60)}）`);
    continue;
  }
  if (j.access_token) {
    fs.writeFileSync('.gh-token', j.access_token);
    const who = await fetch('https://api.github.com/user', {
      headers: { authorization: `token ${j.access_token}`, 'user-agent': 'pickplayer' },
    }).then((x) => x.json());
    console.log(`登录成功：${who.login}（token 已写入 .gh-token）`);
    process.exit(0);
  }
  if (j.error === 'authorization_pending') continue;
  if (j.error === 'slow_down') {
    await new Promise((r) => setTimeout(r, 5000));
    continue;
  }
  console.log('登录失败：', j.error, j.error_description ?? '');
  process.exit(1);
}
console.log('等待超时，请重新运行。');
process.exit(1);
