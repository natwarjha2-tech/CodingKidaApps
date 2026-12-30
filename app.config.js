// Adds the Firebase config (needed for push notifications on Android) to app.json.
// Everything else comes from app.json unchanged.
// - EAS builds: GOOGLE_SERVICES_JSON is a secret file variable on expo.dev (the file is
//   not in Git because the repo is public).
// - Local builds: ./google-services.json in this folder.
module.exports = ({ config }) => ({
  ...config,
  android: {
    ...config.android,
    googleServicesFile: process.env.GOOGLE_SERVICES_JSON ?? './google-services.json',
  },
});
