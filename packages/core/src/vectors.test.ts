import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { buildVectors } from './vectors.ts';

test('docs/test-vectors.json matches what the code signs (run `pnpm --filter @beluga/core vectors` after a change)', () => {
  const file = JSON.parse(
    readFileSync(join(import.meta.dirname, '../../../docs/test-vectors.json'), 'utf8')
  );
  assert.deepEqual(file, JSON.parse(JSON.stringify(buildVectors())));
});

test('vectors use standard primitives: RFC 8032 test 1 and the BLAKE2b-256 empty digest', () => {
  const v = buildVectors();
  assert.equal(v.keys.A.public, 'd75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a');
  assert.ok(
    v.sign_empty_by_A.startsWith(
      'e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b'
    )
  );
  assert.equal(v.blake2b_empty, '0e5751c026e543b2e8ab2eb06099daa1d1e5df47778f7787faab45cdf12fe3a8');
});
