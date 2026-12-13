import React from 'react';
import { getLoadDocumentSections } from '../utils/loadDocument.mjs';
import '../loadPrint.css';

export default function LoadPrintSheet({ load }) {
  const sections = getLoadDocumentSections(load);
  return <article className="load-print-sheet" aria-hidden="true">
    <header className="load-print-header">
      <h1>VEER HANUMAN EXPRESS</h1>
      <p>LR / Load Details</p>
      <strong>LR Number: {load.lrNumber || '—'}</strong>
    </header>
    {sections.map((section) => <section className="load-print-section" key={section.title}>
      <h2>{section.title}</h2>
      <dl>{section.rows.map(([label, value]) => <div className="load-print-row" key={label}>
        <dt>{label}</dt><dd>{value}</dd>
      </div>)}</dl>
    </section>)}
  </article>;
}
