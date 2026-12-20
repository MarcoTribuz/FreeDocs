import { fileURLToPath } from 'node:url';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

/*
 * A config of its own, not the SvelteKit one.
 *
 * Most of what is under test is a plain module: the offset arithmetic, the
 * plural rules, the display names. None of it renders, so there is no jsdom and
 * no `.svelte-kit` sync before a test run, which is also what keeps the suite
 * honest about what it covers.
 *
 * The view models are tested too (docs/plans/frontend-mvvm.md, step 2). They
 * live in `.svelte.ts` files because they hold runes, so the Svelte plugin is
 * here to compile `$state` and `$derived` and nothing else: no component is
 * rendered. A view model is driven through its methods against a fake engine
 * that records every request (`src/lib/vm/testing.ts`), so what a test pins is
 * what reaches the pipe and what the window holds afterwards.
 *
 * What stays untested, stated rather than implied: anything in a `.svelte`
 * file. Rendering a Chip to assert `aria-pressed="true"` tests that Svelte
 * writes an attribute we wrote. The discipline instead is to push logic out of
 * components until they are too dumb to be worth testing; the review screen's
 * keyboard map is `nextFinding` in lib/highlight.ts for exactly that reason. If
 * a component grows a branch worth testing, the branch is in the wrong file.
 *
 * `$app/environment` is SvelteKit's and does not exist outside it. The stub
 * says "not a browser", which is what every module here already guards on.
 */
export default defineConfig({
	plugins: [svelte({ compilerOptions: { runes: true } })],
	resolve: {
		alias: {
			$lib: fileURLToPath(new URL('./src/lib', import.meta.url)),
			'$app/environment': fileURLToPath(new URL('./src/lib/vm/app-environment.stub.ts', import.meta.url))
		},
		conditions: ['browser']
	},
	test: {
		environment: 'node',
		include: ['src/**/*.test.ts']
	}
});
