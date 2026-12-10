# Périmètre du skill

À lire quand l'utilisateur demande ce que le skill lit ou écrit, ou avant d'étendre un
script.

- **Transcripts** : les seuls lus sont ceux du projet courant et de ses sous-dossiers
  (`contexte`, métadonnées seulement : types, horodatages, compteurs de tokens) ou celui
  de la session transmis par le hook (veille, qui y cherche en plus un marqueur du skill).
- **`scan`** lit, sous le dossier donné, les `INDEX.md`, les noms des dossiers de chantier
  et, de chaque `plan.md` actif, la date du dernier point et la section « En attente » ;
  rien d'autre, ni journal ni git, et sans rien écrire.
- **Réseau** : aucun accès.
- **Git** est appelé sans shell, en lecture seule sur le dépôt du projet (`rev-parse`,
  `symbolic-ref`, `merge-base`, `ls-files`, `status`, `log`, `check-ignore`,
  `worktree list`). L'historique facultatif écrit seulement dans `.pilotage/.git`
  (`references/historique.md`).
- **Écritures hors de `.pilotage/`** : la ligne ajoutée à `.git/info/exclude` par `init`,
  le fichier pid temporaire de la veille (`$XDG_RUNTIME_DIR`) et, avec l'accord de
  l'utilisateur, une mémoire projet d'une ligne (pointeur vers `.pilotage/INDEX.md`) et
  les promotions de clôture, validées une à une et relues pour en retirer secrets et
  données privées.
- **Slugs** : un slug qui ne respecte pas le format `[a-z0-9-]` est refusé, donc aucune
  commande ne sort de `.pilotage/`.
