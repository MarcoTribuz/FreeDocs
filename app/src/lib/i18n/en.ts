import type { Messages } from './messages';
import { plural } from './plural';

const L = 'en';

export const en = {
	appName: () => 'FreeDocs',
	tagline: () =>
		'Removes confidential data from a document so it can be handed to an AI service without ' +
		'handing over the data. Everything runs on this machine.',
	skipToContent: () => 'Skip to content',
	appearance: () => 'Appearance',
	appearanceAuto: () => 'Auto',
	appearanceLight: () => 'Light',
	appearanceDark: () => 'Dark',
	language: () => 'Language',
	updates: () => 'Updates',
	updatesAutomatic: () => 'Check for new versions automatically',
	updatesNote: () => 'Asks GitHub once a day. Nothing about you or your documents is sent.',
	updatesCheck: () => 'Check now',

	capabilitiesLabel: () => 'What this build can do',
	engineVersion: ({ version }) => `engine ${version}`,
	ocrAvailable: () => 'OCR available',
	ocrMissing: () => 'OCR not installed',
	nothingLeaves: () => 'nothing leaves this machine',
	modelBundled: () => 'model included',
	ocrReasonTitle: () => 'Scanned pages cannot be read',
	limitationsTitle: () => 'What this build is not detecting',
	engineNotStarted: () => 'The engine did not start',
	quotedFromEngine: () => 'Quoted from the engine, which reports in English.',

	reviewTitle: () => 'Second opinion (Ollama)',
	reviewHint: () =>
		'A local model reads the scrubbed text and says what still worries it. Advisory: it changes ' +
		'nothing in the output.',
	reviewHost: () => 'Host',
	reviewFindModels: () => 'Find models',
	reviewLooking: () => 'Looking…',
	reviewModel: () => 'Model',
	reviewNone: () => 'no review',
	reviewNoModelsAt: ({ host }) =>
		`No models at ${host}. Is Ollama running there, and has anything been pulled?`,
	reviewModelsAvailable: ({ count }) =>
		plural(L, count, { one: '{n} model available.', other: '{n} models available.' }),
	reviewBadge: ({ model }) => `review: ${model}`,
	reviewDidNotRun: () => 'did not run',
	reviewPartial: () => 'first part of the document only',
	reviewRan: () => 'ran',

	dropTitle: () => 'Drop documents here',
	dropHint: () => 'or click to choose.',
	reading: () => 'Reading…',

	minConfidence: () => 'Minimum confidence',
	/*
	 * The bands are the engine's, from detect/validators.py: STRONG_CHECK 0.55,
	 * MEDIUM_CHECK 0.5, WEAK_CHECK 0.45, each measured by running the validator
	 * against 20 000 format-plausible values. The words are the window's, and
	 * they exist because "0.50" is not something a screen reader can usefully say
	 * and not something a person can act on.
	 */
	confidenceBand: ({ value }) => {
		if (value <= 0) return 'everything, including the weakest rules';
		if (value < 0.45) return 'below every rule: nothing is filtered out';
		if (value < 0.5) return 'weak rules included';
		if (value < 0.55) return 'weak rules need a keyword nearby';
		if (value < 0.9) return 'only checksum-strong rules and the model';
		return 'almost nothing but a confirmed checksum';
	},
	placeholderLanguage: () => 'Placeholder language',
	placeholderLanguageHint: () =>
		'The wording written into the output in place of what was removed. Only the words change; ' +
		'nothing about what gets removed depends on this.',
	countriesTitle: () => 'Countries to look for',
	countriesHint: () =>
		'All of them unless you say otherwise. Narrowing raises precision and can hide an identifier ' +
		'from a country you did not expect in the file.',
	keepTitle: () => 'Leave untouched',
	flagOnly: () => 'flag only',
	flagOnlyHint: () => 'Flagged for review, never removed, whether or not this is on.',

	fileSummary: ({ format, characters }) =>
		`${format} · ${new Intl.NumberFormat(L).format(characters)} characters`,
	nothingMatched: () => 'Nothing matched.',
	showValues: ({ count }) =>
		plural(L, count, { one: 'Show the one value', other: 'Show the {n} values' }),
	tableCaption: ({ file }) => `Every value found in ${file}, and what will happen to it`,
	columnWhere: () => 'Where',
	columnType: () => 'Type',
	columnValue: () => 'Value',
	columnAction: () => 'Action',
	columnDecision: () => 'Decision',
	mine: () => 'yours',
	stopRemoving: ({ value }) => `Stop removing ${value}`,
	stopRemovingShort: () => "don't remove",
	keepThisOne: () => 'keep this one',
	keepThisOneFor: ({ value }) => `Keep this one occurrence of ${value}`,
	removeThisOne: () => 'remove this one',
	removeThisOneFor: ({ value }) => `Remove this one occurrence of ${value}`,
	keepThisOneWhy: () =>
		'Leave this one occurrence alone. Every other occurrence of the same value is still removed.',
	addValueLabel: () => 'Also remove this value',
	addValuePlaceholder: () => 'a name, a number, anything the detectors missed',
	add: () => 'Add',
	keptOnPurpose: ({ count }) =>
		plural(L, count, {
			one: '{n} occurrence kept on purpose.',
			other: '{n} occurrences kept on purpose.'
		}),
	undoAll: () => 'undo all',

	scrub: ({ files }) => plural(L, files, { one: 'Scrub one file', other: 'Scrub {n} files' }),
	scrubbing: () => 'Scrubbing…',
	chooseOutputDirectory: () => 'Where to write the scrubbed copies',
	progressLabel: () => 'Scrubbing',
	progressFile: ({ file, index, total }) => `${file} — file ${index} of ${total}`,

	firstRunEyebrow: () => 'First launch',
	modelAskTitle: () => 'One download, then FreeDocs works offline',
	modelAskLead: () =>
		'To spot names, companies and addresses, FreeDocs uses a language model that runs on this computer. It is downloaded once.',
	modelFactSize: () => '1.2 GB, from Hugging Face, where the model is published',
	modelFactPrivate: () => 'Your documents never leave this computer. Only the model comes in.',
	modelFactOffline: () => 'After this, FreeDocs needs no internet connection.',
	modelDownload: () => 'Download the model (1.2 GB)',
	modelNotNow: () => 'Not now',
	modelWithout: () =>
		'Without the model, FreeDocs still finds IBANs, tax and ID numbers, cards, email addresses and phone numbers, but not names, companies or addresses.',
	modelDownloadingTitle: () => 'Downloading the model',
	modelBytes: ({ done, of }) => `${done} of ${of}`,
	modelEtaMinutes: ({ minutes }) => `about ${minutes} min left`,
	modelEtaUnderMinute: () => 'less than a minute left',
	modelKeepOpen: () => 'Leave this window open. No file is read or sent while this runs.',
	modelSampleTitle: () => 'What it will do',
	modelBefore: () => 'Before',
	modelAfter: () => 'After',
	modelSampleBefore: () =>
		'Contract between Mario Rossi and Acme Ltd, 12 High Street, London SW1A 1AA.',
	modelSampleAfter: ({ person, organisation, address }) =>
		`Contract between ${person} and ${organisation}, ${address}.`,
	modelPreparingTitle: () => 'Getting the model ready',
	modelPreparingLead: () => 'Checking and loading it. A few seconds.',
	modelFailedTitle: () => 'The download stopped',
	modelFailedLead: () =>
		'Nothing on this computer was changed. Check the connection and try again.',
	modelFailedProxy: () =>
		'On a company network, a proxy or firewall may block huggingface.co. Your IT team can allow it.',
	modelRetry: () => 'Try again',
	modelReadyTitle: () => 'Ready. FreeDocs now works offline.',
	modelReadyLead: () => 'Names, companies and addresses will be found from your first document.',
	modelChooseDocument: () => 'Choose a document',
	modelDeferredTitle: () => 'Names and addresses are not being looked for',
	modelDeferredLead: () => 'The model that finds them has not been downloaded yet.',
	resultTitle: () => 'Result',
	resultVerified: ({ files }) =>
		plural(L, files, { one: 'The file is clean and verified', other: '{n} files clean and verified' }),
	resultRefused: ({ count }) =>
		plural(L, count, { one: '{n} file was not written', other: '{n} files were not written' }),
	removeAndRescrub: ({ count }) =>
		plural(L, count, { one: 'Remove it and scrub again', other: 'Remove these {n} and scrub again' }),
	caveatsTitle: () =>
		'What this does not guarantee',
	removedAndFlagged: ({ removed, flagged, distinct }) => {
		// Occurrences, not values: a name written five times is five removals and
		// one value. Verification counts values, so the two numbers differed on
		// screen with nothing saying why ("137 removed", "all 121 are gone").
		let gone = plural(L, removed, {
			one: '{n} occurrence removed',
			other: '{n} occurrences removed'
		});
		if (distinct !== undefined && distinct !== removed) {
			const values = plural(L, distinct, {
				one: '{n} distinct value',
				other: '{n} distinct values'
			});
			gone += ` (${values})`;
		}
		if (flagged === 0) return `${gone}.`;
		const seen = plural(L, flagged, {
			one: '{n} flagged for review',
			other: '{n} flagged for review'
		});
		return `${gone}, ${seen}.`;
	},

	hiddenRemovedTitle: () => 'Hidden content removed',
	hiddenPendingTitle: () => 'Hidden content that will be removed',
	hiddenParts: ({ count }) =>
		plural(L, count, {
			one: 'in {n} part of the file',
			other: 'in {n} parts of the file'
		}),
	hiddenDetailsShow: () => 'Show technical details',
	hiddenDetailsHide: () => 'Hide technical details',
	hiddenDetailsNote: () => 'The details are written by the engine.',
	insideWordsTitle: () => 'To check: left inside longer words',
	insideWordsLead: ({ value, count }) =>
		plural(L, count, {
			one: `“${value}”: removed where it stands alone, but still inside {n} longer word.`,
			other: `“${value}”: removed where it stands alone, but still inside {n} longer words.`
		}),
	insideWordsHint: () => 'These are usually ordinary words (like “factors” for “Actors”) and are fine as they are. Check them only if the value could be part of a username, a file name or a code: if so, add it to “Also remove” and scrub again.',
	keyRespelled: ({ count }) =>
		plural(L, count, {
			one: '{n} value was written in more than one way (case or spacing): a restore will use the first form found in the document.',
			other: '{n} values were written in more than one way (case or spacing): a restore will use the first form found in the document.'
		}),
	nothingWritten: () => 'Nothing was written.',

	announceValuesFound: ({ file, count }) =>
		plural(L, count, {
			one: `${file}: one value found`,
			other: `${file}: {n} values found`
		}),
	announceFinished: ({ files }) =>
		plural(L, files, { one: 'Finished. One file written.', other: 'Finished. {n} files written.' }),
	announceFinishedWithFailures: ({ failed, files }) =>
		`Finished with ${failed} of ${files} files not written.`,

	errorUnsupportedFormat: ({ message }) => `This format is not supported. ${message}`,
	errorMissingComponent: ({ message }) => `A component is missing. ${message}`,
	errorInFile: ({ file, message }) => `${file}: ${message}`,

	settings: () => 'Settings',
	filePosition: ({ index, total }) => `File ${index} of ${total}`,
	stepPosition: ({ position, total }) => `Step ${position} of ${total}`,
	runOptions: () => 'Run options',
	runOptionsShort: () => 'Options',
	viewOriginal: () => 'Original',
	viewAsModel: () => 'As the AI will see it',
	valuesFound: () => 'Values found',
	closeDetail: () => 'Close',
	moreTypes: ({ count }) => `${count} more`,
	fewerTypes: () => 'fewer',
	chooseFiles: () => 'Choose files…',
	filesCleared: ({ count }) => plural(L, count, { one: 'Document removed.', other: '{n} documents removed.' }),
	undo: () => 'Undo',
	offPage: ({ count }) =>
		plural(L, count, {
			one: '{n} value was found outside the pages (document properties or an attachment); the List shows it.',
			other: '{n} values were found outside the pages (document properties or an attachment); the List shows them.'
		}),
	pageImage: ({ page, pages }) => `Page ${page} of ${pages}, as the document shows it`,
	pageOf: ({ page, pages }) => `${page} / ${pages}`,
	viewPages: () => 'Pages',
	viewText: () => 'Extracted text',
	addedByYou: () => 'Removed by you',
	addedRemoved: ({ count }) => plural(L, count, { one: 'once in this document', other: '{n} times in this document' }),
	addedNotFound: () => 'not in this document',
	addedCovered: () => 'already inside a longer value',
	addedElsewhere: () => 'Also in the other files',
	dropAdded: ({ value }) => `Remove ${value} from the list`,
	termsInviteTitle: () => 'Removing these often?',
	termsInviteBody: () => 'Save them in the encrypted term list: they will be removed from every document scrubbed with it.',
	termsInviteSave: ({ count }) => `Save ${count} in the list`,
	termsInviteOpen: () => 'Unlock the list you opened',
	showFiles: ({ count }) => `Show the files (${count})`,
	addScopeDocument: () => 'This document only',
	addScopeList: () => 'Always (term list)',
	addScopeLabel: () => 'Where a value you add applies',
	termBadge: () => 'list',
	termsRetyped: ({ value }) => `${value}: type changed`,
	termType: ({ value }) => `Type of ${value}`,
	termsOfferTitle: ({ count }) => `Add these ${count} to the list?`,
	termsOfferBody: () => 'Untick ordinary words: the list removes them from every document.',
	termsOfferConfirm: ({ count }) => `Add ${count}`,
	notNow: () => 'Not now',
	selectionAdd: ({ value }) => `Add “${value}” to the values to remove`,
	selectionMenu: () => 'Selected text',
	stepsLabel: () => 'Steps',
	stepFile: () => 'File',
	stepReview: () => 'Review',
	stepResult: () => 'Result',
	stepAnnounce: ({ position, total, name }) => `Step ${position} of ${total}: ${name}`,
	stepReviewLocked: () => 'Add a document first.',
	stepResultLocked: () => 'Nothing has been scrubbed yet.',
	filesTitle: () => 'Documents',
	removeFile: ({ file }) => `Remove ${file}`,
	clearFiles: () => 'remove all',
	back: () => 'Back',
	continueToReview: () => 'Review what was found',

	reviewOf: ({ file }) => `Reviewing ${file}`,
	findingCount: ({ count }) =>
		plural(L, count, { one: '{n} value found', other: '{n} values found' }),
	documentLabel: ({ file }) => `The text extracted from ${file}, with every value marked`,
	markName: ({ entity, action, kept }) => (kept ? `${entity}, kept` : `${entity}, ${action}`),
	viewDocument: () => 'Document',
	viewList: () => 'List',
	onlyFindings: () => 'Only what was found',
	wholeDocument: () => 'Whole document',
	skippedParagraphs: ({ count }) =>
		plural(L, count, {
			one: '{n} paragraph with nothing found — show',
			other: '{n} paragraphs with nothing found — show'
		}),
	previewTruncated: ({ shown, total }) =>
		`Showing the first ${new Intl.NumberFormat(L).format(shown)} of ` +
		`${new Intl.NumberFormat(L).format(total)} characters. Everything found beyond that ` +
		'point is still listed, and still removed.',
	noPreview: () => 'This document has no text to show.',
	keyboardHelp: () =>
		'Arrow keys or j and k move between values. x keeps or unkeeps the selected one. ' +
		'a adds a value the detectors missed. f shows or hides the untouched text.',
	filterByType: () => 'Type',
	allTypes: () => 'every type',
	searchValues: () => 'Search the values',
	nothingForThisFilter: () => 'No value matches this filter.',

	detailNothingSelected: () => 'Nothing selected',
	detailNothingSelectedHint: () =>
		'Pick a marked value to see what found it and how sure it is.',
	detailType: () => 'Type',
	detailConfidence: () => 'Confidence',
	detailFound: () => 'Found by',
	detailWhere: () => 'Where',
	detailAction: () => 'What happens',
	detailKept: () => 'You decided to keep this one.',
	foundByChecksum: () => 'a checksum confirmed it',
	foundByModel: () => 'the model recognised it',
	foundByYou: () => 'you asked for it',
	foundBy: ({ detector }) => `rule: ${detector}`,
	keepThisOccurrence: () => 'Keep this occurrence',
	removeThisOccurrence: () => 'Remove this occurrence',
	stopKeeping: () => 'Remove it after all',
	keepEveryOne: ({ entity }) => `Keep every ${entity} in the document`,

	advancedTitle: () => 'Advanced',
	advancedHint: () =>
		'The defaults look for everything, everywhere. Every control here can only make the ' +
		'search narrower, and a narrowed run says so in the result.',
	detectorSpec: () => 'Detection layers',
	detectorSpecHint: () =>
		'Which layers run. Fewer layers find less; the engine states what each one covers.',

	verificationPassed: () => 'Verified',
	verificationTooShort: ({ count }) =>
		plural(L, count, {
			one: '{n} value was too short to search for, so it was not checked.',
			other: '{n} values were too short to search for, so they were not checked.'
		}),
	verificationPassedHint: ({ checked }) =>
		plural(L, checked, {
			one: 'The output was re-opened and searched: the value is no longer in it.',
			other: 'The output was re-opened and searched: none of the {n} values is in it any more.'
		}),
	leftTitle: ({ count }) =>
		plural(L, count, {
			one: '{n} value is still in the output',
			other: '{n} values are still in the output'
		}),
	leftHint: () =>
		'The scrubbed copy was re-opened and these were found in it. Remove them everywhere and ' +
		'scrub again, or write this file anyway and check it yourself.',
	leftValueUnknown: () => 'value not in the preview',
	removeEverywhere: () => 'Remove everywhere',
	removeEverywhereAdded: () => 'Will be removed',
	backToReview: () => 'Back to review',
	writeAnyway: () => 'Write this file anyway',
	writeAnywayHint: () =>
		'The copy will still contain the values above. Read it before sending it anywhere.',
	writeAnywayNeedsPassphrase: () =>
		'A key file was asked for: enter its passphrase again in the options to write this file.',
	verificationFailed: () => 'Not verified',
	verificationFailedHint: ({ count }) =>
		plural(L, count, {
			one: 'Written on request: {n} value was found still in the output.',
			other: 'Written on request: {n} values were found still in the output.'
		}),
	openFolder: () => 'Open the folder',
	scrubAgain: () => 'Start again',

	diagnosticsRecheck: () => 'Check again',
	announceRechecked: () => 'Checked again.',
	copyFix: () => 'Copy',
	copied: () => 'Copied',
	copyUnavailable: () => 'Select and copy',
	locateTesseract: () => 'Locate Tesseract…',
	locateTesseractHint: () =>
		'If Tesseract is installed somewhere unusual, point this build at it. The engine checks the file before using it.',
	chooseTesseract: () => 'Choose the Tesseract executable',
	tesseractAccepted: () => 'Tesseract accepted.',
	tesseractRefusal: {
		not_executable: () => 'That file cannot be run. Choose the Tesseract program itself.',
		wrong_name: () => 'That file must be named ‘tesseract’, because that is the name the PDF reader looks for.'
	},
	tesseractRefusalOther: () => 'The engine refused that file.',
	ocrInstall: () => 'Install',
	ocrInstallNote: () =>
		'Downloads Tesseract with Homebrew, which uses the internet. FreeDocs runs exactly this command, and it can take a few minutes.',
	ocrCopyNote: () => 'Run this command in a terminal, then check again.',
	ocrInstalling: () => 'Installing Tesseract…',
	ocrInstalled: () => 'Tesseract was installed.',
	ocrInstallFailedTitle: () => 'The installation did not finish',
	setupTitle: () => 'Set up this computer',
	setupLead: () => 'FreeDocs already works. One more piece lets it read scanned PDFs.',
	setupContinue: () => 'Continue',
	setupListTitle: () => 'On this computer',
	depOcr: () => 'Reading scanned PDFs (Tesseract)',
	depOcrWhy: () =>
		'Only needed for scanned PDFs. Word, Excel, PowerPoint and PDFs with text work without it.',
	depReview: () => 'Local review by a language model (Ollama)',
	depReviewWhy: () =>
		'Not needed. If Ollama is running on this computer, FreeDocs can ask it to re-read the result.',
	depReady: () => 'Ready',
	depMissing: () => 'Missing',
	depOptional: () => 'Optional',
	engineBuild: () => 'Engine',
	engineSource: {
		override: () => 'chosen with FREEDOCS_ENGINE',
		bundled: () => 'bundled with the app',
		checkout: () => 'from the source tree'
	},
	engineBuiltOn: (a) => `built ${a.when}`,
	engineBuildDateUnknown: () => 'build date unknown',
	diagnosticsTitle: () => 'What this machine can do',
	diagnosticsOk: () => 'Everything this build needs is here.',
	diagnosticsFix: () => 'Fix',
	diagnosticsDegraded: () => 'finds less',
	diagnosticsBroken: () => 'missing',
	countryModelOnly: () => 'model only',
	rulesSilenced: ({ count }) =>
		plural(L, count, {
			one: '{n} rule finds nothing at this threshold unless a keyword is beside it.',
			other: '{n} rules find nothing at this threshold unless a keyword is beside them.'
		}),
	placeholderExample: ({ example }) => `written as ${example}`,

	role: {
		'shape-name': () => 'a shape\'s name, not shown on the page',
		'alt-text': () => 'alt text',
		link: () => 'link address',
		picture: () => 'text in a picture',
		'structure-name': () => 'name in the file\'s structure'
	},
	restoreKind: {
		'picture-changed': () => 'the picture with this value in it changed',
		'placeholder-survived': () => 'the placeholder is still in the text',
		'value-missing': () => 'the placeholder is gone but the value did not arrive'
	},
	stage: {
		router: () => 'choosing a reader',
		extract: () => 'reading the document',
		detect: () => 'looking for values',
		policy: () => 'deciding',
		'write-back': () => 'writing the copy',
		verify: () => 'searching the copy',
		match: () => 'finding the placeholders',
		review: () => 'second opinion'
	},
	stageOf: ({ name, index, count }) => `${name} — step ${index} of ${count}`,
	stagePages: ({ done, of }) => `page ${done} of ${of}`,

	/*
	 * The engine's own type names, as words.
	 *
	 * Enumerable on the wire, so translating them is safe in a way translating a
	 * warning is not. The country-issued four stay generic on purpose: the engine
	 * puts the country on the finding and never in the type, because one stem
	 * stands for twelve countries and a national name for it would be wrong on
	 * eleven.
	 */
	// ---- the reverse path ---------------------------------------------------
	modeLabel: () => 'What to do',
	modeScrub: () => 'Remove',
	modeRestore: () => 'Put back',
	modeAnnounce: ({ name }) => `Switched to ${name}`,

	keyFileTitle: () => 'Key file',
	keyFileHint: () =>
		'Write an encrypted file that can put the removed values back into whatever ' +
		'the model returns. Without one, this scrub cannot be undone by anyone.',
	keyFileEnable: () => 'Also write a key file',
	keyFileWhere: () => 'Where to put it',
	keyFileChooseWhere: () => 'Choose a folder',
	keyFilePassphrase: () => 'Passphrase',
	keyFileConfirm: () => 'Passphrase again',
	keyFileUnavailable: () => 'This build cannot write a key file.',
	keyFileNeedsDirectory: () => 'Choose a folder outside the output folder.',
	keyFileNeedsPassphrase: ({ min }) => `At least ${min} characters.`,
	keyFileMismatch: () => 'The two passphrases do not match.',
	keyFileDanger: () =>
		'This file is as confidential as the original document. Keep it away from ' +
		'the scrubbed copy, and never send the two together.',
	keyFileWritten: () => 'Key file',
	chooseKeyDirectory: () => 'Where to put the key file',
	chooseKeyFile: () => 'Choose a key file',
	keyFileFilter: () => 'FreeDocs key file',

	// ---- text mode ----------------------------------------------------------
	modeText: () => 'Paste text',
	stepText: () => 'Text',
	textTitle: () => 'Paste the text',
	textHint: () => 'Paste what you want to send to a model. It is scrubbed here and never written to disk; paste the reply afterwards to put the values back.',
	textLabel: () => 'Text',
	textPlaceholder: () => 'Paste here…',
	textCount: ({ count }) =>
		plural(L, count, { one: 'One character', other: '{n} characters' }),
	textTooLong: ({ max }) => `Longer than the ${max.toLocaleString(L)} characters a paste may have. Save it as a file and scrub that.`,
	textInspect: () => 'Look for values',
	textReviewTitle: () => 'Review the pasted text',
	textScrub: () => 'Scrub the text',
	textKeepTitle: () => 'Afterwards',
	textKeepNone: () => 'Do not keep a way back',
	textKeepNoneHint: () => 'Irreversible, like every scrub. A reply cannot be restored.',
	textKeepMemory: () => 'Keep until I close FreeDocs',
	textKeepMemoryHint: () => 'Restore the reply here, with nothing to type.',
	textKeepMemoryWarning: () => 'The engine holds what was removed, in memory, until you start a new text, switch mode or close FreeDocs. Nothing is written to disk.',
	textKeepFile: () => 'Save a key file',
	textKeepFileHint: () => 'Encrypted, for a reply that arrives another day.',
	textKeyNeedsDirectory: () => 'Choose a folder for the key file.',
	textResultTitle: () => 'Scrubbed text',
	textScrubbedTitle: () => 'To send',
	textNew: () => 'New text',
	textCopy: () => 'Copy',
	textCopied: () => 'Copied',
	textCopyFailed: () => 'Not copied. Select the text and copy it by hand.',
	textHeld: () => 'The way back is held until you start a new text, switch mode or close FreeDocs.',
	textNotKept: () => 'No way back was kept: this text cannot be restored.',
	textNothingProduced: () => 'No scrubbed text was produced.',
	textReplyTitle: () => 'The reply',
	textReplyLabel: () => 'What the model answered',
	textReplyPlaceholder: () => 'Paste the reply here…',
	textRestore: () => 'Put the values back',
	textRestoredTitle: () => 'Restored reply',
	announceTextScrubbed: ({ count }) =>
		plural(L, count, { one: 'Text scrubbed, one value removed', other: 'Text scrubbed, {n} values removed' }),

	// ---- the term list ------------------------------------------------------
	termsTitle: () => 'Term list',
	termsHint: () => 'An encrypted list of names and codes your firm always removes: clients, matters, projects. Unlocked once per session; the entries stay in the engine.',
	termsUnavailable: () => 'This build cannot open a term list.',
	termsOpen: () => 'Open…',
	termsNew: () => 'New…',
	termsCancel: () => 'Cancel',
	termsPassphrase: () => 'Passphrase',
	termsConfirm: () => 'Passphrase again',
	termsUnlock: () => 'Unlock',
	termsCreate: () => 'Create the list',
	termsLock: () => 'Lock',
	termsForget: () => 'Close',
	termsNeedsPassphrase: ({ min }) => `At least ${min} characters.`,
	termsMismatch: () => 'The two passphrases do not match.',
	termsNewWarning: () => 'Nothing can open this list without its passphrase, including FreeDocs. Keep it where your firm keeps its other passwords.',
	termsCount: ({ count }) =>
		plural(L, count, { one: 'One entry', other: '{n} entries' }),
	termsUse: () => 'Remove these on every scrub',
	termsSearch: () => 'Search the list',
	termsNoMatch: () => 'No entry matches.',
	termsEmpty: () => 'The list is empty.',
	termsNewValue: () => 'Add a value',
	termsEntity: () => 'What it is',
	termsEntityUnspecified: () => 'Not specified',
	termsAdd: () => 'Add',
	termsRemoveOne: ({ value }) => `Remove ${value} from the list`,
	termsImport: () => 'Import…',
	termsExport: () => 'Export…',
	termsExportWarning: () => 'An export is a plain text file: anyone who can read it can read every entry, and it is not protected by the passphrase. Delete it when you are done.',
	termsExportConfirm: () => 'Export unencrypted',
	termsExportedTitle: () => 'Exported, not encrypted',
	termsImportedTitle: ({ added, skipped }) => `${plural(L, added, { one: 'One entry added', other: '{n} entries added' })}, ${plural(L, skipped, { one: 'one already there', other: '{n} already there' })}.`,
	termsDeleteSource: ({ file }) => `${file} is not encrypted and still holds every entry. Delete it now: FreeDocs will not do it for you.`,
	termsDismiss: () => 'Done',
	termsFilter: () => 'FreeDocs term list',
	termsRekey: () => 'Change passphrase…',
	termsCurrentPassphrase: () => 'Current passphrase',
	termsNextPassphrase: () => 'New passphrase',
	termsRekeyConfirm: () => 'Change passphrase',
	termsRekeyed: () => 'Passphrase changed',
	termsImportFilter: () => 'Text or CSV',
	termsChooseFile: () => 'Choose a term list',
	termsChooseNew: () => 'Where to save the new list',
	termsChooseImport: () => 'Choose a file to import',
	termsChooseExport: () => 'Where to write the unencrypted export',
	termsUnlocked: ({ count }) =>
		plural(L, count, { one: 'Term list unlocked, one entry', other: 'Term list unlocked, {n} entries' }),
	termsLocked: () => 'Term list locked',
	termsAdded: ({ count }) =>
		plural(L, count, { one: 'One entry added', other: '{n} entries added' }),
	termsAlreadyThere: () => 'Already in the list',
	termsRemoved: ({ count }) =>
		plural(L, count, { one: 'One entry removed', other: '{n} entries removed' }),
	termsImportedAnnounce: ({ count }) =>
		plural(L, count, { one: 'One entry imported. Delete the source file.', other: '{n} entries imported. Delete the source file.' }),
	termsExportedAnnounce: ({ count }) =>
		plural(L, count, { one: 'One entry exported, not encrypted', other: '{n} entries exported, not encrypted' }),
	fromTermList: () => 'term list',
	foundByTermList: () => 'your firm\'s term list',
	termsMatched: ({ matched, loaded }) => `Term list: ${matched} of ${plural(L, loaded, { one: 'one entry', other: '{n} entries' })} found in this document.`,

	stepRestoreFile: () => 'Document and key',
	restoreTitle: () => 'Put the values back',
	restoreHint: () =>
		'Choose what came back from the model, and the key file from the scrub that ' +
		'produced it.',
	restoreDocument: () => 'Document from the model',
	restoreChooseDocument: () => 'Choose a document',
	restoreKey: () => 'Key file',
	restoreChooseKey: () => 'Choose a key file',
	restorePassphrase: () => 'Passphrase',
	restoreNeedsDocument: () => 'Choose the document that came back.',
	restoreNeedsKey: () => 'Choose the key file from that scrub.',
	restoreNeedsPassphrase: () => 'Type the passphrase for that key file.',
	restoreRun: () => 'Put the values back',
	restoring: () => 'Putting the values back…',
	restoreAgain: () => 'Restore another',

	restoreResultTitle: () => 'What came back',
	restoredSummary: ({ values, occurrences }) =>
		`${values} ${values === 1 ? 'value' : 'values'} put back, in ` +
		`${occurrences} ${occurrences === 1 ? 'place' : 'places'}`,
	restoreNothingMatched: () => 'No placeholder from this key file was in the document.',
	restoreNotPresentTitle: () => 'Not in this document',
	restoreNotPresentHint: () =>
		'These were in the key file and not in what came back — usually text the model dropped.',
	restoreUnknownTitle: () => 'Left alone',
	restoreUnknownHint: () =>
		'These look like placeholders and this key file does not know them. Guessing ' +
		'which value each meant would put the wrong data in the document, so they were left as they are.',
	restoreProblemsTitle: () => 'Did not make it back',
	restoreVerified: () => 'The document was re-opened, and every value arrived.',
	restoreIncomplete: ({ count }) =>
		`${count} ${count === 1 ? 'value' : 'values'} did not make it back. ` +
		'The document was written anyway — what is missing is visible in it.',
	restoreCaveatsTitle: () => 'What putting values back does not do',

	announceRestored: ({ count }) =>
		`Finished. ${count} ${count === 1 ? 'value' : 'values'} put back.`,
	announceRestoredWithProblems: ({ count }) =>
		`Finished, but ${count} ${count === 1 ? 'value' : 'values'} did not make it back.`,

	entity: {
		PERSON: () => 'Person',
		ORGANISATION: () => 'Organisation',
		LOCATION: () => 'Place',
		ADDRESS: () => 'Address',
		EMAIL: () => 'Email',
		PHONE: () => 'Phone',
		IBAN: () => 'IBAN',
		CREDIT_CARD: () => 'Card',
		NATIONAL_ID: () => 'National ID',
		TAX_ID: () => 'Tax number',
		VAT_ID: () => 'VAT number',
		COMPANY_ID: () => 'Company number',
		IP_ADDRESS: () => 'IP address',
		MAC_ADDRESS: () => 'MAC address',
		URL: () => 'Web address',
		DATE: () => 'Date',
		JOB_TITLE: () => 'Job title',
		AGE: () => 'Age',
		POSTCODE: () => 'Postcode',
		OTHER: () => 'Yours'
	},

	action: {
		redact: () => 'will be removed',
		surrogate: () => 'will be replaced',
		report: () => 'flagged, not removed',
		keep: () => 'left alone'
	},
	hiddenKind: {
		metadata: () => 'Document properties (author, last editor, dates, title)',
		'extended-metadata': () => 'Extended properties (company, template, editing time)',
		'custom-properties': () => 'Custom properties',
		'xmp-metadata': () => 'XMP metadata',
		'titles-of-parts': () => 'Title kept as a copy in the properties',
		'hyperlink-cache': () => 'Hidden copy of the link addresses',
		'page-thumbnail': () => 'Thumbnail of the first page',
		'custom-xml-store': () => 'Data behind the form fields',
		'printer-settings': () => 'Printer settings',
		'macro-project': () => 'Macros',
		'data-connections': () => 'Connections to external data',
		comments: () => 'Comments',
		'comment-anchors': () => 'Comment marks in the text',
		'comment-ids': () => 'Comment identifiers',
		'comment-metadata': () => 'Extra comment data',
		'comment-shapes': () => 'Comment boxes',
		'comment-threading': () => 'Comment replies',
		'commenter-directory': () => 'List of commenters',
		'revision-markup': () => 'Recorded formatting changes, with their author',
		'revision-save-ids': () => 'Traces of editing sessions',
		'revision-save-id-table': () => 'Log of editing sessions',
		'tracked-deletions': () => 'Text deleted with tracked changes on',
		'tracked-insertions': () => 'Text inserted with tracked changes on (accepted, author and date removed)',
		'hidden-cells': () => 'Hidden rows and columns (content cleaned)',
		'hidden-sheet': () => 'Hidden sheets',
		'hidden-slide': () => 'Hidden slides',
		'offscreen-shape': () => 'Objects off the slide',
		'pivot-cache': () => 'Copy of the pivot table data (cleaned)',
		'external-link-cache': () => 'Copy of linked file data (cleaned)',
		'image-metadata': () => 'Camera, author and location data in pictures',
		annotations: () => 'Annotations and notes',
		'embedded-files': () => 'Attached files',
		'form-fields': () => 'Form field values',
		'form-widgets': () => 'Form fields',
		'optional-content-layers': () => 'Hidden layers (left in place: check by hand)',
		outline: () => 'Bookmarks'
	},

	region: {
		body: () => 'text',
		header: () => 'header',
		footer: () => 'footer',
		footnote: () => 'footnote',
		endnote: () => 'endnote',
		comment: () => 'comment',
		link: () => 'link address',
		metadata: () => 'document properties',
		sheet: ({ number }) => (number ? `sheet ${number}` : 'sheet'),
		chart: () => 'chart',
		image: () => 'picture',
		slide: ({ number }) => (number ? `slide ${number}` : 'slide'),
		notes: ({ number }) => (number ? `notes of slide ${number}` : 'speaker notes'),
		page: ({ number }) => (number ? `page ${number}` : 'page'),
		other: () => 'another part of the file'
	}
} satisfies Messages;
