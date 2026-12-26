import { t } from "../../text.js";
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
  // Safari starts the download a moment later, and needs the file until then.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  get("made").textContent = `${t("Filen är hämtad. Lägg den på", "The file is downloaded. Put it at")} ${file.store.url}/oppen-prislapp.json`;
});

// Each language has its own text next to its page. Read before anyone asks, because Safari only lets a page copy straight after a click.
const instruction = fetch("ai.md").then((answer) => (answer.ok ? answer.text() : Promise.reject(new Error(answer.status))));
instruction.catch(() => {});

get("copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(await instruction);
    get("copied").textContent = t("Kopierad.", "Copied.");
  } catch {
    get("copied").textContent = t("Det gick inte att kopiera. Öppna länken nedanför i stället.", "Copying did not work. Open the link below instead.");
  }
});
