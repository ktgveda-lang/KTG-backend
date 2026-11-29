require('module-alias/register');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env'), quiet: true });

if (!process.env.JWT_SECRET) {
  console.error('Startup validation failed: JWT_SECRET is required in .env');
  process.exit(1);
}

const app = require('./app');

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`KTG Veda API running on port ${PORT}`);
});
