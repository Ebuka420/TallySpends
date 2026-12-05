# Bank logos

Bundled PNG assets and the catalogue originate from https://github.com/ridbay/nigerian-banks (see LICENSE). They contain bank branding, not generated approximations. `src/data/banks.ts` matches bank codes first, then known provider slugs, normalized names and explicit aliases. Legal suffixes such as Plc and Limited are supported.

`components/BankLogo.tsx` renders the original artwork with contain sizing, no tint or crop, and a white backing. Missing or failed artwork leaves the bank name visible without a generic replacement. The generic default-image asset is excluded from the logo map. Additional institutions require verified artwork and catalogue mappings.

The Mono-hosted bank picker is rendered by Mono.
