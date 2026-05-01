const webpush = require('web-push');

const vapidKeys = webpush.generateVAPIDKeys();

console.log('=== VAPID Keys Generated ===');
console.log('');
console.log('Public Key:', vapidKeys.publicKey);
console.log('');
console.log('Private Key:', vapidKeys.privateKey);
console.log('');
console.log('=== Add these to your .env files ===');
console.log('');
console.log('Backend .env:');
console.log(`VAPID_PUBLIC_KEY=${vapidKeys.publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${vapidKeys.privateKey}`);
console.log(`VAPID_EMAIL=mailto:your-email@example.com`);
console.log('');
console.log('Frontend .env:');
console.log(`VITE_VAPID_PUBLIC_KEY=${vapidKeys.publicKey}`);
