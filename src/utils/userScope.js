import { collection, doc, query, where } from "firebase/firestore";

/**
 * Restituisce una query Firestore filtrata sull'utente attualmente loggato (`creato_da == uid`).
 */
export function userQuery(db, colName, uid) {
  return query(collection(db, colName), where("creato_da", "==", uid));
}

/**
 * Restituisce il riferimento a un documento di configurazione isolato per utente.
 * Esempio: settings/{uid}_brand oppure ferie_config/{uid}
 */
export function userConfigDoc(db, colName, uid, suffix = "") {
  const docId = suffix ? `${uid}_${suffix}` : uid;
  return doc(db, colName, docId);
}

/**
 * Restituisce l'ID documento per check-in isolato per utente (`{uid}_{YYYY-MM-DD}`).
 */
export function userCheckinDocId(uid, isoDate) {
  return `${uid}_${isoDate}`;
}
