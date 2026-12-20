import { AsyncLocalStorage } from "async_hooks";

// What a business calls its places of work: "store" unless the owner picked another word (site,
// branch, venue...). Set per request from the signed-in person's business, so messages, PDFs and
// exports use it without passing it around.

export interface PlaceWords {
  one: string;
  many: string;
}

const DEFAULT: PlaceWords = { one: "store", many: "stores" };
const storage = new AsyncLocalStorage<PlaceWords>();

export const placeWordsOf = (business: { placeWord?: string | null; placeWordPlural?: string | null } | null | undefined): PlaceWords =>
  business?.placeWord ? { one: business.placeWord, many: business.placeWordPlural || `${business.placeWord}s` } : DEFAULT;

// Runs the rest of a request (or a job for one business) with that business's words
export const withPlaceWords = <T>(words: PlaceWords, fn: () => T) => storage.run(words, fn);

const words = () => storage.getStore() ?? DEFAULT;
const lower = (s: string) => (s.length > 1 && /[A-Z]/.test(s[1]) ? s : s[0].toLowerCase() + s.slice(1));
const upper = (s: string) => s[0].toUpperCase() + s.slice(1);
const article = (s: string) => (/^[aeiou]/i.test(s) && !/^(uni|use|eu|one)/i.test(s) ? "an" : "a");

// Word forms for text: `Add ${term.aStore}`, `All ${term.stores}`
export const term = {
  get store() {
    return lower(words().one);
  },
  get stores() {
    return lower(words().many);
  },
  get Store() {
    return upper(words().one);
  },
  get Stores() {
    return upper(words().many);
  },
  get aStore() {
    return `${article(words().one)} ${lower(words().one)}`;
  },
  get AStore() {
    return upper(`${article(words().one)} ${lower(words().one)}`);
  },
};
