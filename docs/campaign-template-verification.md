# Campaign Template System — Verification Checklist

This checklist is the final integration pass for PR #14. These are live/manual scenarios; unit tests and a deployment status do not replace them.

## Template selection and profile personalization

- Sign in with a saved business profile containing name, description, industry and location. Open Create Campaign → Existing Template, confirm matching templates and profile-source indicators, preview a template and select Customize Template.
- Repeat with optional values absent. Missing product, offer, target customer or differentiator values must remain editable placeholders; no claims or offers should be invented.
- Enter campaign-specific product/service, target customer, differentiator, workflow, offer and location override values. Confirm the override takes precedence without overwriting the saved profile and that manual copy edits survive the builder handoff.
- Open an older v1 handoff or a direct legacy template URL and confirm backward compatibility.
- Confirm the full Campaign → Google Ad Group / PMax Asset Group or Meta Ad Set → Ads → Creative requirements hierarchy appears in the builder.

## Targeting suggestions and capability compatibility

- Confirm Google Ad Group, PMax Asset Group and Meta Ad Set each show their own editable audience, location, demographic and placement suggestions.
- Confirm demographic suggestions stay empty until explicitly supplied, location suggestions require saved or campaign-entered locations, and suggestions are clearly labelled as recommendations.
- Prepare and run the read-only compatibility preflight. Test an active account, an inactive account, a missing account, a provider permission failure and a provider status that cannot be verified.
- Confirm unsupported campaign types and objective/bidding combinations are blocked, Meta ad-management permission is required, and no recommended targeting is copied into a live provider payload without advertiser action.
- Run the separate provider validate-only request. Confirm it creates no provider resources and surfaces provider-specific validation failures.

## Creative Studio and Asset Library

- Generate image and copy variations for a template with multiple ads. Check each result retains its Google Ad Group / Meta Ad Set and target ad identity.
- Save generated images to the private Asset Library, select an existing image, attach it to the intended ad and navigate away/back through the builder. Confirm asset assignments and order remain intact.
- Try a development placeholder image and an asset owned by another user; both must be rejected.
- Confirm video generation is not offered while the generation API remains IMAGE-only. Selecting an existing private video for supported Meta Single Video must retain its provider and target ad association.

## Meta Carousel and recovery

- Select Meta Carousel with a Website destination and attach 2–5 image cards from the private Asset Library.
- Reorder cards, edit per-card headlines and destination URLs, remove a card and reattach another. Confirm the order and individual Asset Library IDs are preserved in the submitted configuration.
- Confirm fewer than 2 cards, more than 5 cards in the current workflow, non-image assets, unrelated attached images, invalid IDs and non-HTTPS destinations are blocked.
- Submit validate-only and confirm no Meta resources are created. General Meta live creation must remain blocked outside the existing explicitly enabled Catalog Dynamic Product Ads path.
- In a controlled Meta test account, verify uploaded image hashes are reused on a retry and reconcile partial failures before retrying; do not assume that an upload followed by a failed creative step means no provider asset was created.

## Build and automated checks

From `api`, run `npm run test:campaign-template-backlog`, `npm run typecheck` and `npm run build`.

From `frontend`, run `npm run test:campaign-template-backlog`, `npm run lint` and `npm run build`.

Record the exact runtime versions, test counts and failed commands. A Vercel success badge alone is not evidence that API tests, frontend lint/build, database integration or Meta/Google provider calls passed.
