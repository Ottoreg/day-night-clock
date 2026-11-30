# Horloge jour / nuit 24 h

Horloge à cadran 24 heures inspirée d'un croquis :

- **12 en haut, 24 (minuit) en bas**, les heures augmentent dans le sens inverse des aiguilles d'une montre ;
- une seule aiguille fait le tour du cadran en 24 h ;
- la **partie sombre (nuit)** va du coucher au lever du soleil et change selon la date et le lieu ;
- une bande intermédiaire montre le **crépuscule civil** (soleil entre 0° et −6° sous l'horizon) ;
- deux traits partent du centre vers le lever et le coucher, comme sur le dessin ;
- une **couronne d'ensoleillement** autour du cadran montre, heure par heure,
  le soleil réel (jaune) ou les nuages (gris), avec le total de la journée.

## Ensoleillement

Les données viennent d'[Open-Meteo](https://open-meteo.com/) (gratuit, sans clé,
appelé directement depuis le navigateur) :

- de J-91 à J+14 : API de prévision (passé récent et prévisions) ;
- avant : archive historique (réanalyse ERA5, depuis 1940) ;
- au-delà de J+14 : pas de données.

Chaque créneau horaire est coloré de gris à jaune selon la part de soleil
pendant la partie de l'heure où le soleil est levé. Survoler un créneau
affiche les minutes de soleil et la couverture nuageuse.
Les données sont demandées en UTC puis converties en heure locale, pour
rester justes de part et d'autre du changement d'heure.

## Lancer

Aucune dépendance : ouvrir `index.html` dans un navigateur.
(ou `npm start` pour servir le dossier en local.)

## Tester

Le panneau **Tests** permet de :

- choisir une **date** (◀ ▶ pour avancer/reculer d'un jour, « Revenir à aujourd'hui ») ;
- figer l'**heure** de l'aiguille avec le curseur (décocher « temps réel »).

Le panneau **Lieu** permet de changer de ville (Tromsø pour voir la nuit polaire
en décembre et le soleil de minuit en juin), de saisir des coordonnées ou
d'utiliser la géolocalisation. Le lieu est mémorisé dans le navigateur.
Les heures sont affichées dans le fuseau horaire de l'appareil.

Tests automatiques (Node 18+) :

```sh
npm test
```

## Fichiers

- `js/sun.js` — calcul du lever/coucher du soleil et du crépuscule civil
- `js/weather.js` — récupération de l'ensoleillement (Open-Meteo)
- `js/clock.js` — dessin du cadran (SVG), aiguille, couronne et contrôles
- `css/style.css` — styles
- `test/sun.test.js` — tests du calcul (Paris, Tromsø)
- `test/weather.test.js` — tests du traitement des données d'ensoleillement
