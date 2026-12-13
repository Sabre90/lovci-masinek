// Přihlášení přes Seznam pro Lovce mašinek (Cloudflare Worker, zdarma).
//
// Seznam nabízí OAuth 2, ale ne OpenID Connect, takže ho Firebase neumí
// napojit sám. Tenhle worker:
//   1. vezme od appky jednorázový `code` ze Seznamu,
//   2. vymění ho u Seznamu za přístup (s client_secret, který appka nesmí znát),
//   3. vydá Firebase "custom token" pro uživatele seznam:<oauth_user_id>.
// Appka se jím pak přihlásí do Firebase jako každý jiný účet.
//
// Proměnné (Cloudflare → Worker → Settings → Variables, typ Secret):
//   SEZNAM_CLIENT_ID, SEZNAM_CLIENT_SECRET
//   FIREBASE_SERVICE_ACCOUNT  – celý JSON klíče servisního účtu z Firebase
//   ALLOWED_ORIGIN            – např. https://sabre90.github.io
//   ALLOWED_REDIRECT          – např. https://sabre90.github.io/lovci-masinek/

const SEZNAM_TOKEN = "https://login.seznam.cz/api/v1/oauth/token";
const FIREBASE_AUD = "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit";

export default {
  async fetch(request, env) {
    const cors = {
      "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      Vary: "Origin",
    };
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "POST") return json({ error: "method" }, 405, cors);
    if (request.headers.get("Origin") !== env.ALLOWED_ORIGIN) return json({ error: "origin" }, 403, cors);

    let body;
    try {
      body = await request.json();
    } catch (e) {
      return json({ error: "body" }, 400, cors);
    }
    if (!body.code || body.redirect_uri !== env.ALLOWED_REDIRECT) return json({ error: "params" }, 400, cors);

    const tokenRes = await fetch(SEZNAM_TOKEN, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        grant_type: "authorization_code",
        code: body.code,
        redirect_uri: body.redirect_uri,
        client_id: env.SEZNAM_CLIENT_ID,
        client_secret: env.SEZNAM_CLIENT_SECRET,
      }),
    });
    if (!tokenRes.ok) return json({ error: "seznam", status: tokenRes.status }, 502, cors);
    const seznam = await tokenRes.json();
    if (!seznam.oauth_user_id) return json({ error: "seznam-user" }, 502, cors);

    const token = await firebaseCustomToken(JSON.parse(env.FIREBASE_SERVICE_ACCOUNT), "seznam:" + seznam.oauth_user_id);
    return json({ token, name: seznam.account_name || "" }, 200, cors);
  },
};

function json(data, status, headers) {
  return new Response(JSON.stringify(data), { status, headers: Object.assign({ "Content-Type": "application/json" }, headers) });
}

function b64url(bytes) {
  const s = typeof bytes === "string" ? bytes : String.fromCharCode(...new Uint8Array(bytes));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function firebaseCustomToken(sa, uid) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = b64url(
    JSON.stringify({ iss: sa.client_email, sub: sa.client_email, aud: FIREBASE_AUD, iat: now, exp: now + 3600, uid })
  );
  const pem = sa.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(header + "." + payload));
  return header + "." + payload + "." + b64url(sig);
}
