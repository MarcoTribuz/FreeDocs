<script lang="ts">
	import type { Snippet } from 'svelte';
	import { clearFiles, removeFile, setMode, type Step } from '$lib/app.svelte';
	import { documents } from '$lib/vm/documents.svelte';
	import { wizard } from '$lib/vm/wizard.svelte';
	import { theme, type ThemePreference } from '$lib/theme.svelte';
	import { i18n, LOCALES, type Locale } from '$lib/i18n/index.svelte';
	import { basename, languageName } from '$lib/format';
	import Icon from './Icon.svelte';
	import Logo from './Logo.svelte';
	import Popover from './Popover.svelte';
	import SegmentedControl from './SegmentedControl.svelte';
	import UpdateSettings from './UpdateSettings.svelte';
	import { ui } from '$lib/ui.svelte';

	/**
	 * The one bar across the top: brand, direction, steps, documents, settings and
	 * the action that moves the task forward.
	 *
	 * It replaces a 15rem rail that held the same things in a column. The rail
	 * cost a third of a 720px window and stacked above the content when the
	 * window narrowed, which put the document 497px down a 520px-tall window
	 * (measured, see docs/plans/ui-redesign.md). A bar costs one line at every
	 * width; what does not fit collapses into a menu rather than wrapping.
	 *
	 * The collapsing is CSS media queries on the viewport, never measurement: the
	 * oldest webview this app claims has no container queries, and a layout that
	 * reads its own size in JavaScript flashes the wrong one first. Both versions
	 * of a collapsing part are in the markup, and the hidden one is display:none,
	 * which takes it out of the accessibility tree as well as out of sight.
	 *
	 * `minimal` is the first-run and terminal screens: brand and settings only,
	 * because every other control would be one that cannot work yet — but the
	 * language still has to be choosable before anything else is read.
	 */
	interface Props {
		reachable?: Record<Step, boolean>;
		current?: Step;
		order?: Step[];
		labels?: Record<Step, string>;
		minimal?: boolean;
		/** The run's options panel, when the step has one. */
		options?: Snippet;
		/** The step's forward action, rendered at the end of the bar. */
		action?: Snippet;
	}

	let {
		reachable,
		current,
		order = [],
		labels,
		minimal = false,
		options,
		action
	}: Props = $props();

	const m = $derived(i18n.m);

	let optionsOpen = $state(false);
	let menuOpen = $state(false);

	// "Open a list" from the review's invite: open whichever panel holds the
	// run options at this width, then bring the term list into view. The
	// breakpoint is the one the bar's own CSS uses for the narrow menu.
	let seen = ui.termList;
	$effect(() => {
		const asked = ui.termList;
		if (asked === seen) return;
		seen = asked;
		if (window.matchMedia('(max-width: 56.25rem)').matches) menuOpen = true;
		else optionsOpen = true;
		requestAnimationFrame(() => {
			const panel = document.getElementById('term-list');
			panel?.scrollIntoView({ block: 'nearest' });
			(panel?.querySelector<HTMLElement>('input') ?? panel)?.focus();
		});
	});

	const locked = $derived<Partial<Record<Step, string>>>({
		review: m.stepReviewLocked(),
		result: m.stepResultLocked()
	});

	/*
	 * Two directions in the switch. Pasting text is a way into the scrub, offered
	 * on the file step, not a third direction: it is the same task on a different
	 * source. `wizard.mode` still has three values because the session needs to
	 * know which source it is borrowing from.
	 */
	const direction = $derived(wizard.mode === 'restore' ? 'restore' : 'scrub');
	const directions = $derived([
		{ value: 'scrub' as const, label: m.modeScrub() },
		{ value: 'restore' as const, label: m.modeRestore() }
	]);

	const appearance = $derived<{ value: ThemePreference; label: string }[]>([
		{ value: 'system', label: m.appearanceAuto() },
		{ value: 'light', label: m.appearanceLight() },
		{ value: 'dark', label: m.appearanceDark() }
	]);

	const showFiles = $derived(!minimal && wizard.mode === 'scrub' && documents.files.length > 0);
	const activeIndex = $derived(
		Math.max(0, documents.files.indexOf(documents.activePath ?? documents.files[0] ?? ''))
	);
	const position = $derived(current ? order.indexOf(current) + 1 : 0);

	function open(path: string) {
		documents.select(path);
		wizard.goTo('review');
	}

	function countOf(path: string): string {
		if (wizard.busy === path) return '…';
		const inspection = documents.inspections[path];
		return inspection ? String(inspection.findings.length) : '';
	}
</script>

<header class="bar">
	<div class="brand">
		<Logo size={22} />
		<span class="name">Free<span class="bracket" aria-hidden="true">[</span>Docs<span class="bracket" aria-hidden="true">]</span></span>
	</div>

	{#if !minimal}
		<div class="wide-only">
			<SegmentedControl
				tone="bar"
				size="sm"
				label={m.modeLabel()}
				options={directions}
				value={direction}
				onchange={(value) => setMode(value)}
			/>
		</div>

		{#if reachable && current && labels}
			<!--
				Every step stays visible and says why it cannot be entered yet. Hiding
				one would make the shape of the task unlearnable from an empty window,
				which is the one moment a person is trying to learn it.
			-->
			<nav class="steps wide-steps" aria-label={m.stepsLabel()}>
				<ol>
					{#each order as step, index (step)}
						{@const enterable = reachable[step]}
						<li>
							{#if index > 0}<span class="sep" aria-hidden="true"
									><Icon name="chevron-right" size={14} /></span
								>{/if}
							<button
								type="button"
								class="step"
								class:on={current === step}
								aria-current={current === step ? 'step' : undefined}
								aria-disabled={enterable ? undefined : 'true'}
								title={enterable ? undefined : locked[step]}
								onclick={() => enterable && wizard.goTo(step)}
							>
								<span class="num" aria-hidden="true">{index + 1}</span>
								{labels[step]}
								{#if !enterable && locked[step]}<span class="sr-only">— {locked[step]}</span>{/if}
							</button>
						</li>
					{/each}
				</ol>
			</nav>
			<!-- Narrow: the position in words. The steps are still reachable with
			     1, 2 and 3, and the forward action is still in the bar. -->
			<p class="steps narrow-steps">
				<span class="muted">{m.stepPosition({ position, total: order.length })} ·</span>
				{labels[current]}
			</p>
		{/if}
	{/if}

	<div class="spacer"></div>

	{#if showFiles}
		<!-- Wide: one tab per document, its finding count beside the name. -->
		<ul class="tabs" aria-label={m.filesTitle()}>
			{#each documents.files as path (path)}
				<li class:on={documents.activePath === path}>
					<button
						type="button"
						class="tab"
						aria-current={documents.activePath === path ? 'true' : undefined}
						onclick={() => open(path)}
					>
						<span class="file">{basename(path)}</span>
						<span class="count">{countOf(path)}</span>
					</button>
					<button
						type="button"
						class="drop"
						aria-label={m.removeFile({ file: basename(path) })}
						onclick={() => removeFile(path)}
					>
						<Icon name="x" size={12} />
					</button>
				</li>
			{/each}
		</ul>

		<!-- Below 1180px: one button naming the document showing, the rest in a list. -->
		<div class="files-menu">
			<Popover triggerClass="bar-btn files-trigger" align="end">
				{#snippet trigger()}
					<span class="file wide-name">{basename(documents.files[activeIndex] ?? '')}</span>
					<span class="muted wide-name">·</span>
					<span class="muted">{m.filePosition({
							index: activeIndex + 1,
							total: documents.files.length
						})}</span
					>
					<Icon name="chevron-down" size={14} />
				{/snippet}
				{#snippet children(close)}
					<p class="panel-title">{m.filesTitle()}</p>
					<ul class="filelist">
						{#each documents.files as path (path)}
							<li>
								<button
									type="button"
									class="row"
									class:on={documents.activePath === path}
									aria-current={documents.activePath === path ? 'true' : undefined}
									onclick={() => {
										open(path);
										close();
									}}
								>
									<span class="file">{basename(path)}</span>
									<span class="count">{countOf(path)}</span>
								</button>
								<button
									type="button"
									class="drop"
									aria-label={m.removeFile({ file: basename(path) })}
									onclick={() => removeFile(path)}
								>
									<Icon name="x" size={12} />
								</button>
							</li>
						{/each}
					</ul>
					{#if documents.files.length > 1}
						<button type="button" class="clear" onclick={clearFiles}>{m.clearFiles()}</button>
					{/if}
				{/snippet}
			</Popover>
		</div>
	{/if}

	{#snippet settingsBody()}
		<div class="settings">
			<label class="setting">
				<span>{m.language()}</span>
				<!--
					Each language in its own name. Four, because the engine's NER layer
					reads four: a person scrubbing an Italian contract is the person who
					wants an Italian window.
				-->
				<select
					value={i18n.locale}
					onchange={(event) => i18n.set(event.currentTarget.value as Locale)}
				>
					{#each LOCALES as code}
						<option value={code}>{languageName(code, code)}</option>
					{/each}
				</select>
			</label>
			<div class="setting">
				<span>{m.appearance()}</span>
				<SegmentedControl
					size="sm"
					label={m.appearance()}
					options={appearance}
					value={theme.preference}
					fill
					onchange={(value) => theme.set(value)}
				/>
			</div>
			<UpdateSettings />
		</div>
	{/snippet}

	<div class="wide-only" class:always={minimal}>
		<Popover label={m.settings()} triggerClass="bar-btn icon" align="end">
			{#snippet trigger()}
				<Icon name="settings" size={18} />
			{/snippet}
			{#snippet children()}{@render settingsBody()}{/snippet}
		</Popover>
	</div>

	{#if options}
		<div class="wide-only">
			<Popover triggerClass="bar-btn" align="end" wide bind:open={optionsOpen}>
				{#snippet trigger()}
					<span class="long">{m.runOptions()}</span><span class="short">{m.runOptionsShort()}</span>
					<Icon name="chevron-down" size={14} />
				{/snippet}
				{#snippet children()}{@render options()}{/snippet}
			</Popover>
		</div>
	{/if}

	{#if !minimal}
		<!-- Below 900px: direction, options and settings behind one button, as the
		     approved narrow preview has it, so the bar keeps one line. -->
		<div class="narrow-only">
			<Popover label={m.settings()} triggerClass="bar-btn icon" align="end" wide bind:open={menuOpen}>
				{#snippet trigger()}
					<Icon name="menu" size={18} />
				{/snippet}
				{#snippet children()}
					<div class="menu">
						<div class="setting">
							<span>{m.modeLabel()}</span>
							<SegmentedControl
								size="sm"
								label={m.modeLabel()}
								options={directions}
								value={direction}
								onchange={(value) => setMode(value)}
							/>
						</div>
						{#if options}
							<div class="setting">
								<span>{m.runOptions()}</span>
								{@render options()}
							</div>
						{/if}
						{@render settingsBody()}
					</div>
				{/snippet}
			</Popover>
		</div>
	{/if}

	{#if action}
		<div class="action">{@render action()}</div>
	{/if}
</header>

<style>
	.bar {
		position: relative;
		z-index: var(--z-sticky);
		display: flex;
		align-items: center;
		gap: var(--space-4);
		min-height: 3.25rem;
		padding: var(--space-2) var(--space-4);
		background: var(--bar-bg);
		color: var(--bar-text);
		border-bottom: 1px solid var(--bar-border);
		/* Focus on the bar is drawn in the bar's own accent, against its own
		   ground: the theme's ring colour is tuned for the panes below. */
		--ring-color: var(--bar-accent);
		--ring-offset: var(--bar-bg);
	}

	.brand,
	.wide-only,
	.wide-steps,
	.narrow-only {
		flex: none;
	}
	.narrow-only {
		display: none;
	}
	.short {
		display: none;
	}
	.menu {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}

	.brand {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		flex: none;
		font-weight: var(--weight-semibold);
		font-size: var(--text-md);
		/* The mark follows the bar, not the theme: the bar is petrol in both, so
		   the brackets are lime and the letters the bar's text in both. */
		--logo-bracket: var(--bar-accent);
		--logo-ink: var(--bar-text);
	}
	/* The wordmark is Free[Docs]: the brackets are the placeholder the tool
	   writes, in the mark's lime. Hidden from screen readers, which would
	   otherwise announce "left bracket" inside the product's name. */
	.bracket {
		color: var(--bar-accent);
	}

	.spacer {
		flex: 1;
	}

	.muted {
		color: var(--bar-text-2);
	}

	/* ---- steps ---------------------------------------------------------- */
	.steps {
		min-width: 0;
		font-size: var(--text-sm);
	}
	.steps ol {
		display: flex;
		align-items: center;
		list-style: none;
		white-space: nowrap;
	}
	.steps li {
		display: flex;
		align-items: center;
	}
	.sep {
		color: var(--bar-text-2);
		padding: 0 2px;
	}
	.step {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 6px 10px;
		border: 0;
		border-radius: var(--radius-2);
		background: none;
		color: var(--bar-text-2);
		font: inherit;
		font-weight: var(--weight-medium);
		cursor: pointer;
	}
	.step:hover:not([aria-disabled='true']) {
		color: var(--bar-text);
		background: var(--bar-raised);
	}
	.step.on {
		color: var(--bar-text);
	}
	.step[aria-disabled='true'] {
		cursor: default;
	}
	.num {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.25rem;
		height: 1.25rem;
		border-radius: var(--radius-full);
		box-shadow: inset 0 0 0 1px var(--bar-border-strong);
		font-size: var(--text-xs);
		font-variant-numeric: tabular-nums;
	}
	.step.on .num {
		background: var(--bar-accent);
		color: var(--bar-on-accent);
		box-shadow: none;
	}
	.narrow-steps {
		display: none;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	/* ---- documents ------------------------------------------------------ */
	.tabs {
		display: flex;
		gap: 2px;
		list-style: none;
		min-width: 0;
		overflow: hidden;
	}
	.tabs li {
		display: flex;
		align-items: center;
		min-width: 0;
		border-radius: var(--radius-2);
	}
	.tabs li.on {
		background: var(--bar-raised);
		box-shadow: inset 0 0 0 1px var(--bar-border);
	}
	.tab {
		display: flex;
		align-items: baseline;
		gap: var(--space-2);
		min-width: 0;
		max-width: 16rem;
		padding: 6px 4px 6px 12px;
		border: 0;
		background: none;
		color: var(--bar-text-2);
		font: inherit;
		font-size: var(--text-sm);
		cursor: pointer;
	}
	.tabs li.on .tab,
	.tab:hover {
		color: var(--bar-text);
	}
	.file {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		min-width: 0;
	}
	.count {
		font-variant-numeric: tabular-nums;
		font-size: var(--text-xs);
		color: var(--bar-text-2);
	}
	.drop {
		display: flex;
		padding: 6px;
		border: 0;
		border-radius: var(--radius-1);
		background: none;
		color: var(--bar-text-2);
		cursor: pointer;
	}
	.drop:hover {
		color: var(--bar-text);
	}
	.files-menu {
		display: none;
		min-width: 0;
	}

	/* Buttons on the bar. :global because the Popover renders the element. */
	.bar :global(.bar-btn) {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		min-height: 2rem;
		padding: 6px 12px;
		border: 1px solid var(--bar-border-strong);
		border-radius: var(--radius-2);
		background: none;
		color: var(--bar-text);
		font: inherit;
		font-size: var(--text-sm);
		cursor: pointer;
	}
	.bar :global(.bar-btn:hover),
	.bar :global(.bar-btn[aria-expanded='true']) {
		background: var(--bar-raised);
	}
	.bar :global(.bar-btn.icon) {
		padding: 6px;
	}
	.bar :global(.files-trigger) {
		max-width: 18rem;
		white-space: nowrap;
	}

	/* ---- panels (themed, not bar-coloured) ------------------------------ */
	.panel-title {
		margin-bottom: var(--space-2);
		font-size: var(--text-xs);
		font-weight: var(--weight-medium);
		color: var(--text-3);
	}
	.filelist {
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.filelist li {
		display: flex;
		align-items: center;
	}
	.row {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: var(--space-3);
		flex: 1;
		min-width: 0;
		padding: 6px var(--space-2);
		border: 0;
		border-radius: var(--radius-1);
		background: none;
		color: var(--text);
		font: inherit;
		font-size: var(--text-sm);
		text-align: left;
		cursor: pointer;
	}
	.row:hover {
		background: var(--surface-hover);
	}
	.row.on {
		background: var(--accent-soft);
		color: var(--accent-text);
	}
	.filelist .count,
	.filelist .drop {
		color: var(--text-3);
	}
	.filelist .drop:hover {
		color: var(--text);
	}
	.clear {
		margin-top: var(--space-2);
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent-text);
		font: inherit;
		font-size: var(--text-sm);
		text-decoration: underline;
		cursor: pointer;
	}

	.settings {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.setting {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		font-size: var(--text-sm);
		font-weight: var(--weight-medium);
		color: var(--text-2);
	}
	.setting select {
		font: inherit;
		font-weight: var(--weight-normal);
		padding: 6px var(--space-2);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-2);
		background: var(--surface);
		color: var(--text);
	}

	.action {
		flex: none;
		display: flex;
		gap: var(--space-2);
	}

	/* ---- widths (docs/plans/ui-redesign.md, "The window at every size") -- */
	@media (max-width: 73.75rem) {
		/* below 1180px: tabs become one button */
		.tabs {
			display: none;
		}
		.files-menu {
			display: flex;
		}
		.long {
			display: none;
		}
		.short {
			display: inline;
		}
	}
	@media (max-width: 56.25rem) {
		/* below 900px: no wordmark, steps as a position */
		.name,
		.wide-steps {
			display: none;
		}
		.narrow-steps {
			display: block;
			flex: 0 1 auto;
		}
		.wide-only:not(.always),
		.wide-name {
			display: none;
		}
		.narrow-only {
			display: block;
		}
		.bar {
			gap: var(--space-3);
			padding: var(--space-2) var(--space-3);
		}

	}
</style>
