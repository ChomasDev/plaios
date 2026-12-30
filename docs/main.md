# PLAIOS da Main

[Avvio e installazione](how-to-run.md) · [Guida del generatore](../developer-guide/guide/00-generator.md) · [Contratti](../core/src/domain/index.ts) · [Regole ESLint](../tooling/eslint-plaios/README.md)

## Prova in cinque minuti

Dopo `pnpm install --frozen-lockfile` e `pnpm build`, esegui `pnpm demo:main` dalla radice. Apri l’indirizzo stampato nel terminale. La demo usa un modello deterministico, dati inventati e un database temporaneo. Non usa i tuoi account. Con `pnpm demo:main --check` completa anche l’approvazione sul profilo di prova, verifica il risultato e si chiude.

1. Nella pagina iniziale scrivi “Organizza un viaggio a Lisbona”: vedi l’agente e i suoi tre subagenti al lavoro. In **Liste personali** ci sono tre cose da comprare. In Chat prova “Mostra la lista Spesa” e “Che ore sono?”.
2. In **Mission Control** il primo controllo ha trovato i tre elementi. Il secondo aspetta il permesso di leggere il budget.
3. In **Approvazioni** verifica l’operazione `agent-budget.read` e approvala una volta. La missione ritenta quel passo e controlla che il limite sia 5 USD. In **Notifiche Demo** trovi l’esito. Se neghi l’operazione il controllo non viene eseguito.
4. In **Canvas** ispeziona il suggerimento del momento. Con **App**, in alto, apri il riepilogo giornaliero in una finestra e trascinala dove vuoi. Dalla pagina di un’app le icone in alto portano ai preferiti e alle impostazioni. La demo limita le azioni disponibili.
5. Con Ctrl+C chiudi la demo. I suoi record vengono rimossi. Per conservare i tuoi dati crea un [profilo separato](how-to-run.md#local-profile).

## Le sei parti dell’agente

| Funzione | Come usarla | Limite da conoscere |
| --- | --- | --- |
| [Missioni](../packages/missions/README.md) | Definisci obiettivo, scadenza, operazioni consentite e risultato atteso. Segui tentativi, osservazioni e dipendenze in Main. | Un passo ha successo solo se la verifica passa. I tentativi sono limitati. Una scrittura non ripetibile con esito incerto richiede una decisione. |
| [Apprendimento](../packages/skill-learning/README.md) | Il plugin raccoglie sequenze riuscite e correzioni. Rivedi la versione proposta, attivala, votala, sospendila o torna a quella precedente. | La procedura è un suggerimento testuale. Non installa codice e non concede permessi. |
| [Instradamento](../packages/jev-orchestrator/README.md) | Ora e data locali possono essere risolte senza modello. Una lettura univoca di Home Assistant può saltare la classificazione. Per richieste brevi si può selezionare un secondo modello economico. | Il catalogo è ristretto quando ci sono almeno 24 strumenti. Il router può recuperare un candidato escluso. Il modello standard resta disponibile se manca quello economico. |
| [Memoria](../packages/project-brain/README.md) | **Project Brain** separa progetti e argomenti, note e promemoria condizionali. Il [grafo](../packages/memory-graph/README.md) divide i documenti lunghi in passaggi e rinforza i risultati selezionati. | Un promemoria contestuale si attiva quando arriva una richiesta pertinente. Per un orario usa uno scheduler. Le associazioni richiedono lo stesso proprietario alle due estremità. |
| [Eventi](../packages/events-local/README.md) | Un plugin dichiara `events`, si iscrive a tipi specifici e si disiscrive quando viene chiuso. L’host emette gli esiti di turni e strumenti. | Il bus è locale al processo. Un evento può svegliare un worker. Lo stato che deve sopravvivere ai riavvii va salvato prima nel database. |
| [Plugin](../developer-guide/guide/05-plugins.md) | Le dieci funzioni sotto combinano gli stessi contratti. Ogni pannello può esporre un riepilogo leggero e una pagina completa. | Una capability può chiamare un’altra capability solo attraverso il catalogo autorizzato dell’host. |

## I dieci plugin

| In Main | Esempio pratico |
| --- | --- |
| [Mission Control](../packages/missions) | Avvisami quando la lista Spesa sarà vuota. |
| [Daily Briefing](../packages/daily-briefing) | Leggi ora i punti importanti dai riepiloghi privati o scegli un orario e un fuso. La pianificazione parte disattivata. |
| [Project Brain](../packages/project-brain) | Nel progetto Atlas ricorda di controllare il piano di ripristino quando parliamo di una release candidate. |
| [GitHub Guardian](../packages/github-guardian) | Segui i workflow di un repository, rileva errori e recuperi e prepara una richiesta di revisione. |
| [Research Watch](../packages/research-watch) | Salva una ricerca e confronta le fonti con il controllo precedente. Serve la capacità `web.search`. Gli esempi includono [Perplexity Search](../packages/action-perplexity-search) disattivato. Configura `PERPLEXITY_API_KEY` e attivalo da Main per usarlo. |
| [Creator Studio](../packages/creator-studio) | Organizza serie, episodi e bozze. Le integrazioni facoltative passano dal catalogo. |
| [Personal CRM](../packages/personal-crm) | Conserva contatti, ultime interazioni e prossimi passi in privato. |
| [Agent Budget](../packages/agent-budget) | Leggi chiamate, token e ritardi. Configura le tariffe per modello e due soglie mensili. Le stime non sono fatture. Le soglie avvisano senza bloccare il modello. |
| [Night Reflection](../packages/night-reflection) | Rivedi le evidenze e approva le note da salvare in memoria. |
| [Approval Center](../packages/approval-center) | Approva una singola chiamata o negala. Il permesso scade e vale solo per proprietario, versione, strumento e argomenti corrispondenti. |

Un’approvazione concede un permesso. In una conversazione ripeti la richiesta con gli stessi parametri. Una missione in attesa può riprovare al ricevimento dell’evento. La schermata mostra un’impronta e non svela i valori privati. Se non riconosci l’operazione, rifiutala. Per notifiche programmate scegli un canale di uscita funzionante. Gli esempi tengono [Cron Scheduler](../packages/cronjob) e [Pattern Predictor](../packages/pattern-predictor) disattivati finché non configuri destinatario, canale e fuso orario. La pagina web aperta in una conversazione non è una casella per notifiche in background.

## Una home e più pannelli

- `/#main` mostra gli agenti al lavoro con i loro subagenti, le cose da fare e le novità. In basso scrivi un compito: i suggerimenti compaiono mentre scrivi, Tab li accetta. Apri un agente per vederne attività e log, o per fermarlo.
- **App** (⌘K) elenca i plugin. Ognuno si apre in una finestra che puoi spostare, ridimensionare o portare fuori dal browser con **Apri in una finestra**. Lo stesso vale per i subagenti in chat e per la voce, che continua a parlare anche fuori dalla pagina.
- Il pulsante in basso a destra apre la voce. Con [Voce dal vivo](../packages/voice-live/README.md) è una conversazione, e può aprire le app accanto a sé.
- Un componente lento o guasto non blocca gli altri. `GET /api/main` usa l’italiano, `?locale=en` la lingua di base.
- Gli orari di approvazioni, eventi e contatti usano il fuso del dispositivo. Per le nuove schede usa il [campo temporale del riepilogo](../developer-guide/guide/25-main-directory.md) con un istante preciso e un testo di riserva.
- `/#main/input%3Amissions` apre la pagina dentro PLAIOS. `/#plugin/input%3Amissions` offre una pagina dedicata. L’identificatore è sempre l’`instanceId` codificato per l’URL.
- **Impostazioni → Componenti →** un componente **→ Versione, porta e riavvio** attiva un collegamento dedicato. L’esempio assegna 3210 alle missioni. Svuota il campo per disattivarlo. Una porta occupata non sostituisce la configurazione valida. Il listener di loopback ospita un frame o reindirizza a Main. `/health` controlla il listener. Le API rimangono su Main. Il servizio di ricezione schermi è separato.
- `/#canvas` conserva suggerimenti e viste cercati in quel momento. `/#chat` apre la conversazione. Le schede Main non inizializzano i bridge di amministrazione degli altri plugin.

## Scegliere lo schermo dal canale di ingresso

In **Schermi** abbina un ricevitore con il codice temporaneo. Le credenziali del ricevitore sono diverse da quelle di Main. Il modello può proporre il contenuto della scheda attraverso `show_on_screen`. Il destinatario si ricava dal canale e dal dispositivo di origine e dall’eventuale stanza. In assenza di una corrispondenza univoca non avviene l’invio. Il servizio attende una ricevuta prima di confermare la visualizzazione.

| Da dove parli | Profilo da abbinare | Ricevitore |
| --- | --- | --- |
| Chat web del Mac o chat incorporata in Desktop | `web` con `mac` | PLAIOS Desktop, **Settings → Display**, oppure [ricevitore web](../packages/output-video/receiver/README.md) |
| Input nativo del Mac | `desktop` con `mac` | Stesso client. L’abbinamento per i comandi sul Mac resta separato. |
| Echo Dot del salotto | `voice-echo` e stanza `salotto` | TV condivisa nel launcher Focus. Configura [Voice Echo](../packages/voice-echo/README.md) con Wyoming e `VOICE_ECHO_ROOM=salotto`. Chiedi esplicitamente “Mostramelo sulla TV”. |
| Sessione [Voice Live](../packages/voice-live/README.md) | `voice-live` con `iphone`, `rayban-meta` o `even-g2` | Ricevitore Safari o app web in primo piano sull’iPhone. Seleziona il profilo della sessione. |

Il profilo degli occhiali è una scelta dell’utente. Il contenuto appare sull’iPhone. L’integrazione non rileva da sola quale paio indossi e non disegna sulle lenti. Il launcher deve essere attivo e abbinato. L’adattatore Echo presuppone un dispositivo già configurato con il trasporto previsto. Una TV condivisa rifiuta l’ospite. L’uscita vocale o testuale resta disponibile se lo schermo è assente.

Di default il [servizio schermi](../packages/output-video/README.md) ascolta su `127.0.0.1:4788`. Per gli altri dispositivi usa un endpoint HTTPS privato dedicato e imposta `publicUrl`. Non esporre le API di Main al ricevitore. Le origini di immagini e video vanno autorizzate esplicitamente. Revoca gli schermi inutilizzati da Main.

## Conversazioni e file

[WhatsApp](../packages/whatsapp/README.md) usa una sola sessione per ingresso, uscita e azione di invio. Puoi disattivare `whatsapp.action` e continuare a rispondere nella chat di origine. Configura l’identità e la sessione sull’ingresso. Quando ci sono più dispositivi, indica `inputInstance` sugli altri due ruoli. Agli ospiti sono vietate le operazioni private, le approvazioni e gli schermi. La modalità ospiti è disattivata all’origine.

In chat puoi allegare fino a dieci file, 25 MiB ciascuno e 50 MiB in totale. Il modello riceve immagini e brevi testi. Un tool con `attachments.read` può ottenere copie delle immagini del turno del proprietario, indicizzate da `attachment:1`. La conferma per un’operazione protetta vale solo per gli stessi argomenti e le stesse immagini nello stesso ordine. Quando approvi, PLAIOS esegue la richiesta da solo e continua nella stessa chat. Fanno eccezione le richieste con immagini: dopo «Solo questa volta» ripetile e riallega le immagini.

Le [raccolte](../developer-guide/guide/29-assets.md) usano `AssetLibrary`. L’operatore assegna `assetNamespace` direttamente sul componente. Per i lavori lunghi usa `AssetJobs` con un riferimento durevole al lavoro. `ArtifactPublisher` restituisce collegamenti privati a Main per aprire o scaricare il risultato. Disattivare il componente ne interrompe la disponibilità. Il servizio schermi ha un’autorizzazione separata. Il token amministrativo rimane sull’host.

## Confini e manutenzione

Il [contratto pubblico](../developer-guide/guide/30-injection.md) vive in `@plaios/core/domain`. Il manifest dichiara `required` e `optional`. L’host fornisce solo le operazioni del contratto, separa i namespace del database, media ogni esecuzione e revoca i riferimenti al riavvio. I plugin non importano altri plugin, non registrano strumenti né interrogano le API di gestione. I servizi di infrastruttura sono il punto di composizione. Il bus non trasporta oggetti di servizio, segreti o conversazioni.

ESLint e l’host condividono l’elenco delle librerie PLAIOS ammesse. Il controllo vale anche se un pacchetto non è ancora installato. I plugin non possono spostare logica in uno script escluso dai controlli e importarlo tramite un alias. Il ricevitore web rientra nel lint. Per la mappa integrata, la preparazione e l’installazione del pacchetto confrontano ogni file della distribuzione con [l’inventario verificato](../tooling/release/README.md#updating-the-bundled-viewer).

`pnpm pack:main` applica la configurazione ESLint della radice prima di creare il rilascio. Errori, avvisi o un manifest escluso interrompono l’operazione. Durante la creazione e di nuovo in `pnpm stage:main`, PLAIOS controlla anche le dipendenze dichiarate e il JavaScript distribuito, compreso quello del ricevitore. Solo la classe dichiarata per il ruolo `env` può accedere a `process.env`. Il resto del pacchetto riceve la vista dei servizi prevista dal proprio ruolo.

I pannelli dichiarano le librerie esterne tra le dipendenze. Main individua gli ingressi web dei componenti attivi e prepara le librerie prima che tu apra il pannello. Per il grafo questo evita di ricaricare Main al primo passaggio tra le viste 2D e 3D. Nessun bridge dati viene inizializzato da questa scansione.

Il codice Node e le pagine React installate sono codice fidato. I controlli statici e quelli in esecuzione proteggono le interfacce del sistema. Condividere processo e origine web non offre l’isolamento di un sistema operativo. Valuta il codice generato e prova le nuove versioni in un profilo separato senza accesso ai segreti. La [guida ai confini](../developer-guide/guide/37-boundaries.md) distingue garanzie e limiti.

Dentro prompt, descrizioni ed esempi usa indirizzi come `https://display.example`. Inserisci quelli reali nel profilo privato. `plaios/no-private-endpoints` controlla gli indirizzi interni scritti nel codice. `plaios/valid-manifest` controlla anche descrizioni e valori predefiniti. Le regole si applicano ai sorgenti dei plugin, lasciando all’operatore la configurazione della propria rete.

Un plugin richiede le singole variabili con `config[].env` o `environmentKeys`. Se è presente una sorgente di ambiente, l’host ne rispetta anche le chiavi mancanti. Le variabili `PLAIOS_ADMIN_*` restano all’host. La regola `plaios/explicit-environment` verifica gli accessi a `process.env` e l’ambiente dei processi figli. La [guida ai processi](../developer-guide/guide/19-env.md) include un esempio. Gli adattatori dei modelli, la mappa, SSH e la CLI passano solo i valori necessari.

Da `@plaios/action-cli` 0.4.0, l’assenza di `mode` seleziona `allowlist`. Nella 0.3.0 selezionava `full`. Controlla [le modalità di esecuzione](../packages/action-cli/README.md) prima di aggiornare. L’amministrazione web usa un profilo singolo. Tieni separati directory, cronologia e database di amministratori diversi.

Per un’istanza già in uso verifica i pacchetti privati e la [compatibilità del grafo](../packages/memory-graph/COMPATIBILITY.md) prima di pianificare la migrazione. Conserva gli ID delle istanze e del proprietario. La configurazione e gli archivi locali sono privati, inclusi file delle immagini e database SQLite. Segui la procedura di [verifica e ripristino](how-to-run.md#upgrade).

Quando un turno utilizza più modelli, [Agent Budget](../packages/agent-budget/README.md) applica le tariffe ai rispettivi consumi. I turni con conteggi o tariffe incompleti restano fuori dal costo aggregato. Puoi leggere la copertura e i token conosciuti, anche quando il giudizio di System 1 non restituisce i conteggi.

## Come preparare il punto 7

Il [capitolo generator](../developer-guide/guide/00-generator.md) è leggibile da un agente attraverso `read_developer_guide({"chapter":"generator"})`. La [skill del repository](../.claude/skills/create-plaios-plugin/SKILL.md) descrive il flusso. Il generatore automatico resta un passo successivo.

1. Cerca il contratto o lo strumento esistente. Descrivi proprietario, chiamante, effetti, dati conservati e prove di riuscita.
2. Scegli il minimo insieme di interfacce. `MainContributor` e `CanvasContributor` sono contributi facoltativi. Evita dipendenze dirette, cast del servizio e scorciatoie HTTP. Se un’operazione manca davvero, progetta prima il contratto e la vista ristretta fornita dall’host.
3. Genera lo scheletro, implementa il contratto, aggiungi il pannello, la documentazione dello strumento, test del servizio e una prova di composizione. Aggiorna l’indice delle interfacce e le due versioni del pacchetto.
4. Per ogni errore riconoscibile dal sorgente aggiungi un caso accettato e uno rifiutato alle [regole ESLint](../tooling/eslint-plaios). Se dipende da identità, stato, concorrenza o durata dei servizi scrivi invece un test dell’host. Esegui i controlli documentati prima della distribuzione.
5. Prova gli archivi in una cartella nuova. Per il rilascio del workspace usa `pnpm pack:main artifacts/my-release --lock`. Ogni installazione da quel pacchetto verifica anche il file delle dipendenze esterne prima di installarle. Non dare al generatore credenziali di pubblicazione, installazione o approvazione solo perché sa produrre un pacchetto.
