// Come si conta un alimento quando non lo si pesa: pezzi, tazze, bicchieri.
//
// Pesi medi della parte che si mangia, ripresi in gran parte dal progetto
// Fit-with-science e allineati alle porzioni di foods-base.js. I nomi sono quelli della
// tabella alimenti; chi non compare qui si misura a porzioni o in grammi.

/** Grammi di un pezzo. */
export const PIECES = {
  // Frutta
  'Mela': 150, 'Mela cotta': 150, 'Pera': 150, 'Banana': 120, 'Arancia': 180, 'Mandarino': 80,
  'Clementina': 80, 'Pompelmo': 200, 'Fragole': 15, 'Kiwi': 90, 'Pesca': 150, 'Nettarina': 150,
  'Albicocca': 50, 'Ciliegie': 8, 'Susine': 50, 'Avocado': 150, 'Limone': 60, 'Fichi': 60,
  'Fichi secchi': 20, 'Cachi': 150, 'Nespole': 40, 'Datteri secchi': 8, 'Prugne secche': 8,
  'Albicocche secche': 7, 'Kaki mela': 150, 'Fichi d’India': 100, 'Mandarancio': 100,
  'Pera cotta': 150, 'Pesca noce bianca': 150, 'Mapo': 120, 'Pesca tabacchiera': 120,
  'Prugne fresche': 40, 'Uva': 5,
  // Verdura
  'Pomodoro': 150, 'Pomodorini': 15, 'Zucchine': 200, 'Peperoni': 150, 'Carote': 80,
  'Finocchio': 200, 'Cetriolo': 150, 'Patate': 150, 'Patate lesse': 150, 'Patate dolci': 200,
  'Carciofi': 75, 'Pomodoro cuore di bue': 200, 'Pomodoro San Marzano': 75,
  'Olive verdi': 4, 'Olive nere': 4, 'Olive taggiasche': 2,
  'Peperoni rossi': 200, 'Peperoni gialli': 200, 'Peperoni verdi': 200,
  // Carne
  'Wurstel': 50, 'Wurstel di pollo': 50, 'Polpette di carne': 30,
  // Uova e latticini
  'Uova di quaglia': 10, 'Tomino': 80,
  // Cereali e pane
  'Grissini': 4, 'Crackers': 5, 'Crackers integrali': 5, 'Fette biscottate': 8,
  'Fette biscottate integrali': 8, 'Gallette di riso': 8, 'Gallette di mais': 8,
  'Biscotti secchi': 7, 'Biscotti integrali': 9, 'Pancarré': 25, 'Pane pita': 60,
  'Gallette di farro': 8, 'Gallette di grano saraceno': 8,
  // Frutta secca e semi
  'Mandorle': 1.2, 'Mandorle tostate': 1.2, 'Mandorle pelate': 1.2, 'Noci': 4.5,
  'Nocciole': 1.2, 'Nocciole tostate': 1.2, 'Pistacchi': 0.7,
  'Pistacchi tostati non salati': 0.7, 'Anacardi': 1.5, 'Arachidi': 1, 'Noci pecan': 1.5,
  'Noci brasiliane': 4, 'Noci macadamia': 2.5, 'Castagne': 10,
  // Secondi e piatti unici
  'Polpette di ceci al forno': 30, 'Polpette di lenticchie': 30, 'Polpette di pesce': 30,
  'Polpette di tonno e ricotta': 30, 'Polpette di pollo al forno': 30,
  'Polpette di spinaci e ricotta': 30, 'Polpette di cavolfiore': 30,
  'Polpette di broccoli': 30, 'Polpette di fagioli': 30, 'Polpette di quinoa e verdure': 30,
  // Contorni e piatti freddi
  'Polpette di zucchine al forno': 30, 'Polpette di melanzane': 30,
  // Colazione e snack
  'Pancake proteici': 50, 'Pancake classici': 50, 'French toast': 50, 'Taralli': 10,
  'Cioccolato fondente 85%': 10,
  // Dolci
  'Meringa': 10, 'Cantucci': 10, 'Amaretti': 5, 'Savoiardi': 10,
  'Mela al forno con cannella': 180,
  // Fast food e da asporto
  'Chicken nuggets': 17, 'Sushi nigiri': 30, 'Sushi maki con salmone': 25,
  'Involtini primavera': 50, 'Falafel': 20
};

/** Si servono uno alla volta: un pezzo pesa quanto la porzione della tabella. */
export const ONE_EACH =
  /^(Panino|Piadina|Pane pita con|Toast|Tramezzino|Hamburger|Cheeseburger|Burger|Bruschetta|Barretta|Supplì|Arancini|Burrito|Taco|Kebab nel pane|Hot dog|Pizza (margherita|quattro|diavola|ai |alle |al (prosciutto|tonno)|con |capricciosa)|Cornetto|Croissant|Brioche|Muffin|Plumcake|Cannolo|Babà|Sfogliatella|Seadas|Zeppola|Ghiacciolo|Friselle|Tigelle|Mozzarella$|Mozzarella (di|light)|Burrata|Salsiccia$|Salsiccia di pollo$|Uovo|Tuorlo|Albume$|Tortilla|Crescia)/;

/** Bevande senza un recipiente fisso: bicchiere o tazza (il latte prima in tazza). */
export const DRINKS = [
  'Latte intero', 'Latte scremato', 'Latte di soia non zuccherato',
  'Latte di mandorla non zuccherato', 'Latte di avena', 'Latte di cocco da bere', 'Kefir',
  'Latte di riso', 'Latte senza lattosio', 'Latte di capra', 'Latticello', 'Yogurt da bere',
  'Smoothie alla banana', 'Smoothie ai frutti di bosco', 'Frullato proteico con latte',
  'Acqua', 'Tè freddo zuccherato', 'Succo di mela', 'Succo ACE', 'Spremuta di pompelmo',
  'Cola', 'Cola zero', 'Aranciata', 'Bevanda energetica', 'Bevanda isotonica', 'Birra',
  'Birra doppio malto', 'Aperitivo analcolico', 'Acqua frizzante', 'Acqua di cocco',
  'Acqua e limone', 'Limonata', 'Centrifugato di carote e mele', 'Estratto di verdure',
  'Succo di pomodoro', 'Succo di mirtillo', 'Succo di melagrana', 'Chinotto',
  'Birra analcolica', 'Latte parzialmente scremato', 'Succo d’arancia', 'Succo d’ananas'
];

/** Bevande con il loro recipiente, grande quanto la porzione della tabella. */
export const SERVED_IN = {
  mug: [
    'Brodo vegetale', 'Caffè con latte', 'Cappuccino', 'Tè non zuccherato', 'Tisana',
    'Latte macchiato', 'Cappuccino con latte scremato', 'Cappuccino di soia', 'Tè verde',
    'Tè matcha con latte', 'Caffè d’orzo'
  ],
  cup: [
    'Caffè espresso', 'Caffè decaffeinato', 'Caffè macchiato', 'Marocchino', 'Ginseng'
  ],
  glass: [
    'Vino rosso', 'Vino bianco', 'Prosecco', 'Spritz', 'Gin tonic'
  ],
  shot: [
    'Amaro', 'Grappa'
  ]
};
