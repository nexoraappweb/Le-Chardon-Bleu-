// Usage : npm run admin:hash -- "mon mot de passe"   → à placer dans ADMIN_PASSWORD_HASH
import { hashPassword } from '../server/auth.mjs';
const pw = process.argv[2];
if (!pw || pw.length < 12) { console.error('Fournis un mot de passe d\'au moins 12 caractères.'); process.exit(1); }
console.log(hashPassword(pw));
