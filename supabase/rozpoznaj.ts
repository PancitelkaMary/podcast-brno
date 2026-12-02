// Mendel & Labyrint – rozpoznávanie odfotených vecí v Brne (Supabase Edge Function "rozpoznaj")
// Potrebuje tajný kľúč GEMINI_KEY (zadarmo z aistudio.google.com) alebo ANTHROPIC_KEY (Edge Functions → Secrets).
// Pri nasadení vypnite "Verify JWT" – funkcia si sama overí kód žiaka a limit 15 fotiek.

const MODEL = "claude-haiku-5-5";
const GEMINI_MODEL = "gemini-flash-lite-latest";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "apikey, authorization, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o: unknown, s = 200) =>
  new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const { code, img, tema } = await req.json();
    const gkey = Deno.env.get("GEMINI_KEY");
    const key = Deno.env.get("ANTHROPIC_KEY");
    if (!gkey && !key) return json({ ok: false, error: "Rozpoznávanie fotiek nie je zapnuté" });

    if (typeof img !== "string" || img.length > 3_000_000) return json({ ok: false, error: "Fotka je príliš veľká" }, 400);

    // limit 15 fotiek na žiaka – overí aj platnosť kódu (funkcie môže volať len server)
    const url = Deno.env.get("SUPABASE_URL")!;
    let sk = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!sk) { try { const o = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}"); sk = String(Object.values(o)[0] ?? ""); } catch (_e) { /* */ } }
    const H: Record<string, string> = { apikey: sk, "Content-Type": "application/json" };
    if (sk.startsWith("eyJ")) H.Authorization = "Bearer " + sk;
    const rpc = (fn: string) =>
      fetch(`${url}/rest/v1/rpc/${fn}`, { method: "POST", headers: H, body: JSON.stringify({ p_kod: code }) }).then((r) => r.json());
    const zostava = await rpc("pouzi_fotku").catch(() => null);
    if (typeof zostava !== "number") return json({ ok: false, error: "Chyba servera" }, 500);
    if (zostava < 0) return json({ ok: false, limit: true, error: "Minul si všetkých 15 fotiek" });

    const prompt =
      "Si priateľský sprievodca po Brne pre žiakov 9. ročníka zo Slovenska. Sú na exkurzii: Mendelovo múzeum v opátstve na Starom Brne, " +
      "Labyrint pod Zelným trhom (stredoveké pivnice, alchymistická dielňa, pranier, klietka bláznov) a historické centrum Brna. " +
      "Žiak odfotil, čo ho zaujalo. Po slovensky, spisovne a jednoducho, v 3 až 5 vetách napíš, čo je na fotke a zaujímavosť, ktorá k tomu patrí. " +
      `Ak to súvisí s ich témou podcastu "${String(tema).slice(0, 120)}", pridaj jednu vetu, ako to môžu v podcaste použiť. ` +
      "Ak si nie si istý, čo na fotke je, povedz to otvorene, opíš len to, čo naozaj vidíš, a nič si nevymýšľaj.";

    let text = "";
    try {
      if (gkey) {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
          method: "POST",
          headers: { "x-goog-api-key": gkey, "content-type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ inline_data: { mime_type: "image/jpeg", data: img } }, { text: prompt }] }],
            generationConfig: { maxOutputTokens: 600 },
          }),
        });
        const j = await r.json();
        text = (j.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("").trim();
      } else {
        const r = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: { "x-api-key": key!, "anthropic-version": "2023-06-01", "content-type": "application/json" },
          body: JSON.stringify({
            model: MODEL,
            max_tokens: 500,
            messages: [{ role: "user", content: [
              { type: "image", source: { type: "base64", media_type: "image/jpeg", data: img } },
              { type: "text", text: prompt },
            ] }],
          }),
        });
        const j = await r.json();
        text = (j.content ?? []).map((c: { text?: string }) => c.text ?? "").join("").trim();
      }
    } catch (_e) { text = ""; }
    if (!text) { await rpc("vrat_fotku").catch(() => null); return json({ ok: false, error: "AI neodpovedala" }, 502); }
    return json({ ok: true, zostava, text });
  } catch (_e) {
    return json({ ok: false, error: "Chyba servera" }, 500);
  }
});
