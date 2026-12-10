# Formats du dossier `.pilotage/`

À lire à l'ouverture d'un chantier, à la création d'un fichier complémentaire, ou en cas
de doute sur l'endroit où ranger une information.

## Sommaire

- Rôle de chaque fichier
- Une seule source par information
- Sections de `plan.md`
- `connaissances.md`
- Journal : statuts `[fait]` et `[décision·agent]`
- Identifiants
- Fichiers complémentaires (dont le registre d'essais)
- Promotion hors du chantier
- Specs et plans détaillés existants
- Plan superpowers en cours d'exécution
- Nettoyage à chaque point d'étape

## Rôle de chaque fichier

| Fichier            | Contenu                                                                   | Écriture                           | Lecture                                                          |
|--------------------|---------------------------------------------------------------------------|------------------------------------|------------------------------------------------------------------|
| `INDEX.md`         | Une ligne par chantier : objectif, étape, date                            | Réécrit (modification ciblée)      | Sa ligne à la reprise ; en entier avec `reprise` sans chantier   |
| `plan.md`          | État courant et ce qui s'impose maintenant                                | Réécrit section par section        | À la reprise du chantier                                         |
| `journal.md`       | Historique : constats, décisions, changements d'avis, pistes abandonnées  | **Ajout en fin seulement**         | Par la fin (`reprise` montre les 3 dernières entrées)            |
| `connaissances.md` | Synthèse par thème de ce qui est établi, sources externes datées          | Réécrit section par section        | Titres seulement à la reprise ; une section quand on en a besoin |
| `decisions/`       | Décisions avec contexte, options comparées, conditions de remise en cause | Une par fichier, statut mis à jour | Seulement si le plan ou le journal y renvoie et que c'est utile  |
| Autres             | Ce qui n'entre pas dans les précédents                                    | Selon la nature                    | Seulement si la tâche du moment en a besoin                      |

`plan.md` est la vue à jour, `journal.md` est la trace : sans journal, on perd le
pourquoi et les revirements ; sans plan, une reprise devrait relire tout le journal.
`connaissances.md` répond à « que sait-on ? », le journal à « que s'est-il passé ? ».

## Une seule source par information

Une information recopiée dans deux fichiers finit par diverger, et la reprise ne sait plus
laquelle croire.

- **L'avancement** ne vit que dans les cases du macro-plan de `plan.md`. Pas de second
  décompte dans le journal, un registre ou un fichier complémentaire.
- **Les règles en vigueur** ne vivent que dans « En vigueur » ; ailleurs, on y renvoie.
- **Un fait établi** vit dans `connaissances.md` ; le journal garde seulement la ligne
  datée de sa découverte.
- **En cas de contradiction** entre fichiers : `plan.md` > `journal.md` (entrée la plus
  récente) > `decisions/` > `connaissances.md` > fichiers complémentaires. Corriger le
  fichier en retard au point d'étape suivant, et signaler l'écart à l'utilisateur.

## Sections de `plan.md`

| Section                        | Contenu                                                                                                                                                                                                          |
|--------------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| En-tête                        | Objectif ; **critère de fin**, de préférence une commande et le résultat attendu (`npm test` → 0 échec ; `curl …/health` → 200) ; dates                                                                          |
| Où on en est                   | Prose courte pour un chantier linéaire ; tableau « Axe \| État \| Reste à vérifier » quand il avance sur plusieurs fronts                                                                                        |
| Plan                           | Macro-plan à cocher. Une étape cochée a son `[fait]` au journal. Un arrêt pour relecture par l'utilisateur se marque `⏸ relecture`                                                                                |
| En vigueur                     | `[directive]` et `[décision·…]` actives, chacune avec un renvoi à sa source                                                                                                                                      |
| Hypothèses à vérifier          | `[hypothèse H1] … → vérifier par : … · bloque : <étape ou identifiant>`                                                                                                                                                 |
| En attente de l'utilisateur    | `[question Q1]` à trancher, `[attente A1]` actions à faire de son côté                                                                                                                                                 |
| Reporté volontairement         | Ce qu'on a choisi de ne pas faire maintenant : quoi, pourquoi, ce qui déclencherait sa reprise. Distingue un choix assumé d'un oubli                                                                              |
| Pièges connus                  | Faux échecs et comportements trompeurs déjà rencontrés, avec la consigne (« 404 passagers du service X : relancer avant de conclure »). Évite de déboguer un faux problème après une reprise                    |
| Hors dépôt                     | Tout ce qui a changé hors de git (fichiers installés ou remplacés, configuration système, base, service distant, ressource temporaire à supprimer avec son échéance) : quoi, où, original, retour arrière           |
| Repères                        | Fichiers clés (`chemin:ligne`), commandes de vérification, procédures copiables, une ligne par fichier complémentaire (« ce qu'il contient → quand le lire »). `reprise` signale les chemins cités introuvables |

## `connaissances.md`

- Rangé **par thème**, réécrit au fil du travail (ce n'est pas un journal).
- Chaque **titre de section** dit son niveau de confiance et l'étendue de la preuve :
  « Format des fichiers X (confirmé : 40 fichiers relus et réécrits sans écart) »,
  « Ordre de chargement (déduit du code, non vérifié en exécution) ». `reprise` n'affiche
  que les titres : ils doivent suffire à savoir ce qui est acquis.
- Quand une section mélange les niveaux, un suffixe par élément : `[confirmé]`,
  `[source : doc officielle]`, `[déduit]`, `[non vérifié]`.
- Les faits qui changent vite (version, URL, quota, prix) portent leur date de
  vérification, et sont revérifiés avant de s'appuyer dessus si elle est ancienne.
- Section « Sources externes » : date, titre, URL, ce qu'on en retient.

## Journal : statuts `[fait]` et `[décision·agent]`

Une entrée par point d'étape (ou par événement important), ajoutée en fin de fichier :

```
## 2026-10-09 15:40 · session 1a2b3c4d — <titre court>
- [fait] Étape 2 : export CSV — preuve : `npm test -- export` 0 échec (12 avant) — commits abc1234..def5678
- [décision·agent C4] Pagination par curseur plutôt que par offset — pourquoi : tri instable — coût si faux : faible (1 fonction)
- [constat] L'API renvoie 429 au-delà de 10 req/s (source : `scripts/sonde.sh`, sortie dans mesures/429.txt)
- [remplace] D2 (format JSON) → [directive D5] CSV, à la demande de l'utilisateur
```

- Le titre porte les 8 premiers caractères de l'identifiant de session (ligne `Session`
  de `contexte`). Il relie l'entrée au transcript d'où elle vient : quand le suivi résume
  trop, on y retrouve le texte exact d'une consigne ou d'une discussion. Sans identifiant
  (autre agent, transcript introuvable), l'omettre. Les entrées sans session restent
  valides. Le transcript disparaît après `cleanupPeriodDays` (30 jours par défaut dans
  Claude Code) : la référence n'est qu'un filet, elle ne remplace pas une entrée complète.
- `[fait]` : une étape terminée cite **la commande de vérification, son résultat, et les
  commits**. Sans preuve, ce n'est pas un `[fait]`, c'est une affirmation.
- `[décision·agent]` indique le **coût si faux** (faible, moyen, élevé, et pourquoi).
  C'est ce qui dit quoi revérifier en priorité à la reprise. Un coût élevé justifie un
  fichier dans `decisions/` et, idéalement, une validation par l'utilisateur.
- `[décision·Claude]`, ancien nom de `[décision·agent]`, reste reconnu dans les journaux
  existants. Écrire `[décision·agent]` dans les nouvelles entrées.
- La source d'un constat peut être un sous-agent (« source : relecture par un sous-agent,
  rapport résumé ici ») : préciser alors ce qu'il a vérifié.

## Identifiants

Inspirés des `FR-001` de spec-kit : un renvoi court et sans ambiguïté coûte moins cher
qu'une citation recopiée, et ne diverge pas de l'original.

| Préfixe | Statuts                                      |
|---------|----------------------------------------------|
| `D`     | `[directive]`                                |
| `C`     | `[décision·utilisateur]`, `[décision·agent]` |
| `H`     | `[hypothèse]`                                |
| `Q`     | `[question]`                                 |
| `A`     | `[attente]`                                  |

- L'identifiant s'écrit **dans la marque, là où l'élément est défini** :
  `[hypothèse H3] …`. C'est ce que `reprise` compte pour afficher les prochains libres
  (dans `plan.md`, `journal.md`, `connaissances.md`). Ailleurs, l'identifiant seul :
  `bloque : H3`, `[remplace] C2 → C6`, « En vigueur : D1, C3 ».
- Numérotation par chantier, croissante, **jamais réutilisée ni renumérotée**, même
  quand l'élément est réglé et retiré du plan : le journal le cite encore.
- Une décision détaillée garde son numéro de fichier (`decisions/003-…`) ; sa ligne
  dans « En vigueur » porte aussi un `C`.
- `[fait]`, `[constat]`, `[abandonné]` n'en ont pas : on ne les remplace pas, on les
  date.
- Chantier ouvert avant cette règle : ne pas renuméroter l'existant ; attribuer des
  identifiants aux éléments encore actifs au prochain point d'étape.

## Fichiers complémentaires

Les fichiers de base sont un minimum, pas un cadre fermé. Quand un contenu alourdirait
le plan ou noierait le journal, lui donner son propre fichier ou dossier : inventaire à
cocher, mesures, notes de recherche, cartographie du code, matrice de compatibilité,
brouillon de message, compte rendu d'échange, scripts de contrôle… Nommer d'après le
contenu (`inventaire-endpoints.md`, `mesures/`, `controles/`), pas d'après la date.

- **Cité depuis « Repères »** de `plan.md`. Un fichier que rien ne cite est perdu.
  `reprise` liste ces fichiers avec leur taille, sans les afficher.
- **Mêmes statuts** que le reste dès qu'il contient des affirmations.
- **Décisions et changements d'avis restent dans le journal**, même s'ils le concernent.
- **Conserver les preuves** : un script ou une sortie qui a servi à établir un fait ou à
  valider une étape est copié dans `.pilotage/<chantier>/` (par exemple `controles/`),
  jamais laissé dans un dossier temporaire de la session (scratchpad), qui disparaît
  avec elle.
- **Gros fichiers de données** : ne pas les lire en entier ; noter dans « Repères » la
  commande qui en extrait l'utile.
- Une partie qui a son propre plan devient un chantier séparé, relié au premier.
- Ce qui sert à plusieurs chantiers vit à la racine de `.pilotage/`, cité depuis `INDEX.md`.

### Registre d'essais

`pilotage.mjs modele <slug> essais`. Pour une migration, un déploiement, une
configuration, un essai manuel par l'utilisateur. La colonne « À observer » se remplit
**avant** l'essai : c'est la prédiction, elle empêche de réinterpréter le résultat après
coup. Chaque essai a sa colonne de retour arrière, et sa ligne dans « Hors dépôt » s'il
modifie quelque chose hors de git.

## Promotion hors du chantier

Le suivi reste dans `.pilotage/`, hors git : un piège noté ici sera redécouvert par le
chantier suivant. Ce qui vaut au-delà du chantier en sort par une promotion, proposée à
la clôture (`references/ouvrir-clore.md`) et validée par l'utilisateur. Inspiré de
l'« Agentic Garbage Collector » (capturer, faire remonter, distiller) de
[Harness Engineering for Coding Agents](https://deepsense.ai/blog/harness-engineering-for-coding-agents-9-patterns-for-more-reliable-ai-assisted-development/)
(deepsense.ai, 2026).

- **Marquer au fil de l'eau** : au point d'étape, terminer par `→ à promouvoir` la ligne
  qui vaut au-delà du chantier (piège d'un outil, convention du projet, raison d'un choix
  qu'un futur lecteur du code devra connaître). À la clôture, la liste se retrouve par
  `grep -rn 'à promouvoir' .pilotage/<slug>/` au lieu d'être reconstituée de mémoire.
- **Destinations**, de la plus locale à la plus large :

  | Ce qui a été appris                                       | Destination                                                         |
  |-----------------------------------------------------------|---------------------------------------------------------------------|
  | Raison d'un changement précis, piste écartée              | Corps du commit, description de la MR                               |
  | Convention, piège ou point d'entrée du projet             | Fichier d'instructions du projet (`CLAUDE.md`, `AGENTS.md`)         |
  | Invariant du code, régression déjà subie                  | Test de régression qui dit ce qu'il protège et pourquoi             |
  | Erreur détectable mécaniquement                           | Linter, hook, contrôle de CI                                        |
  | Piège d'un outil, valable dans tous les projets           | Instructions globales de l'utilisateur                              |
  | Propre au chantier                                        | Rien : reste dans le suivi                                          |

- **Seuil** : une note isolée reste une note. Le même piège rencontré deux fois (dans ce
  chantier ou un précédent), ou deux ou trois interventions de l'utilisateur sur le même
  thème, justifient une règle, un test ou un contrôle plutôt qu'une ligne de plus.
- **Écrire une règle comme une intention** : le but visé, comment décider sur le moment,
  quoi faire en cas de doute. Garder « jamais » et « toujours » pour les invariants
  (secrets, opérations destructives, production) : une règle absolue est appliquée à la
  lettre, y compris aux cas voisins qu'elle n'avait pas prévus.
- **Généraliser avec prudence** : une règle tirée d'un seul incident colle souvent au cas
  d'origine. Dans le doute, choisir la destination la plus locale.

## Specs et plans détaillés existants

Un projet a souvent déjà une spec ou un plan d'exécution détaillé (par exemple dans
`docs/superpowers/`). Ne pas les recopier dans `.pilotage/` : `plan.md` y renvoie depuis
« Repères » et garde seulement le macro-plan. Une fois exécuté, un plan détaillé est
figé : c'est de l'historique, et les écarts se tracent au journal (`[remplace]`), pas en
le réécrivant.

## Plan superpowers en cours d'exécution

`superpowers:executing-plans` et `superpowers:subagent-driven-development` tiennent un
registre par plan : `.superpowers/sdd/<plan>/progress.md` (ignoré par git). Première
ligne `# SDD ledger — plan: <fichier>`, puis une ligne `Task <N>: complete (commits …)`
par tâche terminée, et les arbitrages pris en cours de route. superpowers **supprime ce
dossier** quand la revue finale de la branche est propre, avant
`finishing-a-development-branch`, et `git clean -fdx` le détruit aussi.

**Condition** : l'allègement ci-dessous ne vaut que si l'un des deux skills a été
invoqué **dans la session courante** et que son registre existe. Plan exécuté à la main,
dans une autre session, ou registre absent : le journal se tient comme d'habitude, sans
rien déléguer.

Quand la condition est remplie :

- **Reste dans le registre seul** : l'avancement tâche par tâche, les arbitrages
  techniques internes à une tâche, les tours de revue. Ne pas les recopier.
- **Le `[fait]` d'une macro-étape** renvoie au registre et aux commits :
  `[fait] Étape 3 : tâches 1 à 6 du plan — preuve : progress.md (6 complete), suite
  verte — commits abc1234..def5678`.
- **Va toujours au journal**, dès le point d'étape : directives et décisions de
  l'utilisateur, changements d'avis, constats coûteux, pièges, reports, changements
  « Hors dépôt », et tout arbitrage qui écarte le plan de sa spec.
- **Avant la revue finale de la branche** (donc avant la suppression du registre) :
  relire le registre (`grep -n -v 'Task [0-9]*: complete' <registre>` suffit souvent)
  et remonter au journal ce qui doit survivre au plan. Ensuite, le journal ne cite plus
  `progress.md` comme preuve, mais les commits.

## Nettoyage à chaque point d'étape

Une section « en attente » qui n'est plus vraie trompe la reprise autant qu'une
information manquante.

- Retirer de « Hypothèses à vérifier » ce qui a été vérifié (devenu constat ou abandonné).
- Retirer de « En attente de l'utilisateur » ce qui a été tranché ou fait.
- Une section vide porte « aucune » plutôt que de rester vide : on sait qu'elle a été
  revue.
- « Où on en est » reste court : les détails vont au journal ou dans un fichier
  complémentaire.
