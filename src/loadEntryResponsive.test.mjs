import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('New and Edit Load share the responsive structured form layout', () => {
  const form = read('./components/LoadEntryForm.jsx');
  const modal = read('./components/Modal.jsx');

  assert.match(form, /size="wide"/);
  assert.match(modal, /wide: 'max-w-6xl'/);
  assert.match(form, /grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3/);
  assert.match(form, /grid-cols-\[minmax\(0,1fr\)_5\.5rem\]/);
  assert.match(form, /Vehicle Details/);
  assert.match(form, /<LRBrokerAutocomplete value=\{form\.lrBroker\}/);
  assert.doesNotMatch(form, /Broker selection mode|Existing Broker|Custom Broker/);
  assert.match(form, /lg:grid-cols-3/);
  assert.match(form, /load-form-footer sticky bottom-0/);
  assert.match(form, /min-h-11 shrink-0/);
  assert.match(form, /form\[field\]\.map/);
  assert.match(form, /\+ Add Point/);
  assert.match(form, /\+ Add E-Way Bill/);
  assert.match(form, /grid-cols-1 items-end gap-2 sm:grid-cols-\[minmax\(0,1fr\)_minmax\(0,1fr\)_auto\]/);
  assert.doesNotMatch(form, /load-entry-(?:load|unload)-time/);
});
