<script lang="ts">
	import { machine } from '$lib/vm/machine.svelte';
	import { newText } from '$lib/app.svelte';
	import { wizard } from '$lib/vm/wizard.svelte';
	import { text } from '$lib/vm/text.svelte';
	import { announce } from '$lib/announce.svelte';
	import { copyText } from '$lib/clipboard';
	import { categoryOf } from '$lib/entities';
	import { i18n } from '$lib/i18n/index.svelte';
	import Badge from '$lib/components/Badge.svelte';
	import Button from '$lib/components/Button.svelte';
	import Callout from '$lib/components/Callout.svelte';
	import Card from '$lib/components/Card.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import TextField from '$lib/components/TextField.svelte';
	import InsideWords from './InsideWords.svelte';

	/**
	 * The scrubbed text to copy, and the way back: paste the model's reply, get
	 * the values restored. Nothing here reaches disk unless a key file was chosen,
	 * and nothing reaches `localStorage` at all.
	 *
	 * The restore half is offered only when there is something to restore from -
	 * a held mapping or a key file - which is the engine's answer in the scrub
	 * response, not a judgement made here.
	 */

	const m = $derived(i18n.m);
	let heading: HTMLHeadingElement | undefined = $state();
	const result = $derived(text.result);
	const restored = $derived(text.restored);
	const source = $derived(text.restoreSource);

	/** Which copy button last answered, and how, shown beside it for a moment. */
	let copied = $state<{ which: 'scrubbed' | 'restored'; ok: boolean } | null>(null);
	let clearCopied: ReturnType<typeof setTimeout> | undefined;

	async function copy(text: string, which: 'scrubbed' | 'restored'): Promise<void> {
		// Said either way: a copy button that fails silently is a paste of the
		// previous clipboard into a model, which is the worst text to send. Shown
		// as well as announced: the confirmation used to reach a screen reader and
		// nobody else.
		const ok = await copyText(text);
		announce(ok ? m.textCopied() : m.textCopyFailed(), { assertive: true });
		copied = { which, ok };
		clearTimeout(clearCopied);
		clearCopied = setTimeout(() => (copied = null), 3000);
	}
</script>

<div class="head">
	<h2 bind:this={heading} tabindex="-1">{m.textResultTitle()}</h2>
	<div class="actions">
		<Button variant="secondary" onclick={() => wizard.goTo('review')}>{m.back()}</Button>
		<Button variant="ghost" onclick={newText}>{m.textNew()}</Button>
	</div>
</div>

{#if result}
	<Card tone={result.ok ? 'default' : 'danger'}>
		{#snippet header()}
			<h3>{m.textScrubbedTitle()}</h3>
			{#if result.ok && result.report}
				<span class="verified">
					<Icon name="shield-check" size={14} />
					{m.verificationPassed()}
				</span>
			{/if}
		{/snippet}

		{#if result.ok && result.text !== undefined}
			<p>{m.removedAndFlagged({ removed: result.removed ?? 0, flagged: result.flagged ?? 0 })}</p>
			{#if result.report}
				<p class="hint">
					{m.verificationPassedHint({ checked: result.report.verification.values_checked })}
				</p>
				{#if result.report.terms}
					<p class="hint">{m.termsMatched(result.report.terms)}</p>
				{/if}
			{/if}

			<!-- Read-only and selectable: the last resort when the clipboard is
			     refused needs no code at all. -->
			<textarea class="out" readonly rows="10" aria-label={m.textScrubbedTitle()} value={result.text}
			></textarea>
			<div class="row">
				<Button variant="primary" onclick={() => copy(result.text ?? '', 'scrubbed')}
					>{m.textCopy()}</Button
				>
				{#if copied?.which === 'scrubbed'}
					<span class="copied" class:bad={!copied.ok} aria-hidden="true"
						>{copied.ok ? m.textCopied() : m.textCopyFailed()}</span
					>
				{/if}
			</div>

			{#if result.report}
				<ul class="tally">
					{#each Object.entries(result.report.entities) as [entity, counts] (entity)}
						<li>
							<Badge tone="entity" category={categoryOf(entity)}>
								{m.entity[entity]?.() ?? entity}
							</Badge>
							<span class="mono">{counts.removed}</span>
						</li>
					{/each}
				</ul>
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

			{#if result.handle}
				<p class="hint">{m.textHeld()}</p>
			{:else if result.key_file}
				<p class="hint">
					<span>{m.keyFileWritten()}</span>
					<span class="mono">{result.key_file}</span>
				</p>
			{:else}
				<p class="hint">{m.textNotKept()}</p>
			{/if}
		{:else}
			<!-- No text at all on a failure: a nearly-clean paste gets sent. -->
			<p class="failed">
				{m.textNothingProduced()} <span lang="en">{result.error?.message}</span>
			</p>
		{/if}
	</Card>

	{#if result.ok && source}
		<Card>
			{#snippet header()}
				<h3>{m.textReplyTitle()}</h3>
			{/snippet}
			<label class="paste">
				<span class="label">{m.textReplyLabel()}</span>
				<textarea
					bind:value={() => text.reply, (value) => text.setReply(value)}
					rows="10"
					spellcheck="false"
					placeholder={m.textReplyPlaceholder()}
				></textarea>
			</label>
			{#if source === 'file'}
				<!-- Asked each time and cleared after: the key file is the one thing
				     that undoes the scrub, and its passphrase is not held here. -->
				<TextField
					type="password"
					autocomplete="current-password"
					label={m.restorePassphrase()}
					bind:value={() => text.restorePassphrase, (value) => text.typeRestorePassphrase(value)}
				/>
			{/if}
			<div class="row">
				<Button
					variant="primary"
					loading={wizard.busy === 'restore'}
					disabled={!text.reply.trim() ||
						wizard.busy !== null ||
						(source === 'file' && !text.restorePassphrase)}
					onclick={() => text.restore()}
				>
					{wizard.busy === 'restore' ? m.restoring() : m.textRestore()}
				</Button>
			</div>
		</Card>
	{/if}

	{#if restored}
		<Card tone={restored.ok ? 'default' : 'danger'}>
			{#snippet header()}
				<h3>{m.textRestoredTitle()}</h3>
			{/snippet}
			<textarea class="out" readonly rows="10" aria-label={m.textRestoredTitle()} value={restored.text}
			></textarea>
			<div class="row">
				<Button variant="primary" onclick={() => copy(restored.text, 'restored')}
					>{m.textCopy()}</Button
				>
				{#if copied?.which === 'restored'}
					<span class="copied" class:bad={!copied.ok} aria-hidden="true"
						>{copied.ok ? m.textCopied() : m.textCopyFailed()}</span
					>
				{/if}
			</div>

			{#if !restored.ok}
				<h4>{m.restoreProblemsTitle()}</h4>
				<p class="failed">{m.restoreIncomplete({ count: restored.problems.length })}</p>
				<ul class="plain">
					{#each restored.problems as problem (problem.placeholder + problem.kind)}
						<li><code>{problem.placeholder}</code> <span class="mono">{problem.kind}</span></li>
					{/each}
				</ul>
			{/if}
			{#if restored.not_present.length}
				<h4>{m.restoreNotPresentTitle()}</h4>
				<p class="hint">{m.restoreNotPresentHint()}</p>
				<ul class="plain">
					{#each restored.not_present as placeholder (placeholder)}
						<li><code>{placeholder}</code></li>
					{/each}
				</ul>
			{/if}
			{#if restored.unknown_placeholders.length}
				<!-- Listed, never repaired: guessing which value a mangled token
				     meant puts somebody else's data in the text. -->
				<h4>{m.restoreUnknownTitle()}</h4>
				<p class="hint">{m.restoreUnknownHint()}</p>
				<ul class="plain">
					{#each restored.unknown_placeholders as placeholder (placeholder)}
						<li><code>{placeholder}</code></li>
					{/each}
				</ul>
			{/if}
			{#if restored.respelled}
				<p class="warnline">{m.keyRespelled({ count: restored.respelled })}</p>
			{/if}
			{#each restored.warnings as warning (warning)}
				<p class="warnline" lang="en">{warning}</p>
			{/each}
		</Card>
	{/if}
{/if}

{#if machine.caps?.caveats.length}
	<Callout tone="info" verbatim>
		{#each machine.caps.caveats as caveat (caveat)}<p>{caveat}</p>{/each}
	</Callout>
{/if}

<style>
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
		margin-top: var(--space-4);
		margin-bottom: var(--space-1);
		font-size: var(--text-sm);
	}

	.actions,
	.row {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}

	.row {
		margin: var(--space-2) 0 var(--space-3);
	}

	.verified {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		font-size: var(--text-xs);
		color: var(--success-text);
	}

	.paste {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		margin-bottom: var(--space-3);
	}

	.label {
		font-size: var(--text-sm);
		font-weight: var(--weight-medium);
	}

	textarea {
		width: 100%;
		resize: vertical;
		padding: var(--space-3);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-3);
		background: var(--surface);
		color: inherit;
		font-family: var(--font-mono);
		font-size: var(--text-sm);
		line-height: 1.5;
	}

	.out {
		margin-top: var(--space-3);
	}

	.tally {
		list-style: none;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
		margin: var(--space-3) 0;
	}

	.tally li {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}

	.plain {
		list-style: none;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-bottom: var(--space-3);
	}

	.hint {
		margin-bottom: var(--space-2);
	}
	.failed {
		color: var(--danger-text);
		margin-bottom: var(--space-2);
	}

	.warnline {
		font-size: var(--text-sm);
		color: var(--warn-text);
	}

	.mono,
	code {
		font-family: var(--font-mono);
		font-size: var(--text-xs);
	}
	/* aria-hidden: the live region already said it, and saying it twice is noise. */
	.copied {
		font-size: var(--text-sm);
		color: var(--success-text);
	}
	.copied.bad {
		color: var(--danger-text);
	}
</style>
