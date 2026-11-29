# Global Design Law — SaDecBloom B2B

> Repository-level design governance enforced across `apps/web`.

## Binding Directives

```text
DESIGN_SOURCE_LOCK = TRUE
AGENT_CREATIVE_FREEDOM = FALSE
LOSSLESS_STITCH_TO_CODE = REQUIRED
FULL_SOURCE_EXTRACTION = REQUIRED
FULL_LAYOUT_COMPLETENESS = REQUIRED
FULL_CONTENT_COMPLETENESS = REQUIRED
ADAPTIVE_LAYOUT_VERIFICATION = REQUIRED
FULL_PAGE_VISUAL_REGRESSION = REQUIRED
SECTION_COMPLETENESS_CHECK = REQUIRED
NO_APPROVED_REFERENCE = BLOCKED_DESIGN_SOURCE_MISSING
FOUNDER_VISUAL_ACCEPTANCE = REQUIRED

FRONTEND_ARCHITECTURE = FROZEN
DESIGN_DIRECTION = LOCKED
DESIGN_SYSTEM = BOTANICAL_TECHNOLOGY_EXPRESSIVE_B_PLUS
NEXT_PRODUCT_PRIORITY = CUSTOMER_DISCOVERY_AND_SELLER_MVP
```

## Authoritative Visual Source

- **Design Authority**: Google Stitch (`projects/12646941030122508676`)
- **Approved Design System**: `Botanical Technology Expressive B+` (`assets/80cfec7837bb47f8ac45138105204a6e`, `assets/a3257746d9954a65889c45640bd0e847`) + locked v4 baseline (`assets/832f1d2964174f5b8d44a7bf56968679`)
- **Approved B+ Flagship Screens**: `7f0ad7a72d204e2a9354c17997ba140a` (Public Flagship), `e1071d783cbb4489aa4daa903c8e2909` (Enterprise Adaptive Workspace), `60dbdf5d31da49829360446ed8d8ab3a` (Mobile PWA)
- **Locked Reference Directory**: `design/stitch/sadecbloom-v4/`
- **Typography**: Sans-first `Google Sans Flex` across Display, Headline, UI, and tabular VNĐ data (`lining-nums tabular-nums`).

## Frontend Freeze Policy

Frontend changes after freeze require at least one of:
1. Verified customer usability issue; or
2. Reproducible defect; or
3. Approved business requirement; or
4. Founder-approved Google Stitch reference.

No speculative visual iteration or independent redesign is permitted.

## CSS Source of Truth Hierarchy

1. `apps/web/src/styles/tokens.css` — Canonical Light (`:root` aligned to Stitch `#F9F8F4` / `#FFFFFF` / `#EAE7DF` / `#1B4D32` / `#141A16`, `Playfair Display` + `Plus Jakarta Sans` + `Inter`) and explicit Dark (`[data-theme='dark']`) tokens.
2. `apps/web/src/styles/stitch-seller.css` — Scoped `.st-page` public website stylesheet implementing Stitch Botanical Editorial across all public routes.
3. `apps/web/src/styles/md3-theme.css` — Application shell stylesheet for Auth, Founder Admin, Marketing OS, RevOps, and Field PWA consuming `tokens.css`.

## Rules for Future Changes

1. Coding agents MUST NOT invent, reinterpret, or redesign UI layouts without an approved Google Stitch reference.
2. Any route without an approved Stitch reference MUST be marked `BLOCKED_DESIGN_SOURCE_MISSING`.
3. Business Truth Overrides (removing unverified marketing counts, speeds, testimonials, or preserving `HOLD` flags) MUST be documented explicitly without altering approved visual composition.
4. No frontend release candidate may be declared accepted without Founder visual inspection against the local acceptance pack.
