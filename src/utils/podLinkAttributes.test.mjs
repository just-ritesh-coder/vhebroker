import test from 'node:test';
import assert from 'node:assert/strict';
import { podLinkAttributes } from './podLinkAttributes.mjs';

test('POD View opens a preview target without forcing a download', () => {
  const attributes = podLinkAttributes('view', 'proof.pdf');
  assert.equal(attributes.target, '_blank');
  assert.equal(attributes.rel, 'noopener');
  assert.equal('download' in attributes, false);
});

test('POD Download explicitly requests a sanitized filename', () => {
  assert.deepEqual(podLinkAttributes('download', '../proof.pdf'), { download: 'proof.pdf' });
});
