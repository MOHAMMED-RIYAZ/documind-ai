import { makeApp } from "./app.js";
const port = Number(process.env.API_PORT || 4000);
makeApp().listen(port, process.env.API_HOST || "127.0.0.1", () =>
  console.log("DocuMind API listening on " + port),
);
