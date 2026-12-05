// Staging-only diagnostic. Never print credentials, identity data or session IDs.
const fs = require('node:fs');
async function main() {
  const values = Object.fromEntries(fs.readFileSync('.env.staging.test.local', 'utf8').split(/\r?\n/).filter(l => l && !l.startsWith('#')).map(l => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)]; }));
  const origin = 'https://tallyspendapi-staging.up.railway.app';
  const index = process.argv.includes('--second') ? 2 : 1;
  const login = await fetch(origin + '/api/auth/login', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ emailOrTallyTag: values['STAGING_TEST_EMAIL_' + index], password: values['STAGING_TEST_PASSWORD_' + index] }), signal: AbortSignal.timeout(20000) });
  console.log('Login HTTP', login.status);
  if (!login.ok) return;
  const auth = await login.json();
  const headers = { Authorization: 'Bearer ' + (auth.accessToken || auth.token) };
  const status = await fetch(origin + '/api/wallet/kyc', {headers, signal: AbortSignal.timeout(20000)});
  console.log('KYC status HTTP', status.status);
  const state = await status.json();
  if (['verify_email','verify_identity','submit_details','under_review','opening_account','done'].includes(state.nextStep)) console.log('Backend next step', state.nextStep);
  const session = await fetch(origin + '/api/wallet/kyc/session', {method: 'POST', headers, signal: AbortSignal.timeout(20000)});
  console.log('Session HTTP', session.status);
  const data = await session.json();
  if (!session.ok) {
    if (/^[a-z_]{1,60}$/.test(data.code || data.error || '')) console.log('Session machine code', data.code || data.error);
    return;
  }
  const widgetId = data.widgetId || data.widget_id;
  console.log('Session shape', {widgetId: typeof widgetId === 'string' && !!widgetId, referenceId: typeof (data.referenceId || data.reference_id) === 'string', appId: !!data.appId, publicKey: !!data.publicKey});
}
main().catch(() => { console.error('Probe failed (details withheld)'); process.exitCode = 1; });
