# Genie v0.8.3 – verified contextual dialogue refinements

Apply on top of the v0.8.2 contextual patch. No database migration, catalogue reseed, new provider, or port 3002 is required.

- Recall is rendered directly from validated conversation and account state. It distinguishes the original chat budget, current effective cap, saved cap, recorded diet/allergen restrictions, and temporary spice/search goals. Novelty exclusions are system-derived, not user-provided IDs. No declared allergen exclusions is not an allergy-free guarantee.
- Named-search recovery can probe other dishes with budget, ETA, spice, diet, allergens and novelty exclusions retained. The proposal is read-only; explicit consent searches, never places an order.
- Value ranking uses the checked sample, not an assertion of a global optimum. Equal price/rating choices can be explained using their measured catalogue ETA difference.
- Texture hints are limited dish-name inferences, never verified ingredients, nutrition or allergen evidence. The official catalogue remains unchanged.
- Changing a delivery city clears the address draft so the user must re-enter it. The profile API rejects a city change without a nonblank address, or reusing the old address without explicit confirmation. It resets default coordinates; this does not geocode or verify a street address. Existing profiles with inconsistent addresses should be reviewed in Preferences.

## Apply and validate

```bash
git apply --check ~/Downloads/twiggy-genie-phase3-refinements-v083.patch &&
git apply ~/Downloads/twiggy-genie-phase3-refinements-v083.patch &&
docker compose up -d --build
docker compose exec app pnpm validate:data
```

For database-dependent test suites, use a disposable test database and the repository's evaluation configuration (not the live order database). Run the normal test, commerce, intelligence and agent evaluations in that environment. The evaluation Docker target includes Git for the publication guard; the minimal runtime does not. The targeted tests are `tests/phase3-refinements.test.ts` and `tests/phase3-dialogue.test.ts`.

Suggested live verification in the 3001 app:
1. “I have ₹250 and only half an hour before my meeting.”
2. “I want something crispy, spicy and affordable.”
3. “Find me something worth the money, not just the cheapest.”
4. “Shw me chiken biryani undr 400.”
5. Accept or decline the conditional alternative; neither response places an order.
6. “What restrictions did I mention earlier?” Verify original ₹250, chat limit ₹400 (if step 4 applied), 30-minute limit (unless explicitly changed), and separate saved profile.
7. “Show my cart.” Verify unchanged.
8. Change city in Preferences and verify an address must be entered before saving.
