import {
  createSessionToken,
  currentPasswordEpoch,
  parseSessionToken,
} from "./dashboardAuth.js";

const envKey = "DASHBOARD_PASSWORD";

function withPassword(password: string, fn: () => void): void {
  const prev = process.env[envKey];
  process.env[envKey] = password;
  try {
    fn();
  } finally {
    if (prev === undefined) delete process.env[envKey];
    else process.env[envKey] = prev;
  }
}

withPassword("senha-a", () => {
  const token = createSessionToken();
  if (!token || !parseSessionToken(token)) {
    throw new Error("token válido deveria ser aceito");
  }
  const epochA = currentPasswordEpoch();
  process.env[envKey] = "senha-b";
  if (parseSessionToken(token)) {
    throw new Error("token deveria invalidar quando a senha muda");
  }
  const epochB = currentPasswordEpoch();
  if (epochA === epochB) {
    throw new Error("epoch deveria mudar com a senha");
  }
});

withPassword("x", () => {
  const tampered = "dGVzdC4x.cozinhou";
  if (parseSessionToken(tampered)) {
    throw new Error("token adulterado deveria ser rejeitado");
  }
});

console.log("dashboardAuth.test.ts OK");