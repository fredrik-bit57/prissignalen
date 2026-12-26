import { permission } from "./oppen-prislapp.js";

const get = (id) => document.getElementById(id);

get("permission-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const { name, url, company, contact, note, format, prices } = Object.fromEntries(new FormData(event.target));
  const file = permission({ name, url: new URL(url).origin, company, contact, note }, [{ format, url: prices }]);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([`${JSON.stringify(file, null, 2)}\n`], { type: "application/json" }));
  link.download = "oppen-prislapp.json";
  link.click();
  URL.revokeObjectURL(link.href);
  get("made").textContent = `Filen är hämtad. Lägg den på ${file.store.url}/oppen-prislapp.json`;
});

// Read before anyone asks, because Safari only lets a page copy straight after a click.
const instruction = fetch("ai.md").then((answer) => (answer.ok ? answer.text() : Promise.reject(new Error(answer.status))));
instruction.catch(() => {});

get("copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(await instruction);
    get("copied").textContent = "Kopierad.";
  } catch {
    get("copied").textContent = "Det gick inte att kopiera. Öppna länken nedanför i stället.";
  }
});
