const path = require('path');

module.exports = function (api) {
  const isTest = api.env('test');
  return {
    // The installed Hermes builds `class MessageQueue` without a binding, then
    // `var _default = MessageQueue` throws Property 'MessageQueue' doesn't exist
    // during startup. hermes-v0 emits a constructor function that runtime can run.
    // The preset lives inside the expo package, so the bare name does not resolve.
    presets: [
      [
        require.resolve('expo/internal/babel-preset'),
        isTest ? {} : { unstable_transformProfile: 'hermes-v0' },
      ],
    ],
    env: {
      test: {
        plugins: [path.join(__dirname, 'babel-plugins', 'dynamic-import-to-require.js')],
      },
    },
  };
};
