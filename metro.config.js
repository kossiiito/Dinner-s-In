// Sentry's Expo Metro config wraps `expo/metro-config` and adds a serializer that
// stamps matching Debug IDs onto the bundle and its source map. Without it,
// release stack traces arrive minified and unsymbolicated.
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

const config = getSentryExpoConfig(__dirname);

module.exports = config;
