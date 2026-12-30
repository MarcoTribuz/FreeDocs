import type { Messages } from './messages';
import { plural } from './plural';

const L = 'it';

export const it = {
	appName: () => 'FreeDocs',
	tagline: () =>
		'Rimuove i dati riservati da un documento, così può essere consegnato a un servizio di AI ' +
		'senza consegnare i dati. Tutto gira su questa macchina.',
	skipToContent: () => 'Vai al contenuto',
	appearance: () => 'Aspetto',
	appearanceAuto: () => 'Auto',
	appearanceLight: () => 'Chiaro',
	appearanceDark: () => 'Scuro',
	language: () => 'Lingua',
	updates: () => 'Aggiornamenti',
	updatesAutomatic: () => 'Cerca automaticamente nuove versioni',
	updatesNote: () => 'Chiede a GitHub una volta al giorno. Non viene inviato nulla su di te o sui tuoi documenti.',
	updatesCheck: () => 'Controlla ora',

	capabilitiesLabel: () => 'Cosa può fare questa build',
	engineVersion: ({ version }) => `motore ${version}`,
	ocrAvailable: () => 'OCR disponibile',
	ocrMissing: () => 'OCR non installato',
	nothingLeaves: () => 'niente lascia questa macchina',
	modelBundled: () => 'modello incluso',
	ocrReasonTitle: () => 'Le pagine scansionate non possono essere lette',
	limitationsTitle: () => 'Cosa questa build non sta rilevando',
	engineNotStarted: () => 'Il motore non è partito',
	quotedFromEngine: () => 'Citato dal motore, che riporta in inglese.',

	reviewTitle: () => 'Seconda opinione (Ollama)',
	reviewHint: () =>
		'Un modello locale legge il testo già ripulito e dice cosa ancora lo preoccupa. È un ' +
		'parere: non cambia nulla nel risultato.',
	reviewHost: () => 'Host',
	reviewFindModels: () => 'Cerca i modelli',
	reviewLooking: () => 'Cerco…',
	reviewModel: () => 'Modello',
	reviewNone: () => 'nessuna revisione',
	reviewNoModelsAt: ({ host }) =>
		`Nessun modello su ${host}. Ollama è in esecuzione lì, e è stato scaricato qualcosa?`,
	reviewModelsAvailable: ({ count }) =>
		plural(L, count, { one: '{n} modello disponibile.', other: '{n} modelli disponibili.' }),
	reviewBadge: ({ model }) => `revisione: ${model}`,
	reviewDidNotRun: () => 'non è stata eseguita',
	reviewPartial: () => 'solo la prima parte del documento',
	reviewRan: () => 'eseguita',

	dropTitle: () => 'Trascina qui i documenti',
	dropHint: () => 'oppure clicca per scegliere.',
	reading: () => 'Leggo…',

	minConfidence: () => 'Confidenza minima',
	confidenceBand: ({ value }) => {
		if (value <= 0) return 'tutto, comprese le regole più deboli';
		if (value < 0.45) return 'sotto ogni regola: non si scarta niente';
		if (value < 0.5) return 'regole deboli incluse';
		if (value < 0.55) return 'le regole deboli servono una parola chiave vicina';
		if (value < 0.9) return 'solo le regole con checksum forte e il modello';
		return 'quasi nulla oltre a un checksum confermato';
	},
	placeholderLanguage: () => 'Lingua dei segnaposto',
	placeholderLanguageHint: () =>
		'Le parole scritte nel risultato al posto di ciò che è stato rimosso. Cambiano solo le ' +
		'parole: nulla di ciò che viene rimosso dipende da questa scelta.',
	countriesTitle: () => 'Paesi da cercare',
	countriesHint: () =>
		'Tutti, se non dici altrimenti. Restringere alza la precisione e può nascondere un ' +
		'identificatore di un paese che non ti aspettavi nel file.',
	keepTitle: () => 'Lascia invariato',
	flagOnly: () => 'solo segnalato',
	flagOnlyHint: () => 'Segnalato per la revisione, mai rimosso, che questo sia attivo o no.',

	fileSummary: ({ format, characters }) =>
		`${format} · ${new Intl.NumberFormat(L).format(characters)} caratteri`,
	nothingMatched: () => 'Nessuna corrispondenza.',
	showValues: ({ count }) =>
		plural(L, count, { one: 'Mostra il valore trovato', other: 'Mostra i {n} valori' }),
	tableCaption: ({ file }) => `Ogni valore trovato in ${file}, e cosa gli succederà`,
	columnWhere: () => 'Dove',
	columnType: () => 'Tipo',
	columnValue: () => 'Valore',
	columnAction: () => 'Azione',
	columnDecision: () => 'Decisione',
	mine: () => 'tuo',
	stopRemoving: ({ value }) => `Non rimuovere più ${value}`,
	stopRemovingShort: () => 'non rimuovere',
	keepThisOne: () => 'tieni questa',
	keepThisOneFor: ({ value }) => `Tieni questa occorrenza di ${value}`,
	removeThisOne: () => 'rimuovi questa',
	removeThisOneFor: ({ value }) => `Rimuovi questa occorrenza di ${value}`,
	keepThisOneWhy: () =>
		'Lascia in pace questa sola occorrenza. Ogni altra occorrenza dello stesso valore viene ' +
		'rimossa comunque.',
	addValueLabel: () => 'Rimuovi anche questo valore',
	addValuePlaceholder: () => 'un nome, un numero, qualunque cosa i detector abbiano mancato',
	add: () => 'Aggiungi',
	keptOnPurpose: ({ count }) =>
		plural(L, count, {
			one: '{n} occorrenza tenuta di proposito.',
			other: '{n} occorrenze tenute di proposito.'
		}),
	undoAll: () => 'annulla tutto',

	scrub: ({ files }) =>
		plural(L, files, { one: 'Ripulisci il file', other: 'Ripulisci {n} file' }),
	scrubbing: () => 'Ripulisco…',
	chooseOutputDirectory: () => 'Dove scrivere le copie ripulite',
	progressLabel: () => 'Ripulitura',
	progressFile: ({ file, index, total }) => `${file} — file ${index} di ${total}`,

	firstRunEyebrow: () => 'Primo avvio',
	modelAskTitle: () => 'Un solo download, poi FreeDocs lavora offline',
	modelAskLead: () =>
		'Per riconoscere nomi, aziende e indirizzi, FreeDocs usa un modello linguistico che gira su questo computer. Si scarica una volta sola.',
	modelFactSize: () => '1,2 GB, da Hugging Face, dove il modello è pubblicato',
	modelFactPrivate: () =>
		'I tuoi documenti non lasciano mai questo computer. Entra solo il modello.',
	modelFactOffline: () => 'Dopo, FreeDocs non ha più bisogno di internet.',
	modelDownload: () => 'Scarica il modello (1,2 GB)',
	modelNotNow: () => 'Non ora',
	modelWithout: () =>
		"Senza il modello FreeDocs trova comunque IBAN, codici fiscali e numeri d'identità, carte, e-mail e telefoni, ma non nomi, aziende o indirizzi.",
	modelDownloadingTitle: () => 'Sto scaricando il modello',
	modelBytes: ({ done, of }) => `${done} di ${of}`,
	modelEtaMinutes: ({ minutes }) => `mancano circa ${minutes} min`,
	modelEtaUnderMinute: () => 'manca meno di un minuto',
	modelKeepOpen: () =>
		'Lascia aperta questa finestra. Nel frattempo nessun file viene letto o inviato.',
	modelSampleTitle: () => 'Cosa farà',
	modelBefore: () => 'Prima',
	modelAfter: () => 'Dopo',
	modelSampleBefore: () => 'Contratto tra Mario Rossi e Acme SA, Via Cantonale 12, 6900 Lugano.',
	modelSampleAfter: ({ person, organisation, address }) =>
		`Contratto tra ${person} e ${organisation}, ${address}.`,
	modelPreparingTitle: () => 'Preparo il modello',
	modelPreparingLead: () => 'Lo controllo e lo carico. Qualche secondo.',
	modelFailedTitle: () => 'Il download si è interrotto',
	modelFailedLead: () =>
		'Su questo computer non è cambiato nulla. Controlla la connessione e riprova.',
	modelFailedProxy: () =>
		'In una rete aziendale un proxy o un firewall può bloccare huggingface.co. Il reparto IT può sbloccarlo.',
	modelRetry: () => 'Riprova',
	modelReadyTitle: () => 'Pronto. Da ora FreeDocs lavora offline.',
	modelReadyLead: () => 'Nomi, aziende e indirizzi verranno trovati già dal primo documento.',
	modelChooseDocument: () => 'Scegli un documento',
	modelDeferredTitle: () => 'Nomi e indirizzi non vengono cercati',
	modelDeferredLead: () => 'Il modello che li trova non è ancora stato scaricato.',
	resultTitle: () => 'Risultato',
	resultVerified: ({ files }) =>
		plural(L, files, { one: 'Il file è pulito e verificato', other: '{n} file puliti e verificati' }),
	resultRefused: ({ count }) =>
		plural(L, count, { one: '{n} file non è stato scritto', other: '{n} file non sono stati scritti' }),
	removeAndRescrub: ({ count }) =>
		plural(L, count, { one: 'Rimuovilo e ripulisci', other: 'Rimuovi questi {n} e ripulisci' }),
	caveatsTitle: () =>
		'Cosa questo non garantisce',
	removedAndFlagged: ({ removed, flagged, distinct }) => {
		// Occurrences, not values: a name written five times is five removals and
		// one value. Verification counts values, so the two numbers differed on
		// screen with nothing saying why ("137 removed", "all 121 are gone").
		let gone = plural(L, removed, {
			one: '{n} occorrenza rimossa',
			other: '{n} occorrenze rimosse'
		});
		if (distinct !== undefined && distinct !== removed) {
			const values = plural(L, distinct, {
				one: '{n} valore diverso',
				other: '{n} valori diversi'
			});
			gone += ` (${values})`;
		}
		if (flagged === 0) return `${gone}.`;
		const seen = plural(L, flagged, {
			one: '{n} segnalata per la revisione',
			other: '{n} segnalate per la revisione'
		});
		return `${gone}, ${seen}.`;
	},

	hiddenRemovedTitle: () => 'Contenuto nascosto rimosso',
	hiddenPendingTitle: () => 'Contenuto nascosto che verrà rimosso',
	hiddenParts: ({ count }) =>
		plural(L, count, {
			one: 'in {n} parte del file',
			other: 'in {n} parti del file'
		}),
	hiddenDetailsShow: () => 'Mostra i dettagli tecnici',
	hiddenDetailsHide: () => 'Nascondi i dettagli tecnici',
	hiddenDetailsNote: () => 'I dettagli sono scritti dal motore, in inglese.',
	insideWordsTitle: () => 'Da controllare: rimasto dentro parole più lunghe',
	insideWordsLead: ({ value, count }) =>
		plural(L, count, {
			one: `«${value}»: tolto dove compare da solo, ma resta dentro {n} parola più lunga.`,
			other: `«${value}»: tolto dove compare da solo, ma resta dentro {n} parole più lunghe.`
		}),
	insideWordsHint: () => 'Di solito sono parole normali (come «facteurs» per «Acteurs») e vanno bene così. Controllale solo se il valore potrebbe far parte di un nome utente, di un nome di file o di un codice: in quel caso aggiungilo a «Rimuovi anche» e rifai la pulizia.',
	keyRespelled: ({ count }) =>
		plural(L, count, {
			one: '{n} valore era scritto in modi diversi (maiuscole o spazi): il ripristino userà la prima forma trovata nel documento.',
			other: '{n} valori erano scritti in modi diversi (maiuscole o spazi): il ripristino userà la prima forma trovata nel documento.'
		}),
	nothingWritten: () => 'Non è stato scritto nulla.',

	announceValuesFound: ({ file, count }) =>
		plural(L, count, {
			one: `${file}: un valore trovato`,
			other: `${file}: {n} valori trovati`
		}),
	announceFinished: ({ files }) =>
		plural(L, files, {
			one: 'Finito. Un file scritto.',
			other: 'Finito. {n} file scritti.'
		}),
	announceFinishedWithFailures: ({ failed, files }) =>
		`Finito, ma ${failed} file su ${files} non sono stati scritti.`,

	errorUnsupportedFormat: ({ message }) => `Questo formato non è supportato. ${message}`,
	errorMissingComponent: ({ message }) => `Manca un componente. ${message}`,
	errorInFile: ({ file, message }) => `${file}: ${message}`,

	settings: () => 'Impostazioni',
	filePosition: ({ index, total }) => `File ${index} di ${total}`,
	stepPosition: ({ position, total }) => `Passo ${position} di ${total}`,
	runOptions: () => 'Opzioni di esecuzione',
	runOptionsShort: () => 'Opzioni',
	viewOriginal: () => 'Originale',
	viewAsModel: () => 'Come lo vedrà l’AI',
	valuesFound: () => 'Valori trovati',
	closeDetail: () => 'Chiudi',
	moreTypes: ({ count }) => `altri ${count}`,
	fewerTypes: () => 'meno',
	chooseFiles: () => 'Scegli i file…',
	filesCleared: ({ count }) => plural(L, count, { one: 'Documento tolto.', other: '{n} documenti tolti.' }),
	undo: () => 'Annulla',
	offPage: ({ count }) =>
		plural(L, count, {
			one: '{n} valore è stato trovato fuori dalle pagine (proprietà del documento o un allegato); l’Elenco lo mostra.',
			other: '{n} valori sono stati trovati fuori dalle pagine (proprietà del documento o un allegato); l’Elenco li mostra.'
		}),
	pageImage: ({ page, pages }) => `Pagina ${page} di ${pages}, come la mostra il documento`,
	pageOf: ({ page, pages }) => `${page} / ${pages}`,
	viewPages: () => 'Pagine',
	viewText: () => 'Testo estratto',
	addedByYou: () => 'Rimossi da te',
	addedRemoved: ({ count }) => plural(L, count, { one: '{n} volta in questo documento', other: '{n} volte in questo documento' }),
	addedNotFound: () => 'non c’è in questo documento',
	addedCovered: () => 'già dentro un valore più lungo',
	addedElsewhere: () => 'Anche negli altri file',
	dropAdded: ({ value }) => `Togli ${value} dall’elenco`,
	termsInviteTitle: () => 'Li togli spesso?',
	termsInviteBody: () => 'Salvali nella lista termini cifrata: verranno tolti da ogni documento ripulito con quella lista.',
	termsInviteSave: ({ count }) => `Salva ${count} nella lista`,
	termsInviteOpen: () => 'Sblocca la lista già scelta',
	showFiles: ({ count }) => `Mostra i file (${count})`,
	addScopeDocument: () => 'Solo questo documento',
	addScopeList: () => 'Sempre (lista termini)',
	addScopeLabel: () => 'Dove vale un valore che aggiungi',
	termBadge: () => 'lista',
	termsRetyped: ({ value }) => `${value}: tipo cambiato`,
	termType: ({ value }) => `Tipo di ${value}`,
	termsOfferTitle: ({ count }) => `Aggiungere questi ${count} alla lista?`,
	termsOfferBody: () => 'Togli la spunta alle parole comuni: la lista le toglie da ogni documento.',
	termsOfferConfirm: ({ count }) => `Aggiungi ${count}`,
	notNow: () => 'Non ora',
	selectionAdd: ({ value }) => `Aggiungi «${value}» ai valori da togliere`,
	selectionMenu: () => 'Testo selezionato',
	stepsLabel: () => 'Passi',
	stepFile: () => 'File',
	stepReview: () => 'Verifica',
	stepResult: () => 'Risultato',
	stepAnnounce: ({ position, total, name }) => `Passo ${position} di ${total}: ${name}`,
	stepReviewLocked: () => 'Prima aggiungi un documento.',
	stepResultLocked: () => 'Non è ancora stato ripulito nulla.',
	filesTitle: () => 'Documenti',
	removeFile: ({ file }) => `Togli ${file}`,
	clearFiles: () => 'togli tutti',
	back: () => 'Indietro',
	continueToReview: () => 'Verifica cosa è stato trovato',

	reviewOf: ({ file }) => `Verifica di ${file}`,
	findingCount: ({ count }) =>
		plural(L, count, { one: '{n} valore trovato', other: '{n} valori trovati' }),
	documentLabel: ({ file }) => `Il testo estratto da ${file}, con ogni valore evidenziato`,
	markName: ({ entity, action, kept }) => (kept ? `${entity}, tenuto` : `${entity}, ${action}`),
	viewDocument: () => 'Documento',
	viewList: () => 'Elenco',
	onlyFindings: () => 'Solo ciò che è stato trovato',
	wholeDocument: () => 'Tutto il documento',
	skippedParagraphs: ({ count }) =>
		plural(L, count, {
			one: '{n} paragrafo senza nulla — mostra',
			other: '{n} paragrafi senza nulla — mostra'
		}),
	previewTruncated: ({ shown, total }) =>
		`Mostro i primi ${new Intl.NumberFormat(L).format(shown)} caratteri su ` +
		`${new Intl.NumberFormat(L).format(total)}. Tutto ciò che è stato trovato oltre quel ` +
		'punto è comunque elencato, e comunque rimosso.',
	noPreview: () => 'Questo documento non ha testo da mostrare.',
	keyboardHelp: () =>
		'Le frecce o j e k spostano tra i valori. x tiene o non tiene quello selezionato. ' +
		'a aggiunge un valore che i detector hanno mancato. f mostra o nasconde il testo intatto.',
	filterByType: () => 'Tipo',
	allTypes: () => 'ogni tipo',
	searchValues: () => 'Cerca nei valori',
	nothingForThisFilter: () => 'Nessun valore corrisponde a questo filtro.',

	detailNothingSelected: () => 'Niente selezionato',
	detailNothingSelectedHint: () =>
		'Scegli un valore evidenziato per vedere chi lo ha trovato e quanto è sicuro.',
	detailType: () => 'Tipo',
	detailConfidence: () => 'Confidenza',
	detailFound: () => 'Trovato da',
	detailWhere: () => 'Dove',
	detailAction: () => 'Cosa succede',
	detailKept: () => 'Hai deciso di tenere questa occorrenza.',
	foundByChecksum: () => 'un checksum lo ha confermato',
	foundByModel: () => 'il modello lo ha riconosciuto',
	foundByYou: () => "l'hai chiesto tu",
	foundBy: ({ detector }) => `regola: ${detector}`,
	keepThisOccurrence: () => 'Tieni questa occorrenza',
	removeThisOccurrence: () => 'Rimuovi questa occorrenza',
	stopKeeping: () => 'Rimuovila comunque',
	keepEveryOne: ({ entity }) => `Tieni ogni ${entity} nel documento`,

	advancedTitle: () => 'Avanzate',
	advancedHint: () =>
		'Le impostazioni predefinite cercano tutto, in ogni paese. Ogni controllo qui può solo ' +
		'restringere la ricerca, e una ricerca restretta lo dichiara nel risultato.',
	detectorSpec: () => 'Livelli di rilevamento',
	detectorSpecHint: () =>
		'Quali livelli girano. Meno livelli trovano meno; il motore dichiara cosa copre ognuno.',

	verificationPassed: () => 'Verificato',
	verificationTooShort: ({ count }) =>
		plural(L, count, {
			one: '{n} valore era troppo corto per essere cercato e non è stato controllato.',
			other: '{n} valori erano troppo corti per essere cercati e non sono stati controllati.'
		}),
	verificationPassedHint: ({ checked }) =>
		plural(L, checked, {
			one: 'Il file è stato riaperto e cercato: il valore non c’è più.',
			other: 'Il file è stato riaperto e cercato: nessuno dei {n} valori c’è più.'
		}),
	leftTitle: ({ count }) =>
		plural(L, count, {
			one: '{n} valore è ancora nel risultato',
			other: '{n} valori sono ancora nel risultato'
		}),
	leftHint: () =>
		'La copia anonimizzata è stata riaperta e questi valori ci sono ancora. Rimuovili ovunque e ' +
		'rilancia, oppure scrivi comunque il file e controllalo tu.',
	leftValueUnknown: () => 'valore non presente nell’anteprima',
	removeEverywhere: () => 'Rimuovi ovunque',
	removeEverywhereAdded: () => 'Verrà rimosso',
	backToReview: () => 'Torna alla revisione',
	writeAnyway: () => 'Scrivi comunque questo file',
	writeAnywayHint: () =>
		'La copia conterrà ancora i valori qui sopra. Leggila prima di mandarla a qualcuno.',
	writeAnywayNeedsPassphrase: () =>
		'È stato chiesto un file chiave: reinserisci la passphrase nelle opzioni per scrivere il file.',
	verificationFailed: () => 'Non verificato',
	verificationFailedHint: ({ count }) =>
		plural(L, count, {
			one: 'Scritto su richiesta: {n} valore è ancora nel risultato.',
			other: 'Scritto su richiesta: {n} valori sono ancora nel risultato.'
		}),
	openFolder: () => 'Apri la cartella',
	scrubAgain: () => 'Ricomincia',

	diagnosticsRecheck: () => 'Controlla di nuovo',
	announceRechecked: () => 'Controllato di nuovo.',
	copyFix: () => 'Copia',
	copied: () => 'Copiato',
	copyUnavailable: () => 'Seleziona e copia',
	locateTesseract: () => 'Individua Tesseract…',
	locateTesseractHint: () =>
		'Se Tesseract è installato in una posizione insolita, indicala a questa build. Il motore verifica il file prima di usarlo.',
	chooseTesseract: () => 'Scegli l’eseguibile Tesseract',
	tesseractAccepted: () => 'Tesseract accettato.',
	tesseractRefusal: {
		not_executable: () => 'Quel file non può essere eseguito. Scegli il programma Tesseract vero e proprio.',
		wrong_name: () => 'Quel file deve chiamarsi «tesseract», perché è il nome che cerca il lettore PDF.'
	},
	tesseractRefusalOther: () => 'Il motore ha rifiutato quel file.',
	ocrInstall: () => 'Installa',
	ocrInstallNote: () =>
		'Scarica Tesseract con Homebrew, che usa internet. FreeDocs esegue esattamente questo comando, e può richiedere qualche minuto.',
	ocrCopyNote: () => 'Esegui questo comando in un terminale, poi controlla di nuovo.',
	ocrInstalling: () => 'Installazione di Tesseract in corso…',
	ocrInstalled: () => 'Tesseract è stato installato.',
	ocrInstallFailedTitle: () => 'L\'installazione non è andata a buon fine',
	setupTitle: () => 'Prepara questo computer',
	setupLead: () => 'FreeDocs funziona già. Manca un componente per leggere i PDF scansionati.',
	setupContinue: () => 'Continua',
	setupListTitle: () => 'Su questo computer',
	depOcr: () => 'Lettura dei PDF scansionati (Tesseract)',
	depOcrWhy: () =>
		'Serve solo per i PDF scansionati. Word, Excel, PowerPoint e i PDF con testo funzionano senza.',
	depReview: () => 'Revisione locale con un modello linguistico (Ollama)',
	depReviewWhy: () =>
		'Non necessario. Se Ollama è attivo su questo computer, FreeDocs può chiedergli di rileggere il risultato.',
	depReady: () => 'Pronto',
	depMissing: () => 'Mancante',
	depOptional: () => 'Facoltativo',
	engineBuild: () => 'Motore',
	engineSource: {
		override: () => 'scelto con FREEDOCS_ENGINE',
		bundled: () => 'incluso nell’app',
		checkout: () => 'dal codice sorgente'
	},
	engineBuiltOn: (a) => `compilato ${a.when}`,
	engineBuildDateUnknown: () => 'data di compilazione sconosciuta',
	diagnosticsTitle: () => 'Cosa può fare questa macchina',
	diagnosticsOk: () => 'Tutto ciò che serve a questa build è presente.',
	diagnosticsFix: () => 'Rimedio',
	diagnosticsDegraded: () => 'trova meno',
	diagnosticsBroken: () => 'manca',
	countryModelOnly: () => 'solo modello',
	rulesSilenced: ({ count }) =>
		plural(L, count, {
			one: '{n} regola non trova nulla a questa soglia senza una parola chiave vicina.',
			other: '{n} regole non trovano nulla a questa soglia senza una parola chiave vicina.'
		}),
	placeholderExample: ({ example }) => `scritto come ${example}`,

	role: {
		'shape-name': () => 'nome di una forma, non visibile sul foglio',
		'alt-text': () => 'testo alternativo',
		link: () => 'indirizzo del link',
		picture: () => 'testo in un’immagine',
		'structure-name': () => 'nome nella struttura del file'
	},
	restoreKind: {
		'picture-changed': () => 'l’immagine che conteneva questo valore è cambiata',
		'placeholder-survived': () => 'il segnaposto è ancora nel testo',
		'value-missing': () => 'il segnaposto non c’è più ma il valore non è arrivato'
	},
	stage: {
		router: () => 'scelgo il lettore',
		extract: () => 'leggo il documento',
		detect: () => 'cerco i valori',
		policy: () => 'decido',
		'write-back': () => 'scrivo la copia',
		verify: () => 'cerco nella copia',
		match: () => 'cerco i segnaposto',
		review: () => 'seconda opinione'
	},
	stageOf: ({ name, index, count }) => `${name} — passo ${index} di ${count}`,
	stagePages: ({ done, of }) => `pagina ${done} di ${of}`,

	/*
	 * I tipi restano generici anche qui: il motore mette il paese sul finding e
	 * mai nel tipo, perché uno stem sta per dodici paesi e un nome nazionale
	 * sarebbe sbagliato su undici. Quindi "Numero IVA", non "Partita IVA".
	 */
	// ---- il percorso inverso ------------------------------------------------
	modeLabel: () => 'Cosa fare',
	modeScrub: () => 'Rimuovere',
	modeRestore: () => 'Rimettere',
	modeAnnounce: ({ name }) => `Passato a ${name}`,

	keyFileTitle: () => 'File chiave',
	keyFileHint: () =>
		'Scrive un file cifrato che permette di rimettere i valori rimossi in ciò ' +
		'che il modello restituisce. Senza, questa pulizia non è annullabile da nessuno.',
	keyFileEnable: () => 'Scrivi anche un file chiave',
	keyFileWhere: () => 'Dove metterlo',
	keyFileChooseWhere: () => 'Scegli una cartella',
	keyFilePassphrase: () => 'Passphrase',
	keyFileConfirm: () => 'Ripeti la passphrase',
	keyFileUnavailable: () => 'Questa build non può scrivere un file chiave.',
	keyFileNeedsDirectory: () => 'Scegli una cartella fuori da quella di destinazione.',
	keyFileNeedsPassphrase: ({ min }) => `Almeno ${min} caratteri.`,
	keyFileMismatch: () => 'Le due passphrase non corrispondono.',
	keyFileDanger: () =>
		'Questo file è riservato quanto il documento originale. Tienilo lontano ' +
		'dalla copia pulita, e non spedire mai i due insieme.',
	keyFileWritten: () => 'File chiave',
	chooseKeyDirectory: () => 'Dove mettere il file chiave',
	chooseKeyFile: () => 'Scegli un file chiave',
	keyFileFilter: () => 'File chiave FreeDocs',

	// ---- text mode ----------------------------------------------------------
	modeText: () => 'Incolla testo',
	stepText: () => 'Testo',
	textTitle: () => 'Incolla il testo',
	textHint: () => 'Incolla ciò che vuoi mandare a un modello. Viene ripulito qui e non finisce mai su disco; poi incolla la risposta per rimettere i valori.',
	textLabel: () => 'Testo',
	textPlaceholder: () => 'Incolla qui…',
	textCount: ({ count }) =>
		plural(L, count, { one: 'Un carattere', other: '{n} caratteri' }),
	textTooLong: ({ max }) => `Più lungo dei ${max.toLocaleString(L)} caratteri ammessi. Salvalo in un file e ripulisci quello.`,
	textInspect: () => 'Cerca i valori',
	textReviewTitle: () => 'Controlla il testo incollato',
	textScrub: () => 'Ripulisci il testo',
	textKeepTitle: () => 'Dopo',
	textKeepNone: () => 'Non tenere un modo per tornare indietro',
	textKeepNoneHint: () => 'Irreversibile, come ogni pulizia. Una risposta non si potrà ripristinare.',
	textKeepMemory: () => 'Tieni finché chiudo FreeDocs',
	textKeepMemoryHint: () => 'Ripristina qui la risposta, senza scrivere nulla.',
	textKeepMemoryWarning: () => 'Il motore tiene ciò che è stato rimosso, in memoria, finché non inizi un nuovo testo, cambi modalità o chiudi FreeDocs. Niente viene scritto su disco.',
	textKeepFile: () => 'Salva un key file',
	textKeepFileHint: () => 'Cifrato, per una risposta che arriva un altro giorno.',
	textKeyNeedsDirectory: () => 'Scegli una cartella per il key file.',
	textResultTitle: () => 'Testo ripulito',
	textScrubbedTitle: () => 'Da mandare',
	textNew: () => 'Nuovo testo',
	textCopy: () => 'Copia',
	textCopied: () => 'Copiato',
	textCopyFailed: () => 'Non copiato. Seleziona il testo e copialo a mano.',
	textHeld: () => 'Il modo per tornare indietro è tenuto finché non inizi un nuovo testo, cambi modalità o chiudi FreeDocs.',
	textNotKept: () => 'Nessun modo per tornare indietro: questo testo non si può ripristinare.',
	textNothingProduced: () => 'Nessun testo ripulito è stato prodotto.',
	textReplyTitle: () => 'La risposta',
	textReplyLabel: () => 'Cosa ha risposto il modello',
	textReplyPlaceholder: () => 'Incolla qui la risposta…',
	textRestore: () => 'Rimetti i valori',
	textRestoredTitle: () => 'Risposta ripristinata',
	announceTextScrubbed: ({ count }) =>
		plural(L, count, { one: 'Testo ripulito, un valore rimosso', other: 'Testo ripulito, {n} valori rimossi' }),

	// ---- the term list ------------------------------------------------------
	termsTitle: () => 'Elenco termini',
	termsHint: () => 'Un elenco cifrato di nomi e codici che il tuo studio rimuove sempre: clienti, pratiche, progetti. Si sblocca una volta per sessione; le voci restano nel motore.',
	termsUnavailable: () => 'Questa build non può aprire un elenco termini.',
	termsOpen: () => 'Apri…',
	termsNew: () => 'Nuovo…',
	termsCancel: () => 'Annulla',
	termsPassphrase: () => 'Passphrase',
	termsConfirm: () => 'Ripeti la passphrase',
	termsUnlock: () => 'Sblocca',
	termsCreate: () => 'Crea l\'elenco',
	termsLock: () => 'Blocca',
	termsForget: () => 'Chiudi',
	termsNeedsPassphrase: ({ min }) => `Almeno ${min} caratteri.`,
	termsMismatch: () => 'Le due passphrase non coincidono.',
	termsNewWarning: () => 'Senza la passphrase nessuno può aprire questo elenco, nemmeno FreeDocs. Conservala dove lo studio conserva le altre password.',
	termsCount: ({ count }) =>
		plural(L, count, { one: 'Una voce', other: '{n} voci' }),
	termsUse: () => 'Rimuovili a ogni pulizia',
	termsSearch: () => 'Cerca nell\'elenco',
	termsNoMatch: () => 'Nessuna voce corrisponde.',
	termsEmpty: () => 'L\'elenco è vuoto.',
	termsNewValue: () => 'Aggiungi un valore',
	termsEntity: () => 'Che cos\'è',
	termsEntityUnspecified: () => 'Non specificato',
	termsAdd: () => 'Aggiungi',
	termsRemoveOne: ({ value }) => `Togli ${value} dall\'elenco`,
	termsImport: () => 'Importa…',
	termsExport: () => 'Esporta…',
	termsExportWarning: () => 'L\'esportazione è un file di testo in chiaro: chiunque possa leggerlo legge ogni voce, e la passphrase non lo protegge. Eliminalo quando hai finito.',
	termsExportConfirm: () => 'Esporta in chiaro',
	termsExportedTitle: () => 'Esportato, non cifrato',
	termsImportedTitle: ({ added, skipped }) => `${plural(L, added, { one: 'Una voce aggiunta', other: '{n} voci aggiunte' })}, ${plural(L, skipped, { one: 'una già presente', other: '{n} già presenti' })}.`,
	termsDeleteSource: ({ file }) => `${file} non è cifrato e contiene ancora tutte le voci. Eliminalo adesso: FreeDocs non lo fa al posto tuo.`,
	termsDismiss: () => 'Fatto',
	termsFilter: () => 'Elenco termini FreeDocs',
	termsRekey: () => 'Cambia passphrase…',
	termsCurrentPassphrase: () => 'Passphrase attuale',
	termsNextPassphrase: () => 'Nuova passphrase',
	termsRekeyConfirm: () => 'Cambia passphrase',
	termsRekeyed: () => 'Passphrase cambiata',
	termsImportFilter: () => 'Testo o CSV',
	termsChooseFile: () => 'Scegli un elenco termini',
	termsChooseNew: () => 'Dove salvare il nuovo elenco',
	termsChooseImport: () => 'Scegli un file da importare',
	termsChooseExport: () => 'Dove scrivere l\'esportazione in chiaro',
	termsUnlocked: ({ count }) =>
		plural(L, count, { one: 'Elenco sbloccato, una voce', other: 'Elenco sbloccato, {n} voci' }),
	termsLocked: () => 'Elenco bloccato',
	termsAdded: ({ count }) =>
		plural(L, count, { one: 'Una voce aggiunta', other: '{n} voci aggiunte' }),
	termsAlreadyThere: () => 'Già nell\'elenco',
	termsRemoved: ({ count }) =>
		plural(L, count, { one: 'Una voce tolta', other: '{n} voci tolte' }),
	termsImportedAnnounce: ({ count }) =>
		plural(L, count, { one: 'Una voce importata. Elimina il file di origine.', other: '{n} voci importate. Elimina il file di origine.' }),
	termsExportedAnnounce: ({ count }) =>
		plural(L, count, { one: 'Una voce esportata, non cifrata', other: '{n} voci esportate, non cifrate' }),
	fromTermList: () => 'elenco',
	foundByTermList: () => 'l\'elenco termini dello studio',
	termsMatched: ({ matched, loaded }) => `Elenco termini: ${matched} su ${plural(L, loaded, { one: 'una voce', other: '{n} voci' })} trovate in questo documento.`,

	stepRestoreFile: () => 'Documento e chiave',
	restoreTitle: () => 'Rimetti i valori',
	restoreHint: () =>
		'Scegli ciò che è tornato dal modello, e il file chiave della pulizia che lo ha prodotto.',
	restoreDocument: () => 'Documento tornato dal modello',
	restoreChooseDocument: () => 'Scegli un documento',
	restoreKey: () => 'File chiave',
	restoreChooseKey: () => 'Scegli un file chiave',
	restorePassphrase: () => 'Passphrase',
	restoreNeedsDocument: () => 'Scegli il documento che è tornato.',
	restoreNeedsKey: () => 'Scegli il file chiave di quella pulizia.',
	restoreNeedsPassphrase: () => 'Scrivi la passphrase di quel file chiave.',
	restoreRun: () => 'Rimetti i valori',
	restoring: () => 'Rimetto i valori…',
	restoreAgain: () => 'Rimetti in un altro',

	restoreResultTitle: () => 'Cosa è tornato',
	restoredSummary: ({ values, occurrences }) =>
		`${values} ${values === 1 ? 'valore rimesso' : 'valori rimessi'}, in ` +
		`${occurrences} ${occurrences === 1 ? 'punto' : 'punti'}`,
	restoreNothingMatched: () =>
		'Nessun segnaposto di questo file chiave era nel documento.',
	restoreNotPresentTitle: () => 'Non in questo documento',
	restoreNotPresentHint: () =>
		'Erano nel file chiave e non in ciò che è tornato: di solito testo che il modello ha eliminato.',
	restoreUnknownTitle: () => 'Lasciati stare',
	restoreUnknownHint: () =>
		'Sembrano segnaposto e questo file chiave non li conosce. Indovinare quale ' +
		'valore intendessero metterebbe i dati sbagliati nel documento, quindi sono stati lasciati così.',
	restoreProblemsTitle: () => 'Non sono tornati',
	restoreVerified: () => 'Il documento è stato riaperto, e ogni valore è arrivato.',
	restoreIncomplete: ({ count }) =>
		`${count} ${count === 1 ? 'valore non è' : 'valori non sono'} tornato. ` +
		'Il documento è stato scritto comunque: ciò che manca è visibile dentro.',
	restoreCaveatsTitle: () => 'Cosa rimettere i valori non fa',

	announceRestored: ({ count }) =>
		`Finito. ${count} ${count === 1 ? 'valore rimesso' : 'valori rimessi'}.`,
	announceRestoredWithProblems: ({ count }) =>
		`Finito, ma ${count} ${count === 1 ? 'valore non è' : 'valori non sono'} tornato.`,

	entity: {
		PERSON: () => 'Persona',
		ORGANISATION: () => 'Azienda',
		LOCATION: () => 'Luogo',
		ADDRESS: () => 'Indirizzo',
		EMAIL: () => 'Email',
		PHONE: () => 'Telefono',
		IBAN: () => 'IBAN',
		CREDIT_CARD: () => 'Carta',
		NATIONAL_ID: () => 'Numero nazionale',
		TAX_ID: () => 'Numero fiscale',
		VAT_ID: () => 'Numero IVA',
		COMPANY_ID: () => "Numero d'impresa",
		IP_ADDRESS: () => 'Indirizzo IP',
		MAC_ADDRESS: () => 'Indirizzo MAC',
		URL: () => 'Indirizzo web',
		DATE: () => 'Data',
		JOB_TITLE: () => 'Ruolo',
		AGE: () => 'Età',
		POSTCODE: () => 'CAP',
		OTHER: () => 'Tuo'
	},

	action: {
		redact: () => 'verrà rimosso',
		surrogate: () => 'verrà sostituito',
		report: () => 'segnalato, non rimosso',
		keep: () => 'lasciato invariato'
	},
	hiddenKind: {
		metadata: () => 'Proprietà del documento (autore, ultimo editor, date, titolo)',
		'extended-metadata': () => 'Proprietà estese (azienda, modello, tempo di modifica)',
		'custom-properties': () => 'Proprietà personalizzate',
		'xmp-metadata': () => 'Metadati XMP',
		'titles-of-parts': () => 'Titolo salvato in copia nelle proprietà',
		'hyperlink-cache': () => 'Copia nascosta degli indirizzi dei link',
		'page-thumbnail': () => 'Miniatura della prima pagina',
		'custom-xml-store': () => 'Dati dietro i campi del modulo',
		'printer-settings': () => 'Impostazioni della stampante',
		'macro-project': () => 'Macro',
		'data-connections': () => 'Connessioni a dati esterni',
		comments: () => 'Commenti',
		'comment-anchors': () => 'Segni dei commenti nel testo',
		'comment-ids': () => 'Identificativi dei commenti',
		'comment-metadata': () => 'Dati aggiuntivi dei commenti',
		'comment-shapes': () => 'Riquadri dei commenti',
		'comment-threading': () => 'Risposte ai commenti',
		'commenter-directory': () => 'Elenco di chi ha commentato',
		'revision-markup': () => 'Modifiche di formattazione registrate, con l\'autore',
		'revision-save-ids': () => 'Tracce delle sessioni di modifica',
		'revision-save-id-table': () => 'Registro delle sessioni di modifica',
		'tracked-deletions': () => 'Testo cancellato con le revisioni attive',
		'tracked-insertions': () => 'Testo inserito con le revisioni attive (accettato, autore e data tolti)',
		'hidden-cells': () => 'Righe e colonne nascoste (contenuto ripulito)',
		'hidden-sheet': () => 'Fogli nascosti',
		'hidden-slide': () => 'Diapositive nascoste',
		'offscreen-shape': () => 'Oggetti fuori dalla diapositiva',
		'pivot-cache': () => 'Copia dei dati delle tabelle pivot (ripulita)',
		'external-link-cache': () => 'Copia dei dati di file collegati (ripulita)',
		'image-metadata': () => 'Dati di fotocamera, autore e posizione nelle immagini',
		annotations: () => 'Annotazioni e note',
		'embedded-files': () => 'File allegati',
		'form-fields': () => 'Valori dei campi del modulo',
		'form-widgets': () => 'Campi del modulo',
		'optional-content-layers': () => 'Livelli nascosti (lasciati: da controllare a mano)',
		outline: () => 'Segnalibri'
	},

	region: {
		body: () => 'testo',
		header: () => 'intestazione',
		footer: () => 'piè di pagina',
		footnote: () => 'nota a piè di pagina',
		endnote: () => 'nota di chiusura',
		comment: () => 'commento',
		link: () => 'indirizzo di un link',
		metadata: () => 'proprietà del documento',
		sheet: ({ number }) => (number ? `foglio ${number}` : 'foglio'),
		chart: () => 'grafico',
		image: () => 'immagine',
		slide: ({ number }) => (number ? `diapositiva ${number}` : 'diapositiva'),
		notes: ({ number }) => (number ? `note della diapositiva ${number}` : 'note del relatore'),
		page: ({ number }) => (number ? `pagina ${number}` : 'pagina'),
		other: () => 'altra parte del file'
	}
} satisfies Messages;
