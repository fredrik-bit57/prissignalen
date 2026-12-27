// For the pages that are files of their own. The price pages are counted in app.js.
import { countedPath, countVisit } from "./visits.js";

countVisit(countedPath(location.pathname), document.title);
