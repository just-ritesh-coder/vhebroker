import test from 'node:test';
import assert from 'node:assert/strict';
import { saveLoadPdfOnDesktop } from './loadPdfService.mjs';

test('desktop PDF falls back to a file download when the Electron handler is missing', async () => {
  let saved = '';
  const pdf = { output: () => 'data:application/pdf;base64,JVBERi0=', save: (name) => { saved = name; } };
  const bridge = { saveLoadPdf: async () => { throw new Error("Error invoking remote method 'load:savePdf': Error: No handler registered for 'load:savePdf'"); } };
  assert.equal(await saveLoadPdfOnDesktop(pdf, 'LR-1-Origin-Destination.pdf', bridge), 'Load PDF downloaded.');
  assert.equal(saved, 'LR-1-Origin-Destination.pdf');
});

test('desktop PDF does not hide unrelated save-dialog failures', async () => {
  const pdf = { output: () => 'data:application/pdf;base64,JVBERi0=', save: () => assert.fail('must not fallback') };
  await assert.rejects(saveLoadPdfOnDesktop(pdf, 'LR-1-Origin-Destination.pdf', { saveLoadPdf: async () => { throw new Error('Access denied'); } }), /Access denied/);
});
