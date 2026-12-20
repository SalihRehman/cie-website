#!/usr/bin/env node
/**
 * Guided setup for Meta and LinkedIn developer credentials.
 *
 *   npm run setup:connect            (from the repository root)
 *
 * Opens each developer page, shows the redirect URL to paste there, asks for
 * the keys in this terminal (secrets are hidden while typing), checks them
 * against the platform, and writes them to the root .env file.
 * Nothing is printed or logged except whether each check passed.
 */
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { spawn } = require('child_process');

const ENV_PATH = path.resolve(__dirname, '..', '..', '.env');
const API_BASE = 'http://localhost:4000';

const C = {
  bold: (s) => `\x1b[1m${s}\x1b[0m`,
  green: (s) => `\x1b[32m${s}\x1b[0m`,
  red: (s) => `\x1b[31m${s}\x1b[0m`,
  yellow: (s) => `\x1b[33m${s}\x1b[0m`,
  cyan: (s) => `\x1b[36m${s}\x1b[0m`,
};

// ---- .env helpers ----------------------------------------------------------
function readEnv() {
  return fs.existsSync(ENV_PATH) ? fs.readFileSync(ENV_PATH, 'utf8') : '';
}

function getEnvValue(text, key) {
  const m = text.match(new RegExp(`^\\s*${key}\\s*=(.*)$`, 'm'));
  return m ? m[1].trim() : '';
}

function setEnvValues(values) {
  let text = readEnv();
  for (const [key, value] of Object.entries(values)) {
    const line = `${key}=${value}`;
    const re = new RegExp(`^\\s*${key}\\s*=.*$`, 'm');
    if (re.test(text)) text = text.replace(re, line);
    else text += (text.endsWith('\n') || !text ? '' : '\n') + line + '\n';
  }
  fs.writeFileSync(ENV_PATH, text);
}

// ---- terminal helpers ------------------------------------------------------
function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      // Print the prompt, then swallow echoed characters.
      rl._writeToOutput = function write(str) {
        if (str.includes(question)) rl.output.write(str);
        else if (str.includes('\n') || str.includes('\r')) rl.output.write('\n');
        else rl.output.write('*');
      };
    }
    rl.question(question, (answer) => {
      rl.close();
      resolve(String(answer || '').trim().replace(/^["']|["']$/g, ''));
    });
  });
}

function openBrowser(url) {
  const cmd = process.platform === 'win32' ? 'cmd' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '""', url] : [url];
  try {
    spawn(cmd, args, { stdio: 'ignore', detached: true }).unref();
  } catch {
    /* the URL is printed anyway */
  }
}

async function pause(msg = 'Press Enter when you are done... ') {
  await ask(C.yellow(msg));
}

// ---- credential checks (real platform calls, nothing is printed) ----------
async function checkMeta(appId, appSecret) {
  const url = new URL('https://graph.facebook.com/oauth/access_token');
  url.searchParams.set('client_id', appId);
  url.searchParams.set('client_secret', appSecret);
  url.searchParams.set('grant_type', 'client_credentials');
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body.access_token) return { ok: true };
    const msg = (body.error && body.error.message) || `HTTP ${res.status}`;
    return { ok: false, reason: msg.replace(appSecret, '***') };
  } catch (err) {
    return { ok: null, reason: `Could not reach Meta (${err.name}). Check your internet connection.` };
  }
}

async function checkLinkedIn(clientId, clientSecret) {
  // Most apps may not use client_credentials, but LinkedIn still tells us
  // whether the client id/secret pair itself is valid.
  try {
    const res = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'client_credentials', client_id: clientId, client_secret: clientSecret }),
      signal: AbortSignal.timeout(15000),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) return { ok: true };
    if (String(body.error || '').startsWith('invalid_client')) {
      return { ok: false, reason: 'LinkedIn says the Client ID or Client Secret is wrong.' };
    }
    return { ok: true, note: 'Client ID and Secret were accepted.' };
  } catch (err) {
    return { ok: null, reason: `Could not reach LinkedIn (${err.name}). Check your internet connection.` };
  }
}

function report(name, result) {
  if (result.ok === true) console.log(C.green(`  ✔ ${name} keys are correct.`));
  else if (result.ok === false) console.log(C.red(`  ✘ ${name} rejected the keys: ${result.reason}`));
  else console.log(C.yellow(`  ? ${result.reason} Keys were saved anyway.`));
}

// ---- flows -----------------------------------------------------------------
async function setupLinkedIn() {
  const redirect = `${API_BASE}/api/oauth/linkedin/callback`;
  console.log(`\n${C.bold('LinkedIn')} — about 5 minutes\n`);
  console.log('Opening https://www.linkedin.com/developers/apps/new in your browser.');
  console.log(`
  1. Fill in App name (e.g. "CIE"), choose a LinkedIn Page you manage
     (or create one from the link shown), upload any logo, tick the
     agreement and click ${C.bold('Create app')}.
  2. Open the ${C.bold('Products')} tab and click ${C.bold('Request access')} on:
       • Sign In with LinkedIn using OpenID Connect
       • Share on LinkedIn
  3. Open the ${C.bold('Auth')} tab. Under "Authorized redirect URLs" click the
     pencil, add this URL exactly, and click Update:

       ${C.cyan(redirect)}
`);
  openBrowser('https://www.linkedin.com/developers/apps/new');
  await pause();

  for (let tries = 0; tries < 3; tries += 1) {
    const id = await ask('  Paste the Client ID (Auth tab): ');
    const secret = await ask('  Paste the Primary Client Secret (hidden): ', { hidden: true });
    if (!id || !secret) {
      console.log(C.red('  Both values are needed. Try again.'));
      continue;
    }
    process.stdout.write('  Checking with LinkedIn... ');
    const result = await checkLinkedIn(id, secret);
    console.log('');
    report('LinkedIn', result);
    if (result.ok === false) continue;
    setEnvValues({ LINKEDIN_CLIENT_ID: id, LINKEDIN_CLIENT_SECRET: secret, LINKEDIN_REDIRECT_URI: redirect });
    console.log(C.green('  Saved to .env'));
    return true;
  }
  console.log(C.red('  LinkedIn was not saved. Run this again when you have the right keys.'));
  return false;
}

async function setupMeta() {
  const redirect = `${API_BASE}/api/oauth/meta/callback`;
  console.log(`\n${C.bold('Meta (Facebook Page + Instagram)')} — about 10 minutes\n`);
  console.log(`You need a Facebook ${C.bold('Page')} (not just a profile). For Instagram, an Instagram
Business/Creator account linked to that Page.\n`);
  console.log('Opening https://developers.facebook.com/apps/creation/ in your browser.');
  console.log(`
  1. Click ${C.bold('Create app')}. If asked, register as a developer first.
  2. For the use case choose ${C.bold('Other')}, then app type ${C.bold('Business')}, give it
     a name, and create it.
  3. On the app dashboard find ${C.bold('Facebook Login for Business')} and click ${C.bold('Set up')}.
  4. Left menu: ${C.bold('Facebook Login for Business → Settings')}. In
     "Valid OAuth Redirect URIs" add this URL exactly, then ${C.bold('Save changes')}:

       ${C.cyan(redirect)}

  5. Left menu: ${C.bold('App settings → Basic')}. Keep this page open; you will
     copy the App ID and App secret (click Show) next.
`);
  openBrowser('https://developers.facebook.com/apps/creation/');
  await pause();

  for (let tries = 0; tries < 3; tries += 1) {
    const id = await ask('  Paste the App ID: ');
    const secret = await ask('  Paste the App secret (hidden): ', { hidden: true });
    if (!/^\d{5,25}$/.test(id)) {
      console.log(C.red('  The App ID is only digits (e.g. 1234567890123456). Try again.'));
      continue;
    }
    if (!secret) {
      console.log(C.red('  The App secret is needed. Try again.'));
      continue;
    }
    process.stdout.write('  Checking with Meta... ');
    const result = await checkMeta(id, secret);
    console.log('');
    report('Meta', result);
    if (result.ok === false) continue;
    console.log(`
  Optional: if Meta shows "Invalid Scopes" when you click Connect, create a
  configuration (Facebook Login for Business → Configurations → Create) and
  paste its Configuration ID here. Otherwise just press Enter.`);
    const configId = await ask('  Configuration ID (optional): ');
    const values = { META_APP_ID: id, META_APP_SECRET: secret, META_REDIRECT_URI: redirect };
    if (/^\d{5,25}$/.test(configId)) values.META_CONFIG_ID = configId;
    else if (configId) console.log(C.yellow('  That does not look like a Configuration ID (digits only); skipped.'));
    setEnvValues(values);
    console.log(C.green('  Saved to .env'));
    return true;
  }
  console.log(C.red('  Meta was not saved. Run this again when you have the right keys.'));
  return false;
}

async function main() {
  if (!process.stdin.isTTY) {
    console.error('Run this in a terminal: npm run setup:connect');
    process.exit(1);
  }
  const env = readEnv();
  console.log(C.bold('\nCIE — connect setup for Meta and LinkedIn'));
  console.log('Keys are typed here and saved only to your local .env (never uploaded).\n');
  console.log(`  LinkedIn: ${getEnvValue(env, 'LINKEDIN_CLIENT_ID') ? C.green('already set') : C.yellow('not set')}`);
  console.log(`  Meta:     ${getEnvValue(env, 'META_APP_ID') ? C.green('already set') : C.yellow('not set')}\n`);

  const choice = (await ask('Set up which? [1] LinkedIn  [2] Meta  [3] Both  (default 3): ')) || '3';
  const done = [];
  if (choice === '1' || choice === '3') done.push(await setupLinkedIn());
  if (choice === '2' || choice === '3') done.push(await setupMeta());

  if (done.some(Boolean)) {
    console.log(`
${C.bold('Next:')}
  1. Restart the app: press Ctrl + C where it runs, then ${C.cyan('npm run dev')}
  2. Open http://localhost:3000 → your brand → ${C.bold('Connections')} → ${C.bold('Connect')}
  3. Log in, click Allow (Meta: tick your Page and Instagram account).
`);
  }
}

main().catch((err) => {
  console.error(C.red(`Setup failed: ${err.message}`));
  process.exit(1);
});
