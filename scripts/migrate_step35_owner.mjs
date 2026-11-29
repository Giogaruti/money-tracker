/**
 * Script una tantum di controllo e migrazione multiutenza (Step 35).
 *
 * Modalità 1 (solo censimento, NON modifica nulla):
 *   node scripts/migrate_step35_owner.mjs --dry-run
 *
 * Modalità 2 (applica creato_da = <TARGET_UID> ai documenti senza UID valido):
 *   node scripts/migrate_step35_owner.mjs --assign-uid=<TARGET_UID>
 *
 * Prerequisito: npm install firebase-admin
 * e variabile GOOGLE_APPLICATION_CREDENTIALS=/percorso/serviceAccountKey.json
 */
import admin from "firebase-admin";

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.applicationDefault(),
  });
}

const db = admin.firestore();

const COLLECTIONS = [
  "transactions",
  "subscriptions",
  "pacs",
  "checkins",
  "vacations",
  "planned_trips",
  "goals",
  "ferie_registro",
  "idee",
  "palestra_allenamenti",
  "settings",
  "ferie_config",
  "ferie_banca_ore",
  "ferie_piano_2027",
  "idee_config",
];

const assignArg = process.argv.find((a) => a.startsWith("--assign-uid="));
const targetUid = assignArg ? assignArg.split("=")[1]?.trim() : null;
const isDryRun = !targetUid || process.argv.includes("--dry-run");

function looksLikeUid(val) {
  return typeof val === "string" && val.length >= 20 && !val.includes(" ");
}

async function run() {
  console.log(
    isDryRun
      ? "=== CENSIMENTO (DRY-RUN: nessuna modifica verra scritta) ==="
      : `=== MIGRAZIONE: assegno creato_da = ${targetUid} ai documenti senza UID ===`
  );

  for (const colName of COLLECTIONS) {
    const snap = await db.collection(colName).get();
    let total = 0;
    let okUid = 0;
    let missingOrLegacy = 0;
    const toFix = [];

    snap.forEach((docSnap) => {
      total++;
      const data = docSnap.data() || {};
      const currentOwner = data.creato_da;
      if (looksLikeUid(currentOwner)) {
        okUid++;
      } else {
        missingOrLegacy++;
        toFix.push({ ref: docSnap.ref, id: docSnap.id, data });
      }
    });

    console.log(
      `- ${colName}: totale=${total}, gia_con_uid=${okUid}, senza_uid_o_legacy=${missingOrLegacy}`
    );

    if (!isDryRun && toFix.length > 0) {
      let batch = db.batch();
      let count = 0;
      for (const item of toFix) {
        const updatePayload = {
          creato_da: looksLikeUid(item.data.userId) ? item.data.userId : targetUid,
        };
        if (item.data.creato_da && !looksLikeUid(item.data.creato_da)) {
          updatePayload.autore_nome = item.data.creato_da;
        }
        batch.set(item.ref, updatePayload, { merge: true });
        count++;
        if (count % 400 === 0) {
          await batch.commit();
          batch = db.batch();
        }
      }
      if (count % 400 !== 0) {
        await batch.commit();
      }
      console.log(`  -> Aggiornati ${count} documenti in ${colName}.`);
    }
  }
}

run()
  .then(() => {
    console.log("Completato.");
    process.exit(0);
  })
  .catch((err) => {
    console.error("Errore:", err);
    process.exit(1);
  });
