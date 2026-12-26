# رَيِّس الطريق · Rayyes Ettrik

Application de transport en Tunisie, avec رَيِّس البحار (Rayyes el Bhar) comme partie pêche. Un seul code Expo (React Native) pour Android, iPhone et le web, en arabe (droite à gauche) et en français.

## Les deux parties

| | Transport général (`src/app/general/`) | رَيِّس البحار, la pêche (`src/app/patron/`, `src/app/driver/`) |
| --- | --- | --- |
| Transporteur | Publie ses disponibilités : catégorie, trajet (ville et cité), date, remarques. | Cherche les demandes, accepte, passe « en route » puis « livrée ». |
| Client | Cherche par catégorie, trajet, date et heure, puis appelle ou écrit sur WhatsApp et laisse un avis. | Publie une demande, confirme les étapes, note le chauffeur. |

Le même compte sert aux deux parties. L'admin valide les véhicules (photo, immatriculation, matricule fiscale) et les paiements manuels.

## Tarifs

Les mêmes partout, dans la table `settings` : `free_until` (tout est gratuit jusqu'à ce jour inclus), puis `trial_days` jours gratuits après l'inscription d'un transporteur, `price_subscription` par mois, `price_availability` par disponibilité (payé par le transporteur) et `price_request` par demande de pêche (payé par le client). Par exemple :

```sql
update settings set value = '2027-03-31' where key = 'free_until';
```

Le paiement est manuel tant qu'il n'y a pas de patente : l'utilisateur envoie la référence de son virement, l'admin valide en un clic. Un abonnement validé dure 30 jours.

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

Le fichier `.env` contient l'adresse du projet Supabase et sa clé publique (prévue pour être publique ; la sécurité vient des règles d'accès de la base). Sans `.env`, ou avec `EXPO_PUBLIC_DEMO=1`, l'app tourne en **mode démo** : les données restent sur l'appareil, avec les comptes `admin@demo.tn`, `patron@demo.tn` et `chauffeur@demo.tn` (mot de passe `demo1234`).

## Publier la version web (gratuit)

```bash
npm run build:web   # crée le dossier dist/
```

Le site est publié par **Cloudflare Workers** (Worker `rayyes-el-bhar`), relié à ce dépôt GitHub : chaque push sur `main` lance `npx wrangler deploy`, qui construit le site (`build.command` dans `wrangler.jsonc`) puis publie le dossier `dist/`. Les adresses inconnues renvoient vers l'app (`not_found_handling: single-page-application`).

## Base de données (Supabase)

Les migrations sont dans `supabase/migrations/`. Il faut appliquer une nouvelle migration au projet `rayyes-el-bhar` avant de publier l'app qui l'utilise.

- Transport général : `availabilities`, `transporter_contacts`, `transporter_reviews`.
- Tables communes et pêche : `profiles`, `vehicles`, `locations` (20 ports et marchés), `transport_requests`, `payments`, `subscriptions`, `ratings`, `settings`.
- Les règles d'accès (Row Level Security) garantissent qu'un chauffeur sans accès actif (gratuit ou payé) et véhicule validé ne voit aucune demande, qu'un utilisateur ne peut pas se donner le rôle admin, et que deux chauffeurs ne peuvent pas prendre la même course.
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

Carte OpenStreetMap, notifications push (il faut une version installée de l'app, pas Expo Go), offres de plusieurs chauffeurs, transport de bateaux et casting de marins (le champ `service_type` est déjà prévu).

## Structure

```
src/app/          écrans (Expo Router)
src/components/   composants partagés
src/lib/          accès aux données (Supabase ou démo), session, thème
src/i18n/         textes arabe et français
supabase/         migrations SQL
assets/brand/     logo et icône
```
