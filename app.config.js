// Doplní k app.json soubor Firebase (google-services.json), pokud je v repozitáři.
// Bez něj aplikace funguje, jen push upozornění z databáze nedorazí (místní připomínky ano).
const fs = require('fs');
const path = require('path');

module.exports = ({ config }) => {
  if (fs.existsSync(path.join(__dirname, 'google-services.json'))) {
    config.android = { ...config.android, googleServicesFile: './google-services.json' };
  }
  return config;
};
