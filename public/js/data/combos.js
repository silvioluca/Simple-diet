// ---------------------------------------------------------------------------
// Abbinamenti: gli stessi pochi gesti di cucina applicati a ingredienti diversi
// ("pollo con broccoli", "pasta con zucchine e gamberi", "farro con ceci").
//
// Ogni gruppo produce righe nello stesso formato di dishes.js, quindi anche qui
// calorie e macro si calcolano dalle dosi. Un abbinamento già scritto a mano in
// dishes.js o nella tabella vince su quello generato (vedi foods-base.js).
//
// Nelle dosi il primo numero di ogni ingrediente è a crudo, per una teglia o
// una padella da due porzioni; per i primi e le colazioni, per una porzione.
// ---------------------------------------------------------------------------

const rows = (list, make) => list.map(make);
const cross = (a, b, make) => a.flatMap((x) => b.map((y) => make(x, y)));
const grams = (ingredients) =>
  ingredients.split(' + ').reduce((sum, p) => sum + Number(p.slice(p.lastIndexOf(' ') + 1)), 0);

/** Riga con il peso finito ricavato dal crudo: `yieldRatio` 0.78 = si perde il 22%. */
const dish = (name, serving, ingredients, yieldRatio = 1, water = 0) => [
  name,
  serving,
  Math.round(grams(ingredients) * yieldRatio + water),
  ingredients
];

// ---------- Verdure per metodo di cottura ----------

// [nome, desinenza, dose]
const VEG = [
  ['Zucchine', 'e', 'Zucchine 400'],
  ['Melanzane', 'e', 'Melanzane 400'],
  ['Peperoni', 'i', 'Peperoni 400'],
  ['Carote', 'e', 'Carote 400'],
  ['Zucca', 'a', 'Zucca 400'],
  ['Cavolfiore', 'o', 'Cavolfiore 400'],
  ['Broccoli', 'i', 'Broccoli 400'],
  ['Finocchi', 'i', 'Finocchio 400'],
  ['Asparagi', 'i', 'Asparagi 400'],
  ['Carciofi', 'i', 'Carciofi 380'],
  ['Fagiolini', 'i', 'Fagiolini 400'],
  ['Spinaci', 'i', 'Spinaci 450'],
  ['Bietole', 'e', 'Bietola 450'],
  ['Verza', 'a', 'Verza 420'],
  ['Cavolo nero', 'o', 'Cavolo nero 400'],
  ['Cavolini di Bruxelles', 'i', 'Cavolini di Bruxelles 400'],
  ['Porri', 'i', 'Porro 400'],
  ['Funghi', 'i', 'Funghi 400'],
  ['Radicchio', 'o', 'Radicchio 400'],
  ['Piselli', 'i', 'Piselli 350'],
  ['Cime di rapa', 'e', 'Cime di rapa 450'],
  ['Taccole', 'e', 'Taccole 400'],
  ['Topinambur', 'i', 'Topinambur 400'],
  ['Barbabietole', 'e', 'Barbabietola rossa 400']
];
const LEAFY = new Set(['Spinaci', 'Bietole', 'Piselli', 'Cime di rapa', 'Cavolo nero', 'Verza']);
const NOT_STEAMED = new Set(['Melanzane', 'Peperoni', 'Radicchio', 'Funghi']);

const vegetables = [
  ...rows(VEG.filter(([n]) => !NOT_STEAMED.has(n)), ([n, , d]) => dish(`${n} al vapore`, 200, d, 0.92)),
  ...rows(VEG.filter(([n]) => !NOT_STEAMED.has(n)), ([n, e, d]) => dish(`${n} less${e} con olio`, 200, `${d} + Olio 14`, 0.92)),
  ...rows(VEG.filter(([n]) => !LEAFY.has(n)), ([n, , d]) => dish(`${n} al forno`, 200, `${d} + Olio 16`, 0.72)),
  ...rows(VEG, ([n, e, d]) => dish(`${n} gratinat${e}`, 200, `${d} + Pangrattato 30 + Parmigiano 20 + Olio 18`, 0.75)),
  ...rows(VEG, ([n, , d]) => dish(`${n} in padella`, 200, `${d} + Olio 18 + Aglio 3`, 0.78)),
  ...rows(VEG.filter(([n]) => n !== 'Barbabietole'), ([n, , d]) =>
    dish(`${n} al pomodoro`, 220, `${d} + Passata 140 + Cipolla 30 + Olio 16`, 0.8)
  )
];

// ---------- Secondi con contorno ----------

const PROTEINS = [
  ['Pollo', 'Pollo 350'],
  ['Tacchino', 'Tacchino 350'],
  ['Straccetti di manzo', 'Manzo magro (c) 350'],
  ['Vitello', 'Vitello (c) 350'],
  ['Filetto di maiale', 'Filetto di maiale 350'],
  ['Salsiccia', 'Salsiccia 250'],
  ['Merluzzo', 'Merluzzo 380'],
  ['Salmone', 'Salmone (c) 320'],
  ['Orata', 'Orata (c) 360'],
  ['Branzino', 'Branzino (c) 360'],
  ['Pesce spada', 'Pesce spada 360'],
  ['Tonno fresco', 'Tonno fresco (c) 340'],
  ['Gamberi', 'Gamberi (c) 320'],
  ['Calamari', 'Calamari (c) 380'],
  ['Seppie', 'Seppia 380'],
  ['Uova', 'Uovo 220'],
  ['Tofu', 'Tofu 300']
];
const SIDES = [
  ['zucchine', 'Zucchine 280'],
  ['broccoli', 'Broccoli 280'],
  ['peperoni', 'Peperoni 280'],
  ['asparagi', 'Asparagi 260'],
  ['spinaci', 'Spinaci 280'],
  ['funghi', 'Funghi 260'],
  ['carciofi', 'Carciofi 260'],
  ['patate', 'Patate 320'],
  ['pomodorini', 'Pomodorini 220'],
  ['verdure miste', 'Zucchine 120 + Peperoni 90 + Carote 80']
];

const mains = cross(PROTEINS, SIDES, ([p, dose], [s, side]) =>
  dish(`${p} con ${s}`, 270, `${dose} + ${side} + Olio 16`, 0.78)
);

// ---------- Primi ----------

const PASTA_VEG = [
  ['zucchine', 'Zucchine 100'],
  ['melanzane', 'Melanzane 100'],
  ['broccoli', 'Broccoli 110'],
  ['asparagi', 'Asparagi 100'],
  ['carciofi', 'Carciofi 90'],
  ['funghi', 'Funghi 100'],
  ['zucca', 'Zucca 120'],
  ['peperoni', 'Peperoni 100'],
  ['pomodorini', 'Pomodorini 110'],
  ['spinaci', 'Spinaci 110']
];
const PASTA_PLUS = [
  ['gamberi', 'Gamberi (c) 70'],
  ['salmone', 'Salmone (c) 50'],
  ['tonno', 'Tonno 50'],
  ['vongole', 'Vongole (c) 60'],
  ['pesce spada', 'Pesce spada 60'],
  ['salsiccia', 'Salsiccia 40'],
  ['speck', 'Speck 25'],
  ['pollo', 'Pollo 60'],
  ['ricotta', 'Ricotta 50'],
  ['ceci', 'Ceci 60']
];
const RISOTTO_PLUS = PASTA_PLUS.filter(([n]) => ['gamberi', 'salmone', 'salsiccia', 'speck'].includes(n));

const firsts = [
  ...cross(PASTA_VEG, PASTA_PLUS, ([v, a], [p, b]) =>
    dish(`Pasta con ${v} e ${p}`, 300, `Pasta 80 + ${a} + ${b} + Olio 10`, 0.86, 95)
  ),
  ...cross(PASTA_VEG.filter(([n]) => n !== 'melanzane'), RISOTTO_PLUS, ([v, a], [p, b]) =>
    dish(`Risotto con ${v} e ${p}`, 310, `Riso 80 + ${a} + ${b} + Parmigiano 8 + Olio 9`, 0.86, 130)
  )
];

const GRAINS = [
  ['Farro', 'Farro perlato (a secco) 70'],
  ['Orzo', 'Orzo perlato (a secco) 70'],
  ['Riso', 'Riso 70'],
  ['Riso integrale', 'Riso integrale (a secco) 70'],
  ['Cous cous', 'Cous cous (a secco) 70'],
  ['Quinoa', 'Quinoa (a secco) 70'],
  ['Bulgur', 'Bulgur (a secco) 70']
];
const GRAIN_TOPS = [
  ['ceci e pomodorini', 'Ceci 70 + Pomodorini 70'],
  ['tonno e pomodorini', 'Tonno 60 + Pomodorini 80'],
  ['gamberi e zucchine', 'Gamberi (c) 80 + Zucchine 80'],
  ['pollo e zucchine', 'Pollo 80 + Zucchine 80'],
  ['feta e olive', 'Feta 40 + Olive 20 + Pomodorini 70'],
  ['mozzarella e pomodorini', 'Mozzarella 40 + Pomodorini 80'],
  ['verdure grigliate', 'Verdure grigliate miste 140'],
  ['salmone e asparagi', 'Salmone (c) 60 + Asparagi 80'],
  ['lenticchie e carote', 'Lenticchie 80 + Carote 60']
];
const grains = cross(GRAINS, GRAIN_TOPS, ([g, a], [t, b]) =>
  dish(`${g} con ${t}`, 290, `${a} + ${b} + Olio 10`, 0.92, 90)
);

// ---------- Zuppe e vellutate ----------

const PULSES = [
  ['ceci', 'Ceci 260'],
  ['fagioli', 'Fagioli 260'],
  ['lenticchie', 'Lenticchie 260'],
  ['piselli', 'Piselli 220']
];
const SOUP_PLUS = [
  ['farro', 'Farro perlato (a secco) 60'],
  ['orzo', 'Orzo perlato (a secco) 60'],
  ['riso', 'Riso 60'],
  ['zucca', 'Zucca 200'],
  ['patate', 'Patate 180'],
  ['cavolo nero', 'Cavolo nero 150'],
  ['bietole', 'Bietola 180']
];
const soups = [
  ...cross(PULSES, SOUP_PLUS, ([p, a], [s, b]) =>
    dish(`Zuppa di ${p} e ${s}`, 350, `${a} + ${b} + Carote 40 + Cipolla 30 + Olio 20`, 0.9, 350)
  ),
  ...rows(
    [
      ['spinaci', 'Spinaci 400'],
      ['carciofi', 'Carciofi 350'],
      ['funghi', 'Funghi 400'],
      ['pomodoro', 'Pomodoro 500'],
      ['verdure miste', 'Zucchine 150 + Carote 150 + Porro 100'],
      ['lenticchie', 'Lenticchie 330'],
      ['cannellini', 'Fagioli 330'],
      ['zucca e carote', 'Zucca 250 + Carote 150'],
      ['zucca e ceci', 'Zucca 250 + Ceci 150'],
      ['topinambur', 'Topinambur 350'],
      ['sedano rapa', 'Sedano rapa 400']
    ],
    ([n, d]) => dish(`Vellutata di ${n}`, 300, `${d} + Patate 80 + Olio 18`, 0.85, 200)
  )
];

// ---------- Uova ----------

const eggs = [
  ...rows(
    [
      ['pomodori', 'Pomodoro 200'],
      ['broccoli', 'Broccoli 180'],
      ['bietole', 'Bietola 200'],
      ['porri', 'Porro 180'],
      ['piselli', 'Piselli 150'],
      ['zucca', 'Zucca 180'],
      ['radicchio', 'Radicchio 180'],
      ['ricotta', 'Ricotta 120'],
      ['cipolle e pancetta', 'Cipolla 130 + Pancetta 40'],
      ['tonno', 'Tonno 120'],
      ['fiori di zucca', 'Fiori di zucca 100'],
      ['pasta', 'Pasta di semola cotta 200']
    ],
    ([n, d]) => dish(`Frittata di ${n}`, 180, `Uovo 220 + ${d} + Parmigiano 15 + Olio 10`, 0.83)
  ),
  ...rows(
    [
      ['zucchine', 'Zucchine 80'],
      ['spinaci', 'Spinaci 90'],
      ['funghi', 'Funghi 80'],
      ['pomodorini', 'Pomodorini 80'],
      ['prosciutto cotto', 'Prosciutto cotto 40'],
      ['salmone affumicato', 'Salmone affumicato 40']
    ],
    ([n, d]) => dish(`Omelette con ${n}`, 160, `Uovo 120 + ${d} + Olio 6`, 0.85)
  )
];

// ---------- Pane, piadine, bruschette, pizze ----------

const BREADS = [
  ['Panino integrale', 'Pane integrale 80'],
  ['Panino', 'Pane bianco 80'],
  ['Piadina', 'Piadina 90'],
  ['Pane pita', 'Pane pita 80']
];
const FILLINGS = [
  ['tacchino e insalata', 'Fesa di tacchino a fette 60 + Lattuga 20 + Pomodoro 40'],
  ['pollo e verdure grigliate', 'Petto di pollo grigliato 70 + Verdure grigliate miste 60'],
  ['tonno e pomodoro', 'Tonno 60 + Pomodoro 50 + Olio 5'],
  ['uovo e pomodoro', 'Uovo sodo 55 + Pomodoro 50 + Olio 5'],
  ['mozzarella e pomodoro', 'Mozzarella 60 + Pomodoro 60 + Olio 5'],
  ['prosciutto cotto e formaggio', 'Prosciutto cotto 50 + Caciotta 25'],
  ['crudo e mozzarella', 'Prosciutto crudo 40 + Mozzarella 40'],
  ['salmone affumicato e formaggio spalmabile', 'Salmone affumicato 50 + Formaggio spalmabile 25'],
  ['hummus e verdure', 'Hummus 50 + Verdure grigliate miste 70'],
  ['frittata', 'Frittata 80'],
  ['feta e verdure', 'Feta 40 + Pomodoro 40 + Cetriolo 40'],
  ['primo sale e zucchine', 'Primo sale 50 + Zucchine grigliate 60']
];
const TOPPINGS = [
  ['ai funghi', 'Funghi 60'],
  ['alle verdure', 'Verdure grigliate miste 90'],
  ['al prosciutto cotto', 'Prosciutto cotto 50'],
  ['al prosciutto crudo', 'Prosciutto crudo 45'],
  ['al tonno e cipolla', 'Tonno in scatola sott’olio 60 + Cipolla 30'],
  ['alle acciughe e capperi', 'Acciughe 15 + Capperi 6'],
  ['con rucola e grana', 'Rucola 25 + Grana Padano 20'],
  ['capricciosa', 'Funghi 35 + Prosciutto cotto 35 + Carciofini sott’olio 30 + Olive 15'],
  ['con bufala e pomodorini', 'Mozzarella di bufala 60 + Pomodorini 50'],
  ['con salsiccia e friarielli', 'Salsiccia 50 + Cime di rapa saltate 60'],
  ['con patate e rosmarino', 'Patate al forno 90'],
  ['ai frutti di mare', 'Insalata di mare 80']
];
const BRUSCHETTE = [
  ['pomodorini e mozzarella', 'Pomodorini 50 + Mozzarella 30'],
  ['funghi', 'Funghi trifolati 60'],
  ['zucchine e feta', 'Zucchine grigliate 50 + Feta 25'],
  ['peperoni', 'Peperoni grigliati 60'],
  ['paté di olive', 'Paté di olive 20'],
  ['hummus', 'Hummus 40'],
  ['avocado', 'Avocado 50'],
  ['avocado e uovo', 'Avocado 45 + Uovo sodo 55'],
  ['avocado e salmone', 'Avocado 45 + Salmone affumicato 35'],
  ['cime di rapa', 'Cime di rapa saltate 60'],
  ['fave e pecorino', 'Fave fresche 45 + Pecorino 15'],
  ['alici e burro', 'Acciughe 12 + Burro 8']
];

const breads = [
  ...cross(BREADS, FILLINGS, ([b, a], [f, c]) => {
    const d = `${a} + ${c}`;
    return dish(`${b} con ${f}`, Math.round(grams(d) / 10) * 10, d);
  }),
  ...rows(TOPPINGS, ([t, d]) => dish(`Pizza ${t}`, 380, `Pizza margherita 300 + ${d}`, 0.98)),
  ...rows(BRUSCHETTE, ([t, d]) => {
    const all = `Pane casereccio 60 + ${d} + Olio 4`;
    return dish(`Bruschetta con ${t}`, Math.round(grams(all) / 10) * 10, all);
  })
];

// ---------- Colazioni e spuntini ----------

const CREAMY = [
  ['Yogurt greco', 'Yogurt greco 0% 170'],
  ['Yogurt bianco', 'Yogurt bianco intero 150'],
  ['Skyr', 'Skyr 150'],
  ['Kefir', 'Kefir 200'],
  ['Ricotta', 'Ricotta 100'],
  ['Porridge', 'Porridge d’avena con latte 220']
];
const SWEET_TOPS = [
  ['mirtilli', 'Mirtilli 80'],
  ['fragole', 'Fragole 120'],
  ['banana', 'Banana 100'],
  ['pesca', 'Pesca 120'],
  ['kiwi', 'Kiwi 90'],
  ['mela e cannella', 'Mela 120 + Cannella 1'],
  ['pera e noci', 'Pera 120 + Noci 12'],
  ['miele e mandorle', 'Miele 10 + Mandorle 15'],
  ['muesli', 'Muesli 35'],
  ['fichi', 'Fichi 80'],
  ['cioccolato fondente', 'Cioccolato fondente 85% 12']
];
const breakfasts = cross(CREAMY, SWEET_TOPS, ([c, a], [t, b]) => {
  const d = `${a} + ${b}`;
  return dish(`${c} con ${t}`, Math.round(grams(d) / 10) * 10, d);
});

export const COMBOS = {
  'Contorni e piatti freddi': [...vegetables, ...breads.filter(([n]) => n.startsWith('Bruschetta'))],
  'Secondi e piatti unici': [...mains, ...eggs],
  'Primi piatti': [...firsts, ...grains, ...soups],
  'Colazione e snack': [...breakfasts, ...breads.filter(([n]) => !/^(Bruschetta|Pizza)/.test(n))],
  'Fast food e da asporto': breads.filter(([n]) => n.startsWith('Pizza'))
};
