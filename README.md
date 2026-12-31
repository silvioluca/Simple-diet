# Simple Diet

Web app (PWA installabile) per tracciare **calorie, proteine, carboidrati e grassi**
giorno per giorno, più ricette, la propria dieta su una o più settimane e misure corporee.

- **Zero build step** — HTML + CSS + JavaScript ES module serviti così come sono.
- **Firebase** — Auth con Google (accesso limitato a email autorizzate) + Firestore.
- **Ricerca alimenti** — tabella locale di alimenti sfusi + Open Food Facts per i confezionati.
- **iPad first** — barra laterale su iPad, schede in basso su telefono, bersagli di almeno
  44 px, safe-area insets, swipe orizzontale per cambiare giorno. Il tema è sempre chiaro.

## Sezioni

| Sezione | Contenuto |
|---|---|
| **Riepilogo** | Frase del giorno, calorie e macro su scala con intervallo di riferimento (±10%), percorso del peso, obiettivi della settimana, avvisi, grafici kcal e macro a 14 giorni, trend peso. Pulsante `+` per registrare subito un pasto |
| **Pasti** | Diario per 6 slot (colazione → dopo cena). Pulsante `+` flottante che indovina il pasto dall'ora. Ricerca unificata, barcode, inserimento manuale, import del piano del giorno |
| **Ricette** | Due pannelli. *Le mie ricette*: ingredienti + porzioni → kcal e macro per porzione, riutilizzabili nei suggerimenti. *Idee*: 71 ricette dietetiche pronte, filtrabili per ingrediente e per tipo, da aggiungere al diario regolando la grammatura |
| **Dieta** | *La mia dieta*: una o più settimane che si alternano, copia di giorni e settimane, import/export. Sotto, sei diete mensili pronte con foto |
| **Allenamento** | Seduta del giorno ricavata dall'obiettivo (forza, resistenza o recupero), obiettivi giornalieri (allenamento, passi, mobilità), settimana, consigli legati ai dati, livello, luogo e giorni |
| **Misure** | Peso, massa grassa, petto, vita, fianchi, braccio, coscia, collo. BMI, rapporto vita/fianchi, delta 7 e 30 giorni, grafico per metrica, storico |
| **Obiettivi** | Peso obiettivo diviso in tappe, obiettivi settimanali regolabili (diario, proteine, calorie), prossimi traguardi e traguardi raggiunti |
| **Profilo** (topbar) | Dati personali (BMR Mifflin-St Jeor → TDEE), obiettivi giornalieri automatici o manuali, account Google, uscita |

## Obiettivi e traguardi

La logica sta in [progress.js](public/js/progress.js), senza accesso a rete o DOM; le frasi
in [encourage.js](public/js/encourage.js). Regole:

- tutto si ricava da diario e pesate, niente punti o livelli;
- per le calorie conta stare **dentro** l'intervallo, mai "meno è meglio";
- un traguardo raggiunto resta raggiunto, anche se poi il peso oscilla;
- in discesa non si può scegliere un peso obiettivo sotto un BMI di 18,5;
- le frasi riconoscono quello che è stato fatto e non rimproverano.

## Allenamento

La logica sta in [training.js](public/js/training.js), senza accesso a rete o DOM. La
direzione (perdere, mantenere, aumentare) viene dal peso obiettivo o, se manca, dal tipo di
percorso del profilo. Almeno due sedute di forza a settimana in ogni caso; dai 65 anni, con
BMI da 35 in su o sottopeso le proposte sono più prudenti. Le calorie bruciate non si
aggiungono al diario: sono già nel fabbisogno.

## Consigli in Pasti

[nutrition.js](public/js/nutrition.js) confronta diario, dieta e obiettivi: il
prossimo pasto previsto e a quante calorie porta, proteine e verdura che mancano, equilibrio
della settimana (pesce, legumi, carni rosse, salumi). Riconosce i piani vegetariani, vegani e
chetogenici e non propone alimenti che escludono. Sono indicazioni automatiche, non una visita.

## Faccine

[reactions.js](public/js/reactions.js): `react('pasto')` fa salire una faccina quando si
aggiunge o si completa qualcosa. Non parte su eliminazioni, annullamenti e correzioni.

## Frase d'apertura

[splash.js](public/js/splash.js) mostra una frase a tutto schermo a ogni apertura, e dopo
un'ora in secondo piano. Resta il tempo di leggerla mentre l'app si carica dietro, poi si
dissolve; un tocco la salta. Le frasi sono in cima al file.

## Installazione su iPad

Pulsante **Installa** nell'app, oppure in Safari: **Condividi → Aggiungi alla schermata
Home**. L'app si apre a schermo intero e parte anche senza rete, se è già stata aperta una
volta online.

Per l'app installata va usato **Firebase Hosting**, dall'indirizzo
`https://simple-diet-4fca2.firebaseapp.com` (con `.web.app` Google blocca l'accesso): da GitHub Pages il login con Google
funziona solo nella scheda di Safari (vedi il commento su `authDomain` in
[config.js](public/js/config.js)).

## Diete mensili

[monthly-diets.js](public/js/data/monthly-diets.js) definisce sei impostazioni alimentari.
Ognuna è una **settimana tipo** che si ripete per il mese, con la ripartizione dei
macronutrienti consigliata:

| Dieta | Ripartizione | Media |
|---|---|---|
| Mediterranea | C 50% · P 20% · G 30% | ~1500 kcal/giorno |
| Vegetariana | C 50% · P 20% · G 30% | ~1500 kcal/giorno |
| Proteica | C 35% · P 35% · G 30% | ~1800 kcal/giorno |
| Vegana | C 50% · P 18% · G 32% | ~1900 kcal/giorno |
| Chetogenica | C 8% · P 22% · G 70% | ~2000 kcal/giorno |
| Low carb | C 22% · P 32% · G 46% | ~1750 kcal/giorno |

Le ripartizioni dichiarate sono verificate contro il menù reale: un test calcola i
macronutrienti effettivi della settimana e segnala gli scostamenti oltre pochi punti,
perché è la ripartizione dichiarata a generare gli obiettivi quando si applica la dieta.

Come per le idee ricette, **gli alimenti citano i nomi della tabella e le macro non sono
duplicate**: si calcolano da `foods-base.js`. Applicandone una si aggiunge o si sostituisce una
settimana di *La mia dieta* e, opzionalmente, si ricalcolano gli obiettivi mantenendo le *proprie* calorie:
il piano è un modello, il fabbisogno resta personale.

## Layout

La pagina non scorre mai: scorre solo `<main>`. Serve a tenere ferma la barra di
navigazione in basso — su Safari mobile un elemento `position: fixed` si sposta quando la
barra degli strumenti del browser si comprime allo scroll.

| Larghezza | Navigazione |
|---|---|
| fino a 743 px | schede in basso |
| 744–1099 px (iPad verticale) | colonna di 96 px, icona e nome |
| da 1100 px (iPad orizzontale) | colonna di 224 px |

Su iPad la tastiera a schermo passa **sopra** la pagina senza ridurla:
[keyboard.js](public/js/keyboard.js) accorcia app e finestre all'area visibile e riporta in
vista il campo in uso.

## Velocità e dati

- **Dati**: [store.js](public/js/store.js) tiene in memoria una copia di diario (35 giorni),
  misure, ricette e profilo, aggiornata da ascoltatori Firestore. Le sezioni si disegnano
  subito da lì; le novità dal server arrivano dopo e ridisegnano la pagina, mai mentre si
  scrive o con una finestra aperta. I salvataggi non attendono il server.
- **Accesso**: su Safari l'SDK carica un riquadro di Google prima di ripristinare la
  sessione. Chi ha già effettuato l'accesso parte senza (vedi
  [firebase-init.js](public/js/firebase-init.js)).
- **File**: il [service worker](public/sw.js) parte dalla copia sul dispositivo e la aggiorna
  in sottofondo. Dopo un rilascio la versione nuova si vede dal **secondo** avvio. Un file JS
  nuovo va aggiunto all'elenco in `sw.js` e ai `modulepreload` di `index.html`.

## Ricerca alimenti

Tre sorgenti, interrogate insieme:

1. **Ricette dell'utente** — locali, immediate.
2. **[Tabella alimenti base](public/js/data/foods-base.js)** — oltre 2000 voci in 18 categorie:
   frutta, verdura, carne, pesce, latticini, cereali, legumi, frutta secca, condimenti,
   dolci, bevande, spezie, integratori **e piatti composti** (pasta al ragù, lasagne,
   risotto, parmigiana, minestrone, fast food…). Valori per 100 g da tabelle di
   composizione CREA/USDA. Locale: istantanea, funziona offline, nessun rate limit.
   I piatti della cucina mediterranea stanno in [dishes.js](public/js/data/dishes.js) come
   **ingredienti e dosi**, e gli abbinamenti (pollo con broccoli, farro con ceci…) in
   [combos.js](public/js/data/combos.js): calorie e macro si calcolano da lì e dal peso del piatto pronto.
   La ricerca ignora singolare e plurale ("zucchina gratinata" trova "Zucchine gratinate").
3. **Open Food Facts** — prodotti confezionati con codice a barre.

Le prime due rispondono sempre. Open Food Facts risponde spesso `503` sulla ricerca
full-text (limite di ~10 richieste al minuto per IP; l'host mondiale è quasi sempre
sovraccarico e l'endpoint `search.openfoodfacts.org` non esiste più): quando succede i
risultati locali restano visibili e compare un avviso discreto, invece di far fallire
tutta la ricerca.

## Aggiunta e quantità

Dall'elenco si aggiunge in due modi: **+** registra subito la quantità proposta, il nome apre
la scelta. La finestra resta aperta fino a *Fine*, con il conto di ciò che si è aggiunto e
*Annulla l'ultimo*. Se il pasto è vuoto, *Come ieri* ripete quello del giorno prima.

Oltre ai grammi un alimento si misura in **pezzi**, **porzioni**, **tazze** (250 ml),
**bicchieri** (200 ml), tazzine e bicchierini. Mandorle e olive si contano
a pezzi, il latte si propone in tazza, acqua e succhi nel bicchiere; i prodotti di Open Food Facts venduti a ml si leggono in ml.

- [measures.js](public/js/data/measures.js): peso di un pezzo e recipiente delle bevande, in
  gran parte dal progetto Fit-with-science. Sono pesi medi.
- [portions.js](public/js/portions.js): quali misure ha un alimento, quale proporre, i testi.
- [amount.js](public/js/amount.js): il selettore, usato anche da piano, ricette e idee.
- [foodpicker.js](public/js/foodpicker.js): la finestra di ricerca.

Si salvano sempre i **grammi**; la misura (`measure: { k, g }`) serve solo a riscriverla. Le voci
senza misura restano in grammi. L'ultima quantità usata si ripropone la volta dopo.

## Idee ricette

[recipe-ideas.js](public/js/data/recipe-ideas.js) contiene 71 ricette dietetiche italiane
con grammature esatte. **Gli ingredienti citano i nomi della tabella alimenti e le macro
non sono duplicate**: vengono calcolate da lì, quindi non possono divergere. Un test
verifica che ogni ingrediente sia risolvibile.

Perché una collezione locale e non un sito:

| Fonte | Perché no |
|---|---|
| TheMealDB | Nessun dato nutrizionale; quantità in testo libero ("1 cup") → macro non calcolabili |
| Spoonacular, Edamam | Richiedono una API key, che nel JS di una PWA sarebbe pubblica; quota sul piano gratuito |
| Siti di ricette | CORS chiuso: il browser non può leggerli |

La ricerca copre nome, ingredienti e tag, quindi i filtri restano pochi: sei tagli
rapidi (proteica, vegetariana, vegana, low carb, veloce, meal prep). Aprendo una scheda
si vedono ingredienti, procedimento e macro; la si aggiunge al diario scegliendo il pasto
e regolando porzioni o grammi, con scorciatoie da ½ a 2 porzioni.

### Copertine e foto

Ogni idea ha una **copertina generata**: un'icona al tratto su fondo chiaro.

Sopra può esserci una **foto vera**. Le foto non si scaricano a runtime: si risolvono una
volta sola con [scripts/fetch-pexels.mjs](scripts/fetch-pexels.mjs) e finiscono in
`IDEA_PHOTOS` dentro [recipe-ideas.js](public/js/data/recipe-ideas.js). Così la chiave API
non entra mai nel codice servito al browser e non c'è nessuna chiamata di rete in più.

```bash
PEXELS_API_KEY=la_tua_chiave node scripts/fetch-pexels.mjs        # risolve e scrive
PEXELS_API_KEY=la_tua_chiave node scripts/fetch-pexels.mjs --dry  # solo anteprima
```

Chiave gratuita su [pexels.com/api](https://www.pexels.com/api/), senza carta di credito.
Lo script è rilanciabile: riscrive il blocco senza toccare il resto del file.

Se una foto manca o smette di rispondere, l'immagine viene rimossa e riaffiora la
copertina generata: nessun riquadro rotto.

Le ricette create dall'utente non passano da Pexels — servirebbe la chiave nel browser.
Hanno una **copertina dedotta automaticamente**: l'icona della categoria dell'ingrediente
che pesa di più (ignorando olio e spezie, presenti quasi ovunque). In alternativa si incolla l'indirizzo di un'immagine nell'editor.

**Perché non Google Immagini:** non esiste un'API pubblica. Lo scraping è bloccato da CORS
e vietato dai termini d'uso; *Custom Search JSON API* richiede una chiave che nel JS di
una PWA sarebbe pubblica, ha 100 query al giorno gratis e restituisce hotlink a immagini
protette di siti terzi. Le fonti CC senza chiave (Openverse, Wikimedia) sono state
provate: su 51 piatti ne risolvono 24 e la metà sono immagini sbagliate.

## La mia dieta: una o più settimane

La sezione Dieta si apre con *La mia dieta*, fino a 12 settimane. Si alternano: ogni lunedì
tocca alla successiva, finite tutte si ricomincia. *Usala adesso* mette in corso quella aperta.
Pasti e consigli usano sempre la settimana in corso nella data scelta. La logica sta in
[weeks.js](public/js/weeks.js).

Una settimana si aggiunge copiando quella aperta, vuota, da file o da una dieta mensile. Quando
la dieta non è vuota, import e diete mensili chiedono se aggiungere in coda o sostituire.

### Import

**Dieta → Importa** accetta CSV, JSON o testo incollato, anche più file insieme (uno per
settimana, in ordine di nome). Una riga per alimento:

```
[settimana,] giorno, pasto, alimento, grammi [, kcal_100g, proteine_100g, carboidrati_100g, grassi_100g]
```

La settimana può stare nella prima colonna (`2`, `sett. 2`) o su una riga a sé (`Settimana 2`).
Le colonne nutrizionali sono facoltative: se mancano, i valori vengono cercati per nome
nella tabella alimenti base. Giorni e pasti sono riconosciuti anche abbreviati
(`lun`, `martedi`, `merenda`…) e i separatori ammessi sono `,` `;` `|` e tab.
**Scarica modello CSV** genera un file di esempio già compilato.

> Da un sito web: seleziona la tabella, copiala e incollala. Il browser **non** può
> scaricare direttamente pagine di altri domini — la Same-Origin Policy lo impedisce
> e nessun sito di diete abilita CORS.

## Setup

### 1. Progetto Firebase

1. [console.firebase.google.com](https://console.firebase.google.com) → **Aggiungi progetto**.
2. **Build → Authentication → Sign-in method → Google**: abilita.
3. **Build → Firestore Database → Crea database** in modalità produzione.
4. **Impostazioni progetto → Le tue app → Web (`</>`)**: registra l'app e copia `firebaseConfig`.

### 2. Configurazione

In [public/js/config.js](public/js/config.js): incolla `firebaseConfig` e metti le email
autorizzate in `ALLOWED_EMAILS`.

**Le stesse email vanno replicate nelle regole Firestore**: `config.js` nasconde solo
l'interfaccia, le regole sono ciò che protegge davvero i dati. Regole minime:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function allowed() {
      return request.auth != null
        && request.auth.token.email_verified == true
        && request.auth.token.email in ['tua@email.com'];
    }
    match /users/{uid} {
      allow read, write: if allowed() && request.auth.uid == uid;
      match /{sub=**} { allow read, write: if allowed() && request.auth.uid == uid; }
    }
    match /{document=**} { allow read, write: if false; }
  }
}
```

> La chiave `apiKey` in `config.js` è pubblica per design in Firebase web: non è un
> segreto ed è corretto committarla. La protezione sono le regole.

### 3. Sviluppo locale

```bash
node dev-server.mjs        # http://localhost:5000, nessuna dipendenza
```

Oppure, con firebase-tools installato:

```bash
npm install -g firebase-tools
firebase login
firebase serve
```

> Aprire `index.html` da file system **non** funziona: gli ES module richiedono `http://`.

### 4. Deploy su GitHub Pages

Il workflow [.github/workflows/pages.yml](.github/workflows/pages.yml) pubblica `public/`
a ogni push su `main`. Da abilitare una volta sola:

1. **Settings → Pages → Build and deployment → Source: GitHub Actions**
2. **Console Firebase → Authentication → Settings → Authorized domains → Aggiungi dominio**:
   `silvioluca.github.io` — senza questo il login con Google viene rifiutato.
3. **Console Firebase → Firestore → Regole**: incolla [firestore.rules](firestore.rules)
   e pubblica.

Il sito esce su `https://<utente>.github.io/<repo>/`, cioè in una **sottocartella**: per
questo tutti i percorsi dell'app sono relativi (`css/style.css`, non `/css/style.css`) e
il manifest usa `"scope": "./"`. Funziona identico servito dalla radice.

> ⚠️ Un sito su GitHub Pages è **pubblico**. `apiKey` e `projectId` Firebase sono nel
> JavaScript e quindi visibili: `ALLOWED_EMAILS` in `config.js` nasconde solo l'interfaccia.
> Le regole Firestore sono l'unica cosa che protegge davvero i dati. Pubblicale prima
> di rendere raggiungibile il sito.

### 5. Deploy su Firebase Hosting

```bash
firebase deploy
```

`firebase.json` referenzia `firestore.rules` e `firestore.indexes.json`: entrambi devono
esistere, altrimenti il deploy fallisce.

## Struttura dati Firestore

```
users/{uid}
  profile  { sex, birthDate, heightCm, weightKg, activity, goal, proteinPerKg, fatPercent }
  targets  { kcal, protein, carbs, fat, auto }
  goals    { weight: { id, start, startDate, target } | null, weekly: { diary, protein, kcal } }
  milestones { id: { d: data, t: titolo, s: visto } }
  training { level: 1-3, place: "casa" | "palestra", days: [1..7] }
  diet     { weeks: [ { "1".."7": [ { slot, name, grams, measure, per100 } ] } ],   // 1 = lunedì
             start }                        // lunedì della settimana 1; `plan` è il formato precedente

users/{uid}/entries/{id}
  { date: "YYYY-MM-DD", slot, name, brand, code, grams, measure: { k, g },
    per100: { kcal, protein, carbs, fat },
    totals: { kcal, protein, carbs, fat }, createdAt }

users/{uid}/recipes/{id}
  { name, servings, ingredients: [ { name, grams, per100 } ],
    totalGrams, totals, per100, updatedAt }

users/{uid}/measures/{YYYY-MM-DD}
  { date, weight, bodyFat, chest, waist, hips, arm, thigh, neck, note, updatedAt }

users/{uid}/workouts/{YYYY-MM-DD}
  { date, session, items: { id: fatto }, type, title, minutes, steps, mobility, updatedAt }

users/{uid}/foods/{barcode|slug}
  { name, brand, code, image, servingG, liquid, per100, lastUsed,   // alimenti recenti
    last: { giorno|mattina: { g, k, u } } }                         // ultima quantità: grammi, misura, grammi per unità
```

Serve un indice composto su `entries` (`date` + `createdAt`): è dichiarato in
[firestore.indexes.json](firestore.indexes.json) e viene creato da `firebase deploy`,
oppure dal link che Firestore stampa in console al primo utilizzo.

## Note

- Ogni account Google ha il proprio `users/{uid}`: i diari sono **separati**, non condivisi.
- I valori di Open Food Facts vengono dalle etichette caricate dagli utenti: possono
  mancare o essere errati. I prodotti senza dati nutrizionali sono filtrati dai risultati.
- La tabella alimenti base riporta valori medi: variano con varietà, taglio e cottura.
  Carne e pesce sono cotti ([cooked.js](public/js/data/cooked.js)); pasta, cereali e legumi
  hanno sia il peso a secco sia la voce cotta.
- La scansione del barcode dalla fotocamera non è disponibile: Safari non implementa
  `BarcodeDetector`. Il codice si inserisce a mano.
- Il calcolo del fabbisogno è una stima statistica, non un parere medico.
