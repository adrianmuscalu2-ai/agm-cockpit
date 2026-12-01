# Toll Collect

Decizie OWNER din 25 noiembrie 2026 · **DEPRECATED / NO ACTIVE DEVELOPMENT**

Cazul istoric păstrează aserțiunile originale și este disponibil pentru reproducerea dovezii. Sufixul `.historical.ts` îl ține în afara descoperirii standard Jest a release-ului. Suita activă de cunoștințe Premium rămâne în porțile obișnuite.

Invocare explicită din rădăcina repo, într-un mediu de test

```sh
pnpm --dir apps/api exec jest --runInBand --testRegex 'toll-collect\.historical\.ts$' --runTestsByPath test/deprecated/toll-collect.historical.ts
```

Validarea istorică a prospețimii rulează fără argumente. Workflow-ul de release folosește `--active-release`, care exclude doar sursa `CS-DE-TOLL-COLLECT-RATES` din validarea prospețimii. Registrul și vederea comună rămân resurse active.

