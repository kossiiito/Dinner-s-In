import { assert } from 'jsr:@std/assert@1';

import { isAuthorized } from './bearerAuth.ts';

Deno.test('isAuthorized compares the bearer secret exactly', () => {
  assert(isAuthorized('Bearer s3cret', 's3cret'));
  assert(!isAuthorized('Bearer s3cret!', 's3cret'));
  assert(!isAuthorized('Bearer s3cre', 's3cret'));
  assert(!isAuthorized('s3cret', 's3cret'));
  assert(!isAuthorized(null, 's3cret'));
  assert(!isAuthorized('Bearer ', ''));
  assert(!isAuthorized('Bearer anything', undefined));
});
