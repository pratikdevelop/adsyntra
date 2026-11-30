# AdSyntra — AI Campaign Setup Phase 1 + Phase 2

This is an incremental source overlay prepared against the uploaded `Adsyntra.zip` snapshot. The uploaded snapshot did not contain the Phase 1 AI Campaign Setup module, so this bundle includes that foundation together with Phase 2 website research.

## What is included

- Phase 1: intake and blueprint TypeScript contracts, strict v1.0.0 JSON Schema, server-side validation and evidence provenance rules, versioned blueprint prompt, and deterministic Campaign Capability Registry resolver.
- Phase 2: safe read-only public website research service, DNS validation and IPv4 connection pinning, bounded same-host redirects, redirect-target `robots.txt` checks for pages and sitemaps, robots parser, sitemap discovery, HTML/text extraction, selected JSON-LD extraction and source evidence records.
- Focused tests for the Phase 1 contract/validation and capability resolver plus Phase 2 URL safety, robots, sitemap, HTML extraction and research service.
- Updated `api/package.json` test script and `api/tsconfig.json` JSON schema import setting.
- Updated architecture, plan, backlog, implementation log and changelog documents.

## Integration

1. Back up your current project.
2. Extract this ZIP and merge the `AdSyntra/` folder into your project root, preserving your existing files when prompted. Review the two API config files before replacing them if you have local changes:
   - `api/package.json`
   - `api/tsconfig.json`
3. This overlay adds a new module at `api/src/ai-campaign-setup/`. It does not modify the manual Campaign Builder, AI Creative Studio, campaign routes, server route mounting, MongoDB models or provider campaign creation services.
4. The `test:ai-campaign-setup` package script is included for the final test phase, but **do not run it yet**. The user has explicitly deferred the following checks until the application is ready for final release validation:

   ```bash
   npm run test:ai-campaign-setup
   npm run typecheck
   npm run build
   ```

## Current scope boundary

The website research engine is a backend service foundation only. It is not yet connected to an HTTP endpoint, persisted job, background queue/worker, AI model, frontend intake/review screen or campaign creation flow. It does not create, pause, resume or activate ads. No live website crawl or live provider call was performed.

The engine accepts public-domain HTTP(S) sites on standard ports only, currently uses public IPv4 DNS resolution and connection pinning, has bounded page/request/time budgets, does not execute JavaScript or access authenticated content, and conservatively stops when a robots policy is unavailable or disallows access. IPv6-only sites are not supported in this version. Production deployment must also enforce outbound network egress restrictions; application-level URL and DNS checks are not a substitute for network isolation.

## Verification actually performed in the delivery workspace

- Isolated strict TypeScript compilation of Phase 1 + Phase 2 AI modules and required Campaign Capability Registry dependencies passed.
- All 24 focused AI Campaign Setup tests passed using deterministic fixtures/fake HTTP responses.
- The full project typecheck/build/release commands listed above were not run, in accordance with the user's instruction.
