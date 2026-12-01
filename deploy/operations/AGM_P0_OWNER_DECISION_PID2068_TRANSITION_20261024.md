s# AGM P0 — Decizie Owner pentru tranziția controlată a PID 2068

Status: **PREPARED ONLY — NOT EXECUTED**  
Mandat: **OPEN / FAIL OPERATIONAL**  
FREEZE Android: activ  
Guardian: fail-closed

## Decizia solicitată

Se solicită o singură decizie administrativă: autorizarea unei tranziții locale controlate a procesului API care ascultă pe portul 3000, după îndeplinirea tuturor precondițiilor de mai jos.

Aceasta nu autorizează modificarea Androidului, a secretelor, a Guardianului, a producției sau a altor servicii.

## Riscul real

- PID 2068 este activ, dar proveniența exactă a buildului încărcat nu este demonstrată.
- Buildul de pe disc este mai nou decât procesul activ.
- Nu există un bundle Windows anterior verificabil, cu `dist`, configurație runtime, versiuni Node/Prisma și checksumuri compatibile.
- O tranziție nereușită poate lăsa API-ul indisponibil până la restaurarea manuală a unui artefact valid.
- Job Object nu poate prelua automat PID 2068; el protejează numai procesele pornite și asociate de viitorul supervisor.

## Mecanismul autorizat

Tranziția trebuie efectuată exclusiv prin mecanismul existent `AGM Services` și `scripts\Start-AGM-Services.ps1`:

1. checkpoint și verificare preflight;
2. confirmarea identității procesului și a portului;
3. oprire controlată prin supervisorul autorizat, fără `taskkill`, bypass sau proces paralel;
4. confirmarea dispariției PID 2068 și eliberării portului;
5. pornirea unui singur proces prin AGM Services;
6. verificarea buildului efectiv încărcat, bootstrapului, migrației, `/live`, `/ready`, logurilor și stabilității;
7. test controlat de recuperare după restart, numai dacă precondițiile rămân valide.

## Precondiții obligatorii

- context Windows administrativ oficial, compatibil cu politicile aplicabile;
- procedură de oprire/restart aprobată pentru `AGM Services`;
- verificare a artefactului candidat și a checksumului;
- backup PostgreSQL restaurabil și checkpoint conservat;
- plan de oprire imediată la eșec;
- test Job Object PASS într-un mediu izolat, dacă patch-ul Job Object este activat;
- fără operațiuni concurente asupra API-ului.

Fără aceste precondiții, tranziția rămâne **BLOCKED**.

## Job Object și alternativa conformă

Job Object nu este necesar pentru continuitatea normală a mecanismului original AGM Services, dar este necesar pentru activarea sigură a patch-ului care pretinde ownership persistent al proceselor viitoare.

Dacă testul Job Object rămâne blocat de `TOOL POLICY`, nu se activează patch-ul și nu se face tranziția către buildul nou. Alternativa conformă este păstrarea AGM Services și a PID 2068 neschimbate până când există un context oficial de testare și control administrativ valid.

## Metoda de revenire disponibilă

Nu există rollback istoric automat verificabil. Candidatul nou nu este rollback.

În caz de eșec:

- se oprește validarea extinsă;
- se păstrează logurile și checkpoint-ul;
- nu se execută downgrade, `pm clear`, reset sau migrație inversă improvizată;
- revenirea se face numai printr-un artefact Windows ulterior identificat și aprobat sau prin intervenție administrativă explicită.

## Ce nu poate fi recuperat automat

- buildul exact încărcat anterior de PID 2068, dacă proveniența nu poate fi demonstrată;
- un bundle Windows anterior, dacă nu este furnizat ulterior;
- datele sau starea runtime pierdute în urma unei tranziții nereușite;
- autorizarea Authority/P3, dacă sesiunea oficială și lease-ul valid nu sunt disponibile.

## Unica intervenție administrativă inevitabilă

**Owner trebuie să autorizeze și să execute, într-un context Windows oficial, o singură tranziție controlată prin `AGM Services`, după confirmarea precondițiilor.**

Impact: posibilă indisponibilitate temporară a API-ului local.  
Oprire: imediat la lipsa PID-ului nou, a portului, a `/live`, a `/ready`, a stabilității sau a dovezii de build.  
Revenire: numai prin artefact Windows verificabil sau procedură administrativă aprobată; nu există rollback istoric demonstrat în prezent.

## Verdict curent

`OPEN / FAIL OPERATIONAL`  
`TRANSITION: NOT EXECUTED`  
`JOB OBJECT: BLOCKED — TOOL POLICY / NOT STARTED`  
`ROLLBACK BASELINE: UNAVAILABLE`
