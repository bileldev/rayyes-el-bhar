# رَيِّس البحار · Rayyes el Bhar

Application de transport de poisson et de matériel de pêche en Tunisie. Un seul code Expo (React Native) pour Android, iPhone et le web, en arabe (droite à gauche) et en français.

## Ce que fait la version 1

| Rôle | Ce qu'il peut faire |
| --- | --- |
| Patron | Crée une demande (type de charge, poids, froid, départ, arrivée, date, prix proposé), paie 10 DT pour la publier, voit le chauffeur qui accepte et l'appelle, note le chauffeur. |
| Chauffeur | Ajoute son véhicule, paie l'abonnement de 10 DT par mois, cherche les courses partout en Tunisie (ports suggérés ou lieu libre, date, froid), accepte, passe « en route » puis « livrée », note le patron. |
| Admin | Valide les paiements manuels (D17, Flouci, espèces), valide les véhicules, voit les chiffres. |

Le paiement est manuel tant qu'il n'y a pas de patente : l'utilisateur envoie la référence de son virement, l'admin valide en un clic. Un abonnement validé dure 30 jours ; une demande validée devient visible aux chauffeurs abonnés.

## Un seul appareil par compte chauffeur

Un compte chauffeur ne marche que sur un appareil à la fois, pour qu'un groupe ne partage pas un seul abonnement. La dernière connexion gagne : l'appareil précédent est déconnecté dans la minute, avec un message. La base refuse aussi la recherche, l'acceptation et les changements de statut venant d'un autre appareil (fonctions `claim_device`, `is_current_device`, `driver_search`).

Pour l'étendre aux futurs rôles (ouvrier, pêcheur), ajouter le rôle dans `public.single_device_roles()` et dans `SINGLE_DEVICE_ROLES` (`src/lib/supabaseApi.ts`). Les patrons et l'admin ne sont pas limités.

## Mises à jour automatiques

- **Site web :** `npm run build:web` donne un numéro de version à chaque build. À l'ouverture, l'app charge toute seule la dernière version publiée. Si elle est déjà ouverte, un bandeau « Mettre à jour » apparaît (vérification toutes les 5 minutes).
- **Apps Android et iPhone :** elles utilisent EAS Update (Expo). Une seule fois : `npx eas-cli@latest login`, puis `npx eas-cli@latest init` et `npx eas-cli@latest update:configure`. Ensuite chaque `npm run update:mobile` envoie la nouvelle version aux apps installées : elle se télécharge en arrière-plan et s'applique au prochain lancement, ou tout de suite avec le bandeau.
- Une mise à jour à distance ne peut changer que le code de l'app (écrans, textes, règles). Ajouter un module natif (par exemple les notifications push) demande un nouveau build publié sur le store.

## Lancer l'app

```bash
npm install
npm run web        # ouvre la version web
npm start          # QR code pour Expo Go sur téléphone
```

Le fichier `.env` contient l'adresse du projet Supabase et sa clé publique (prévue pour être publique ; la sécurité vient des règles d'accès de la base). Sans `.env`, ou avec `EXPO_PUBLIC_DEMO=1`, l'app tourne en **mode démo** : les données restent sur l'appareil, avec les comptes `admin@demo.tn` et `patron@demo.tn` (mot de passe `demo1234`).

## Publier la version web (gratuit)

```bash
npm run build:web   # crée le dossier dist/
```

Le site est en ligne sur **https://rayyes-el-bhar.pages.dev** (projet Cloudflare Pages `rayyes-el-bhar`).

Chaque push sur `main` le republie grâce à `.github/workflows/deploy-web.yml`. Il faut une seule fois ajouter le secret `CLOUDFLARE_API_TOKEN` dans GitHub (Settings → Secrets and variables → Actions) : une clé API Cloudflare avec la permission « Cloudflare Pages : Edit ». Le fichier `public/_redirects` renvoie toutes les adresses vers l'app.

## Base de données (Supabase)

Les migrations sont dans `supabase/migrations/`, déjà appliquées au projet `rayyes-el-bhar`.

- 8 tables : `profiles`, `vehicles`, `locations` (20 ports et marchés), `transport_requests`, `payments`, `subscriptions`, `ratings`, `settings`.
- Les règles d'accès (Row Level Security) garantissent qu'un chauffeur sans abonnement actif et véhicule validé ne voit aucune demande, qu'un utilisateur ne peut pas se donner le rôle admin, et que deux chauffeurs ne peuvent pas prendre la même course.
- Les actions sensibles passent par des fonctions : `accept_request`, `set_request_status`, `review_payment`, `validate_vehicle`, `rate_trip`.

### Devenir admin

Crée ton compte dans l'app comme patron, puis dans l'éditeur SQL de Supabase :

```sql
update profiles set role = 'admin' where id = (select id from auth.users where email = 'ton@email');
```

### Numéros de paiement

```sql
update settings set value = 'XX XXX XXX' where key = 'd17_number';
update settings set value = 'XX XXX XXX' where key = 'flouci_number';
```

## Pas encore dans la v1

Carte OpenStreetMap, notifications push (il faut une version installée de l'app, pas Expo Go), photos des documents, offres de plusieurs chauffeurs, transport de bateaux et casting de marins (le champ `service_type` est déjà prévu).

## Structure

```
src/app/          écrans (Expo Router)
src/components/   composants partagés
src/lib/          accès aux données (Supabase ou démo), session, thème
src/i18n/         textes arabe et français
supabase/         migrations SQL
assets/brand/     logo et icône
```
