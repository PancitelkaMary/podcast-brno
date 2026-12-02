# Podcast z Brna

Mobilná aplikácia pre žiakov 9. ročníka na exkurzii v Mendelovom múzeu a v Labyrinte pod Zelným trhom v Brne.
Žiaci plnia úlohy, zapisujú si podklady pre podcast a nahrávajú zvuk. Učiteľka vidí ich prácu naživo.

- **Stránka:** GitHub Pages (súbory v koreni repozitára)
- **Údaje:** Supabase (`supabase/schema.sql`), rozpoznávanie fotiek cez Edge Function `supabase/rozpoznaj.ts`
- **Nastavenie:** adresa a verejný kľúč Supabase v súbore `config.js`
- **Offline:** po prvom otvorení funguje aj bez signálu (service worker), údaje sa odošlú po pripojení

Prihlasovacie kódy sú uložené len v databáze, nie v tomto repozitári.

Autorka: Mgr. Mariana Štefanková, Súkromná ZŠ Felix
