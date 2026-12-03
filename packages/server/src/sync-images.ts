import { openDatabase, syncImageLibrary } from "./db/index.js";

openDatabase();

const result = await syncImageLibrary({ delayMs: 450 });
console.log(
  JSON.stringify(
    {
      ok: true,
      message: "Biblioteca de imagens atualizada a partir do Trade Bazaar",
      ...result,
    },
    null,
    2,
  ),
);