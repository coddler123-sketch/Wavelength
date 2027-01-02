// Weekly station health check: verifies every curated stream URL responds.
// Usage: node scripts/check-streams.js
const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');

const TIMEOUT_MS = 15_000;

function checkStream(url, signal = AbortSignal.timeout(TIMEOUT_MS), redirectsLeft = 5) {
  return new Promise((resolve) => {
    const client = url.startsWith('https:') ? https : http;
    const req = client.get(
      url,
      {
        signal,
        // Some stations end header lines with LF only, which Node (and fetch) rejects by default.
        insecureHTTPParser: true,
        headers: { 'Icy-MetaData': '0', 'User-Agent': 'Wavelength-HealthCheck' },
      },
      (res) => {
        const finish = (result) => {
          resolve(result);
          req.destroy();
        };
        const { statusCode, headers } = res;
        if (statusCode >= 300 && statusCode < 400 && headers.location) {
          if (redirectsLeft === 0) return finish('too many redirects');
          if (!URL.canParse(headers.location, url)) return finish('invalid redirect');
          return finish(checkStream(new URL(headers.location, url).href, signal, redirectsLeft - 1));
        }
        if (statusCode < 200 || statusCode >= 300) return finish(`HTTP ${statusCode}`);
        // Read a first chunk to confirm actual audio data flows.
        res.once('data', () => finish(null));
        res.once('end', () => finish('empty body'));
        res.once('error', (err) => finish(signal.aborted ? 'timeout' : err.message));
      }
    );
    req.on('error', (err) => resolve(signal.aborted ? 'timeout' : err.message));
  });
}

async function main() {
  const file = path.join(__dirname, '..', 'assets', 'stations.json');
  const stations = JSON.parse(fs.readFileSync(file, 'utf8'));
  const failures = [];
  for (const s of stations) {
    const error = await checkStream(s.streamUrl);
    if (error) {
      failures.push({ name: s.name, url: s.streamUrl, error });
      console.error(`FAIL  ${s.name}: ${error} (${s.streamUrl})`);
    } else {
      console.log(`ok    ${s.name}`);
    }
  }
  console.log(`\n${stations.length - failures.length}/${stations.length} streams reachable`);
  if (failures.length > 0) process.exit(1);
}

if (require.main === module) main();

module.exports = { checkStream };
