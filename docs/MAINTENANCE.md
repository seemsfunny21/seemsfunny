# PEGASUS — Permanent offline preload (current cache/service-worker 323)

Phase 1 (cache/SW 322) and Phase 2 (cache/SW 323) were safety maintenance only: safe storage parsing, escaping, PWA manifest, social PIN hashing with legacy migration, EmailJS SRI pinning and dead-module cache cleanup. No appearance or functionality changes. The historical 311 notes below describe the preload fix that still applies.

**Root cause of repeat preload:** speculative media extension variants returned 404; incomplete cache was correctly never marked complete. The invalid manifest caused perpetual retries.

**Fix:** `app.js/getPegasusKnownMediaUrls()` enumerates verified media assets. Run `node tests/safety-regression.cjs` before adding any video/image: the tests assert that every listed asset exists and the asset list covers all media in `images/` and `videos/`.

Service worker cache version and page ready-key version must remain aligned (currently `323`). Existing media should migrate from older `pegasus-permanent-local-v*` caches. Do not change cache version for UI-only edits unless necessary.

For first-load problems, inspect DevTools → Application → Cache Storage and confirm `__pegasus_permanent_cache_meta__.json` exists under `pegasus-permanent-local-v323`. **Do not clear site data to debug**, because localStorage holds personal data.

---

# PEGASUS 310 — Reliability και βίντεο

- Source rollback: `backup/pegasus-309-before-reliability-video-2026-11-07`.
- Πρόσθετοι έλεγχοι `node tests/safety-regression.cjs`: corrupted JSON, quota exhaustion, logging recursion, weather outage και αυτόματο MP4 fallback.
- Για το **Lat Pulldowns Close**: ο χάρτης βίντεο δείχνει `latpulldownsclose.mp4`. Αν υπάρξει video error ή καθυστέρηση αποκωδικοποίησης, χρησιμοποιείται για την τρέχουσα συνεδρία το `latpulldowns.mp4` ως backup. Για μόνιμη λύση πρώτης επιλογής, αν αποτύχει σε πραγματικό PC/κινητό, επιβεβαίωσε την κωδικοποίηση H.264/AAC με μετατροπή του MP4 εξωτερικά και κάνε ξανά δοκιμή.
- Η συμπεριφορά των μετρητών και το εβδομαδιαίο πρόγραμμα παραμένουν αμετάβλητα.
- **Μη διαγράφετε `localStorage` κατά τη διάγνωση**. Κρατήστε εξωτερικό JSON backup πριν οποιαδήποτε χειροκίνητη διόρθωση.

---

# PEGASUS 309 — Ενημέρωση ελέγχων ασφαλείας

Ο σταθερός κώδικας PEGASUS 308 διατηρείται στο `backup/pegasus-308-before-hardening-2026-11-07`. Η έκδοση 309 δεν αλλάζει εμφάνιση ή πρόγραμμα ασκήσεων.

## Δοκιμές και ανάκτηση

- `node tests/safety-regression.cjs` (Node.js 22 ή νεότερο) και αυτόματο GitHub Actions `.github/workflows/pegasus-safety.yml`.
- Ελέγχονται η σύνταξη των JavaScript, οι αναφορές 24 βίντεο, οι μεταφράσεις, η ελληνική αλλαγή εβδομάδας, η ασφαλής εισαγωγή/rollback, η αριθμητική χρονομέτρησης και η πληρότητα/αστοχία cache.
- Δοκιμή σε πραγματικό browser παραμένει απαραίτητη για Start/Pause/Skip/Turbo, προεπισκόπηση βίντεο, φωτοθήκη και offline χρήση. Τα mock tests δεν αντικαθιστούν τη δοκιμή συσκευής.
- Πριν επαναφορά δεδομένων: λήψη ενός εξωτερικού προσωπικού JSON backup. Η ασφάλεια κώδικα στο GitHub δεν εξασφαλίζει το ιστορικό που είναι μόνο στο browser.
- Μην κάνετε «Clear site data» ή καθολική εκκαθάριση cache χωρίς να έχει διασφαλιστεί εξωτερικό backup.

---

# PEGASUS 307 — Οδηγός συντήρησης

## Κατάσταση

- **Σταθερό baseline:** PEGASUS 306, ταυτοποιημένο με τα 97 αρχεία του RAR που παρέδωσε ο χρήστης.
- **PEGASUS 307:** μόνο συντήρηση. Δεν τροποποιούνται CSS, αριθμοί σετ, ασκήσεις, βίντεο, workouts, progress logic, αποθήκευση/επαναφορά ή η εμφάνιση των λιστών.
- **Τοπική έκδοση (local-only):** το legacy `cloudSync.js` αφαιρέθηκε (13/12/2026) και δεν χρησιμοποιείται JSONBin. Desktop και κινητό δεν συγχρονίζονται αυτόματα.

## Εκκίνηση και βασικά σημεία

- Desktop: `index.html`, scripts `manifest.js` → `app.js` και συμπληρωματικά modules.
- Mobile: `mobile/mobile.html`, `mobile/*.js`, `mobile/style.css`.
- Service worker: `sw.js`, namespace μόνιμης cache `pegasus-permanent-local-v307`.
- Τρεις εγγραφές registration SW: `index.html`, `app.js`, `mobile/mobile.html` έχουν το **ίδιο** URL version token `v=3.36.307`.
- Το `sw.js` κρατά παλιές μόνιμες caches για μεταφορά offline media. **Μην διαγράφετε** παλιές `pegasus-permanent-local-*` caches στο update.
- Ο φάκελος `videos/` δεν περιλαμβάνεται στο παραδοτέο ZIP· πρέπει να παραμείνει στο υπάρχον repository.

## Κανόνες συμπεριφοράς που δεν αλλάζουμε

1. **Εβδομαδιαία πρόοδος:** κάθε Δευτέρα 00:00 Europe/Athens. Το `manifest.js` παρέχει `PegasusWeekClock` και τον shared rollover. Να παραμένουν ακέραια τα προηγούμενα workouts και το `pegasus_weekly_history_archive_v1`.
2. **Σάββατο:** ακριβώς `Leg Extensions` (3 σετ), `Reverse Crunch` (3), `Plank` (2). Ο καθυστερημένος optimizer στο `dynamic.js` δεν πρέπει να κρύβει το πρώτο, ακόμη και μετά από δεύτερη εκτέλεση.
3. **Μετάφραση:** οι 24 ασκήσεις έχουν GR/EN ονομασία εμφάνισης. Η ταυτοποίηση σε ιστορικό, βίντεο και προγραμματισμό γίνεται με το canonical αγγλικό όνομα (`data-name`), όχι το μεταφρασμένο κείμενο.
4. **Σαββατοκύριακο:** παραμένουν οι επιλογές `Ποδήλατο`, `Ποδ. + βάρη`, `Βάρη`, με αποθήκευση επιλογής.
5. **Offline βίντεο:** διατήρηση παλιών permanent caches για μετάβαση σε νέα έκδοση και αποφυγή επαναφόρτωσης μεγάλων αρχείων.
6. **Mobile:** διατηρούνται τα modules, τα τοπικά backups και η φόρτωση χωρίς PIN/cloud lock.

## Έλεγχοι πριν από κάθε νέα έκδοση

Με εγκατεστημένο Node.js >= 18 στο root του repository:

```bash
node tests/regression.test.js
```

Το script εκτελεί εννέα ομάδες δοκιμών για: όρια εβδομάδας και DST, μηδενισμό χωρίς απώλεια δεδομένων, upgrade εντός εβδομάδας, πρόγραμμα Σαββάτου, delayed optimizer, τις 24 μεταφράσεις, συμφωνία εκδόσεων SW, ύπαρξη στατικών assets και σύνταξη `.js`.

Απαιτούνται επιπλέον **χειροκίνητες δοκιμές στο κανονικό browser** πριν θεωρηθεί η νέα έκδοση πλήρως πιστοποιημένη: desktop και mobile startup, Start/Pause/Next/Rest, timers, αλλαγή μέρας, αλλαγή γλώσσας, επιλογές σαββατοκύριακου, αποθήκευση βαρών, εισαγωγή/εξαγωγή backup, εβδομαδιαία πρόοδος, video playback και offline/reopen. Οι αυτόματες δοκιμές δεν καλύπτουν πλήρως αυτές τις ροές.

## Ασφάλεια δεδομένων και εγκατάσταση

- Κρατήστε την 306 ως δυνατότητα επαναφοράς και **εξάγετε πραγματικό backup μέσα από την εφαρμογή** πριν το update. Το ZIP κώδικα δεν περιέχει browser `localStorage` ή `IndexedDB`.
- Για ενημέρωση, αντικαταστήστε μόνο τα αρχεία του ZIP αλλαγών· μην σβήνετε τα παλιά media, δεδομένα, ή άγνωστα runtime αρχεία.
- Αν η εμφάνιση/συμπεριφορά αλλάξει απροσδόκητα, ελέγξτε ενεργό service worker και cache πριν επιχειρήσετε χειροκίνητο reset. **Μην διαγράφετε site data** ως βήμα troubleshooting χωρίς backup.

## Αναβολή ριψοκίνδυνων απλοποιήσεων

Δεν ενοποιούνται αυτή τη στιγμή οι επάλληλοι CSS κανόνες, δεν διαγράφονται άλλα legacy αρχεία και δεν συγχωνεύονται διαφορετικά runtime modules. Εξαίρεση: το μη φορτωμένο `cloudSync.js` διαγράφηκε αφού ο ιδιοκτήτης επιβεβαίωσε ότι το PEGASUS είναι local-only χωρίς JSONBin. Τέτοιες αλλαγές απαιτούν πλήρη οπτική και λειτουργική δοκιμή σε πολλές συσκευές. Οι παλαιότερες οδηγίες στα `CHANGE_AUDIT_30x.md` είναι ιστορικά αρχεία των προηγούμενων εκδόσεων.
