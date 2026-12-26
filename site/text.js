// The Swedish and the English pages share their code. The page's lang attribute decides which text is used.
export const ENGLISH = globalThis.document?.documentElement.lang === "en";
export const t = (swedish, english) => (ENGLISH ? english : swedish);
