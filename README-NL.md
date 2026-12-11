# Filmstupim — Netlify + aparte verwerkingsserver

Deze versie is opgesplitst in:
- `site/`: de website voor Netlify.
- `backend/`: Node.js + Socket.IO + Python AI + FFmpeg voor Render (Docker).
- `uploads/current.mp4` en `uploads/current-background.wav`: de meegeleverde Toy Story-demo en de samengevoegde achtergrondtrack.

## Belangrijk voordat je begint

**Alleen Netlify is niet genoeg.** Netlify host de website. De aparte backend verwerkt video, AI, opnames, kamersockets en MP4-export. De backend gebruikt CPU/RAM en opslag. De `starter`-instantie in `render.yaml` is niet gratis. Een gratis backend kan slapen, traag zijn of onvoldoende geheugen hebben voor AI. De eerste AI-analyse kan lang duren doordat Whisper zijn model downloadt.

## Stap 1 — Backend op Render

1. Pak deze ZIP uit.
2. Zet de volledige map `filmstupim_netlify_cloud` in een GitHub-repository.
3. Open Render en kies **New → Blueprint**; koppel de repository en selecteer `render.yaml`.
4. Vul bij `CORS_ORIGIN` later je Netlify-siteadres in, bijvoorbeeld `https://jouw-site.netlify.app`.
5. Deploy. Wacht tot `/api/health` antwoord geeft met `ok: true`.
6. Kopieer de Render-service-URL, bijvoorbeeld `https://filmstupim-api.onrender.com`.

## Stap 2 — Website op Netlify

1. Open `site/config.js`.
2. Vervang `https://VUL-HIER-JE-RENDER-URL-IN` door je echte Render-URL (zonder slash op het einde).
3. Open `render.yaml` en vervang `https://VUL-HIER-JE-NETLIFY-URL-IN` door je Netlify-siteadres.
4. Commit/push de wijzigingen naar GitHub.
5. Deploy de map/repository op Netlify. In Netlify moet de publish directory `site` zijn (dit staat al in `netlify.toml`).
6. Als je het Netlify-adres pas na de eerste deploy weet, vul dat adres in `render.yaml` in en deploy de Render Blueprint opnieuw.

## Stap 3 — Test

1. Open de Netlify-website via HTTPS.
2. De Toy Story-video hoort automatisch klaar te staan.
3. Druk op **Analyseer video**. De server gebruikt Whisper `tiny` om de dialogen te transcriberen en probeert stemmen te groeperen.
4. Controleer de sprekerlabels; automatische stemclustering kan fouten maken.
5. Test daarna pas opnemen, kamer aanmaken/deelnemen en exporteren met twee apparaten.

## Supabase

De bestaande Supabase URL en publishable key staan in de frontend. De eerder aangemaakte RPC-functies moeten nog bestaan: `filmstupim_create_room`, `filmstupim_join_room` en `filmstupim_get_room_state`. Gebruik nooit een `sb_secret_...` key in de website of repository.

## Beperkingen / aandachtspunten

- Dit is een deployklare **basisconfiguratie**, geen bewijs dat je Render/Netlify/Supabase-project al live werkt. De accounts moeten nog gekoppeld en getest worden.
- AI is CPU-gebaseerd en gebruikt het kleine Whisper-model (`tiny`) om geheugengebruik te beperken; herkenning is minder nauwkeurig dan grotere modellen.
- Sprekerlabels zijn vermoedelijke stemclusters, geen automatische identificatie van Woody/Buzz. Hernoem personages zelf en controleer de regels.
- De backend schrijft uploads en takes lokaal op. Bij een herstart of redeploy kan tijdelijke opslag verdwijnen tenzij je persistente opslag toevoegt. Dit pakket is bedoeld voor eerste tests, niet voor langdurige opslag van gebruikersprojecten.
- WebRTC gebruikt een publieke STUN-server. Sommige netwerken vereisen een TURN-server; zonder TURN kan live audio tussen deelnemers soms niet verbinden.
- Grote video-upload en export kosten servergeheugen, opslag en bandbreedte. Test met korte fragmenten voordat je grotere bestanden gebruikt.
- De huidige backend heeft nog geen volledige rate limiting, project-isolatie of productiebeveiligingsaudit. Deel de demo alleen met mensen die je vertrouwt en gebruik geen gevoelige opnames.
