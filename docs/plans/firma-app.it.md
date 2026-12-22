# Firmare FreeDocs su macOS e Windows

Obiettivo: una persona scarica l'installer, lo apre, e l'app parte. Niente
"impossibile aprire, sviluppatore non identificato", niente `xattr -d
com.apple.quarantine`, niente "Windows ha protetto il PC → Ulteriori
informazioni → Esegui comunque".

> **Aggiornamento, 22 dicembre 2026.** Dalla 2.1.0 l'app macOS è firmata con un
> Developer ID e notarizzata (`sign_macos.py`), e Windows passa dallo Store con
> un pacchetto MSIX. Il resto di questa guida descrive lo stato di partenza e
> resta utile per il certificato Windows fuori dallo Store.

Stato al 17 dicembre 2026 (v2.0.0): **nulla è firmato**. Il repository non ha
secret, e `app.yml` non imposta di proposito nessuna variabile Apple (vedi il
commento sopra `tauri-action`: una variabile vuota viene letta come "firma" e la
build muore). Ogni release ha già un'**attestazione di build**
(`gh attestation verify`), che prova *da dove* viene un file ma non è una firma
del codice: macOS e Windows continuano ad avvisare.

> Cosa non è verificato qui. I prezzi e le regole di ammissione di Apple,
> Microsoft e delle CA cambiano; i punti marcati **[verificare]** vanno
> controllati sulla pagina ufficiale prima di pagare qualcosa. Nessuno dei
> passaggi sotto è stato eseguito su questo progetto.

---

## Le decisioni da prendere prima

| Domanda | Opzioni | Effetto |
|---|---|---|
| A nome di chi si firma? | persona fisica / società | È il nome che macOS e Windows mostrano all'utente. Una società richiede più verifiche (D-U-N-S per Apple, documenti societari per le CA). |
| Windows: Store o certificato? | Microsoft Store (MSIX) / certificato Authenticode / entrambi | Lo Store firma gratis e aggiorna da solo; un certificato serve per MSI/NSIS scaricati da GitHub e per Intune. |
| Dove vive la chiave? | solo CI / CI + Mac del maintainer | Più copie della chiave = più superficie. Consigliato: solo nei secret di GitHub per Apple, HSM cloud per Windows. |

La direzione già scelta (ottobre 2026) per Windows è **MSIX tramite Store**, con
l'installazione su un PC reale già superata con la 1.2.0. Questa guida la tiene
come strada principale e descrive il certificato come complemento per chi
scarica da GitHub.

---

## macOS

### Cosa serve

1. **Apple Developer Program** — 99 USD l'anno **[verificare]**.
   - Come società: serve un numero **D-U-N-S** (gratuito, da Dun & Bradstreet,
     qualche giorno di attesa) e una persona con autorità di firma per la
     società. Il nome mostrato sarà quello legale della società.
   - Come persona: più rapido, mostra nome e cognome.
2. Un Mac con Xcode Command Line Tools (`xcode-select --install`) per creare il
   certificato e fare la prima prova a mano.
3. Accesso a GitHub Settings → Secrets del repository.

Non serve il Mac App Store: è stato escluso (licenza AGPL di PyMuPDF e sandbox).
Si distribuisce fuori Store con **Developer ID** + **notarizzazione**.

### Passo 1 — Iscrizione

1. <https://developer.apple.com/programs/enroll/> con l'Apple ID che sarà del
   progetto (meglio uno dedicato, non quello personale di tutti i giorni).
2. Scegli *Individual* o *Organization*. Per Organization inserisci il D-U-N-S.
3. Paga, attendi l'approvazione (da ore a qualche giorno).
4. Annota il **Team ID** (10 caratteri) da Membership details.

### Passo 2 — Il certificato "Developer ID Application"

Sul Mac:

1. Accesso Portachiavi → Assistente Certificato → *Richiedi un certificato da
   un'autorità di certificazione…* → salva su disco (`CertificateSigningRequest.certSigningRequest`).
2. developer.apple.com → Certificates → **+** → **Developer ID Application** →
   carica il CSR → scarica `developerID_application.cer` → doppio clic (finisce
   nel Portachiavi).
3. Controlla:
   ```bash
   security find-identity -v -p codesigning
   # 1) ABCDEF… "Developer ID Application: Nome (TEAMID)"
   ```
   La stringa tra virgolette è l'**identità di firma**.
4. Esporta per la CI: Portachiavi → certificato + chiave privata → Esporta →
   `.p12` con una password robusta. Poi:
   ```bash
   base64 -i certificato.p12 | pbcopy     # va nel secret APPLE_CERTIFICATE
   ```
   Cancella il `.p12` dal disco dopo averlo messo nei secret.

Non serve "Developer ID Installer": quello è per i `.pkg`, noi facciamo `.dmg`.

### Passo 3 — La chiave per la notarizzazione

Consigliato: chiave API di App Store Connect (non scade con la password
dell'Apple ID e non chiede codici 2FA).

1. <https://appstoreconnect.apple.com> → Users and Access → Integrations →
   **App Store Connect API** → genera una chiave con ruolo *Developer*.
2. Annota **Issuer ID** e **Key ID**, scarica `AuthKey_XXXX.p8` (si scarica una
   volta sola).

Alternativa: Apple ID + password specifica per app (appleid.apple.com →
Sicurezza → Password specifiche per le app) + Team ID.

### Passo 4 — Il problema vero: il motore Python dentro l'app

Tauri firma l'eseguibile dell'app e il bundle (il codice del bundler firma
anche altri eseguibili che trova, ma con hardened runtime solo quelli che
considera eseguibili, e non è verificato che raggiunga ogni `.so` di una cartella
di risorse). Il nostro motore però è una
cartella PyInstaller da ~1.3 GB copiata in `Contents/Resources/freedocs-engine/`,
con centinaia di file Mach-O (`.so`, `.dylib`, l'eseguibile `freedocs-engine`,
torch). Per la notarizzazione **ogni** Mach-O deve essere:

- firmato con il certificato Developer ID,
- con *hardened runtime* (`--options runtime`),
- con timestamp sicuro (`--timestamp`).

Chi ha fatto la stessa cosa (Tauri + PyInstaller) riporta centinaia di errori
"not signed / no secure timestamp" al primo tentativo. Due accorgimenti:

1. **Firmare dall'interno verso l'esterno**, mai `codesign --deep`.
2. **Firmare il motore prima di `tauri build`**, in `engine/packaging/build.py`
   o in un passo nuovo di `app.yml` subito dopo la build del sidecar. La firma
   di un Mach-O è scritta nel file stesso, quindi la copia dentro l'`.app`
   la conserva; Tauri poi firma il bundle esterno.

Uno script di partenza (da mettere per esempio in
`app/packaging/sign_macos.py`, *additivo*: senza identità non fa nulla):

```bash
IDENTITY="Developer ID Application: Nome (TEAMID)"
ENT=app/src-tauri/entitlements.plist
ENGINE=engine/dist/freedocs-engine

# 1. tutte le librerie, dalle più profonde
find "$ENGINE" -type f \( -name '*.so' -o -name '*.dylib' \) -print0 |
  xargs -0 -n1 codesign --force --timestamp --options runtime \
    --sign "$IDENTITY"

# 2. gli altri Mach-O (eseguibili senza estensione)
find "$ENGINE" -type f -perm +111 -print0 |
  while IFS= read -r -d '' f; do
    file -b "$f" | grep -q Mach-O || continue
    codesign --force --timestamp --options runtime \
      --entitlements "$ENT" --sign "$IDENTITY" "$f"
  done

codesign --verify --strict --verbose=2 "$ENGINE/freedocs-engine"
```

**Entitlements** (`app/src-tauri/entitlements.plist`), da tenere al minimo e
allargare solo se l'app si rompe con l'hardened runtime:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <!-- PyInstaller e le librerie native di torch -->
  <key>com.apple.security.cs.allow-unsigned-executable-memory</key><true/>
  <!-- solo se il bootloader carica librerie non firmate da noi -->
  <key>com.apple.security.cs.disable-library-validation</key><true/>
</dict>
</plist>
```

Ogni entitlement in più è una protezione in meno: provarli uno per volta,
togliendo `disable-library-validation` se tutto è firmato con lo stesso Team.

**Rischio noto, da provare prima di toccare la CI:** Apple dice che il codice non
dovrebbe stare in `Contents/Resources`. Se la notarizzazione lo rifiuta per
questo, l'alternativa è spostare il motore in `Contents/MacOS` (o
`Contents/Frameworks`), il che tocca `locate()` in `src-tauri/src/engine.rs` e
`tauri.conf.json` — una modifica da fare *accanto* a quella attuale, non al
posto.

### Passo 5 — Configurare Tauri

In `app/src-tauri/tauri.conf.json`, sotto `bundle.macOS`:

```json
"macOS": {
  "minimumSystemVersion": "11.0",
  "entitlements": "entitlements.plist",
  "hardenedRuntime": true
}
```

`signingIdentity` può restare fuori: la CI lo passa per variabile.

### Passo 6 — Prima prova a mano, sul Mac

Prima di toccare la CI, una build firmata e notarizzata in locale:

```bash
export APPLE_SIGNING_IDENTITY="Developer ID Application: Nome (TEAMID)"
export APPLE_API_ISSUER=…            # Issuer ID
export APPLE_API_KEY=…               # Key ID
export APPLE_API_KEY_PATH=~/secure/AuthKey_XXXX.p8

python3 scripts/ci.py build          # sidecar, (firma del sidecar), bundle
```

Poi verifica come farebbe un utente:

```bash
APP=app/src-tauri/target/release/bundle/macos/FreeDocs.app
codesign --verify --deep --strict --verbose=2 "$APP"
spctl --assess --type execute --verbose "$APP"     # deve dire: accepted, Notarized Developer ID
xcrun stapler validate "$APP"
```

Se la notarizzazione fallisce, l'elenco preciso dei file sbagliati è qui:

```bash
xcrun notarytool history --key "$APPLE_API_KEY_PATH" --key-id "$APPLE_API_KEY" --issuer "$APPLE_API_ISSUER"
xcrun notarytool log <submission-id> --key … --key-id … --issuer …
```

La prova vera: copia il `.dmg` su un altro Mac (o scaricalo da un link, così
riceve l'attributo di quarantena), aprilo, trascina in Applicazioni, avvia. Deve
partire senza nessun avviso tranne il normale "scaricata da Internet, aprire?".

### Passo 7 — In CI

1. GitHub → Settings → Secrets and variables → Actions → **New repository secret**:

   | Secret | Contenuto |
   |---|---|
   | `APPLE_CERTIFICATE` | il `.p12` in base64 |
   | `APPLE_CERTIFICATE_PASSWORD` | la password del `.p12` |
   | `APPLE_SIGNING_IDENTITY` | `Developer ID Application: Nome (TEAMID)` |
   | `APPLE_API_ISSUER` | Issuer ID |
   | `APPLE_API_KEY` | Key ID |
   | `APPLE_API_KEY_P8` | il contenuto del file `.p8` |

2. In `app.yml`, **solo nel job macOS e solo quando i secret esistono**, scrivere
   il `.p8` su disco e passare le variabili a `tauri-action`. Il commento già
   presente lo dice: certificato e variabili si aggiungono insieme, perché una
   variabile vuota fa fallire la build.
3. Il job di macOS deve anche eseguire la firma del sidecar (passo 4) prima del
   bundle.
4. Lanciare `app.yml` a mano su un ramo (`workflow_dispatch`) prima di un tag,
   come per ogni rilascio.

### Costo e manutenzione macOS

- 99 USD l'anno; se l'iscrizione scade, le app già notarizzate continuano ad
  aprirsi, ma non se ne possono firmare di nuove.
- Il certificato Developer ID dura 5 anni.
- Una chiave compromessa si revoca da developer.apple.com; da quel momento le
  build firmate con quella chiave possono essere bloccate.

---

## Windows

### Cosa vede l'utente oggi e perché

Due controlli distinti:

- **Firma Authenticode** — dice chi ha pubblicato il file. Senza: "Autore
  sconosciuto".
- **SmartScreen** — dice se il file è *conosciuto*. Funziona per reputazione:
  anche un file firmato può mostrare "Windows ha protetto il PC" finché non ha
  abbastanza download. Dal 2024 neppure un certificato EV dà più reputazione
  immediata **[verificare]**.

Per questo la strada senza magheggi su Windows è lo **Store**, e il certificato
serve per chi scarica l'MSI/NSIS da GitHub o lo distribuisce con Intune.

### Strada A (consigliata) — Microsoft Store con MSIX

Lo Store firma il pacchetto con un certificato Microsoft: niente certificato da
comprare, niente SmartScreen, aggiornamenti automatici. È la strada scelta a
ottobre; il pacchetto MSIX è già stato provato su un PC reale.

1. **Account sviluppatore** — <https://developer.microsoft.com/store/register>.
   Da settembre 2025 è gratuito per le persone e da maggio 2026 anche per le
   società **[verificare]**. Una società si verifica con un account Microsoft
   Entra ID; una persona con documento e selfie.
2. **Riservare il nome** "FreeDocs" in Partner Center → Apps and games → New
   product → MSIX or PWA app.
3. Da Partner Center → Product identity copiare **Package/Identity/Name**,
   **Publisher** (`CN=…`) e **Publisher display name**: vanno nel manifest MSIX.
4. Sostituire lo spike (`app/packaging/msix_spike.ps1`) con
   `app/packaging/msix.py`, chiamato da `app.yml` dopo l'MSI, accanto e non al
   posto degli installer attuali.
5. Il pacchetto per lo Store **non** va firmato da noi: lo firma lo Store dopo la
   certificazione. Per provarlo in locale prima dell'invio serve una firma di
   test (certificato autofirmato con lo stesso `CN` del Publisher, installato
   in "Persone attendibili" sul PC di prova).
6. Caricare il `.msix` (o `.msixupload`) nella submission. Compilare la scheda
   dello Store: descrizione, screenshot (quelli del README vanno bene),
   privacy policy (basta una pagina che dica che nulla lascia il computer),
   fascia d'età.
7. Dichiarazione **runFullTrust**: un'app Tauri con un sidecar è un'app desktop
   completa, quindi la capability `runFullTrust` è necessaria e va motivata
   nella submission ("desktop app that runs a local document-processing engine").
8. La certificazione richiede da qualche ora a qualche giorno. Gli aggiornamenti
   successivi passano dalla stessa trafila.

Limite: il sidecar con torch rende il pacchetto grande; verificare il limite di
dimensione dello Store per i pacchetti MSIX **[verificare]**.

### Strada B — Certificato Authenticode per MSI/NSIS da GitHub

Serve se si vuole che il download diretto da GitHub mostri un editore e, nel
tempo, superi SmartScreen. Dal giugno 2023 la chiave privata di un certificato
di code signing deve stare su hardware (token USB o HSM cloud): non esiste più
il `.pfx` da mettere in un secret.

Opzioni, dalla più semplice per una CI:

1. **Azure Artifact Signing** (ex Trusted Signing) — circa 10 USD al mese,
   integrato con GitHub Actions. **Oggi accetta solo società di USA, Canada, UE
   e Regno Unito, con almeno tre anni di storia fiscale verificabile; le persone
   solo in USA e Canada.** Una società svizzera probabilmente non è ammessa:
   controllare la pagina dei prerequisiti prima di aprire una sottoscrizione.
   Non funziona con sottoscrizioni Azure gratuite o di prova.
2. **Certificato OV su HSM cloud** — SSL.com eSigner, DigiCert KeyLocker,
   Sectigo, GlobalSign. Qualche centinaio di franchi l'anno più eventuale costo
   per firma **[verificare]**. Funziona da GitHub Actions con il tool del
   fornitore.
3. **Certum Open Source Code Signing** — economico, pensato per progetti open
   source, ma la chiave sta su smart card o nel loro cloud SimplySign; la CI
   è più scomoda **[verificare]**.

Una volta scelto il fornitore:

1. Acquisto e validazione (società: estratto del registro di commercio,
   telefono verificabile; persona: documento). Da qualche giorno a due
   settimane.
2. **Cosa firmare**, nell'ordine:
   - `freedocs-engine.exe` e le DLL del motore PyInstaller,
   - `bin/tesseract.exe` e le sue DLL (estratte da UB Mannheim: le firmiamo noi
     solo se non lo sono già — controllare con `signtool verify /pa`),
   - `FreeDocs.exe` (lo fa Tauri),
   - l'`.msi` e il setup NSIS (lo fa Tauri).
3. **Tauri**: in `tauri.conf.json` → `bundle.windows.signCommand`, il comando
   del fornitore con `%1` al posto del file. Tauri lo chiama per l'eseguibile e
   per ogni installer. Esempio con Artifact Signing:
   ```json
   "windows": {
     "signCommand": "trusted-signing-cli -e https://weu.codesigning.azure.net -a <account> -c <profilo> %1"
   }
   ```
   Il sidecar va firmato in un passo precedente (come per macOS): il motore è
   dichiarato come `resources`, non come `externalBin`, e non è affatto detto
   che Tauri firmi gli eseguibili dentro una cartella di risorse
   **[verificare con `signtool verify` sulla prima build]**.
4. **Timestamp sempre** (`/tr <url> /td sha256`): senza, la firma diventa
   invalida alla scadenza del certificato.
5. Verifica:
   ```powershell
   signtool verify /pa /v FreeDocs_2.x.y_x64_en-US.msi
   Get-AuthenticodeSignature .\FreeDocs.exe
   ```
6. Intune: `app/packaging/intune.py` incapsula l'MSI così com'è; un MSI firmato
   non cambia nulla per Intune, tranne che il nome dell'editore compare.

**SmartScreen dopo la firma**: la reputazione si accumula con i download dello
stesso certificato. Le prime release firmate possono ancora mostrare l'avviso,
con il nome dell'editore invece di "sconosciuto". Inviare l'installer a
<https://www.microsoft.com/wdsi/filesubmission> come "software developer" può
accelerare.

---

## Ordine consigliato

1. **Apple**: iscrizione (attesa D-U-N-S se società) → certificato → prova
   locale firmata e notarizzata → solo allora la CI.
2. **Windows Store**: account Partner Center → `msix.py` nella CI → prima
   submission.
3. **Windows certificato** (facoltativo): decidere il fornitore dopo aver
   verificato l'ammissibilità per Artifact Signing.
4. Aggiornare `docs/packaging.md` (oggi dice "Nothing is signed") e il README
   ("no signed release yet") nelle quattro lingue, solo quando una release
   firmata esiste davvero.

## Cosa resta da non rompere

- **Aggiungere, non sostituire**: gli installer non firmati attuali restano
  finché quelli firmati non sono stati provati su una macchina pulita.
- I secret di firma **non** vanno nei job delle pull request: `app.yml` gira solo
  su `main`, tag `v*` e dispatch manuale, e deve restare così.
- Il `.p12`, il `.p8` e qualsiasi chiave non entrano mai nel repository, né in
  un log: il repository è pubblico.

## Fonti consultate

- Apple: Developer ID e notarizzazione — <https://developer.apple.com/developer-id/>
- Tauri, firma macOS (codice del bundler) — <https://docs.rs/crate/tauri-bundler/2.9.2/source/src/bundle/macos/sign.rs>
- Tauri + PyInstaller, notarizzazione dall'interno verso l'esterno — <https://timetobuildbob.github.io/blog/four-prs-to-sign-one-app>
- Codice nidificato e `Contents/Resources` — <https://developer.apple.com/forums/thread/768535>
- Azure Artifact Signing, FAQ — <https://learn.microsoft.com/en-us/azure/artifact-signing/faq>
- Azure Artifact Signing, paesi ammessi — <https://learn.microsoft.com/en-us/answers/questions/2243504/trusted-signing-for-other-countries>
- Store gratuito per le società (maggio 2026) — <https://blogs.windows.com/windowsdeveloper/2026/05/07/publish-to-microsoft-store-as-a-company-now-with-free-registration-and-faster-onboarding/>
- Store gratuito per le persone (settembre 2025) — <https://blogs.windows.com/windowsdeveloper/2025/09/10/free-developer-registration-for-individual-developers-on-microsoft-store/>
