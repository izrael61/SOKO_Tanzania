'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const pages = ['index.html', ...fs.readdirSync(path.join(root, 'site')).filter(f => f.endsWith('.html')).map(f => 'site/' + f)];
for (const page of pages) {
  const html = fs.readFileSync(path.join(root, page), 'utf8');
  // Every local file a page points at must exist.
  for (const [, ref] of html.matchAll(/(?:src|href)="(\/(?:site\/|favicon)[^"?#]+)/g)) {
    if (!fs.existsSync(path.join(root, ref))) throw new Error(page + ' links to a missing file: ' + ref);
  }
}
process.stdout.write('Checked ' + pages.length + ' pages for missing local files.\n');
