// Send one real test message through the same helper the app uses, and print
// what the mail server actually said.
//
//   npm run mail:test -- someone@example.com
//
// Exits 0 only when the message was accepted for delivery. A missing SMTP setup
// prints what is missing and exits 1 - it never reports a success it did not have.
import './load-env.js';
import { mailConfig, verifyMailer, sendTestMail, missingSmtpVars } from './notify.js';

const to = process.argv[2] || process.env.MAIL_TEST_TO || '';
if (!to || !to.includes('@')) {
    console.error('Usage: npm run mail:test -- someone@example.com');
    process.exit(2);
}

const config = mailConfig();
console.log('Mail settings');
console.log(`  configured : ${config.configured}`);
console.log(`  host:port  : ${config.host || '(not set)'}:${config.port}`);
console.log(`  encryption : ${config.secure ? 'implicit TLS' : config.requireTls ? 'STARTTLS' : 'none'}`);
console.log(`  user       : ${config.user || '(not set)'}`);
console.log(`  from       : ${config.from || '(not set)'}`);
if (!config.configured) console.log(`  missing    : ${missingSmtpVars().join(', ')}`);

const check = await verifyMailer();
console.log(`\nConnection check: ${check.ok ? 'OK - server reachable and login accepted' : `FAILED - ${check.error}`}`);

const result = await sendTestMail({ to, requestedBy: 'npm run mail:test' });
console.log(`\nSend: ${result.sent ? 'DELIVERED to the mail server' : 'NOT SENT'}`);
console.log(`  to         : ${result.to}`);
console.log(`  subject    : ${result.subject}`);
console.log(`  message id : ${result.messageId || '(none)'}`);
console.log(`  server said: ${result.response || '(nothing)'}`);
if (!result.sent) console.log(`  error      : ${result.error}`);
process.exit(result.sent ? 0 : 1);
