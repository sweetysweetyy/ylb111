# Aura — e-mails avec pièces jointes

- [x] Préciser dans la notice existante comment retrouver un fichier par titre ou exporter un document SkyDoc avant de le joindre.
- [x] Retourner le nombre de pièces jointes de l’envoi accepté, sans nouveau service ni SQL.
- [x] Compilation OK ; 33 tests locaux passants avec envoi simulé, dont le nombre de pièces jointes et le refus d’envoi. Aucun e-mail réel envoyé pendant la vérification ; le parcours complet avec Aura reste à vérifier par le propriétaire.

# Sky Cloud — ouverture mobile

- [x] Corriger uniquement l’ouverture mobile des fichiers non chiffrés avec un lien sécurisé temporaire, sans SQL.
- [x] Compilation OK ; cinq simulations navigateur du gestionnaire d’ouverture passent : navigation mobile, erreur de lien, ordinateur, téléchargement, déchiffrement. Aucun test avec les fichiers réels du compte (session Supabase externe indisponible) ; validation sur téléphone réel à effectuer par le propriétaire.

# Import ylb106

- [x] Inspecter le dépôt public et identifier la révision 77b0fa8.
- [x] Copier l’application sans refonte d’interface ni de fonctionnalités.
- [x] Installer uniquement les dépendances déjà déclarées par le dépôt.
- [x] Conserver Lovable AI ; sa clé gérée était déjà configurée et enregistrée.
- [x] Contrôler la compilation et le démarrage : build OK, serveur sur le port 8080, sans tests fonctionnels à la demande du propriétaire.
- [ ] Attente du propriétaire : connecter son Supabase en fin d’import.
- [ ] Attente du propriétaire : tester les fonctionnalités et connecter les services externes utilisés.

# SKY FLOW — raccordements
- [x] Bloc 5 : clôture du catalogue existant, émissions repérées et tests unitaires — **18/32 raccordés**, 14 types suspendus ci-dessous.
- [x] Suite du bus : **230/230 tests passants**, dont 104 nouveaux tests Bloc 6, via `bunx vitest run src/test/lab-events.test.ts --maxWorkers=2` ; compilation OK. Aucun test fonctionnel ou parcours interface exécuté.
- [x] Bloc 6 : pré-audit local des huit applications, types et producteurs identifiés ci-dessous.
- [x] Bloc 6 : catalogue importé, raccordements locaux audités, tests unitaires et documentation — **20/32 raccordés dans le code**, 12 types suspendus ci-dessous. Validation SQL live séparée, encore ouverte.
- [x] Bloc 7 : pré-audit local des huit applications, types et producteurs identifiés ci-dessous.
- [ ] Bloc 7 : audit SQL réel, choix définitif des types, raccordements, tests et commit — **en attente du connecteur Supabase externe** ; aucun score de raccordement annoncé sans vérification.
- [ ] Vérifier le schéma réel et les autorisations sur le Supabase du propriétaire une fois connecté.

## Limite de vérification

Aucune connexion Supabase accessible n’est retournée dans cette session ; seules des connexions Google Calendar et Google Drive, non liées au projet, sont listées. Les types importés de `src/integrations/supabase/types/index.ts`, les types locaux et les appels d'écriture constituent des preuves du code, **pas du schéma déployé, des valeurs réelles ou des politiques SQL**. Les scores des Blocs 5 et 6 décrivent les catalogues et producteurs déjà importés, validés unitairement ; leur vérification SQL live reste ouverte. Aucun changement SQL, nouveau package ou raccordement spéculatif n’a été ajouté. Le Bloc 7 reste en attente de validation des sources réelles.

## Bloc 5 — catalogue retenu

| Application | Types | Score | Sources importées |
| --- | --- | --- | --- |
| Holo CM | 1, 2, 3, 4 | 4/4 | `cml_posts`, `cml_notifications` |
| Coussel | 1, 2 | 2/4 | `csl_carousels` |
| Étude de marché | 1, 2 | 2/4 | `edm_studies` |
| Dyap | 1, 3 | 2/4 | `dyap_presentations` |
| DNA Muse | 1, 3 | 2/4 | `dna_brands` |
| SkyQRCode | 1 | 1/4 | `sqr_codes` |
| SkyLynk | 1, 3 | 2/4 | `sl_links` |
| Ecoflux | 1, 2, 3 | 3/4 | `eco_processes` |

Les tests vérifient les huit catalogues fermés, les 18 sources avec `user_id`, les huit événements client et l'exclusion des dix événements exclusivement serveur, les conditions persistées, les révisions/déduplications et la relecture des créations avec filtre propriétaire.

### Types suspendus — 14/32

Les justifications suivantes concernent l'ancrage visible dans le dépôt ; toute absence sur le Supabase déployé doit encore être confirmée. Les tables de scans/visites, un champ d'erreur ou un calcul à la volée ne constituent pas une notification de seuil persistée.

| Application | Type suspendu | Justification factuelle locale |
| --- | --- | --- |
| Coussel | 3 — Modification | `carousel.functions.ts` crée le carrousel et met à jour son statut pendant le rendu ; aucun producteur de révision métier indépendante du carrousel repéré. Les écritures de rendu des `csl_slides` ne sont pas assimilées à une édition du carrousel. |
| Coussel | 4 — Alerte | `csl_carousels.error` et les statuts d'échec ne sont pas des enregistrements d'alerte ; aucune source de notification persistée raccordée. |
| Étude de marché | 3 — Modification | Les mises à jour de `studies.functions.ts` et `study-engine.server.ts` portent sur analyse, progression, relance et rapport du cycle de génération ; pas de producteur distinct d'édition métier du rapport repéré. |
| Étude de marché | 4 — Alerte | `edm_studies.error` et `logs` décrivent la génération ; pas de source de notification de seuil persistée raccordée. |
| Dyap | 2 — Cycle de vie | `dyap-workflow.server.ts` insère directement la présentation avec `status: 'completed'`, puis révise `slide_data` et `version` ; aucun changement terminal séparé confirmé. Ne pas compter l'insertion deux fois. |
| Dyap | 4 — Alerte | Pas de source de notification de seuil persistée raccordée au catalogue ou aux producteurs de `dyap_presentations`. |
| DNA Muse | 2 — Cycle de vie | `dna_brands.Row` ne déclare aucun champ de statut ; le kit est une modification, pas un statut terminal inventé. |
| DNA Muse | 4 — Alerte | Pas de source de notification de seuil persistée raccordée aux producteurs de marque/kit. |
| SkyQRCode | 2 — Cycle de vie | `sqr_codes.Row` ne déclare aucun statut ; `dynamic` est un mode de QR code, pas un état terminal. |
| SkyQRCode | 3 — Modification | `use-qr-codes.ts` et `aura-actions.server.ts` créent/lisent/suppriment les codes ; aucun producteur de mise à jour d'un code existant repéré. |
| SkyQRCode | 4 — Alerte | `sqr_scans` stocke des scans, pas une notification de franchissement de seuil ; aucune alerte persistée raccordée. |
| SkyLynk | 2 — Cycle de vie | `sl_links.Row` ne déclare aucun statut ; un compteur de clics n'est pas un état terminal. |
| SkyLynk | 4 — Alerte | `sl_visits` et les compteurs décrivent les visites, pas une notification de seuil ; aucune alerte persistée raccordée. |
| Ecoflux | 4 — Alerte | Les producteurs observés enregistrent le processus, sa reconstruction et `lab_ecosystem` ; aucune source d'alerte persistée raccordée. Les coûts calculés ne valent pas notification SQL. |

## Bloc 6 — clôture locale : 20/32 raccordés

Le catalogue `src/skyflow/lib/bloc6-events.ts` et ses émissions étaient déjà présents dans le dépôt importé. La clôture porte sur les tests et la documentation, sans changement d’interface ni ajout de producteur. Les 20 événements disposent de modules uniques et d’une source serveur ; chaque application respecte un seul événement par type canonique. Ce score concerne le code local, pas une certification du Supabase déployé.

| Application | Types retenus | Score | Sources locales et producteurs audités |
| --- | --- | --- | --- |
| Duplyless | 1, 2, 3 | 3/4 | `dpl_projects`, `dpl_studio_modifications` ; `routes/_authenticated/duplyless/dashboard.tsx`, `reconstruct-tools.server.ts`, `studio.functions.ts`. |
| Page Weaver | 1, 3 | 2/4 | `pw_projects` ; `routes/_authenticated/pageweaver/dashboard.tsx`, `project.$id.tsx`. |
| Odoo Site Studio | 1, 2, 3 | 3/4 | `ow_site_projects` ; `odooweb/components/Studio.tsx`, `studio-workflow.server.ts`. |
| Yxel | 1, 3 | 2/4 | `yx_designs` ; `routes/_authenticated/yxel/dashboard.tsx`, `yxel/components/editor/Editor.tsx`. Le producteur multiformat n’est pas couvert par cette clôture. |
| Studio Produit | 1, 2, 3 | 3/4 | `sp_shoots` ; `routes/_authenticated/studioproduit/dashboard.tsx`, `pipeline.server.ts`, `drive-pipeline.server.ts`. |
| AtelierImmo | 1, 2 | 2/4 | `immo_properties` ; `routes/_authenticated/immo/nouveau.tsx`, `mes-biens.tsx`. |
| Chytect | 1, 3 | 2/4 | `chyt_projects` ; `chytect/components/Studio.tsx`. |
| AgentWebSky | 1, 2, 3 | 3/4 | `aws_sites`, `aws_tasks` ; `agent.functions.ts`, `agent-step.server.ts`. |

### Tests et isolation

Suite autorisée : `bunx vitest run src/test/lab-events.test.ts --maxWorkers=2` — **230/230 passants**, dont **104 nouveaux tests Bloc 6** ; compilation OK. Aucun test d’interface, E2E ou navigation exécuté.

Les tests couvrent les huit catalogues, l’unicité des 20 événements/modules, les 12 types suspendus, le matching des modules, les onze événements client et l’exclusion des événements exclusivement serveur, les conditions persistées, les révisions/déduplications et le dispatch avec données simulées. Les 19 sources directes sont relues avec `user_id`. `duplyless:modification_applied` est une ligne enfant : son `project_id` est relu dans `dpl_projects` avec `user_id`, sans inventer une colonne propriétaire sur la modification. Les tests vérifient aussi le rejet des lignes d’un autre propriétaire, d’un parent inaccessible, des lignes absentes et des erreurs de lecture/bus, ainsi que l’exclusion des scénarios inactifs, manuels, d’un autre événement ou propriétaire. Les producteurs audités déclenchent les émissions après confirmation d’écriture, avec `.catch(() => null)`.

### Types suspendus — 12/32

Les raisons ci-dessous sont fondées sur les déclarations de types et producteurs locaux, pas sur des requêtes au Supabase déployé. Aucun statut, table ou événement d’alerte n’a été inventé.

| Application | Type suspendu | Justification factuelle locale |
| --- | --- | --- |
| Duplyless | 4 — Alerte | `duplyless/types.ts` décrit projets, scraping et modifications ; leurs statuts/erreurs décrivent des traitements. Aucun producteur de notification de seuil persistée trouvé dans les producteurs audités. |
| Page Weaver | 2 — Cycle de vie | `pw_projects` dans `pageweaver/types.ts` et les types partagés ne déclare pas de statut de projet. Le statut de `pw_sections` concerne une autre ressource ; aucun producteur terminal distinct du projet trouvé. |
| Page Weaver | 4 — Alerte | Les écritures des routes projet/dashboard concernent `pw_projects` ; les erreurs UI/IA ne constituent pas un producteur d’alerte persistée. Aucun trouvé localement. |
| Odoo Site Studio | 4 — Alerte | `ow_build_logs` contient niveau/message/détail de génération ; les écritures de `studio-workflow.server.ts` sont des logs opérationnels, pas des notifications de franchissement de seuil persistées. |
| Yxel | 2 — Cycle de vie | `yx_designs` dans `yxel/types.ts` et les types partagés ne déclare pas de statut de design. Les producteurs créent/enregistrent le contenu, sans transition terminale distincte. |
| Yxel | 4 — Alerte | Les tables locales sont designs, kits de marque et assets communautaires ; les erreurs UI/console ne sont pas persistées comme alertes. Aucun producteur d’alerte trouvé dans les écritures auditées. |
| Studio Produit | 4 — Alerte | `sp_shots.error` et les statuts/erreurs Drive décrivent les rendus/imports. `pipeline.server.ts` et `drive-pipeline.server.ts` ne fournissent pas de producteur distinct de notification de seuil persistée identifié. |
| AtelierImmo | 3 — Modification | `nouveau.tsx` insère le bien ; `mes-biens.tsx` modifie `published`, déjà retenu en type 2. Aucun producteur indépendant d’édition métier du bien trouvé ; ne pas compter la publication deux fois. |
| AtelierImmo | 4 — Alerte | Les écritures locales portent sur `immo_properties` et sa publication ; aucun producteur de notification de seuil persistée trouvé dans l’application. |
| Chytect | 2 — Cycle de vie | `chyt_projects` dans les types partagés contient nom/photo/pièce/propriétaire/dates, sans statut de projet. Les rendus sont une ressource séparée ; l’attachement photo reste de type 3. |
| Chytect | 4 — Alerte | Les écritures de `chytect/components/Studio.tsx` concernent projets/photos/rendus ; les erreurs affichées ne sont pas des alertes persistées. Aucun producteur distinct trouvé localement. |
| AgentWebSky | 4 — Alerte | `aws_tasks` conserve statut/étapes/résultat et les erreurs d’étape ; ce sont des traces d’exécution. Aucun producteur distinct de notification de seuil persistée trouvé dans `agent.functions.ts` ou `agent-step.server.ts`. |

## Bloc 7 — pré-audit local, raccordements suspendus

Les **32 emplacements canoniques** restent non validés pour le même motif. Ne pas créer `bloc7-events.ts` ni annoncer un ratio définitif avant validation SQL.

| Application | Ancrages et producteurs à vérifier sur Supabase |
| --- | --- |
| Smart Teams | `st_missions`, `st_tasks`, routines ; `ai.functions.ts`, `autonomy-worker.server.ts`. Les scripts manuels d'autonomie ne prouvent pas leur application effective. |
| MyMackenzy | `mm_automations`, `mm_executions` ; poursuivre jusqu'aux fonctions serveur derrière les contrôles des routes `mm/automations`. Vérifier propriétaires et états réels d'exécution. |
| TEP | `tep_teams`, `tep_agents`, `tep_missions`, `tep_tasks` ; `lib/smart-teams/board-data.ts`, `ai.functions.ts`. Sélectionner un seul producteur par type canonique après audit. |
| Feeloo | `fl_candidates`, `fl_jobs`, `fl_candidate_job_matches`, `fl_activity_log` ; `hr-core.server.ts`, `hr-status.functions.ts`, `pipeline.functions.ts`. Ne pas confondre activité générique et alerte de seuil. |
| NexusJob | `nxj_searches`, `nxj_offers` ; `search.server.ts` insère la recherche/offres, puis persiste `done` ou `error`. Vérifier confirmation et ownership. |
| BusinessPlan | `bp_plans` ; `routes/_authenticated/businessplan/nouveau.tsx` crée, `plans.server.ts` analyse et révise. Vérifier les contrôles propriétaire des écritures et les états `ready`/`error`. |
| SKY Chuck | `chk_connected_apps`, `chk_api_call_logs` ; `apps.functions.ts`, `aura-actions.server.ts`. Les logs API ne constituent pas automatiquement des alertes persistées. |
| SKY FLOW | `sf_scenarios`, `sf_runs` ; `flows.functions.ts`, `scenario-generator.functions.ts`, `engine.server.ts`. Vérifier aussi la protection contre les boucles et la déduplication avant d'ajouter des événements du bus sur lui-même. |

# Aura — pièces jointes Biz Contacts
- [x] Accepter les photos JPG/JPEG dans Aura, sans changer les autres formats ou limites.
- [x] Ajouter une action pour joindre le fichier original à une fiche Biz Contacts appartenant à l’utilisateur.
- [x] Vérifier les validations et l’action : 14 tests locaux passants, sans appels aux intégrations. Aucun parcours fonctionnel exécuté, conformément à la demande du propriétaire.

# Aura — tableaux Sky Tab
- [ ] Synchroniser les créations, ajouts et lectures Aura avec la version affichée.
- [ ] Afficher les CSV existants sans historique, sans SQL ni écriture automatique.
- [ ] Vérifier les règles par tests locaux et la grille dans le navigateur.

# Aura — sept outils fichiers
- [ ] Ajouter les exports PDF/CSV et les echanges Sky Cloud / SkySygn / Biz Contacts.
- [ ] Ajouter les clients SkySygn, corriger l'e-mail proprietaire et les pieces jointes Sendy.
- [ ] Tests unitaires locaux avec mocks, compilation et commit ; aucune verification Supabase live.
