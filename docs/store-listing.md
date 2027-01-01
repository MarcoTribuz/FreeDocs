# The Microsoft Store listing

What goes into Partner Center for FreeDocs, field by field, so a submission is
copied rather than rewritten. The package itself is built by
`app/packaging/msix.py` (see `docs/packaging.md`); this file is everything around
it. Store ID `9PNK20F8CRV9`.

**Windows is signed through the Store and nowhere else** (decided 20 December
2026). The `.msi` and NSIS installers on the release page stay unsigned: a code
signing certificate for an individual costs a yearly fee, its key can no longer
be exported to a CI secret, and SmartScreen still warns until the certificate
has earned a reputation. The Store signs the package itself, and Intune can
deploy the Store app.

The app is live since 1 January 2027: <https://apps.microsoft.com/detail/9PNK20F8CRV9>.

**Every submission is made by hand in Partner Center.** Microsoft's `msstore`
CLI signs in as an Entra ID application, and this account, registered as an
Individual, offers no way to add one: its User management page lists users only
(tried 20 December 2026). So at each release, download the `.msix` from the
`freedocs-msix` artifact of the tag's `app.yml` run, upload it, write "What's
new" in the four listings and press Submit. The Store then updates the
installed copies by itself.

## Pricing and availability

| Field | Value |
|---|---|
| Markets | All |
| Visibility | Public |
| Pricing | Free |
| Free trial | No |

## Properties

| Field | Value |
|---|---|
| Category | Productivity |
| Subcategory | none |
| Privacy policy URL | `https://github.com/MarcoTribuz/FreeDocs/blob/main/PRIVACY.md` |
| Website | `https://github.com/MarcoTribuz/FreeDocs` |
| Support contact | `https://github.com/MarcoTribuz/FreeDocs/issues` |
| Product declarations | none of the boxes apply; leave "depends on non-Microsoft drivers or NT services" unticked |
| Minimum hardware | memory 8 GB, recommended 16 GB |

The memory figures are an estimate: the model and torch take about 2 GB while a
document is read, and measured figures should replace them when someone has
them. Disk: the package plus about 1.2 GB of model weights downloaded on first
use.

## Age ratings (IARC questionnaire)

Category **Utility, productivity, communication or other**. Every answer is no:
no violence, sexual content, gambling, drugs or bad language; users do not
interact with each other or share content through the app; it does not share
the user's location; it sells nothing digital; it has no unrestricted internet
access (the only download is the model). Expected result: 3+ / Everyone.

## Restricted capability: `runFullTrust`

Partner Center asks why the package declares it. Text to paste:

> FreeDocs is a desktop application (Tauri) that starts a local document-processing
> engine as a child process and reads and writes the documents the user chooses
> anywhere on disk. The engine is a bundled Python program with native libraries
> (PDF, Office, OCR with Tesseract, and a local language model) that cannot run
> inside an app container. Nothing is sent over the network: the engine refuses
> outbound connections while it processes a document.

## Store listing

One listing per language. English is required, and the app's interface is in
the same four languages, so all four are worth filling in.

Screenshots, the same in every language (the app shows English in them): the four
in `docs/images/store/`, in the order of their names, 1584×991, PNG.

**They must show a Windows window.** The first submission used the README's
pictures, taken on a Mac, and was refused on 23 December 2026 under policy
10.1.1.3. The `store-screenshots` workflow takes new ones of a published release
on a Windows runner; run it when the window's look changes.

### English (en-us)

**Product name:** FreeDocs

**Short description**

Take the confidential data out of a document before an AI ever sees it. PDF,
Word, Excel, PowerPoint and scans, redacted on your own computer.

**Description**

FreeDocs removes names, addresses, account numbers, tax and company identifiers
and other confidential data from documents, so they can be handed to an AI
service without handing over the data.

It edits the document itself, in its own format: a Word file comes back as a
Word file, a PDF as a PDF with the text really gone, not covered by a black box.
Then it opens what it wrote, extracts it again, hidden parts included, and refuses
to write the file if a single redacted value is still in it.

Everything happens on this computer. There is no account, no cloud service, no
API key and no telemetry, and the engine refuses outbound connections while it
works. Nobody sits between you and the AI model, so no one else becomes a
processor of your documents.

• Review every finding in the document before anything is removed, keep what
  should stay, and add what was missed.
• Identifiers are confirmed by their checksum for twelve European countries,
  including Switzerland, Italy, Germany, France and the United Kingdom.
• Names and organisations are found by a language model that reads Italian,
  German, French and English.
• Hidden content is handled too: comments, tracked changes, metadata, embedded
  files.
• Scanned PDFs are read with OCR and the values are redacted in the image.
• Optional: an encrypted key file to put the original values back into the AI's
  answer, and a firm-wide list of terms to always remove.

The first time a document is checked for names, FreeDocs downloads its language
model (about 1.2 GB). After that it works offline.

FreeDocs is free and open source (AGPL-3.0). It reduces the confidential data in a
document; it does not guarantee that none is left, and every report says what was
not checked.

**What's new in this version:** see `CHANGELOG.md` for the release being
submitted; one or two sentences, no list.

**Product features** (one per line, up to 200 characters each)

- Redacts PDF, Word, Excel, PowerPoint, plain text and scanned PDFs in their own format
- Re-opens every output and refuses to write it if a redacted value survived
- Runs entirely on your computer: no account, no cloud, no telemetry
- Review every finding in the document before it is removed
- Checksum-confirmed identifiers for twelve European countries
- Finds names and organisations in Italian, German, French and English
- Removes hidden content: comments, tracked changes, metadata
- Optional encrypted key file to restore the original values later
- Interface in English, Italian, German and French

**Search terms** (seven at most)

redact, anonymize, PDF redaction, GDPR, confidential, AI privacy, data masking

**Copyright and trademark info:** © 2026 Marco Tribuzio

**Additional license terms:** GNU Affero General Public License v3.0 or later,
`https://github.com/MarcoTribuz/FreeDocs/blob/main/LICENSE`

**Developed by:** Marco Tribuzio

### Italiano (it-it)

**Descrizione breve**

Togli i dati riservati da un documento prima che lo veda un'intelligenza
artificiale. PDF, Word, Excel, PowerPoint e scansioni, oscurati sul tuo computer.

**Descrizione**

FreeDocs rimuove nomi, indirizzi, numeri di conto, codici fiscali, numeri di
partita IVA e altri dati riservati dai documenti, così puoi darli a un servizio
di intelligenza artificiale senza consegnare anche i dati.

Modifica il documento stesso, nel suo formato: un file Word torna come file Word,
un PDF come PDF con il testo davvero eliminato, non coperto da un rettangolo nero.
Poi riapre quello che ha scritto, lo estrae di nuovo, parti nascoste comprese, e
si rifiuta di scrivere il file se anche un solo valore oscurato è ancora lì.

Tutto avviene su questo computer. Nessun account, nessun servizio cloud, nessuna
chiave API e nessuna telemetria, e mentre lavora il motore rifiuta le connessioni
verso l'esterno. Tra te e il modello di intelligenza artificiale non c'è nessuno,
quindi nessun altro diventa responsabile del trattamento dei tuoi documenti.

• Controlli ogni valore trovato nel documento prima che venga rimosso, tieni
  quello che deve restare e aggiungi quello che manca.
• Gli identificativi sono confermati dalla cifra di controllo per dodici paesi
  europei, tra cui Svizzera, Italia, Germania, Francia e Regno Unito.
• Nomi e organizzazioni sono trovati da un modello linguistico che legge
  italiano, tedesco, francese e inglese.
• Anche il contenuto nascosto: commenti, revisioni, metadati, file incorporati.
• I PDF scansionati sono letti con l'OCR e i valori oscurati nell'immagine.
• Facoltativi: un file chiave cifrato per rimettere i valori originali nella
  risposta dell'AI, e un elenco di termini da togliere sempre.

La prima volta che un documento viene controllato per i nomi, FreeDocs scarica il
suo modello linguistico (circa 1,2 GB). Da lì in poi funziona offline.

FreeDocs è gratuito e open source (AGPL-3.0). Riduce i dati riservati in un
documento; non garantisce che non ne resti nessuno, e ogni rapporto dice cosa non
è stato controllato.

**Funzionalità**

- Oscura PDF, Word, Excel, PowerPoint, testo e PDF scansionati, nel loro formato
- Riapre ogni file prodotto e si rifiuta di scriverlo se un valore è rimasto
- Funziona solo sul tuo computer: nessun account, nessun cloud, nessuna telemetria
- Controlli ogni valore trovato nel documento prima che venga rimosso
- Identificativi confermati dalla cifra di controllo per dodici paesi europei
- Trova nomi e organizzazioni in italiano, tedesco, francese e inglese
- Rimuove il contenuto nascosto: commenti, revisioni, metadati
- File chiave cifrato facoltativo per ripristinare i valori originali
- Interfaccia in italiano, inglese, tedesco e francese

**Termini di ricerca**

anonimizzare, oscurare PDF, GDPR, dati riservati, privacy AI, redazione, mascheramento dati

### Deutsch (de-de)

**Kurzbeschreibung**

Vertrauliche Daten aus einem Dokument entfernen, bevor eine KI es sieht. PDF,
Word, Excel, PowerPoint und Scans, geschwärzt auf dem eigenen Computer.

**Beschreibung**

FreeDocs entfernt Namen, Adressen, Kontonummern, Steuer- und
Unternehmensnummern und andere vertrauliche Daten aus Dokumenten, damit sie an
einen KI-Dienst gegeben werden können, ohne die Daten mitzugeben.

Es bearbeitet das Dokument selbst, in seinem eigenen Format: Eine Word-Datei
kommt als Word-Datei zurück, ein PDF als PDF, in dem der Text wirklich entfernt
und nicht schwarz überdeckt ist. Danach öffnet es das Ergebnis, extrahiert es
erneut, auch die versteckten Teile, und schreibt die Datei nicht, wenn auch nur
ein geschwärzter Wert noch darin steht.

Alles geschieht auf diesem Computer. Kein Konto, kein Cloud-Dienst, kein
API-Schlüssel und keine Telemetrie, und die Engine verweigert während der Arbeit
Verbindungen nach aussen. Zwischen Ihnen und dem KI-Modell steht niemand, also
wird auch niemand zum Auftragsverarbeiter Ihrer Dokumente.

• Jeden Fund im Dokument prüfen, bevor etwas entfernt wird, behalten, was bleiben
  soll, und ergänzen, was fehlt.
• Kennnummern werden für zwölf europäische Länder über ihre Prüfziffer bestätigt,
  darunter die Schweiz, Deutschland, Österreich, Italien und Frankreich.
• Namen und Organisationen findet ein Sprachmodell, das Deutsch, Italienisch,
  Französisch und Englisch liest.
• Auch versteckte Inhalte: Kommentare, Änderungsverfolgung, Metadaten,
  eingebettete Dateien.
• Gescannte PDFs werden per OCR gelesen und die Werte im Bild geschwärzt.
• Optional: eine verschlüsselte Schlüsseldatei, um die Originalwerte in die
  Antwort der KI zurückzusetzen, und eine Liste von Begriffen, die immer entfernt
  werden.

Beim ersten Prüfen eines Dokuments auf Namen lädt FreeDocs sein Sprachmodell
herunter (etwa 1,2 GB). Danach funktioniert es offline.

FreeDocs ist kostenlos und Open Source (AGPL-3.0). Es verringert die
vertraulichen Daten in einem Dokument; es garantiert nicht, dass keine übrig
bleiben, und jeder Bericht nennt, was nicht geprüft wurde.

**Funktionen**

- Schwärzt PDF, Word, Excel, PowerPoint, Text und gescannte PDFs im eigenen Format
- Öffnet jede Ausgabe erneut und schreibt sie nicht, wenn ein Wert übrig blieb
- Läuft nur auf Ihrem Computer: kein Konto, keine Cloud, keine Telemetrie
- Jeden Fund im Dokument prüfen, bevor er entfernt wird
- Über die Prüfziffer bestätigte Kennnummern für zwölf europäische Länder
- Findet Namen und Organisationen auf Deutsch, Italienisch, Französisch und Englisch
- Entfernt versteckte Inhalte: Kommentare, Änderungen, Metadaten
- Optionale verschlüsselte Schlüsseldatei, um die Originalwerte wiederherzustellen
- Oberfläche auf Deutsch, Englisch, Italienisch und Französisch

**Suchbegriffe**

schwärzen, anonymisieren, PDF schwärzen, DSGVO, vertraulich, KI Datenschutz, Datenmaskierung

### Français (fr-fr)

**Description courte**

Retirez les données confidentielles d'un document avant qu'une IA ne le voie.
PDF, Word, Excel, PowerPoint et numérisations, caviardés sur votre ordinateur.

**Description**

FreeDocs retire les noms, adresses, numéros de compte, identifiants fiscaux et
d'entreprise et autres données confidentielles des documents, pour qu'ils
puissent être confiés à un service d'IA sans confier les données.

Il modifie le document lui-même, dans son format : un fichier Word revient en
fichier Word, un PDF en PDF dont le texte est vraiment supprimé, pas masqué par
un rectangle noir. Ensuite il rouvre ce qu'il a écrit, l'extrait à nouveau, parties
cachées comprises, et refuse d'écrire le fichier si une seule valeur caviardée y
figure encore.

Tout se passe sur cet ordinateur. Pas de compte, pas de service cloud, pas de clé
API et pas de télémétrie, et le moteur refuse les connexions sortantes pendant
qu'il travaille. Personne ne se tient entre vous et le modèle d'IA, donc personne
d'autre ne devient sous-traitant de vos documents.

• Vérifiez chaque élément trouvé dans le document avant toute suppression, gardez
  ce qui doit rester et ajoutez ce qui manque.
• Les identifiants sont confirmés par leur clé de contrôle pour douze pays
  européens, dont la Suisse, la France, la Belgique, l'Italie et l'Allemagne.
• Les noms et les organisations sont trouvés par un modèle de langue qui lit le
  français, l'italien, l'allemand et l'anglais.
• Le contenu caché aussi : commentaires, suivi des modifications, métadonnées,
  fichiers incorporés.
• Les PDF numérisés sont lus par OCR et les valeurs caviardées dans l'image.
• En option : un fichier de clés chiffré pour remettre les valeurs d'origine dans
  la réponse de l'IA, et une liste de termes à toujours retirer.

La première fois qu'un document est vérifié pour les noms, FreeDocs télécharge
son modèle de langue (environ 1,2 Go). Ensuite il fonctionne hors ligne.

FreeDocs est gratuit et open source (AGPL-3.0). Il réduit les données
confidentielles d'un document ; il ne garantit pas qu'il n'en reste aucune, et
chaque rapport indique ce qui n'a pas été vérifié.

**Fonctionnalités**

- Caviarde PDF, Word, Excel, PowerPoint, texte et PDF numérisés dans leur format
- Rouvre chaque fichier produit et refuse de l'écrire si une valeur a survécu
- Fonctionne uniquement sur votre ordinateur : pas de compte, pas de cloud, pas de télémétrie
- Vérifiez chaque élément trouvé dans le document avant sa suppression
- Identifiants confirmés par clé de contrôle pour douze pays européens
- Trouve les noms et organisations en français, italien, allemand et anglais
- Retire le contenu caché : commentaires, modifications, métadonnées
- Fichier de clés chiffré en option pour restaurer les valeurs d'origine
- Interface en français, anglais, italien et allemand

**Termes de recherche**

caviarder, anonymiser, caviardage PDF, RGPD, confidentiel, IA confidentialité, masquage

## Submission checklist

1. Packages: upload `FreeDocs_<version>_x64.msix` from the `freedocs-msix`
   artifact of the release run. Not the `-test.msix`: that one is signed with a
   throwaway certificate and the Store refuses it.
2. Device families: Windows 10/11 Desktop only.
3. Properties, age ratings and the four listings above.
4. Submission options → restricted capabilities: paste the `runFullTrust` text.
5. Notes for certification: "No account or sign-in is needed. Add any PDF, Word
   or Excel file, press 'Review what was found', then 'Scrub one file'. The first
   document downloads a 1.2 GB language model, so allow a few minutes for it."
6. Submit. Certification takes from a few hours to a few days.
