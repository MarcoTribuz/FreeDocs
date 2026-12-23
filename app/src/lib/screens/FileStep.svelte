<script lang="ts">
	import { machine } from '$lib/vm/machine.svelte';
	import { pickFiles, setMode } from '$lib/app.svelte';
	import { documents } from '$lib/vm/documents.svelte';
	import { wizard } from '$lib/vm/wizard.svelte';
	import { i18n } from '$lib/i18n/index.svelte';
	import Badge from '$lib/components/Badge.svelte';
	import Button from '$lib/components/Button.svelte';
	import Callout from '$lib/components/Callout.svelte';
	import Diagnostics from './Diagnostics.svelte';
	import OcrRepair from './OcrRepair.svelte';
	import { askForModel, modelMissing } from '$lib/model.svelte';

	const m = $derived(i18n.m);
	let heading: HTMLHeadingElement | undefined = $state();
</script>

<div class="file">
<!--
	The document's own surface: a white page, like the one the review shows it on,
	so the first screen already says what the tool works on. The heading is the
	invitation rather than the product name, which the bar already carries.
-->
<div class="sheet on-page" class:busy={wizard.busy !== null}>
	<svg class="art" width="56" height="56" viewBox="0 0 56 56" fill="none" aria-hidden="true">
		<rect x="12" y="6" width="32" height="42" rx="3" stroke="#1d6b7a" stroke-width="2" />
		<rect x="18" y="16" width="20" height="4" rx="2" fill="#14161a" />
		<rect x="18" y="25" width="13" height="4" rx="2" fill="#4b5260" />
		<rect x="18" y="34" width="17" height="4" rx="2" fill="#1d6b7a" />
	</svg>
	<h2 bind:this={heading} tabindex="-1">{m.dropTitle()}</h2>
	<p class="lead">{m.tagline()}</p>
	{#if machine.caps}<p class="formats">{machine.caps.formats.join(' · ')}</p>{/if}
	<!--
		Real buttons. The drop target is the whole window either way: the Tauri
		drag-and-drop event is subscribed once, in the session. Pasting text is the
		second way in, offered where the document is chosen: it is the same scrub
		on a different source, not a third direction of the task.
	-->
	<div class="ways">
		<Button variant="primary" icon="folder-open" disabled={wizard.busy !== null} onclick={pickFiles}>
			{m.chooseFiles()}
		</Button>
		<Button variant="secondary" icon="file-text" onclick={() => setMode('text')}>
			{m.modeText()}
		</Button>
	</div>
</div>

{#if documents.files.length}
	<div class="next">
		<Button variant="primary" icon="arrow-right" onclick={() => wizard.goTo('review')}>
			{m.continueToReview()}
		</Button>
		<span class="found">{m.findingCount({ count: documents.total })}</span>
	</div>
{/if}

{#if machine.caps}
	<section class="status" aria-label={m.capabilitiesLabel()}>
		<Badge>{m.engineVersion({ version: machine.caps.version })}</Badge>
		<Badge>{machine.caps.layers.join(' + ')}</Badge>
		<Badge tone={machine.caps.ocr_available ? 'neutral' : 'warn'}>
			{machine.caps.ocr_available ? m.ocrAvailable() : m.ocrMissing()}
		</Badge>
		<!-- The premise of the tool, stated where the capabilities are, because it
		     is one: nothing here reaches a network. -->
		<Badge tone="success">{m.nothingLeaves()}</Badge>
		{#if machine.caps.model_source === 'bundled'}
			<!-- Only the bundled case. The engine decides which it is; reading the
			     shape of a path here would be the window holding a rule about how
			     the app was packaged. -->
			<Badge tone="success">{m.modelBundled()}</Badge>
		{/if}
	</section>

	{#if modelMissing()}
		<!-- After "Not now". A limitation the user chose, said where documents are
		     chosen, with the way back beside it rather than in a menu. -->
		<Callout tone="warn" title={m.modelDeferredTitle()}>
			<p>{m.modelDeferredLead()}</p>
		</Callout>
		<div class="locate">
			<Button variant="secondary" size="sm" onclick={askForModel}>{m.modelDownload()}</Button>
		</div>
	{/if}

	{#if !machine.caps.ocr_available && machine.caps.ocr_unavailable_reason}
		<!-- The engine has always sent the reason and the window always threw it
		     away, so a scanned PDF was refused with an explanation the user could
		     only see in a terminal. -->
		<Callout tone="warn" title={m.ocrReasonTitle()} verbatim>
			<p>{machine.caps.ocr_unavailable_reason}</p>
		</Callout>
		<!--
			Outside the callout above, deliberately: `verbatim` puts `lang="en"` on
			that body, and a translated button label inside it would be announced as
			English.

			Gated on the engine's own `ocr_available`, never on a name match against
			a check — reading `check.name === 'OCR'` would be the window holding a
			rule about the engine's wording, which is the mistake it already made
			once reading a colon in a detector string.
		-->
		<div class="locate">
			<OcrRepair />
		</div>
	{/if}

	{#if machine.caps.limitations.length}
		<!-- A missing layer must be visible. A build that quietly finds less is the
		     failure this project refuses. -->
		<Callout tone="warn" title={m.limitationsTitle()} verbatim>
			{#each machine.caps.limitations as limitation (limitation)}<p>{limitation}</p>{/each}
		</Callout>
	{/if}
{/if}

<!--
	The term list and the advanced settings moved to the bar's Options panel
	(RunOptions.svelte), which is reachable from here before a document is
	loaded, the reason they were on this step at all.
-->
<div class="advanced">
	<!-- What this machine can do, with the engine's own fix beside each thing it
	     cannot. Every `Check.fix` was written to be read by a person and until now
	     only a terminal could show one. -->
	<Diagnostics />
</div>
</div>

<style>
	.file {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		max-width: 47.5rem;
		margin: 0 auto;
		padding-top: var(--space-4);
	}

	.sheet {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-7) var(--space-6);
		border-radius: 2px;
		box-shadow: var(--page-shadow);
		text-align: center;
	}
	.sheet.busy {
		cursor: progress;
	}
	h2 {
		font-family: var(--font-serif);
		font-size: var(--text-xl);
		line-height: var(--lh-xl);
		font-weight: var(--weight-semibold);
	}
	.lead {
		max-width: 34rem;
		color: var(--page-ink-2);
	}
	.formats {
		font-family: var(--font-mono);
		font-size: var(--text-xs);
		color: var(--page-ink-2);
	}
	.ways {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: var(--space-2);
		margin-top: var(--space-2);
	}

	.status {
		display: flex;
		gap: var(--space-2);
		flex-wrap: wrap;
	}
	.locate {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.next {
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}
	.found {
		font-size: var(--text-sm);
		color: var(--text-2);
	}

	@media (max-width: 56.25rem) {
		.sheet {
			padding: var(--space-6) var(--space-4);
		}
	}
</style>
