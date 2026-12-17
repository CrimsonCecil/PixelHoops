// Mobile-only 1V1 defaults. The ordinary configuration API never writes this file.
import {readFile, writeFile, rename, rm} from 'node:fs/promises';
import {createHash, randomUUID, timingSafeEqual} from 'node:crypto';

const digest = value => createHash('sha256').update(value).digest();

export async function mobileCamera(req, res, config) {
  const {mobileCameraFile:file, mobileCameraToken:token} = config;
  function send(status, data) {
    res.writeHead(status, {'Content-Type':'application/json', 'Cache-Control':'no-store'});
    res.end(JSON.stringify(data));
  }
  if (req.method === 'GET') {
    if (!file) return send(200,{});
    try { return send(200,JSON.parse(await readFile(file,'utf8'))); }
    catch (e) { if (e.code === 'ENOENT') return send(200,{}); throw e; }
  }
  if (req.method !== 'PUT') return send(405,{});
  // Provision public instances with a digest. The private QR code stays on the owner's device.
  const auth = req.headers.authorization || '';
  const hash = config.mobileCameraTokenHash;
  const expected = hash ? Buffer.from(hash,'hex') : token ? digest(token) : null;
  if (!file || expected?.length !== 32 || !auth.startsWith('Bearer ') || auth.length <= 7 ||
      !timingSafeEqual(digest(auth.slice(7)),expected)) return send(403,{});
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 8192) return send(413,{});
  }
  let values;
  try { values = JSON.parse(raw); } catch { return send(400,{}); }
  if (!values || Array.isArray(values) || typeof values !== 'object' ||
      !Object.entries(values).every(([k,v]) => /^(cam[A-Z]|l1_(cam|rp))[a-zA-Z0-9]*$/.test(k) && Number.isFinite(v))) return send(400,{});
  const tmp = file + '.' + randomUUID();
  try {
    await writeFile(tmp,JSON.stringify(values),{mode:0o600});
    await rename(tmp,file);
  } finally { await rm(tmp,{force:true}); }
  send(200,values);
}
