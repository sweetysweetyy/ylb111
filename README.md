# Ylb91

Bonjour. Importe le dépôt tel quel et fais-le tourner (ne refais pas l’interface ni les fonctionnalités): https://github.com/sweetysweetyy/ylb90. Le projet utilisera mon Supabase que je connecterai  dans les connecteurs de ce projet (à la fin de l'import) et Lovable AI pour les fonctionnalités de l'app. Pas besoin de tester l'app, je le ferai moi même. Consigne obligatoire à suivre: Reste sur une implémentation simple, sans ajouter de bibliothèques lourdes, pour optimiser les performances et le coût de génération.

This project was built with [Lovable](https://lovable.dev).

## Aura — outils fichiers réutilisables

Sky Cloud est le pivot d’échange, sans workflow imposé ni migration SQL. Les exports utilisent les bibliothèques PDF déjà installées et créent le dossier demandé si nécessaire.

| Action | Paramètres principaux |
| --- | --- |
| `skydoc.exporter_pdf_vers_skycloud` | `document` (id ou titre exact), `dossier` facultatif (Documents) |
| `skytab.exporter_vers_skycloud` | `tableur` (id ou nom exact), `format` (pdf/csv), `dossier` facultatif (Documents) |
| `skysygn.importer_depuis_skycloud` | `file_id`, `title` facultatif |
| `skysygn.ajouter_client` | `name`, `email` ; retourne le client existant si déjà autorisé |
| `skysygn.sauvegarder_pdf_signe_dans_skycloud` | `id`, `dossier` facultatif (Contrats signés) |
| `bizcontacts.joindre_fichier_skycloud` | `contact_id`, `file_id` |
| `sendy.envoyer_email_sendy` | paramètres existants + `skycloud_file_ids` facultatif (5 maximum) |

Les nouveaux outils acceptent aussi `requestId` facultatif et utilisent le journal anti-doublon existant. Les transferts vérifient le propriétaire et refusent les fichiers chiffrés ; déchiffrez-les dans Sky Cloud d’abord. Les imports PDF sont limités à 20 Mo ; les pièces jointes Sendy à 20 Mo au total pour limiter la mémoire. Le tableur exporté est la version courante de l’historique, avec repli sur le CSV existant. Les PDF reproduisent les titres, paragraphes, listes et tableaux, pas la mise en page HTML exacte ni les médias intégrés.

L’origine active de signature indiquée par le propriétaire est `https://lesky.lovable.app`. Les outils conservent les liens relatifs `/skysygn-sign/<token>` : ils ne codent pas cette origine en dur et n’envoient pas d’invitation automatiquement. Sendy permet d’envoyer les liens et pièces jointes séparément.

Vérification locale : `bun run test src/test/aura-file-tools.test.ts src/test/aura-biz-documents.test.ts src/test/tools-compliance.test.ts src/lib/cross-app-actions.test.ts --maxWorkers=2`. Les données et services sont simulés ; cela ne certifie pas les tables, les autorisations ou l’envoi sur le Supabase déployé.

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/3a0572b5-3786-4a61-a841-27839c2f715f).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
