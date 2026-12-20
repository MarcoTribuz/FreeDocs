<script lang="ts">
	/**
	 * The FreeDocs mark, [fd], inline so it follows the theme without a second
	 * file. Decorative wherever it is used: it always sits beside the product
	 * name, and a label here would make a screen reader say "FreeDocs" twice.
	 *
	 * Two cuts, as in assets/brand/: at 32 px and below the brackets thicken and
	 * the letters grow, or the brackets merge into the letters. The letters are
	 * IBM Plex Sans Bold outlines, not text, because the window ships Plex only
	 * up to SemiBold. Geometry is assets/brand/mark.svg and app-icon-small.svg;
	 * change those first.
	 */
	let { size = 32 }: { size?: number } = $props();
	const small = $derived(size <= 32);
</script>

<svg
	class="logo"
	viewBox="12 20 76 60"
	width={(size * 76) / 60}
	height={size}
	aria-hidden="true"
	focusable="false"
>
	{#if small}
		<g
			fill="none"
			stroke="var(--logo-bracket, var(--accent))"
			stroke-width="10"
			stroke-linecap="round"
			stroke-linejoin="round"
		>
			<path d="M28 26H18V74H28" />
			<path d="M72 26H82V74H72" />
		</g>
		<path fill="var(--logo-ink, var(--text))" d="M35.5 64V47.6H32.5V43H35.5V40.5Q35.5 37.5 37.1 35.9Q38.7 34.4 41.8 34.4H45.6V39H41.4V43H45.6V47.6H41.4V64ZM59.6 64V60.5H59.4Q59 62.2 57.4 63.3Q55.8 64.5 53.8 64.5Q51.1 64.5 49.3 63.2Q47.5 62 46.6 59.5Q45.7 57 45.7 53.5Q45.7 49.9 46.6 47.5Q47.5 45 49.3 43.8Q51.1 42.5 53.8 42.5Q55.8 42.5 57.4 43.6Q59 44.8 59.4 46.5H59.6V34.4H65.5V64ZM55.7 59.7Q56.9 59.7 57.7 59.3Q58.6 59 59.1 58.3Q59.6 57.6 59.6 56.6V50.4Q59.6 49.4 59.1 48.7Q58.6 48 57.7 47.7Q56.9 47.3 55.7 47.3Q54.1 47.3 53 48.5Q51.9 49.7 51.9 51.7V55.3Q51.9 57.3 53 58.5Q54.1 59.7 55.7 59.7Z" />
	{:else}
		<g
			fill="none"
			stroke="var(--logo-bracket, var(--accent))"
			stroke-width="7"
			stroke-linecap="round"
			stroke-linejoin="round"
		>
			<path d="M27 28H19V72H27" />
			<path d="M73 28H81V72H73" />
		</g>
		<path fill="var(--logo-ink, var(--text))" d="M37.3 62V48.1H34.8V44.1H37.3V42Q37.3 39.5 38.7 38.1Q40.1 36.8 42.7 36.8H45.9V40.8H42.4V44.1H45.9V48.1H42.4V62ZM58.5 62V59H58.4Q58 60.5 56.6 61.4Q55.3 62.4 53.6 62.4Q51.3 62.4 49.8 61.3Q48.3 60.3 47.5 58.2Q46.7 56.1 46.7 53.1Q46.7 50 47.5 48Q48.3 45.9 49.8 44.8Q51.3 43.7 53.6 43.7Q55.3 43.7 56.6 44.7Q58 45.6 58.4 47.1H58.5V36.8H63.6V62ZM55.2 58.3Q56.2 58.3 56.9 58Q57.7 57.7 58.1 57.1Q58.5 56.5 58.5 55.7V50.4Q58.5 49.6 58.1 49Q57.7 48.4 56.9 48.1Q56.2 47.8 55.2 47.8Q53.8 47.8 52.9 48.8Q51.9 49.8 51.9 51.5V54.6Q51.9 56.3 52.9 57.3Q53.8 58.3 55.2 58.3Z" />
	{/if}
</svg>

<style>
	/* Brackets take the accent and letters the text colour, so on a light pane
	   the mark is petrol and ink, and on a dark one lime and pale tint: the lime
	   only ever lands on a dark ground, which is the brand's one colour rule.
	   The top bar overrides both with its own pair (TopBar.svelte). */
	.logo {
		flex: none;
	}
</style>
