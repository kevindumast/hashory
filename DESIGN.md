# Direction artistique — Hashory

Une seule idée guide l'interface : **une page blanche, une encre, deux
accents**. Le fond est clair et quadrillé comme une feuille de travail, le
texte est d'une seule encre bleu nuit, et deux couleurs portent le sens :

- **violet** pour ce qui se *lit* : sources, sur-titres, mise en avant ;
- **jade** pour ce qui se *calcule* : gains, synchronisation, résultats.

Depuis décembre 2026, l'interface suit le système **Fluid Functionalism**
(<https://www.fluidfunctionalism.com>) : composants du registre `@fluid`,
ressorts à trois vitesses, survol qui glisse d'un élément à l'autre, graisse
qui change sans décaler la mise en page. Le skill est dans
`.claude/skills/fluid-functionalism/` : lisez-le avant d'écrire une
interaction à la main. La palette Hashory (encre, violet, jade) reste celle
ci-dessous, conformément au système (« Theming is stock shadcn »).

Ce document fait foi pour toute nouvelle page ou tout nouveau composant.

---

## 1. Typographie

Une seule famille : **Inter variable**, chargée avec son axe de taille
optique (`next/font/google`, `axes: ["opsz"]`). JetBrains Mono ne sert plus
qu'au code (clés d'API, commandes) via `font-mono`.

| Rôle | Utilitaire | Taille / interligne |
| --- | --- | --- |
| display | `text-display` | 28 / 34 px |
| title | `text-title` | 16 / 22 px |
| subtitle | `text-subtitle` | 14 / 20 px |
| body | `text-body` | 13 / 20 px |
| caption | `text-caption` | 12 / 16 px |
| micro | `text-micro` | 11 / 14 px |

Dans un composant client, `useSize().type.<rôle>` donne la même chose en
suivant la taille compacte ; côté serveur, `typeClass(role)` de
`@/lib/type-scale`. Les grands titres marketing gardent les tailles
Tailwind (`text-4xl`…) avec la classe `.title`.

**Règles (Fluid Functionalism)**

- Trois graisses : normale pour le texte, **demi-gras** (`font-semibold`)
  pour les titres et l'élément sélectionné, gras réservé au style display.
  Pas de `font-bold` dans les composants.
- Deux couleurs de texte : `text-foreground` et `text-muted-foreground`.
  Jamais un palier d'opacité de l'une d'elles.
- **Ni capitales, ni approche** (`uppercase`, `tracking-*`) : elles ont été
  retirées partout.
- Jamais de taille en dur (`text-[13px]`) : un rôle à la place.
- Un libellé qui devient gras à la sélection passe par `WeightLabel`
  (`components/weight-label.tsx`, motif « ghost span ») pour ne pas décaler
  ses voisins.
- Toute valeur chiffrée porte `.num` : chiffres tabulaires d'Inter, les
  colonnes s'alignent et les nombres ne sautent pas à la mise à jour.

Un ou deux mots par grand titre peuvent prendre un accent (violet ou jade).

## 2. Étiquettes de section

L'ancien sur-titre en capitales espacées a disparu. La classe `.eyebrow`
reste pour ne pas toucher chaque page, mais elle rend désormais une
étiquette `caption` demi-grasse, en `muted-foreground`, sans capitales ni
approche.

```tsx
<p className="eyebrow mb-5">Comment ça marche</p>
```

## 3. Surfaces

La page alterne des bandes **blanches** et **grises** (`bg-surface`) pour
rythmer les sections, plutôt que des filets.

| Élément | Classes |
| --- | --- |
| Carte courante | `rounded-2xl border border-line bg-card` |
| Grande carte posée | `.float-card` (rayon 1.5rem, ombre longue et douce) |
| Bloc secondaire | `rounded-2xl bg-surface` sans bordure |
| Fond de hero | `.grid-paper` en calque absolu |

**Interdits** : dégradés d'ambiance, halos qui suivent le curseur, bordures
lumineuses, cartes vitrées (`backdrop-blur` sur un contenu), ombres courtes
et dures. La seule ombre est `--shadow-float`.

## 4. Pastilles

Les étiquettes, filtres et états sont des pastilles douces : fond teinté,
texte de la même teinte, demi-gras, rôle `caption`.

```tsx
<span className="chip chip-violet">Agrégation</span>
<span className="chip chip-jade">Synchronisé</span>
<span className="chip">CSV</span>
```

Dans un tableau, préférez le `Badge` `@fluid` en `variant="ghost"`.

## 5. Composants `@fluid`

Installés depuis le registre Fluid Functionalism (saveur **Radix**, déclarée
dans `components.json` sous `@fluid`) dans `components/ui/` :
`button`, `tooltip`, `switch`, `checkbox`, `tabs`, `dialog`, `select`,
`accordion`, `input`, `table`, `card`, `badge`, `scroll-area`, `skeleton`,
avec les systèmes `springs`, `use-fluid-hover`, `size-context`,
`type-scale`, `typography`, `reveal`, `surfaces`, `tokens` et
`fluid-provider`. `dropdown-menu`, `sheet`, `avatar`, `label`,
`separator`, `progress`, `chart` et `sonner` restent ceux de shadcn.

**Ne modifiez pas ces fichiers** pour changer un timing ou un survol :
enveloppez-les. Une réinstallation (`--overwrite`) écraserait la
modification. Pour les mettre à jour, suivez « When asked to update » du
skill.

- **Boutons** : `variant` vaut `primary` (encre, par défaut), `secondary`,
  `tertiary` (contour, l'ancien `outline`), `ghost` ou `destructive`. Deux
  tailles : `default` (36 px) et `compact` (28 px) ; `sm`/`lg` restent
  acceptés et se rabattent dessus. Les icônes passent par `leadingIcon` /
  `trailingIcon` dans un composant client ; dans un composant serveur,
  mettez l'icône dans le libellé (une fonction ne franchit pas la frontière).
- **Switch** : `label` (visible) et `onToggle` remplacent `onCheckedChange`.
- **Tabs** : `Tabs` contrôlé (`selectedIndex`, `onSelect`) avec des
  `TabsItem` et des `TabsPanel` liés par `idPrefix`.
- **Tooltip** : `<Tooltip content="…" side="right">{déclencheur}</Tooltip>`,
  un seul enfant. Plusieurs boutons à icône côte à côte : `TooltipGroup`.
- **Select** : `SelectTrigger` affiche la valeur lui-même ; chaque
  `SelectItem` porte son `index`.
- **Dialog** : la largeur passe par `size` (`sm` 400, `lg` 540, `xl` 880),
  `position="top"` pour une palette.
- **Formes** : `FluidProvider` (dans `app/providers.tsx`) fixe la forme
  `rounded` et la taille `default` ; `--radius` vaut toujours `0.75rem`.
- Les fonds d'état sont `bg-hover` et `bg-active`, pas des gris ad hoc.

## 6. Couleur

Tous les jetons sont dans `app/globals.css`, déclinés en clair et en sombre.

| Jeton | Rôle |
| --- | --- |
| `ink` / `foreground` | Le texte, l'action principale |
| `slate` | Texte courant secondaire |
| `muted-foreground` | Descriptions, légendes |
| `faint` | Mentions discrètes, valeurs barrées |
| `line` | Bordures de carte, à peine visibles |
| `surface` | Bandes grises, blocs secondaires |
| `violet` / `violet-soft` | Accent de lecture ; c'est aussi `--fluid-accent` (focus, interrupteur actif) |
| `jade` / `jade-soft` | Accent de calcul ; sert aussi de `positive` |
| `negative` | Pertes et erreurs uniquement |

- `--positive` / `--negative` sont **réservés aux valeurs financières** et aux
  états de synchronisation.
- Aucune couleur en dur dans les composants : toujours les jetons. Les
  graphiques passent par `var(--chart-1…5)`.

## 7. Mouvement

Le mouvement rend un changement d'état lisible ; il ne décore pas.

**Ressorts** (`@/lib/springs`) — jamais de durée écrite à la main en JS.

| Jeton | Valeur | Usage |
| --- | --- | --- |
| `spring.fast` | 0,08 s, sans rebond | Survol, focus, infobulles, cases, accordéon |
| `spring.moderate` | 0,16 s, sans rebond | Onglets, interrupteur, menus, tiroir |
| `spring.slow` | 0,24 s, rebond 0,12 | Dialogues, panneaux, révélations de page |

Chaque ressort a une sortie plus rapide (`spring.<palier>.exit`). Plus
l'élément est grand, plus le ressort est lent.

**Survol fluide** — une liste, un menu ou une barre de liens a **un seul**
fond de survol qui glisse sous le curseur, jamais un `:hover` par ligne.
Pour du code maison : `FluidHoverList` / `FluidHoverItem`
(`components/fluid-hover-list.tsx`), qui enveloppent `useFluidHover` et
`FluidHoverHighlight`. Les éléments se touchent (gap 0). En place : la barre
de navigation du site, le menu mobile, la navigation du tableau de bord.

**Révélations** — `@fluid/reveal` :

- l'application porte `reveal-product` sur `<main>` : la page se fond une
  fois à l'arrivée, rien n'apparaît au défilement (le composant `Reveal`
  y est neutralisé) ;
- la page d'accueil garde `Reveal` au défilement, avec les valeurs de
  `reveal-landing` (12 px, échelle 0,94, `spring.slow`) ;
- le titre principal (LCP) n'est jamais révélé, et on n'anime jamais mot à
  mot : `WordReveal` pose désormais son titre sans mouvement.

**Règles**

- On n'anime que `transform` et `opacity`. Jamais `transition-all`.
- Une icône qui change (copier → coché) : les deux glyphes dans la même
  case, fondu avec un léger flou et une échelle.
- `MotionConfig reducedMotion="user"` est posé à la racine par
  `FluidProvider` : fondus conservés, déplacements coupés.
- Les jetons CSS historiques (`--ease-out`, `--duration-*`) restent pour
  le CSS écrit à la main (feuilles, thème) ; un nouveau composant React
  prend un ressort.
- `hover:` ne s'applique qu'aux pointeurs précis (`(hover: hover) and
  (pointer: fine)`, variante redéfinie globalement).
- Une feuille du bas (`SheetContent side="bottom"`) se ferme d'un glisser,
  suivi 1:1 et rattrapable en vol ; un enfant qui garde ses gestes porte
  `data-sheet-no-drag`.

**Préférences système** — gérées globalement dans `globals.css` :
`prefers-reduced-motion`, `prefers-reduced-transparency`,
`prefers-contrast: more`.

Les composants de `components/motion` (`Odometer`, `NumberTicker`,
`ScrollStack`, `GlowCard`, `ScrollProgress`) restent sur la page
d'accueil. `RollingText` n'est plus utilisé : un libellé ne s'anime pas au
survol.

## 8. Thèmes

Le thème clair est le thème de référence et celui par défaut. La bascule se
fait en fondu (`useThemeSwitch`, View Transitions) et `theme-color` suit le
thème actif (`ThemeColorSync`). Le sombre est
une déclinaison : mêmes rôles, accents éclaircis (`#a48ff0`, `#4cc49e`) pour
tenir le contraste sur fond bleu nuit. Clerk suit le thème actif
(`app/providers.tsx`, `components/auth/clerk-appearance.ts`).

## 9. Accessibilité

- Contraste : le texte secondaire utilise `text-muted-foreground`, jamais en
  dessous pour un texte à lire ; `text-faint` est réservé aux mentions.
- Tout élément interactif a un libellé accessible (`aria-label` sur les boutons
  à icône seule).
- Le focus clavier est visible partout (`:focus-visible` global dans
  `globals.css`) — ne le neutralisez pas.
- Les schémas décoratifs portent `aria-hidden` ; les titres découpés par
  `WordReveal` restent lisibles d'un bloc.
- Chaque bouton à icône seule a un `aria-label` et une infobulle aux mêmes
  mots.
