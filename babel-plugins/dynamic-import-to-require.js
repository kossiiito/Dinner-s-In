const t = require('@babel/types');

// Jest mocks `require()`, but it cannot intercept a native `import()` unless
// the process runs in ESM VM mode. The billing adapter uses `import()` so Expo
// Go never loads RevenueCat. This plugin runs only when Babel's env is `test`.
module.exports = function dynamicImportToRequire() {
  return {
    visitor: {
      CallExpression(path) {
        if (path.node.callee.type !== 'Import') return;
        const argument = path.node.arguments[0];
        if (!argument) return;

        path.replaceWith(
          t.callExpression(t.memberExpression(t.identifier('Promise'), t.identifier('resolve')), [
            t.callExpression(t.identifier('require'), [t.cloneNode(argument, true)]),
          ]),
        );
      },
    },
  };
};
