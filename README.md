# Km Leasing

Petite webapp mobile-first (PWA installable) pour suivre le kilométrage d'un contrat de leasing :
savoir si on est **en avance ou en retard**, voir sa **moyenne réelle km/mois**, la **projection à échéance**
et le **coût des kilomètres supplémentaires**.

Stack la plus légère possible : **HTML / CSS / JS vanilla**, aucun build, aucune dépendance.
Les paramètres du contrat et le dernier kilométrage saisi sont sauvegardés en `localStorage`.

## Fonctionnalités

- Kilométrage théorique du jour (répartition linéaire sur la durée du contrat).
- Saisie du kilométrage réel → statut avance / retard, moyenne km/mois, projection et coût.
- Paramètres configurables (⚙︎) : kilométrage total, durée en années, date de début, tarif €/km.
- Installable sur mobile (PWA) et fonctionne hors-ligne (service worker).

## Développement local

Servir le dossier avec n'importe quel serveur statique (le `file://` direct désactive le service worker) :

```bash
npx serve .
# ou
python3 -m http.server 5555
```

Puis ouvrir http://localhost:5555

## Déploiement sur Coolify

Deux options, au choix :

### Option A — Dockerfile (recommandée)
1. Pousser ce dépôt sur Git (GitHub/GitLab).
2. Dans Coolify : **New Resource → Application → depuis le dépôt Git**.
3. Build Pack : **Dockerfile** (détecté automatiquement).
4. Port exposé : **80**.
5. Déployer. Coolify génère le certificat HTTPS (Let's Encrypt) automatiquement — indispensable pour la PWA.

### Option B — Site statique
1. New Resource → Application → Build Pack : **Static**.
2. Publish directory : `.` (racine).
3. Déployer.

## Structure

```
index.html                 interface + styles
app.js                     logique de calcul + persistance + PWA
manifest.webmanifest       métadonnées PWA
sw.js                      service worker (cache hors-ligne)
icon.svg / icon-*.png      icônes
Dockerfile / nginx.conf    déploiement Coolify
```

## Mettre à jour l'app après un changement

Après modification, incrémenter `CACHE_VERSION` dans `sw.js` (ex. `kmleasing-v2`)
pour forcer les navigateurs à recharger la nouvelle version.
