#!/usr/bin/env node
/**
 * The layering rules of docs/plans/frontend-mvvm.md, enforced on every
 * `npm run check`.
 *
 * Each rule is a drift that happened once without anyone deciding it, so it is
 * checked rather than written down only. A grep, not an ESLint plugin: the
 * frontend has no linter, and adding one to keep two rules is a dependency
 * tree to audit for a regular expression.
 *
 * Each rule names the files it allows; everything else under src/ is held to it.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../src', import.meta.url));

const rules = [
	{
		name: 'the operating system is reached through lib/platform.ts',
		pattern: /from\s+['"]@tauri-apps\//,
		allowed: ['lib/engine.ts', 'lib/platform.ts']
	},
	{
		// A binding writes the field without the view model knowing, which is how
		// a passphrase could be set past the one method that clears it.
		name: 'a view never binds into the term list view model',
		pattern: /bind:[a-zA-Z]+=\{\s*terms\./,
		allowed: []
	}
];

function walk(dir) {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		return statSync(path).isDirectory() ? walk(path) : [path];
	});
}

const files = walk(root).filter((path) => /\.(ts|svelte)$/.test(path) && !path.endsWith('.test.ts'));
let failures = 0;
for (const rule of rules) {
	for (const path of files) {
		const name = relative(root, path).split(sep).join('/');
		if (rule.allowed.includes(name)) continue;
		readFileSync(path, 'utf8')
			.split('\n')
			.forEach((line, at) => {
				if (!rule.pattern.test(line)) return;
				failures += 1;
				console.error(`src/${name}:${at + 1}: ${rule.name}\n    ${line.trim()}`);
			});
	}
}
if (failures) {
	console.error(`\n${failures} layering violation(s); see docs/plans/frontend-mvvm.md`);
	process.exit(1);
}
console.log(`layers: ${rules.length} rules, ${files.length} files, no violations`);
