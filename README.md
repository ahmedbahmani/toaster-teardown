# Grille-Pain Mécanique — Teardown 3D Interactif

Visualisation 3D interactive d'un grille-pain mécanique démontrant le fonctionnement couplé de son **bilame thermostatique (invar / laiton)**, de son **électro-aimant de maintien**, de son **ressort de rappel** et de ses **résistances en nichrome**.

## Fonctionnalités

- **Modèle physique unifié (`physics.js`)** : courbure du bilame par la formule de Timoshenko, force de rappel du ressort (loi de Hooke), force magnétique en fonction de l'entrefer, et thermique analytique.
- **Scène 3D procédurale (`toaster.js`, `stage.js`)** : bilame bicolore laiton/invar déformable en temps réel, électro-aimant avec lignes de flux magnétique, contacteur principal à lames de cuivre, came excentrique reliée au thermostat (1–6), résistances sur mica et brunissage progressif des tranches de pain.
- **Console interactive (`console.js`)** : schéma électromécanique 2D animé en temps réel, 6 jauges synchronisées, sélecteur de thermostat (1–6), 6 vues caméra (`VUE 3/4`, `BILAME`, `AIMANT`, `CHARIOT`, `NICHROME`, `FACE`), mode coupe / rayons X / fermé, vue éclatée et étiquettes 3D.
- **Page autonome hors-ligne** : `index.html` embarque l'ensemble du simulateur (~795 Ko) et fonctionne directement dans le navigateur ou via GitHub Pages.

## Utilisation

Ouvrir `index.html` dans un navigateur moderne (ou activer **GitHub Pages** sur la branche `main`).

### Contrôles
- **Glisser** : orbiter autour du mécanisme
- **Molette** : zoomer / dézoomer
- **Espace** : pause / lecture du cycle
- **Touches `1` à `6`** : régler le thermostat de brunissage
