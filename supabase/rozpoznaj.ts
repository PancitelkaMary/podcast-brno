// Podcast z Brna – rozpoznávanie odfoteného exponátu (Supabase Edge Function "rozpoznaj")
// Potrebuje tajný kľúč ANTHROPIC_KEY (Edge Functions → Secrets).
// Pri nasadení vypnite "Verify JWT" – funkcia si sama overí kód žiaka.

const MODEL = "claude-haiku-5-5";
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
    const key = Deno.env.get("ANTHROPIC_KEY");
    if (!key) return json({ ok: false, error: "Rozpoznávanie fotiek nie je zapnuté" });

    // overenie kódu žiaka cez databázovú funkciu prihlas
    const apikey = req.headers.get("apikey") ?? "";
    const chk = await fetch(Deno.env.get("SUPABASE_URL") + "/rest/v1/rpc/prihlas", {
      method: "POST",
      headers: { apikey, "Content-Type": "application/json" },
      body: JSON.stringify({ p_kod: code }),
    }).then((r) => r.json()).catch(() => null);
    if (!chk || !chk.ok || chk.rola !== "ziak") return json({ ok: false, error: "Neznámy kód" }, 403);
    if (typeof img !== "string" || img.length > 3_000_000) return json({ ok: false, error: "Fotka je príliš veľká" }, 400);

    const prompt =
      "Si sprievodca v Mendelovom múzeu Masarykovej univerzity v Brne. Žiak 9. ročníka odfotil predmet alebo panel v expozícii. " +
      "Po slovensky, spisovne a jednoducho, v 3 až 5 vetách napíš, čo je na fotke a ako to súvisí s Mendelom alebo genetikou. " +
      `Pridaj jednu vetu, ako to môže dvojica použiť vo svojom podcaste na tému: "${String(tema).slice(0, 120)}". ` +
      "Ak si nie si istý, čo na fotke je, povedz to otvorene a nič si nevymýšľaj.";

    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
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
    if (!j.content) return json({ ok: false, error: "AI neodpovedala" }, 502);
    return json({ ok: true, text: j.content.map((c: { text?: string }) => c.text ?? "").join("").trim() });
  } catch (_e) {
    return json({ ok: false, error: "Chyba servera" }, 500);
  }
});
