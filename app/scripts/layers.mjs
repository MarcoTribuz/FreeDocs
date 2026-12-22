#!/usr/bin/env node
/**
 * The layering rules of docs/plans/frontend-mvvm.md, enforced on every
 * `npm run check`.
 *
 * Each rule is a drift that happened once without anyone deciding it, so it is
 * checked rather than written down only. A grep, not an ESLint plugin: the
 * frontend has no linter, and adding one to keep three rules is a dependency
 * tree to audit for a regular expression.
 *
 * Each rule names the files it allows; everything else under src/ is held to it.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../src', import.meta.url));

function walk(dir) {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		return statSync(path).isDirectory() ? walk(path) : [path];
	});
}

const files = walk(root).filter((path) => /\.(ts|svelte)$/.test(path) && !path.endsWith('.test.ts'));

/**
 * Every view model instance, read from lib/vm/ rather than listed here: a view
 * model added later is held to the rule without anyone remembering this file.
 * Only class instances (`export const x = new ...`); `review` is a plain
 * `$state` object of discardable view state, and binding a search box to it is
 * what it is for.
 */
const viewModels = files
	.filter((path) => relative(root, path).split(sep).join('/').startsWith('lib/vm/'))
	.flatMap((path) =>
		[...readFileSync(path, 'utf8').matchAll(/^export const (\w+) = new \w+\(/gm)].map(
			(match) => match[1]
		)
	);
if (!viewModels.length) {
	// A pattern built from an empty list would match nothing and pass forever.
	console.error('layers: found no view model in src/lib/vm/; the bind rule would check nothing');
	process.exit(1);
}

const rules = [
	{
		name: 'the operating system is reached through lib/platform.ts',
		pattern: /from\s+['"]@tauri-apps\//,
		allowed: ['lib/engine.ts', 'lib/platform.ts']
	},
	{
		// A binding writes the field without the view model knowing, which is how
		// a passphrase could be set past the one method that clears it. A
		// function binding, `bind:value={() => vm.x, (v) => vm.setX(v)}`, goes
		// through the method and does not match.
		name: 'a view never binds into a view model field',
		pattern: new RegExp(`bind:[a-zA-Z]+=\\{\\s*(${viewModels.join('|')})\\.`),
		allowed: []
	},
	{
		// The session module wires the view models together; one importing it
		// back is the cycle the plan calls a wrong split.
		name: 'a view model never imports the session module',
		pattern: /from\s+['"](\.\.\/app\.svelte|\$lib\/app\.svelte)['"]/,
		allowed: [],
		only: 'lib/vm/'
	}
];
let failures = 0;
for (const rule of rules) {
	for (const path of files) {
		const name = relative(root, path).split(sep).join('/');
		if (rule.allowed.includes(name)) continue;
		if (rule.only && !name.startsWith(rule.only)) continue;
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
console.log(
	`layers: ${rules.length} rules, ${files.length} files, ${viewModels.length} view models, no violations`
);
