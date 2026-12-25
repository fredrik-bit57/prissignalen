// Where the Products API is. This is the only thing to change when it moves.
const onThisComputer = ["127.0.0.1", "localhost"].includes(location.hostname);
export const API_URL = onThisComputer
  ? "http://127.0.0.1:8002/v1"
  : "https://fredrik-bit57.github.io/prissignalen-processing/v1";
