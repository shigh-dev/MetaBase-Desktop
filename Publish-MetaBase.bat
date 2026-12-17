@echo off
setlocal DisableDelayedExpansion
pushd "%~dp0" || exit /b 1
where node.exe >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js was not found.
  pause
  popd
  exit /b 1
)
node -e "const s=require('node:fs').readFileSync(process.argv[1],'utf8');const p=s.split(/\r?\n:__NODE__\r?\n/);if(p.length!==2)throw Error('Invalid publisher file');new Function('require','process',p[1])(require,process)" "%~f0" "%~1"
set "RC=%ERRORLEVEL%"
echo.
if not "%RC%"=="0" echo [ERROR] Publication did not complete. Inspect the output above.
pause
popd
exit /b %RC%
:__NODE__
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const https = require('node:https');
const { spawnSync } = require('node:child_process');
const { Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const repo = 'shigh-dev/MetaBase-Releases';
const root = 'https://github.com/' + repo + '/releases';
const apiRoot = 'repos/' + repo;
const stable = /^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/;
const env = { ...process.env, GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1' };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const log = console.log;
function ensure(ok, message) { if (!ok) throw Error(message); }
class RemoteError extends Error {
  constructor(message, status = 0, retryable = false) {
    super(message); this.status = status; this.retryable = retryable;
  }
}
function transient(status) { return status === 408 || status === 429 || status >= 500; }
let ghExe;
function locateGh() {
  const candidates = [
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'GitHub CLI', 'gh.exe'),
    'C:\\Program Files\\GitHub CLI\\gh.exe',
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'GitHub CLI', 'gh.exe'),
    'gh.exe', 'gh'
  ].filter(Boolean);
  for (const candidate of [...new Set(candidates)]) {
    const result = spawnSync(candidate, ['--version'], {
      env, encoding: 'utf8', timeout: 8000, windowsHide: true
    });
    if (!result.error && result.status === 0 && /^gh version /m.test(result.stdout)) return candidate;
  }
  throw Error('GitHub CLI not found. Install GitHub CLI, then run gh auth login.');
}
function gh(args, input) {
  if (!ghExe) ghExe = locateGh();
  const result = spawnSync(ghExe, args, {
    env, input, encoding: 'utf8', timeout: 45000,
    maxBuffer: 32 * 1024 * 1024, windowsHide: true
  });
  if (result.error) {
    const code = String(result.error.code || 'CLI_ERROR');
    throw new RemoteError('GitHub CLI execution failed (' + code + ').', 0,
      /ETIMEDOUT|ECONN|EAI_AGAIN/.test(code));
  }
  if (result.status !== 0) {
    const message = result.stderr || result.stdout || '';
    const status = Number(message.match(/\bHTTP\s+(\d{3})\b/i)?.[1] ||
      (args[0] === 'release' && args[1] === 'view' && /release not found/i.test(message) ? 404 : 0));
    const limited = status === 403 && /rate limit|abuse detection/i.test(message);
    const network = !status && /timeout|timed out|connection reset|connection refused|no such host|temporary|TLS handshake|EOF|network|dial tcp/i.test(message);
    const hint = status === 401 ? ' Authentication expired; run gh auth status.' :
      status === 403 && !limited ? ' Check repository permissions.' :
      status === 422 ? ' GitHub rejected the request; check existing release/tag.' : '';
    throw new RemoteError('GitHub CLI request failed' + (status ? ' (HTTP ' + status + ')' : '') + '.' + hint,
      status, transient(status) || limited || network);
  }
  return result.stdout;
}
function apiOnce(method, endpoint, body) {
  const args = ['api', '--hostname', 'github.com', '--method', method,
    '-H', 'Accept: application/vnd.github+json',
    '-H', 'X-GitHub-Api-Version: 2022-11-28',
    '-H', 'Cache-Control: no-cache', endpoint];
  if (body !== undefined) args.push('--input', '-');
  const raw = gh(args, body === undefined ? undefined : JSON.stringify(body));
  try { return JSON.parse(raw); }
  catch { throw new RemoteError('Invalid or incomplete GitHub API response.', 0, true); }
}
async function get(endpoint) {
  for (let n = 1; ; n++) {
    try { return apiOnce('GET', endpoint); }
    catch (e) {
      if (!(e instanceof RemoteError) || !e.retryable || n >= 4) throw e;
      log('[RETRY] GitHub read attempt ' + (n + 1) + '/4.');
      await sleep(n * 2000);
    }
  }
}
const service = {
  get,
  async lookup(tag) {
    let raw;
    try {
      raw = gh(['release', 'view', tag, '--repo', 'github.com/' + repo,
        '--json', 'databaseId,tagName,isDraft,isPrerelease']);
    } catch (e) {
      if (e instanceof RemoteError && e.status === 404) return null;
      throw e;
    }
    const result = JSON.parse(raw);
    ensure(result.tagName === tag && Number.isSafeInteger(result.databaseId) &&
      result.databaseId > 0 && typeof result.isDraft === 'boolean' &&
      result.isPrerelease === false, 'Unexpected GitHub tag lookup result.');
    return readRelease(service, result.databaseId, tag);
  },
  create: body => apiOnce('POST', apiRoot + '/releases', body),
  publish: id => apiOnce('PATCH', apiRoot + '/releases/' + id,
    { draft: false, prerelease: false, make_latest: 'true' }),
  upload: uploadOnce,
  wait: sleep
};
async function allReleases(s) {
  const list = [];
  const ids = new Set();
  for (let page = 1; page <= 1000; page++) {
    const items = await s.get(apiRoot + '/releases?per_page=100&page=' + page);
    ensure(Array.isArray(items), 'Invalid GitHub releases response.');
    for (const r of items) {
      ensure(r && Number.isSafeInteger(r.id) && r.id > 0 &&
        typeof r.tag_name === 'string' && typeof r.draft === 'boolean' &&
        typeof r.prerelease === 'boolean', 'Invalid release entry.');
      ensure(!ids.has(r.id), 'Release list changed during pagination; run again.');
      ids.add(r.id); list.push(r);
    }
    if (items.length < 100) return list;
  }
  throw Error('Too many release pages; stopping safely.');
}
function compare(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}
function highest(list) {
  const versions = list.filter(r => !r.draft && !r.prerelease).map(r => {
    ensure(/^v/.test(r.tag_name) && stable.test(r.tag_name.slice(1)),
      'Unexpected stable release tag; inspect GitHub.');
    return r.tag_name.slice(1);
  });
  return versions.sort(compare).pop() || null;
}
function sameTag(list, tag) {
  const matches = list.filter(r => r.tag_name === tag);
  ensure(matches.length <= 1, 'Multiple releases found for ' + tag + '; inspect GitHub.');
  return matches[0] || null;
}
function validRelease(r, tag, id, draft) {
  ensure(r && Number.isSafeInteger(r.id) && r.id > 0 &&
    (id === undefined || r.id === id) && r.tag_name === tag &&
    r.prerelease === false && typeof r.draft === 'boolean' &&
    (draft === undefined || r.draft === draft) && Array.isArray(r.assets),
    'Unexpected release identity or state for ' + tag + '.');
  return r;
}
function fileInfo(filename) {
  const p = path.join('dist', filename), st = fs.lstatSync(p);
  ensure(st.isFile() && st.size > 0 && st.size < 2147483648, 'Invalid asset: ' + filename);
  return { name: filename, path: p, size: st.size };
}
async function hashAsset(asset, installer) {
  const sha256 = crypto.createHash('sha256');
  const sha512 = installer ? crypto.createHash('sha512') : null;
  let size = 0;
  for await (const chunk of fs.createReadStream(asset.path)) {
    size += chunk.length; sha256.update(chunk); if (sha512) sha512.update(chunk);
  }
  ensure(size === asset.size, 'Asset changed while hashing: ' + asset.name);
  return { ...asset, digest: 'sha256:' + sha256.digest('hex'), sha512: sha512 && sha512.digest('base64') };
}
async function verifyLocal(version) {
  const config = fs.readFileSync('src/main/modules/update/update.config.ts', 'utf8');
  const builder = fs.readFileSync('electron-builder.yml', 'utf8');
  ensure(config.includes("'" + root + "'") || config.includes('"' + root + '"'),
    'Incorrect update repository in update.config.ts.');
  ensure(/^\s*provider:\s*github\s*$/m.test(builder) && /^\s*owner:\s*shigh-dev\s*$/m.test(builder) &&
    /^\s*repo:\s*MetaBase-Releases\s*$/m.test(builder), 'Incorrect electron-builder.yml repository.');
  const pin = config.match(/export\s+const\s+publicKey\s*=\s*['"]([A-Za-z0-9+/=]+)['"]/);
  ensure(pin && pin[1] !== 'UNCONFIGURED', 'Release public key is not configured.');
  const pub = crypto.createPublicKey({ key: Buffer.from(pin[1], 'base64'), format: 'der', type: 'spki' });
  ensure(pub.asymmetricKeyType === 'ed25519', 'Invalid public key type.');
  const installer = 'metabase-' + version + '-setup.exe';
  const assets = [installer, installer + '.blockmap', 'latest.yml', 'metabase-update.json'].map(fileInfo);
  ensure(assets[3].size <= 32768 && assets[2].size <= 1024 * 1024, 'Release metadata exceeds size limits.');
  const manifestBytes = fs.readFileSync(assets[3].path);
  const envelope = JSON.parse(manifestBytes.toString('utf8'));
  ensure(typeof envelope.payload === 'string' && envelope.payload.length <= 20000 &&
    typeof envelope.signature === 'string' && /^[A-Za-z0-9+/]{86}==$/.test(envelope.signature) &&
    crypto.verify(null, Buffer.from(envelope.payload), pub, Buffer.from(envelope.signature, 'base64')),
    'Release signature verification failed.');
  const release = JSON.parse(envelope.payload);
  ensure(release.app === 'af.metabase.app' && release.arch === 'x64' && release.version === version &&
    Number.isSafeInteger(release.size) && release.size === assets[0].size &&
    typeof release.sha512 === 'string' && /^[A-Za-z0-9+/]{86}==$/.test(release.sha512) &&
    typeof release.notes === 'string' && release.notes.length <= 3000 &&
    typeof release.date === 'string' && Number.isFinite(Date.parse(release.date)),
    'Signed release metadata does not match the local version or installer. Run pnpm update:sign after a successful build.');
  const ymlBytes = fs.readFileSync(assets[2].path);
  const yml = ymlBytes.toString('utf8').split(/\r?\n/);
  ensure(yml.includes('version: ' + version) && yml.includes('path: ' + installer) &&
    yml.includes('sha512: ' + release.sha512), 'latest.yml does not match signed metadata.');
  const checked = [];
  for (const asset of assets) checked.push(await hashAsset(asset, asset.name === installer));
  ensure(checked[0].sha512 === release.sha512, 'Installer SHA-512 verification failed.');
  for (const [index, bytes] of [[2, ymlBytes], [3, manifestBytes]]) {
    ensure(checked[index].digest === 'sha256:' + crypto.createHash('sha256').update(bytes).digest('hex'),
      'Release metadata changed during verification: ' + checked[index].name);
  }
  log('[OK] Ed25519 signature, installer SHA-512, version and four assets verified.');
  return { assets: checked, release };
}
// Never delete an unexpected, corrupt, incomplete or conflicting remote asset.
function classifyAssets(r, expected) {
  const names = new Set(), ready = new Set();
  let waiting = false;
  for (const remote of r.assets) {
    const local = expected.find(a => a.name === remote.name);
    ensure(local && !names.has(remote.name), 'Unexpected or duplicate remote asset: ' + remote.name);
    names.add(remote.name);
    if (remote.state === 'starter') {
      waiting = true;
      continue;
    }
    ensure(remote.state === 'uploaded' && remote.size === local.size,
      'Remote asset state or size mismatch: ' + remote.name + '. No overwrite allowed.');
    if (!remote.digest) { waiting = true; continue; }
    ensure(remote.digest === local.digest, 'Remote SHA-256 mismatch: ' + remote.name + '. No overwrite allowed.');
    ready.add(remote.name);
  }
  return { ready, waiting, missing: expected.filter(a => !names.has(a.name)) };
}
async function readRelease(s, id, tag, draft) {
  for (let n = 0; ; n++) {
    try { return validRelease(await s.get(apiRoot + '/releases/' + id), tag, id, draft); }
    catch (e) {
      if (!(e instanceof RemoteError) || e.status !== 404 || n >= 5) throw e;
      log('[WAIT] Release ID ' + id + ' is not visible yet.');
      await s.wait(2000 + n * 1000);
    }
  }
}
async function inspect(s, id, tag, expected, draft) {
  for (let n = 0; ; n++) {
    const remote = await readRelease(s, id, tag, draft);
    const status = classifyAssets(remote, expected);
    if (!status.waiting) return { remote, ...status };
    if (n >= 5) throw Error('GitHub still has an incomplete asset or missing digest. Inspect the draft assets manually; no asset will be deleted.');
    log('[WAIT] GitHub is processing an asset or its SHA-256 digest.');
    await s.wait(2000 + n * 1000);
  }
}
function formatBytes(n) {
  if (n >= 1024 ** 3) return (n / 1024 ** 3).toFixed(2) + ' GiB';
  if (n >= 1024 ** 2) return (n / 1024 ** 2).toFixed(2) + ' MiB';
  if (n >= 1024) return (n / 1024).toFixed(1) + ' KiB';
  return n + ' B';
}
function progressMeter(asset, completed, total) {
  let sent = 0, lastBytes = 0, speed = 0, lastTime = Date.now(), lastDraw = 0, width = 0;
  function draw(force = false) {
    const now = Date.now(), elapsed = (now - lastTime) / 1000;
    if (!force && now - lastDraw < 500) return;
    if (elapsed >= 0.25) {
      const rate = Math.max(0, (sent - lastBytes) / elapsed);
      speed = speed ? speed * 0.65 + rate * 0.35 : rate;
      lastBytes = sent; lastTime = now;
    }
    lastDraw = now;
    const frac = Math.min(1, sent / asset.size), bar = Math.floor(frac * 24);
    const eta = speed > 0 ? Math.ceil((asset.size - sent) / speed) : null;
    const line = '[' + '#'.repeat(bar) + '-'.repeat(24 - bar) + '] ' +
      (frac * 100).toFixed(1) + '% ' + formatBytes(sent) + '/' + formatBytes(asset.size) +
      ' | ' + formatBytes(Math.round(speed)) + '/s | ETA ' + (eta === null ? '--' : eta + 's') +
      ' | Total ' + ((completed + sent) / total * 100).toFixed(1) + '%';
    if (process.stdout.isTTY) { process.stdout.write('\r' + line.padEnd(width, ' ')); width = line.length; }
    else if (force || now - (draw.lastPrint || 0) >= 10000) { log(line); draw.lastPrint = now; }
  }
  return { add(n) { sent += n; ensure(sent <= asset.size, 'Local asset grew during upload.'); draw(); },
    draw, sent: () => sent, finish() { draw(true); if (process.stdout.isTTY) process.stdout.write('\n'); } };
}
async function uploadOnce(draft, asset, completed, total) {
  // Only send the credential to the fixed HTTPS GitHub upload endpoint.
  const token = gh(['auth', 'token', '--hostname', 'github.com']).trim();
  ensure(token && !/\s/.test(token), 'GitHub authentication token unavailable.');
  const expectedUrl = 'https://uploads.github.com/repos/' + repo + '/releases/' + draft.id + '/assets';
  ensure(typeof draft.upload_url === 'string' &&
    draft.upload_url.toLowerCase() === (expectedUrl + '{?name,label}').toLowerCase(), 'Unexpected GitHub upload endpoint.');
  const url = new URL(expectedUrl); url.searchParams.set('name', asset.name);
  const meter = progressMeter(asset, completed, total);
  const hash = crypto.createHash('sha256');
  const req = https.request(url, {
    method: 'POST', rejectUnauthorized: true,
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'MetaBase-Release-Publisher',
      'Content-Type': 'application/octet-stream', 'Content-Length': asset.size }
  });
  const connectTimer = setTimeout(() => req.destroy(new RemoteError('Upload connection timeout.', 0, true)), 120000);
  req.once('socket', socket => {
    if (!socket.connecting) clearTimeout(connectTimer);
    else socket.once('secureConnect', () => clearTimeout(connectTimer));
  });
  req.setTimeout(120000, () => req.destroy(new RemoteError('Upload idle timeout.', 0, true)));
  const response = new Promise((resolve, reject) => {
    req.once('error', reject);
    req.once('response', res => {
      const status = res.statusCode || 0;
      if (status !== 201) {
        reject(new RemoteError('Upload returned HTTP ' + status + '.', status,
          transient(status) || status === 401));
        res.destroy(); req.destroy(); return;
      }
      const chunks = []; let length = 0;
      res.on('data', chunk => {
        length += chunk.length;
        if (length > 1024 * 1024) {
          reject(new RemoteError('Upload response too large.', 0, true));
          res.destroy(); req.destroy(); return;
        }
        chunks.push(chunk);
      });
      res.once('error', reject);
      res.once('aborted', () => reject(new RemoteError('Upload response interrupted.', 0, true)));
      res.once('end', () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
        catch { reject(new RemoteError('Upload response incomplete.', 0, true)); }
      });
    });
  });
  const transform = new Transform({ transform(chunk, _, cb) {
    try { meter.add(chunk.length); hash.update(chunk); cb(null, chunk); }
    catch (e) { cb(e); }
  } });
  meter.draw(true);
  const timer = setInterval(() => meter.draw(), 1000);
  try {
    const [, uploaded] = await Promise.all([pipeline(fs.createReadStream(asset.path), transform, req), response]);
    ensure(meter.sent() === asset.size && 'sha256:' + hash.digest('hex') === asset.digest,
      'Local asset changed during upload; inspect draft before continuing.');
    ensure(uploaded && uploaded.name === asset.name && uploaded.state === 'uploaded' &&
      uploaded.size === asset.size && (!uploaded.digest || uploaded.digest === asset.digest),
      'Upload response did not match local asset; inspect draft.');
    meter.finish();
  } catch (e) {
    req.destroy();
    if (process.stdout.isTTY) process.stdout.write('\n');
    if (e instanceof RemoteError) throw e;
    if (/^(ECONN|EPIPE|ENET|EHOST|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|ERR_STREAM_PREMATURE_CLOSE)/.test(String(e.code || '')))
      throw new RemoteError('Upload connection interrupted (' + e.code + ').', 0, true);
    throw e;
  } finally { clearInterval(timer); clearTimeout(connectTimer); }
}
function journalFile(tag) { return path.join('dist', '.metabase-publish-' + tag + '.json'); }
function readJournal(tag) {
  const file = journalFile(tag);
  if (!fs.existsSync(file)) return null;
  const value = JSON.parse(fs.readFileSync(file, 'utf8'));
  ensure(value.repo === repo && value.tag === tag &&
    (value.pending === true || (Number.isSafeInteger(value.id) && value.id > 0)),
    'Invalid local publication journal: ' + file);
  return value;
}
function writeJournal(tag, value) {
  const file = journalFile(tag), temp = file + '.' + process.pid + '.tmp';
  try {
    fs.writeFileSync(temp, JSON.stringify({ repo, tag, ...value }), { flag: 'wx' });
    fs.renameSync(temp, file);
  } finally { if (fs.existsSync(temp)) fs.unlinkSync(temp); }
}
function forgetJournal(tag) {
  const file = journalFile(tag);
  if (fs.existsSync(file)) fs.unlinkSync(file);
}
async function reconcileTag(s, tag, attempts = 6) {
  for (let n = 0; n < attempts; n++) {
    const found = sameTag(await allReleases(s), tag);
    if (found) return found;
    if (s.lookup) { const direct = await s.lookup(tag); if (direct) return direct; }
    if (n + 1 < attempts) { log('[WAIT] Looking for an existing release ' + tag + '.'); await s.wait(2000 + n * 1000); }
  }
  return null;
}
async function discover(s, tag, releases) {
  const byList = sameTag(releases, tag);
  const journal = readJournal(tag);
  if (journal?.id) {
    let byId;
    try { byId = await readRelease(s, journal.id, tag); }
    catch (e) {
      if (!(e instanceof RemoteError) || e.status !== 404) throw e;
      ensure(!byList || byList.id !== journal.id, 'Release list and journal ID disagree; run again.');
      // A vanished journal ID is ambiguous: do not create a second release silently.
      throw Error('Recorded Release ID no longer visible. Verify GitHub before removing local journal ' + journalFile(tag));
    }
    ensure(!byList || byList.id === byId.id, 'Release list and journal IDs disagree.');
    return byId;
  }
  if (byList) return validRelease(byList, tag);
  if (s.lookup) { const direct = await s.lookup(tag); if (direct) return validRelease(direct, tag); }
  if (journal?.pending) {
    const found = await reconcileTag(s, tag);
    if (found) return validRelease(found, tag);
    throw Error('Earlier create request has uncertain outcome. Inspect GitHub before removing local journal ' + journalFile(tag));
  }
  return null;
}
async function createDraft(s, tag, notes) {
  writeJournal(tag, { pending: true });
  let created;
  try {
    created = await s.create({ tag_name: tag, name: 'MetaBase ' + tag, body: notes,
      draft: true, prerelease: false });
  } catch (e) {
    log('[WAIT] Create response failed; checking whether GitHub already created the draft.');
    const found = await reconcileTag(s, tag);
    if (found) { created = found; }
    else {
      // Only a definite client rejection proves that this request was not accepted.
      if (e instanceof RemoteError && [400, 401, 403, 404, 422].includes(e.status))
        forgetJournal(tag);
      throw e;
    }
  }
  const draft = validRelease(created, tag, undefined, true);
  writeJournal(tag, { id: draft.id });
  log('[OK] Draft identified by GitHub Release ID: ' + draft.id);
  return draft;
}
async function uploadRemaining(s, id, tag, assets) {
  const total = assets.reduce((sum, a) => sum + a.size, 0);
  const initial = await inspect(s, id, tag, assets, true);
  for (const asset of assets) if (initial.ready.has(asset.name)) log('[REUSE] Verified existing asset: ' + asset.name);
  log('[DRAFT] ' + initial.ready.size + '/4 verified; ' + initial.missing.length + ' remaining.');
  for (let i = 0; i < assets.length; i++) {
    const asset = assets[i];
    for (let attempt = 1; ; attempt++) {
      const state = await inspect(s, id, tag, assets, true);
      if (state.ready.has(asset.name)) break;
      const completed = assets.filter(a => state.ready.has(a.name)).reduce((sum, a) => sum + a.size, 0);
      log('\n[UPLOAD ' + (i + 1) + '/4 | attempt ' + attempt + '/3] ' + asset.name);
      let error;
      try { await s.upload(state.remote, asset, completed, total); }
      catch (e) { error = e; }
      // Always reconcile an upload, even after HTTP errors: the server might have accepted it.
      let verified = false;
      for (let n = 0; n < 5; n++) {
        const after = await inspect(s, id, tag, assets, true);
        if (after.ready.has(asset.name)) { verified = true; break; }
        if (n < 4) await s.wait(1500 + n * 500);
      }
      if (verified) { log('[OK] GitHub confirmed SHA-256: ' + asset.name); break; }
      if (!error || !(error instanceof RemoteError) || !error.retryable || attempt >= 3)
        throw error || Error('Uploaded asset not yet confirmed. Run again to resume safely.');
      log('[RETRY] Asset not present after reconciliation. Retrying upload from byte zero.');
      await s.wait(attempt * 3000);
    }
  }
}
async function confirmPublished(s, id, tag, assets) {
  for (let n = 0; n < 8; n++) {
    const state = await inspect(s, id, tag, assets);
    if (!state.remote.draft && state.ready.size === assets.length && !state.missing.length) {
      let latest;
      try { latest = await s.get(apiRoot + '/releases/latest'); }
      catch (e) { if (!(e instanceof RemoteError) || e.status !== 404) throw e; }
      if (latest && latest.id === id && latest.tag_name === tag && !latest.draft && !latest.prerelease) {
        const verified = classifyAssets(validRelease(latest, tag, id, false), assets);
        if (!verified.waiting && !verified.missing.length && verified.ready.size === assets.length) return true;
      }
      // A newer release is never overwritten or forcibly made older.
      if (latest && !latest.draft && !latest.prerelease && /^v/.test(latest.tag_name) &&
          stable.test(latest.tag_name.slice(1)) && compare(latest.tag_name.slice(1), tag.slice(1)) > 0)
        throw Error('A newer release is already latest. No further changes made.');
    }
    if (n < 7) { log('[WAIT] Confirming published release and latest status.'); await s.wait(2000 + n * 500); }
  }
  return false;
}
function acquireLock() {
  const file = path.join('dist', '.metabase-publisher.lock');
  let fd;
  try { fd = fs.openSync(file, 'wx'); }
  catch (e) {
    if (e.code === 'EEXIST') throw Error('Another publisher may be running. If none is running, inspect and remove local lock ' + file);
    throw e;
  }
  try { fs.writeFileSync(fd, String(process.pid)); }
  catch (e) { try { fs.unlinkSync(file); } catch {} throw e; }
  finally { fs.closeSync(fd); }
  let done = false;
  return () => { if (!done) { done = true; try { fs.unlinkSync(file); } catch { /* local cleanup only */ } } };
}
async function main(s = service, mode = process.argv[2] || '') {
  ensure(mode === '' || mode === '--check', 'Usage: Publish-MetaBase.bat [--check]');
  log('MetaBase Release Publisher | ' + repo + ' | R2');
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  ensure(pkg.name === 'metabase' && typeof pkg.version === 'string' && stable.test(pkg.version),
    'Invalid local MetaBase package or stable version.');
  const version = pkg.version, tag = 'v' + version;
  log('[LOCAL] ' + tag);
  const info = await s.get(apiRoot);
  ensure(info && typeof info.full_name === 'string' && info.full_name.toLowerCase() === repo.toLowerCase() &&
    info.private === false && info.archived === false && info.permissions?.push === true,
    'Expected a public, writable MetaBase-Releases repository.');
  const releases = await allReleases(s), current = highest(releases);
  log('[GITHUB] Highest stable published version: ' + (current ? 'v' + current : '(none)'));
  if (current && compare(version, current) < 0) { log('[SKIP] Local version is older. No changes made.'); return; }
  const verified = await verifyLocal(version);
  let release = await discover(s, tag, releases);
  if (release) {
    const state = await inspect(s, release.id, tag, verified.assets, release.draft);
    if (!release.draft) {
      ensure(!state.missing.length && state.ready.size === verified.assets.length,
        'Published release differs from local files. Never overwrite; use a new version.');
      ensure(await confirmPublished(s, release.id, tag, verified.assets),
        'Published assets match, but latest release status could not be confirmed. No changes made.');
      log('[OK] Version already published, latest and all four assets match. No changes made.');
      return;
    }
    log('[DRAFT] ' + state.ready.size + '/4 assets verified.');
  }
  if (mode === '--check') {
    log('[CHECK ONLY] Ready to ' + (release ? 'resume ' : 'create and publish ') + tag + '. GitHub was not modified.');
    return;
  }
  const unlock = acquireLock();
  const exit = () => unlock();
  const interrupt = () => { unlock(); process.exit(130); };
  process.once('exit', exit); process.once('SIGINT', interrupt);
  try {
    const fresh = await allReleases(s), latest = highest(fresh);
    ensure(!latest || compare(version, latest) >= 0, 'A newer release appeared; no changes made.');
    const now = await discover(s, tag, fresh);
    ensure(!release || (now && now.id === release.id), 'Release identity changed; run again.');
    release = now;
    if (!release) {
      ensure(!latest || compare(version, latest) > 0, 'Same version already published; inspect GitHub.');
      log('[DRAFT] Creating ' + tag + ' automatically...');
      release = await createDraft(s, tag, verified.release.notes.trim() || 'Official MetaBase ' + tag + ' Windows x64 release.');
    }
    if (!release.draft) {
      const state = await inspect(s, release.id, tag, verified.assets, false);
      ensure(!state.missing.length && state.ready.size === verified.assets.length, 'Published release differs from local files.');
      ensure(await confirmPublished(s, release.id, tag, verified.assets),
        'Published assets match, but latest release status could not be confirmed. No changes made.');
      log('[OK] Version already published and verified. No changes made.'); return;
    }
    writeJournal(tag, { id: release.id });
    await uploadRemaining(s, release.id, tag, verified.assets);
    const confirmed = await inspect(s, release.id, tag, verified.assets, true);
    ensure(!confirmed.missing.length && confirmed.ready.size === verified.assets.length, 'Not all four assets are verified.');
    log('[OK] GitHub asset sizes and SHA-256 digests verified.');
    const before = await allReleases(s), published = highest(before);
    const byTag = sameTag(before, tag);
    ensure(!byTag || byTag.id === release.id, 'Conflicting release appeared; no changes made.');
    ensure(!published || compare(version, published) > 0, 'Same or newer release appeared; draft left unpublished.');
    // Verify the exact ID immediately before publishing, never edit by tag.
    const final = await inspect(s, release.id, tag, verified.assets, true);
    ensure(!final.missing.length && final.ready.size === verified.assets.length, 'Draft assets changed before publication.');
    log('[PUBLISH] Publishing ' + tag + ' by Release ID ' + release.id + '...');
    let publishError;
    try { validRelease(await s.publish(release.id), tag, release.id, false); }
    catch (e) { publishError = e; log('[WAIT] Publish response uncertain; verifying GitHub state.'); }
    // A PATCH with uncertain outcome is never blindly repeated.
    if (!await confirmPublished(s, release.id, tag, verified.assets))
      throw publishError || Error('Publication not confirmed. Run again to reconcile the exact Release ID.');
    forgetJournal(tag);
    log('[SUCCESS] ' + root + '/tag/' + tag);
  } finally {
    process.removeListener('exit', exit); process.removeListener('SIGINT', interrupt); unlock();
  }
}
main().catch(error => {
  console.error('[ERROR] ' + (error instanceof Error ? error.message : String(error)));
  console.error('No remote release or asset is deleted or overwritten automatically.');
  console.error('Run --check again after resolving the reported issue; verified assets are reused.');
  process.exitCode = 1;
});
