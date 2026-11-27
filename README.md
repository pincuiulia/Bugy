# Bugy: buget personal (PWA + Neon)

Aplicație web pe care o instalezi pe iPhone din Safari („Add to Home Screen”). Nu trebuie publicată în App Store.
Datele stau în telefon și se sincronizează în baza ta de date Neon (Postgres) prin două funcții Vercel. Merge și offline: modificările făcute fără internet se trimit la următoarea conectare.

## Ce conține

| Fișier | Rol |
|---|---|
| `index.html` | Toată aplicația: Acasă, Istoric, Rezumat, Setări |
| `api/sync.js` | `POST /api/sync`: trimite modificările locale și le primește pe cele de pe server |
| `api/health.js` | `GET /api/health`: aplicația verifică dacă există server |
| `lib/` | Validare, SQL pentru sincronizare, autentificare cu cheie |
| `schema.sql` | Tabelele din Neon |
| `sw.js`, `manifest.webmanifest`, `icons/` | Instalare pe Home Screen și funcționare offline |

## Instalare

### 1. Vercel + Neon
1. Pe [vercel.com](https://vercel.com): **Add New → Project**, importă repo-ul `Bugy`, Framework Preset: **Other**, **Deploy**.
2. În proiect: **Storage → Create Database → Neon** și conectează baza la proiect. Vercel adaugă singur `DATABASE_URL`.
3. Tabelele se creează automat la prima sincronizare. Nu trebuie rulat nimic în Neon (`schema.sql` e doar pentru referință).

### 2. Cheia de acces (APP_TOKEN)
1. Deschide adresa aplicației → **Setări → Sincronizare Neon → Generează cheia APP_TOKEN** → **Copiază**.
2. În Vercel: **Settings → Environment Variables**, adaugă `APP_TOKEN` cu valoarea copiată.
3. **Deployments → Redeploy**, ca serverul să vadă variabilele noi.
4. Salvează cheia în aplicația Parole, ca s-o ai și pe telefon.

Cheia e „parola” aplicației. Fără ea, serverul refuză orice cerere. Trebuie să aibă cel puțin 24 de caractere.

### 3. iPhone
1. Deschide adresa Vercel în **Safari**.
2. Share → **Add to Home Screen**.
3. Deschide aplicația de pe Home Screen → **Setări → Sincronizare Neon**, lipește cheia și apasă **Salvează cheia**.

Indicatorul din dreapta sus trebuie să arate **Sincronizat**.

## Ce poți personaliza (din Setări)
- 6 teme pastel, fiecare cu variantă de noapte, plus culoare de accent proprie
- mod luminos, întunecat sau automat
- rotunjirea colțurilor și intensitatea „colțurilor pastelate”
- font (rotunjit, simplu, serif, mono), densitate, limba (RO/EN)
- venit planificat, țintă de economisire, ziua în care începe luna bugetară (de exemplu ziua salariului), moneda
- categorii: nume, emoji, culoare, buget sau țintă lunară, fixă sau variabilă, ordine, ascunse
- plăți fixe: sumă, categorie, zi din lună; le bifezi de pe ecranul Acasă
- ce secțiuni apar pe ecranul principal
- separator CSV: `,` pentru Google Sheets, `;` pentru Excel în română

Numele aplicației se schimbă în `manifest.webmanifest` și în `<title>` / `apple-mobile-web-app-title` din `index.html`.

## Sold și report de la o lună la alta
- Aplicația ține un sold de cont curent. La prima deschidere bifezi ce ai primit și plătit deja luna asta, apoi scrii cât îți arată banca. Poți corecta oricând din **Setări → Buget → Sold în cont acum**.
- Ce rămâne la final de lună apare în luna următoare la **Din luna trecută**. Transferurile la economii scad soldul contului curent.
- **Venit pentru luna următoare:** bifează-l la salariul care intră la final de lună. Nu intră în banii lunii curente, ci în soldul cu care începi luna următoare.
- **Plăți fixe:** au o sumă și o zi standard. Atingând o plată pe Acasă îi schimbi suma sau data (orice dată) doar pentru luna respectivă, sau o sari. Bifa se pune și se scoate dintr-o atingere.

## Planificare în avans
- Pe **Acasă**, săgețile de lângă lună te duc până la 12 luni înainte. Pentru o lună viitoare vezi **Liber după plan**: venitul așteptat minus bugete, plăți fixe și ce ai planificat.
- O categorie contează în plan cu valoarea mai mare dintre bugetul ei și ce ai planificat în ea. Un cadou de 600 lei în „Altele” (buget 0) mărește planul cu 600 lei.
- **Planifică o cheltuială** (sau + când ești pe o lună viitoare) adaugă o tranzacție planificată. Nu intră la „cheltuit” până nu o bifezi. La bifare, dacă data e în viitor, primește data de azi.
- Ce ai planificat și n-ai bifat apare în luna curentă ca **restant**.
- Venitul extra (bonus, proiecte) se planifică la fel, ca tranzacție de tip Venit.

## Date și export
- **Rezumat:** orice lună din trecut, calculată din tranzacții: venit, cheltuieli, economii, rata economisirii, cheltuieli pe zile, pe categorii față de buget și față de luna trecută, fix vs. variabil.
- **CSV:** pentru luna curentă sau pentru tot istoricul (Rezumat sau Setări → Date).
- **Backup `.json`** + import: îl poți salva în Files/iCloud. Importul combină datele, nu le suprascrie.
- **Calendar `.ics`:** plățile fixe cu zi setată devin evenimente lunare, cu alertă la ora 9, în aplicația Calendar. Plățile setate pe 29–31 apar în ultima zi a lunii.

## Cum funcționează sincronizarea
- Fiecare înregistrare are un `id` generat în telefon și un `updatedAt`. La conflict câștigă modificarea cea mai recentă (last-write-wins).
- Ștergerile sunt „soft” (`deleted = true`), ca să ajungă și pe celelalte dispozitive. Ai **Anulează** după fiecare ștergere.
- **Resincronizare completă** (Setări) descarcă din nou tot de pe server.
- Butonul „Șterge datele de pe acest dispozitiv” nu atinge serverul.
- **Resetează tot** (Setări → Date) șterge totul de pe server și de pe toate dispozitivele. Alegi între „Ca la prima instalare” (categoriile și plățile fixe implicite) și „Complet goală”. Celelalte dispozitive se resetează singure la următoarea sincronizare.

## Securitate, pe scurt
- Browserul nu vorbește direct cu baza de date. Connection string-ul stă doar în Vercel. Toate cererile trec prin `/api/sync`, care verifică cheia și validează fiecare câmp.
- Cheia stă în telefon (localStorage). Cine are și adresa, și cheia poate citi bugetul, așa că nu le trimite nimănui.
- Dacă bănuiești că a scăpat cheia: schimbă `APP_TOKEN` în Vercel, fă redeploy și introdu cheia nouă în aplicație.

## Rulare locală
```bash
npm install
npx vercel dev
```
Fără server (de exemplu dacă deschizi `index.html` direct), aplicația merge în mod **Local**, cu datele doar în browser.
