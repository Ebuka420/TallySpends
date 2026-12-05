# Bank card appearance

Bank cards use the bundled institution branding through `bankCardPalette`. Kuda catalogue variants share its purple palette and original logo; both OPay identifiers share its white/green palette. The TallySpends wallet card uses its own BrandMark and app theme.

Dashboard cards use 91% of the viewport width regardless of count, with symmetric insets and aligned first/last cards. The wallet stays visible when balance data is missing and shows a loading/unavailable label. Insight and planning carousels use the selected theme, including their empty states.

Logo artwork is never tinted or replaced by a generic bank symbol. See `assets/banks/README.md` for provenance and missing-artwork behavior.

Zenith uses a white card with its red accent so the original red-and-grey logo stays legible. Card logos have consistent rounded mounts; Zenith, OPay and GTBank blend into their card backgrounds. `src/data/bank-logo-bounds.json` records the opaque artwork bounds (source width/height, left/top, artwork width/height) to fit wordmarks without their empty transparent margins. Re-measure these bounds if a bundled logo changes.
