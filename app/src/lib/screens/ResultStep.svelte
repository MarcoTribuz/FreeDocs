<script lang="ts">
	import { machine } from '$lib/vm/machine.svelte';
	import { clearFiles, openFolder } from '$lib/app.svelte';
	import { documents } from '$lib/vm/documents.svelte';
	import { run } from '$lib/vm/run.svelte';
	import { wizard } from '$lib/vm/wizard.svelte';
	import { decisions } from '$lib/vm/decisions.svelte';
	import { LEAK_DETECTED, type ScrubResult } from '$lib/engine';
	import { survivors, writtenWithLeaks } from '$lib/leaks';
	import { i18n } from '$lib/i18n/index.svelte';
	import { basename, countryName } from '$lib/format';
	import { categoryOf } from '$lib/entities';
	import Badge from '$lib/components/Badge.svelte';
	import Button from '$lib/components/Button.svelte';
	import Callout from '$lib/components/Callout.svelte';
	import Card from '$lib/components/Card.svelte';
	import Disclosure from '$lib/components/Disclosure.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import HiddenList from './HiddenList.svelte';
	import InsideWords from './InsideWords.svelte';

	const m = $derived(i18n.m);
	let heading: HTMLHeadingElement | undefined = $state();

	/** The preview's findings for a file: where a survivor's value is read from. */
	const findingsOf = (result: ScrubResult) => documents.inspections[result.path]?.findings ?? [];

	/*
	 * The headline says the outcome, not the step's name. "Result" over a refusal
	 * and over a clean run read the same; the one fact the person came for — is it
	 * safe to send — was in a badge on each card.
	 */
	const refused = $derived(run.results.filter((result) => !result.ok).length);
	const allVerified = $derived(
		run.results.length > 0 &&
			run.results.every((result) => result.ok && !writtenWithLeaks(result))
	);

	/** Every survivor of one refused file, when each has a value to name. */
	function namedSurvivors(result: ScrubResult): { value: string; entity: string }[] | null {
		const items = survivors(result, findingsOf(result));
		if (!items.length || items.some((item) => !item.value)) return null;
		return items.map((item) => ({ value: item.value!, entity: item.entity }));
	}

	let caveatsOpen = $state(false);
</script>

<!--
	What verification found still in the output, by type, value and count. The
	value comes from the preview the user already saw (lib/leaks.ts), never from
	the engine's error. `actions` is the refused case, where the user can still
	do something about it; a file written anyway only says what it contains.
-->
{#snippet survivorList(result: ScrubResult, actions: boolean)}
	<ul class="survivors">
		{#each survivors(result, findingsOf(result)) as item, index (index)}
			<li>
				<Badge tone="entity" category={categoryOf(item.entity)}>
					{m.entity[item.entity]?.() ?? item.entity}
				</Badge>
				{#if item.value}
					<span class="value">{item.value}</span>
				{:else}
					<span class="hint">{m.leftValueUnknown()}</span>
				{/if}
				<span class="mono">×{item.occurrences}</span>
				{#if actions && item.value}
					{#if decisions.survivorQueued(result.path, item.value)}
						<Badge tone="accent">{m.removeEverywhereAdded()}</Badge>
					{:else}
						<Button
							variant="link"
							onclick={() => decisions.removeSurvivor(result.path, item.value!, item.entity)}
						>
							{m.removeEverywhere()}
						</Button>
					{/if}
				{/if}
			</li>
		{/each}
	</ul>
{/snippet}

<div class="result">
<div class="head">
	<div class="headline" class:ok={allVerified} class:bad={refused > 0}>
		{#if refused > 0}
			<Icon name="alert-triangle" size={28} />
		{:else if allVerified}
			<Icon name="shield-check" size={28} />
		{/if}
		<h2 bind:this={heading} tabindex="-1">
			{refused > 0
				? m.resultRefused({ count: refused })
				: allVerified
					? m.resultVerified({ files: run.results.length })
					: m.resultTitle()}
		</h2>
	</div>
	<div class="actions">
		<Button variant="secondary" onclick={() => wizard.goTo('review')}>{m.back()}</Button>
		<Button variant="ghost" onclick={clearFiles}>{m.scrubAgain()}</Button>
	</div>
</div>

{#each run.results as result (result.path)}
	<Card tone={result.ok ? 'default' : 'danger'}>
		{#snippet header()}
			<h3>{basename(result.path)}</h3>
			{#if writtenWithLeaks(result)}
				<!-- Written because the user asked, with values still in it. Never the
				     green line: that line means "searched and found nothing". -->
				<Badge tone="danger">{m.verificationFailed()}</Badge>
			{:else if result.ok && result.report}
				<!--
					Verification is the feature that earns the trust, so it is stated as a
					fact rather than left in a JSON blob the window never rendered. In
					strict mode a survivor means nothing was written at all — so a green
					line here is "the output was searched", not "we think it is fine".
				-->
				<span class="verified">
					<Icon name="shield-check" size={14} />
					{m.verificationPassed()}
				</span>
			{/if}
		{/snippet}

		{#if result.ok}
			<p>
				{m.removedAndFlagged({
					removed: result.removed ?? 0,
					flagged: result.flagged ?? 0,
					// Every distinct value stage 6 was handed: the ones it searched for
					// and the ones too short to search for. The same unit the line
					// under it counts, so the two numbers can be read together.
					distinct: result.report
						? result.report.verification.values_checked +
							result.report.verification.values_too_short_to_check
						: undefined
				})}
			</p>
			{#if result.report && writtenWithLeaks(result)}
				<p class="failed">
					{m.verificationFailedHint({ count: result.report.verification.leaks.length })}
				</p>
				{@render survivorList(result, false)}
			{:else if result.report}
				<p class="hint">
					{m.verificationPassedHint({ checked: result.report.verification.values_checked })}
					<!-- Said rather than folded into "all gone": a value below the
					     engine's search length was removed and never looked for, and the
					     line above would otherwise claim it too. -->
					{#if result.report.verification.values_too_short_to_check}
						{m.verificationTooShort({
							count: result.report.verification.values_too_short_to_check
						})}
					{/if}
				</p>
				{#if result.report.terms}
					<!-- Counts from the report. The entries that matched nothing are
					     named nowhere, which is the point of the section. -->
					<p class="hint">{m.termsMatched(result.report.terms)}</p>
				{/if}
			{/if}

			<p class="path">
				<span class="mono">{result.output}</span>
				{#if result.output}
					<Button
						variant="link"
						icon="folder-open"
						onclick={() => openFolder(result.output!)}
					>
						{m.openFolder()}
					</Button>
				{/if}
			</p>

			{#if result.report}
				<ul class="tally">
					{#each Object.entries(result.report.entities) as [entity, counts] (entity)}
						<li>
							<Badge tone="entity" category={categoryOf(entity)}>
								{m.entity[entity]?.() ?? entity}
							</Badge>
							<span class="mono">{counts.removed}</span>
							{#if counts.countries?.length}
								<!-- Country names, not codes: "CH IT" is the engine's
								     vocabulary, and the window translates an enum. -->
								<span class="countries"
									>{counts.countries.map((code) => countryName(code, i18n.locale)).join(', ')}</span
								>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}

			{#if result.key_file}
				<!-- Said again here, after the fact, because this is the screen the
				     reader is on when they go looking for the file. The warning is not
				     repeated: it was made at the moment of the decision, which is where
				     a warning belongs. -->
				<p class="path">
					<span class="keylabel">{m.keyFileWritten()}</span>
					<span class="mono">{result.key_file}</span>
					<Button
						variant="link"
						icon="folder-open"
						onclick={() => openFolder(result.key_file!)}
					>
						{m.openFolder()}
					</Button>
				</p>
			{/if}

			{#if result.hidden_removed?.length}
				<!-- What the user never saw in the first place, which is where the leaks
				     they do not expect actually live. -->
				<h4>{m.hiddenRemovedTitle()}</h4>
				<HiddenList items={result.hidden_removed} />
			{/if}

			{#if result.inside_words?.length}
				<InsideWords items={result.inside_words} />
			{/if}

			{#if result.key_respelled}
				<p class="warnline">{m.keyRespelled({ count: result.key_respelled })}</p>
			{/if}

			{#each result.warnings ?? [] as warning (warning)}
				<p class="warnline" lang="en">{warning}</p>
			{/each}

			{#if result.review}
				<!-- Advisory. The quotes come from the scrubbed text, so showing them
				     reveals nothing the output does not already. -->
				<h4>
					{m.reviewTitle()}
					<!-- "Ollama was not running" and "the reviewer had no objection" are
					     different facts, and the second one is reassuring. Collapsing them
					     lets a skipped review read as a clean bill of health. -->
					{#if !result.review.ran}
						<Badge tone="warn">{m.reviewDidNotRun()}</Badge>
					{:else if result.review.partial}
						<Badge tone="warn">{m.reviewPartial()}</Badge>
					{:else}
						<Badge tone="success">{m.reviewRan()}</Badge>
					{/if}
				</h4>
				<p class="hint" lang="en">{result.review.summary}</p>
				{#if result.review.concerns.length}
					<ul class="concerns">
						{#each result.review.concerns as concern (concern.quote + concern.why)}
							<li>
								<span class="kind">{concern.kind.split('_').join(' ')}</span>
								<code>{concern.quote}</code>
								<span class="why" lang="en">{concern.why}</span>
							</li>
						{/each}
					</ul>
				{/if}
			{/if}
		{:else if result.error?.code === LEAK_DETECTED}
			<!-- Point of the screen: say what is left and offer the two ways on,
			     instead of a sentence and a dead end. -->
			<p class="failed">{m.nothingWritten()}</p>
			<h4>{m.leftTitle({ count: survivors(result).length })}</h4>
			<p class="hint">{m.leftHint()}</p>
			{@render survivorList(result, true)}
			<div class="leakactions">
				<!-- The safe way on is the filled one. "Write anyway" was the only
				     filled button here, so skipping verification had the most weight
				     on the screen. -->
				{#if namedSurvivors(result)}
					{@const items = namedSurvivors(result)!}
					<Button
						variant="primary"
						loading={wizard.busy === 'scrub'}
						disabled={wizard.busy !== null || run.writeAnywayBlocker !== null}
						onclick={() => run.removeSurvivorsAndRerun(result.path, items)}
					>
						{m.removeAndRescrub({ count: items.length })}
					</Button>
				{/if}
				<Button variant="secondary" onclick={() => wizard.goTo('review')}>{m.backToReview()}</Button>
				<Button
					variant="danger-quiet"
					disabled={wizard.busy !== null || run.writeAnywayBlocker !== null}
					onclick={() => run.writeAnyway(result.path)}
				>
					{m.writeAnyway()}
				</Button>
			</div>
			<p class="hint">
				{run.writeAnywayBlocker === 'passphrase' ? m.writeAnywayNeedsPassphrase() : m.writeAnywayHint()}
			</p>
		{:else}
			<p class="failed">
				{m.nothingWritten()} <span lang="en">{result.error?.message}</span>
			</p>
		{/if}
	</Card>
{/each}

{#if machine.caps?.caveats.length}
	<!-- The engine's own words about what this tool does not guarantee, quoted
	     rather than paraphrased: report.CAVEATS is where they are maintained.
	     Collapsed, so the outcome is what the screen leads with; never removed. -->
	<Disclosure bind:open={caveatsOpen} summary={m.caveatsTitle()}>
		<Callout tone="info" verbatim>
			{#each machine.caps.caveats as caveat (caveat)}<p>{caveat}</p>{/each}
		</Callout>
	</Disclosure>
{/if}
</div>

<style>
	.result {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		max-width: 52rem;
		margin: 0 auto;
	}
	.headline {
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}
	.headline.ok {
		color: var(--success-text);
	}
	.headline.bad {
		color: var(--warn-text);
	}
	.headline h2 {
		color: var(--text);
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-4);
		flex-wrap: wrap;
		margin-bottom: var(--space-4);
	}

	h2 {
		font-size: var(--text-xl);
		line-height: var(--lh-xl);
		letter-spacing: var(--tracking-tight);
	}

	h3 {
		font-size: var(--text-lg);
	}

	h4 {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin: var(--space-3) 0 var(--space-1);
		font-size: var(--text-sm);
	}

	.actions {
		display: flex;
		gap: var(--space-2);
	}

	.verified {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		font-size: var(--text-xs);
		font-weight: var(--weight-medium);
		color: var(--success-text);
	}


	.keylabel {
		font-size: var(--text-sm);
		font-weight: var(--weight-medium);
	}

	.path {
		display: flex;
		align-items: baseline;
		gap: var(--space-2);
		flex-wrap: wrap;
		margin: var(--space-2) 0;
	}

	.mono {
		font-family: var(--font-mono);
		font-size: var(--text-xs);
		color: var(--text-3);
		overflow-wrap: anywhere;
	}

	.tally {
		list-style: none;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin: var(--space-2) 0;
	}

	.tally li {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		font-size: var(--text-sm);
	}

	.warnline {
		margin: var(--space-1) 0;
		font-size: var(--text-sm);
		color: var(--warn-text);
	}

	.concerns {
		list-style: none;
		margin-top: var(--space-2);
	}

	.concerns li {
		margin: var(--space-2) 0;
		padding-left: var(--space-2);
		border-left: 2px solid var(--warn-border);
	}

	.kind {
		display: inline-block;
		margin-right: var(--space-1);
		font-size: var(--text-xs);
		color: var(--text-3);
	}

	.why {
		display: block;
		font-size: var(--text-sm);
		color: var(--text-2);
	}

	.failed {
		color: var(--danger-text);
	}

	.survivors {
		list-style: none;
		margin: var(--space-2) 0;
	}

	.survivors li {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin: var(--space-1) 0;
		font-size: var(--text-sm);
	}

	.value {
		font-family: var(--font-mono);
		font-size: var(--text-sm);
		overflow-wrap: anywhere;
	}

	.leakactions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-top: var(--space-3);
	}
</style>
