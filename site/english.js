// English names for what the API only names in Swedish, by id. Anything missing here is shown in Swedish.
// Exact products keep the name their store gives them.

// The categories in processor/tags.toml, in prissignalen-api.
export const TAGS = {
  mat: "Food",
  mjolk: "Milk",
  mejeri: "Dairy",
  ost: "Cheese",
  smor: "Butter",
  agg: "Eggs",
  kott: "Meat and cold cuts",
  fisk: "Fish",
  brod: "Bread",
  pasta: "Pasta",
  ris: "Rice",
  flingor: "Cereals and oats",
  fardigmat: "Ready meals",
  saser: "Sauces",
  skafferi: "Pantry",
  kaffe: "Coffee",
  elektronik: "Electronics",
  tv: "TV",
  usb: "USB",
  mobil: "Mobile phones",
  surfplatta: "Tablets",
  dator: "Computers",
  datordelar: "Computer parts",
  tangentbord: "Keyboards",
  horlurar: "Headphones",
  smartklocka: "Smartwatches",
  laddare: "Chargers",
  dammsugare: "Vacuum cleaners",
  spel: "Gaming",
  datormus: "Computer mice",
  lasplatta: "E-readers",
  natverk: "Networking",
  kamera: "Cameras",
  belysning: "Lighting",
};

// The descriptions in collector/ai/food.toml, in prissignalen-collection.
export const PRODUCTS = {
  "mellanmjolk-1-5-liter": "Semi-skimmed milk, 1.5 litres",
  "mellanmjolk-lang-hallbarhet-1-5-liter": "Semi-skimmed milk, long life, 1.5 litres",
  "standardmjolk-lang-hallbarhet-1-5-liter": "Whole milk, long life, 1.5 litres",
  "ekologisk-mellanmjolk-1-liter": "Organic semi-skimmed milk, 1 litre",
  "laktosfri-mellanmjolk-1-5-liter": "Lactose-free semi-skimmed milk, 1.5 litres",
  "filmjolk-3-1-liter": "Filmjölk (soured milk), 3%, 1 litre",
  "naturell-yoghurt-3-1-kg": "Plain yoghurt, 3%, 1 kg",
  "agg-12-pack": "Eggs, 12-pack",
  "ekologiska-agg-12-pack": "Organic eggs, 12-pack",
  "smor-normalsaltat-500-g": "Butter, salted, 500 g",
  "hushallsost-500-g": "Hushållsost (mild semi-hard cheese), 500 g",
  "bryggkaffe-mellanrost-450-g": "Filter coffee, medium roast, 450 g",
  "bryggkaffe-mellanrost-500-g": "Filter coffee, medium roast, 500 g",
  "spaghetti-1-kg": "Spaghetti, 1 kg",
  "makaroner-750-g": "Macaroni, 750 g",
  "jasminris-1-kg": "Jasmine rice, 1 kg",
  "vetemjol-2-kg": "Wheat flour, 2 kg",
  "strosocker-2-kg": "Granulated sugar, 2 kg",
  "havregryn-1-5-kg": "Rolled oats, 1.5 kg",
  "rostbrod-toast-1-kg": "Toast bread, 1 kg",
  "falukorv-800-g": "Falukorv (Swedish sausage), 800 g",
  "notfars-500-g": "Minced beef, 500 g",
  "fryst-kycklingbrostfile-1-kg": "Frozen chicken breast fillets, 1 kg",
  "krossade-tomater-400-g": "Crushed tomatoes, 400 g",
  "rapsolja-1-liter": "Rapeseed oil, 1 litre",
  "ketchup-1-kg": "Ketchup, 1 kg",
};

export const BRANCHES = {
  "hemleverans-stockholm": "home delivery in Stockholm",
  butik: "in store",
};

/** Gives an item its English name, and keeps the Swedish one, which is what it says in the shops. */
const rename = (names) => (item) => (names[item.id] ? { ...item, name: names[item.id], swedish_name: item.name } : item);
export const inEnglish = {
  tags: (tags) => tags.map(rename(TAGS)),
  products: (products) => products.map(rename(PRODUCTS)),
  stores: (stores) => stores.map((store) => ({ ...store, branches: store.branches.map(rename(BRANCHES)) })),
};
