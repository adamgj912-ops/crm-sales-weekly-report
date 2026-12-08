// Pass this function to ego page.evaluate; reads rendered DOM only.
export function extractTable(config) {
  const {headerSelector, bodySelector, fields} = config;
  const headers = document.querySelectorAll(headerSelector);
  const bodies = document.querySelectorAll(bodySelector);
  if (headers.length !== 1 || bodies.length !== 1) throw Error('TABLE_AMBIGUOUS');
  const normalize = s => (s || '').replace(/\s+/g, ' ').trim();
  const head = [...headers[0].querySelectorAll('th,td')].map(x => normalize(x.textContent));
  const indices = Object.entries(fields).map(([key, label]) => {
    const matches = head.flatMap((h, i) => h === label ? [i] : []);
    if (matches.length !== 1) throw Error('HEADER_CHANGED: ' + label);
    return [key, matches[0]];
  });
  return [...bodies[0].querySelectorAll('tbody > tr')].map(tr => {
    const cells = [...tr.children].filter(n => /^(TD|TH)$/.test(n.tagName));
    if (cells.length !== head.length) throw Error('ROW_SHAPE_CHANGED');
    return Object.fromEntries(indices.map(([key, i]) => [key, normalize(cells[i].textContent)]));
  });
}

// Pure validation; use after every page, before persisting or navigating.
export function validatePages(pages, expectedTotal) {
  if (!Number.isInteger(expectedTotal) || expectedTotal < 0) throw Error('TOTAL_UNKNOWN');
  const seen = new Set();
  let count = 0;
  for (const [i, p] of pages.entries()) {
    if (p.number !== i + 1 || !Array.isArray(p.rows)) throw Error('PAGE_MISSING');
    if (!p.rows.length && expectedTotal) throw Error('EMPTY_PAGE');
    const fingerprint = JSON.stringify(p.rows);
    if (seen.has(fingerprint)) throw Error('PAGE_REPEATED');
    seen.add(fingerprint); count += p.rows.length;
  }
  if (!pages.length || count !== expectedTotal || pages.at(-1).last !== true) throw Error('COVERAGE_MISMATCH');
  return {pages: pages.length, rows: count};
}
