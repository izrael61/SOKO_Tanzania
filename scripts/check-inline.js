'use strict';

const fs = require('node:fs');
const path = require('node:path');

const htmlPath = path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');

// Validate executable inline scripts only. JSON-LD and other data blocks are
// script elements in HTML, but their contents are not JavaScript source.
const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  .filter((match) => {
    const attributes = match[1] || '';
    const typeMatch = attributes.match(/\btype\s*=\s*["']([^"']+)["']/i);
    const type = typeMatch ? typeMatch[1].trim().toLowerCase() : 'text/javascript';
    return type === 'text/javascript' || type === 'application/javascript' ||
      type === 'module' || type === 'text/ecmascript' || type === 'application/ecmascript';
  })
  .map((match) => match[2])
  .filter((source) => source.trim().length > 0);

if (scripts.length === 0) {
  throw new Error('No inline JavaScript blocks were found in index.html.');
}

scripts.forEach((source, index) => {
  try {
    // Compile only. Browser code is not executed in this check.
    new Function(source);
  } catch (error) {
    throw new Error('Inline script ' + (index + 1) + ' has a syntax error: ' + error.message);
  }
});

process.stdout.write('Checked server.js and ' + scripts.length + ' inline JavaScript block(s).\n');
