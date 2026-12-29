import { createSign } from "crypto";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const TOKEN_SCOPE = [
  "https://www.googleapis.com/auth/identitytoolkit",
  "https://www.googleapis.com/auth/cloud-platform",
].join(" ");

const base64Url = (value: string | Buffer): string =>
  Buffer.from(value).toString("base64url");

const getPrivateKey = (): string | null => {
  const raw = process.env.FIREBASE_PRIVATE_KEY;
  if (!raw) return null;
  return raw.replace(/\\n/g, "\n");
};

export const hasPasswordResetMailerCredentials = (): boolean => {
  return Boolean(process.env.FIREBASE_CLIENT_EMAIL && getPrivateKey());
};

export const getServiceAccountAccessToken = async (): Promise<string> => {
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = getPrivateKey();

  if (!clientEmail || !privateKey) {
    throw new Error("Password reset mailer credentials are not configured.");
  }

  const now = Math.floor(Date.now() / 1000);
  const unsignedToken = [
    base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" })),
    base64Url(
      JSON.stringify({
        iss: clientEmail,
        scope: TOKEN_SCOPE,
        aud: TOKEN_URL,
        iat: now,
        exp: now + 3600,
      })
    ),
  ].join(".");

  const signer = createSign("RSA-SHA256");
  signer.update(unsignedToken);
  const jwt = `${unsignedToken}.${signer.sign(privateKey, "base64url")}`;

  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });

  const payload = (await response.json()) as { access_token?: string; error?: string };
  if (!response.ok || !payload.access_token) {
    throw new Error("Unable to authorize the password reset mailer.");
  }

  return payload.access_token;
};
