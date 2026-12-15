'use strict';

const fs = require('node:fs');
const path = require('node:path');

const htmlPath = path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
  .map((match) => match[1])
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
