/**
 * Fetch a user-supplied URL (RSS feed / web page) with SSRF protection.
 *
 *  - http/https only, default ports or explicit ones
 *  - every hostname is resolved and rejected if any address is private,
 *    loopback, link-local, CGNAT, multicast or otherwise non-public
 *  - redirects are followed manually (max 3) and re-validated each hop
 *  - 10 s timeout and a 2 MB response cap
 *
 * Set ALLOW_PRIVATE_SOURCE_URLS=true only for local development against a
 * feed on your own machine.
 */
const dns = require('dns').promises;
const net = require('net');
const { HttpError } = require('./http');

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 10000;

function ipv4ToInt(ip) {
  return ip.split('.').reduce((acc, octet) => (acc << 8) + Number(octet), 0) >>> 0;
}

const V4_BLOCKS = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
].map(([base, bits]) => [ipv4ToInt(base), bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0]);

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const n = ipv4ToInt(ip);
    return V4_BLOCKS.some(([base, mask]) => (n & mask) >>> 0 === (base & mask) >>> 0);
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]);
    return (
      lower === '::' ||
      lower === '::1' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe8') ||
      lower.startsWith('fe9') ||
      lower.startsWith('fea') ||
      lower.startsWith('feb') ||
      lower.startsWith('ff') ||
      lower.startsWith('2001:db8')
    );
  }
  return true;
}

async function assertPublicUrl(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch (err) {
    throw new HttpError(400, 'Source URL is not a valid URL.');
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new HttpError(400, 'Source URL must start with http:// or https://.');
  }
  if (url.username || url.password) {
    throw new HttpError(400, 'Source URL must not contain credentials.');
  }
  if (process.env.ALLOW_PRIVATE_SOURCE_URLS === 'true') return url;

  const host = url.hostname.replace(/^\[|\]$/g, '');
  let addresses;
  if (net.isIP(host)) {
    addresses = [{ address: host }];
  } else {
    try {
      addresses = await dns.lookup(host, { all: true, verbatim: true });
    } catch (err) {
      throw new HttpError(400, `Could not resolve host "${host}".`);
    }
  }
  if (!addresses.length || addresses.some((a) => isPrivateIp(a.address))) {
    throw new HttpError(400, 'Source URL points to a private or reserved network address.');
  }
  return url;
}

async function readCapped(response) {
  const reader = response.body && response.body.getReader ? response.body.getReader() : null;
  if (!reader) return response.text();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BYTES) {
      await reader.cancel();
      throw new HttpError(422, 'Source response is larger than 2 MB.');
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** @returns {Promise<{url:string, contentType:string, text:string}>} */
async function safeFetchText(rawUrl) {
  let current = rawUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const url = await assertPublicUrl(current);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let response;
    try {
      response = await fetch(url, {
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'CIE-Monitor/1.0 (+content intelligence engine)',
          Accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/html;q=0.8, */*;q=0.5',
        },
      });
    } catch (err) {
      clearTimeout(timer);
      throw new HttpError(502, err.name === 'AbortError' ? 'Source did not respond within 10 seconds.' : 'Could not reach the source URL.');
    }

    if (response.status >= 300 && response.status < 400 && response.headers.get('location')) {
      clearTimeout(timer);
      current = new URL(response.headers.get('location'), url).toString();
      continue;
    }
    try {
      if (!response.ok) throw new HttpError(502, `Source responded with HTTP ${response.status}.`);
      const text = await readCapped(response);
      return { url: url.toString(), contentType: response.headers.get('content-type') || '', text };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new HttpError(502, 'Source redirected too many times.');
}

module.exports = { safeFetchText, assertPublicUrl, isPrivateIp };
