# DSGet WebApp

Progressive Web App pour piloter Synology Download Station depuis iPhone, iPad et ordinateur.

L'interface reprend le design de l'application iOS DS get (barre orange #FB8C00, liste à glisser, feuilles modales, mode clair/sombre automatique).

## Déploiement
Le workflow GitHub Actions publie automatiquement le contenu du dépôt sur GitHub Pages à chaque push sur `main`. Dans **Settings → Pages**, choisir **GitHub Actions** comme source si ce n'est pas déjà fait.

## Connexion et sécurité
La WebApp communique directement avec l'API DSM en HTTPS. Aucun proxy tiers n'est utilisé. Les identifiants ne sont pas conservés par cette première version. Le SID est gardé uniquement en mémoire pendant la session de la page.

**Point à vérifier :** DSM doit autoriser les requêtes CORS provenant de l'origine GitHub Pages. Si le navigateur bloque la requête, la console et le message de connexion permettront de diagnostiquer ce point. Ne pas désactiver les protections du navigateur.

## Fonctionnalités de cette première base
- Connexion DSM avec prise en charge du code 2FA
- Liste des tâches, actualisée toutes les 3 secondes
- Pause, reprise et suppression
- Ajout de liens HTTP/HTTPS/FTP/magnet et fichiers torrent
- Interface installable et shell disponible hors ligne

Les fonctions avancées (détails, choix de destination et priorités de fichiers) seront ajoutées ensuite.
