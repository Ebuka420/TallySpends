const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process');
const root = path.resolve(__dirname, '..');
const output = path.join(root, '.expo/readiness/android-final');
const ignored = fs.readFileSync(path.join(root,'.easignore'),'utf8');
for (const entry of ['.expo/', '.env*', '.env.staging.test.local']) if (!ignored.split(/\r?\n/).includes(entry)) throw Error('Missing EAS exclusion: ' + entry);
const eas = JSON.parse(fs.readFileSync(path.join(root,'eas.json'),'utf8'));
if (eas.build.staging.env.EXPO_PUBLIC_API_URL !== 'https://tallyspendapi-staging.up.railway.app') throw Error('Staging origin mismatch');
const tracked = cp.execFileSync('git',['ls-files','-z'],{cwd:root}).toString().split('\0').filter(Boolean);
if (tracked.some(p=>/^\.env/.test(p) || /(?:service.account|firebase.adminsdk).*\.json$/i.test(p))) throw Error('Credential configuration is tracked');
function files(dir) { return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(path.join(dir,e.name)):[path.join(dir,e.name)]); }
let credentials;
try { credentials=fs.readFileSync(path.join(root,'.env.staging.test.local'),'utf8'); }
catch { process.stderr.write('Credential comparison requires access to the existing local test configuration. No values were logged.\n');process.exit(2); }
const secrets = credentials.split(/\r?\n/).filter(line=>/^STAGING_TEST_PASSWORD_\d+=/.test(line)).map(line=>line.slice(line.indexOf('=')+1)).filter(Boolean);
if(secrets.length!==2) throw Error('Expected two configured test passwords for comparison');
const scan = [...files(output), ...['app','src','components','modules','plugins'].flatMap(d=>files(path.join(root,d)).filter(p=>/\.(tsx?|jsx?|json|kt)$/.test(p)))];
let problems=0;
for(const file of scan){
  const bytes=fs.readFileSync(file);
  if(secrets.some(secret=>bytes.includes(Buffer.from(secret,'utf8')) || bytes.includes(Buffer.from(secret,'utf16le')))){problems++; console.log('FAIL sensitive test value found in '+path.relative(root,file));}
  if(/-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/.test(bytes.toString('utf8'))){problems++;console.log('FAIL private key found in '+path.relative(root,file));}
}
console.log(`Release exclusions/environment checked; ${scan.length} source/export files compared without logging secret values. Findings: ${problems}.`);
process.exitCode=problems?1:0;
