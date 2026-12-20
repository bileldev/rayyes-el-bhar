// Complète app.json. Android : les notifications du téléphone passent par Firebase (FCM).
// Dès que google-services.json (téléchargé depuis la console Firebase) est à la racine du projet,
// il est ajouté automatiquement au build. Sans lui, le build marche, sans notifications push Android.
const fs = require('fs');
const path = require('path');

module.exports = ({ config }) => {
  const gs = path.join(__dirname, 'google-services.json');
  if (fs.existsSync(gs)) {
    config.android = { ...config.android, googleServicesFile: './google-services.json' };
  }
  return config;
};
