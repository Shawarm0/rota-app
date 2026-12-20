// What this business calls its places of work: "store" unless the owner picked another word
// (site, branch, venue...). Kept on the device too, so text the app builds as it loads uses it.

export interface PlaceWords {
  one: string;
  many: string;
}

const KEY = "rota.placeWords";
const DEFAULT: PlaceWords = { one: "store", many: "stores" };

// "Site" -> "site", but leave acronyms alone ("BBQ van")
const lower = (s: string) => (s.length > 1 && s[1] === s[1].toUpperCase() && /[A-Z]/.test(s[1]) ? s : s[0].toLowerCase() + s.slice(1));
const upper = (s: string) => s[0].toUpperCase() + s.slice(1);
const article = (s: string) => (/^[aeiou]/i.test(s) && !/^(uni|use|eu|one)/i.test(s) ? "an" : "a");

function load(): PlaceWords {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (saved?.one && saved?.many) return saved;
  } catch {
    // Storage blocked: use the default
  }
  return DEFAULT;
}

let words = load();

// Word forms for text: `Add ${term.aStore}`, `All ${term.stores}`
export const term = {
  get store() {
    return lower(words.one);
  },
  get stores() {
    return lower(words.many);
  },
  get Store() {
    return upper(words.one);
  },
  get Stores() {
    return upper(words.many);
  },
  get aStore() {
    return `${article(words.one)} ${lower(words.one)}`;
  },
  get AStore() {
    return upper(`${article(words.one)} ${lower(words.one)}`);
  },
  // Not used ("a stores"), but keeps the generated forms complete
  get aStores() {
    return lower(words.many);
  },
  get AStores() {
    return upper(words.many);
  },
  get STORE() {
    return words.one.toUpperCase();
  },
  get STORES() {
    return words.many.toUpperCase();
  },
};

export const placeWordsOf = (business: { placeWord?: string | null; placeWordPlural?: string | null } | null | undefined): PlaceWords =>
  business?.placeWord ? { one: business.placeWord, many: business.placeWordPlural || `${business.placeWord}s` } : DEFAULT;

// Called with the business's words when the signed-in person loads. If they've changed (first sign-in
// here, or the owner picked a new word), save them and reload once so every screen uses them.
export function adoptPlaceWords(next: PlaceWords) {
  if (next.one === words.one && next.many === words.many) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Can't save: just use them for now
  }
  words = next;
  window.location.reload();
}

// Presets offered to owners, most common first
export const PLACE_PRESETS: PlaceWords[] = [
  { one: "store", many: "stores" },
  { one: "site", many: "sites" },
  { one: "branch", many: "branches" },
  { one: "location", many: "locations" },
  { one: "venue", many: "venues" },
  { one: "shop", many: "shops" },
];
