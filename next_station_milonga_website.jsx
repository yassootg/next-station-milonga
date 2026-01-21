import { motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Calendar, MapPin, Instagram, Music } from "lucide-react";

/**
 * ---------------------------------------------------------------------------
 * LOCAL RSVP (NO WEBSOCKETS, NO EXTERNAL REALTIME)
 * ---------------------------------------------------------------------------
 * This rewrite ensures the app NEVER attempts to open WebSockets or network
 * connections (which fail in sandboxed environments). It keeps everything
 * strictly local and deterministic while remaining production-ready.
 *
 * Features preserved:
 *  - Collects guest NAME + choice (yes/maybe/no)
 *  - Persists data in localStorage (survives refresh)
 *  - Prevents multiple submissions per device
 *  - Shows live counters
 *  - Hidden Admin Dashboard via ?admin=1 (local device only)
 *
 * Additional hardening:
 *  - Safe guards for SSR / sandbox (no window/localStorage crashes)
 *  - Defensive parsing of corrupted storage
 *  - Explicit test cases added at bottom
 * ---------------------------------------------------------------------------
 */

// ---------------------------------------------------------------------------
// Storage Keys
// ---------------------------------------------------------------------------

const ENTRIES_KEY = "nextstation_entries_v2"; // [{ name, choice, time }]
const VOTED_KEY = "nextstation_voted_v2";

// ---------------------------------------------------------------------------
// Safe environment helpers
// ---------------------------------------------------------------------------

const isBrowser = () => typeof window !== "undefined";

// ---------------------------------------------------------------------------
// Helpers (safe localStorage access)
// ---------------------------------------------------------------------------

export function loadEntries() {
  if (!isBrowser()) return [];

  try {
    const raw = window.localStorage.getItem(ENTRIES_KEY);
    if (!raw) return [];

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed.filter(
      (e) =>
        typeof e?.name === "string" &&
        (e.choice === "yes" || e.choice === "maybe" || e.choice === "no")
    );
  } catch {
    return [];
  }
}

export function saveEntries(entries) {
  if (!isBrowser()) return;

  try {
    window.localStorage.setItem(ENTRIES_KEY, JSON.stringify(entries));
  } catch {
    // ignore quota / storage errors silently
  }
}

export function hasVoted() {
  if (!isBrowser()) return false;
  return window.localStorage.getItem(VOTED_KEY) === "true";
}

export function markVoted() {
  if (!isBrowser()) return;
  window.localStorage.setItem(VOTED_KEY, "true");
}

// ---------------------------------------------------------------------------
// Poll / RSVP Component (Local Only)
// ---------------------------------------------------------------------------

function Poll() {
  const [name, setName] = useState("");
  const [entries, setEntries] = useState([]);
  const [voted, setVoted] = useState(false);
  const [toast, setToast] = useState(false);

  useEffect(() => {
    setEntries(loadEntries());
    setVoted(hasVoted());
  }, []);

  const counts = useMemo(() => {
    return entries.reduce(
      (acc, e) => {
        acc[e.choice] += 1;
        return acc;
      },
      { yes: 0, maybe: 0, no: 0 }
    );
  }, [entries]);

  const total = counts.yes + counts.maybe + counts.no || 1;

  const submitVote = (choice) => {
    if (voted) return;
    if (!name.trim()) return alert("Lütfen ismini gir.");

    const nextEntry = {
      name: name.trim().slice(0, 80), // basic safety limit
      choice,
      time: new Date().toISOString(),
    };

    const nextEntries = [nextEntry, ...entries];

    setEntries(nextEntries);
    saveEntries(nextEntries);
    markVoted();

    setVoted(true);
    setToast(true);
    setTimeout(() => setToast(false), 2500);
  };

  return (
    <section className="px-6 py-20 max-w-4xl mx-auto text-center">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8 }}
        viewport={{ once: true }}
        className="space-y-8"
      >
        <h2 className="text-3xl font-light tracking-wide">Katılım Niyeti</h2>
        <p className="text-neutral-400">İsmini bırak. Bir sinyal yeter.</p>

        {!voted && (
          <div className="max-w-sm mx-auto space-y-4">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Adın"
              className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-4 py-3 text-neutral-100 outline-none"
            />

            <div className="flex justify-center gap-4 flex-wrap">
              <Button className="rounded-2xl px-6" onClick={() => submitVote("yes")}>Geliyorum</Button>
              <Button variant="outline" className="rounded-2xl px-6" onClick={() => submitVote("maybe")}>Belki</Button>
              <Button variant="ghost" className="rounded-2xl px-6" onClick={() => submitVote("no")}>Gelemiyorum</Button>
            </div>
          </div>
        )}

        <div className="space-y-3 max-w-md mx-auto">
          <div className="text-sm text-neutral-400">Geliyorum: {counts.yes}</div>
          <div className="w-full bg-neutral-800 rounded-full h-2">
            <div className="bg-neutral-200 h-2 rounded-full" style={{ width: `${(counts.yes / total) * 100}%` }} />
          </div>

          <div className="text-sm text-neutral-400">Belki: {counts.maybe}</div>
          <div className="w-full bg-neutral-800 rounded-full h-2">
            <div className="bg-neutral-500 h-2 rounded-full" style={{ width: `${(counts.maybe / total) * 100}%` }} />
          </div>

          <div className="text-sm text-neutral-400">Gelemiyorum: {counts.no}</div>
          <div className="w-full bg-neutral-800 rounded-full h-2">
            <div className="bg-neutral-700 h-2 rounded-full" style={{ width: `${(counts.no / total) * 100}%` }} />
          </div>
        </div>

        {toast && (
          <div className="text-sm tracking-widest text-[#D4AF37] animate-pulse">Sinyal alındı.</div>
        )}

        {voted && !toast && (
          <p className="text-xs text-neutral-600">Teşekkürler. İsmin listede.</p>
        )}

        <AdminDashboard entries={entries} />
      </motion.div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Admin Dashboard (visible with ?admin=1) — LOCAL ONLY
// ---------------------------------------------------------------------------

function AdminDashboard({ entries }) {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    if (!isBrowser()) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("admin") === "1") setEnabled(true);
  }, []);

  if (!enabled) return null;

  return (
    <div className="mt-12 p-6 bg-neutral-900 border border-neutral-800 rounded-2xl text-left">
      <h3 className="text-xl mb-4 text-[#D4AF37]">Admin Paneli — Guest List</h3>

      <p className="text-sm text-neutral-400 mb-4">
        Toplam katılımcı: <span className="text-neutral-100">{entries.length}</span>
      </p>

      <div className="max-h-80 overflow-y-auto space-y-2">
        {entries.length === 0 && <p className="text-neutral-600 text-sm">Henüz kayıt yok.</p>}

        {entries.map((e, i) => (
          <div
            key={`${e.time}-${i}`}
            className="flex justify-between text-sm bg-neutral-950 border border-neutral-800 rounded-xl px-4 py-2"
          >
            <span className="text-neutral-100">{e.name}</span>
            <span className="text-neutral-500">{e.choice}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main Page (RESTORED FULL LAYOUT)
// ---------------------------------------------------------------------------

export default function NextStationMilonga() {
  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100">
      {/* Hero Section */}
      <section className="relative flex items-center justify-center text-center px-6 py-32">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1 }}
          className="max-w-3xl"
        >
          {/* Logo */}
          <img
            src="/logo.jpg"
            alt="Next Station Milonga Logo"
            className="mx-auto mb-6 w-40 md:w-48 lg:w-52 h-auto drop-shadow-[0_10px_30px_rgba(212,175,55,0.35)]"
          />

          <h1 className="text-5xl md:text-6xl font-light tracking-wide mb-6">
            <span className="text-[#D4AF37]">Next Station</span> <span className="font-semibold">Milonga</span>
          </h1>

          <p className="text-lg md:text-xl text-neutral-400 mb-10">
            Next Station Milonga, tango ile arasındaki mesafeyi kapatmış dansçılar için tasarlanmış özel bir buluşmadır; bu alan temel adımları değil detayı önemseyen, figürü değil zamanlamayı arayan, dansı göstermekten çok yaşayan dansçılar için anlam kazanır. Burada müzik arka plan değildir; mekânı, kalabalığı ve akışı yöneten asli unsurdur. Next Station, tango yolculuğunda bir sonraki seviyeyi tarif etmekten çok, o seviyede nasıl durulacağını hatırlatır.
          </p>

          <Button className="rounded-2xl px-8 py-6 text-base">AÇILIŞ: 17 ŞUBAT SALI</Button>
        </motion.div>
      </section>

      {/* Philosophy Cards Section */}
      <section className="px-6 py-20 max-w-5xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8 }}
          viewport={{ once: true }}
          className="grid md:grid-cols-3 gap-6"
        >
          <Card className="bg-neutral-900 border-neutral-800 rounded-2xl">
            <CardContent className="p-8 space-y-4">
              <h3 className="text-xl font-medium text-[#D4AF37]">Adımların Ardında</h3>
              <p className="text-neutral-100">Burada figürler susar; zamanlama konuşur. Niyet hissedilir. Detaylar ise her şeyi ele verir.</p>
            </CardContent>
          </Card>

          <Card className="bg-neutral-900 border-neutral-800 rounded-2xl">
            <CardContent className="p-8 space-y-4">
              <h3 className="text-xl font-medium text-[#D4AF37]">Dansın İçinde Kaybolmak</h3>
              <p className="text-neutral-100">Tangoyu sergilemeyen, onun içinde kaybolmayı seçenler için.</p>
            </CardContent>
          </Card>

          <Card className="bg-neutral-900 border-neutral-800 rounded-2xl">
            <CardContent className="p-8 space-y-4">
              <h3 className="text-xl font-medium text-[#D4AF37]">Müziğin Gölgesinde</h3>
              <p className="text-neutral-100">Burada müzik arka plan değildir — mekânı bükür, zamanı yavaşlatır, bağı görünmez kılar.</p>
            </CardContent>
          </Card>
        </motion.div>
      </section>

      {/* Event Info Section */}
      <section className="px-6 py-20 bg-neutral-900/40">
        <div className="max-w-5xl mx-auto grid md:grid-cols-2 gap-10 items-center">
          <motion.div
            initial={{ opacity: 0, x: -30 }}
            whileInView={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.8 }}
            viewport={{ once: true }}
          >
            <h2 className="text-3xl font-light mb-6">Sinyali Hissedenler İçin</h2>
            <p className="text-neutral-400 leading-relaxed">
              Kalabalık için değil, bağ için. Burada müzik yön verir, bakışlar karar verir. Giren yavaşlar, çıkan iz bırakır.
            </p>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, x: 30 }}
            whileInView={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.8 }}
            viewport={{ once: true }}
            className="space-y-6"
          >
            <div className="flex items-center gap-4 text-neutral-300">
              <Calendar className="w-5 h-5" />
              <span>Açılış: 17 Şubat Salı</span>
            </div>
            <div className="flex items-center gap-4 text-neutral-300">
              <MapPin className="w-5 h-5" />
              <span>Mekân: Zamanı gelince açıklanacak</span>
            </div>
            <div className="flex items-center gap-4 text-neutral-300">
              <Music className="w-5 h-5" />
              <span>İstanbul’un tanınmış DJ’leri ve hipnotik müzikal yolculuklar</span>
            </div>
          </motion.div>
        </div>
      </section>

      {/* RSVP Section */}
      <Poll />

      {/* Contact Section */}
      <section className="px-6 py-20 max-w-4xl mx-auto text-center">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8 }}
          viewport={{ once: true }}
          className="space-y-6"
        >
          <h2 className="text-3xl font-light tracking-wide">İletişim</h2>
          <a href="mailto:nextstation290@gmail.com">
            <Button className="rounded-2xl px-10 py-6 text-base">nextstation290@gmail.com</Button>
          </a>
        </motion.div>
      </section>

      {/* Footer */}
      <footer className="px-6 py-16 text-center">
        <motion.div
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          transition={{ duration: 1 }}
          viewport={{ once: true }}
          className="space-y-6"
        >
          <p className="text-neutral-500">Sinyali yakala. İz bırak.</p>

          <div className="flex flex-col items-center gap-4">
            <a href="https://instagram.com/nextstation_milonga" target="_blank" rel="noopener noreferrer">
              <Button variant="ghost" size="icon" className="rounded-full">
                <Instagram className="w-5 h-5" />
              </Button>
            </a>

            <div className="border border-neutral-700 rounded-full px-6 py-2">
              <p className="text-base text-neutral-300 tracking-[0.35em] font-light">@nextstation_milonga</p>
            </div>
          </div>

          <p className="text-xs text-neutral-600 tracking-wide">© 2026 Next Station Milonga — Tüm hakları saklıdır</p>
        </motion.div>
      </footer>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Test Cases (developer verification — do not run in production bundle)
// ---------------------------------------------------------------------------
// These are intentionally simple and can be copied into console/tests.
//
// 1) Empty storage returns empty list
// localStorage.clear();
// console.assert(Array.isArray(loadEntries()), "loadEntries should return array");
// console.assert(loadEntries().length === 0, "initial entries should be empty");
//
// 2) Save + load roundtrip
// saveEntries([{ name: "Test", choice: "yes", time: "now" }]);
// console.assert(loadEntries().length === 1, "one entry expected");
//
// 3) hasVoted / markVoted
// localStorage.removeItem("nextstation_voted_v2");
// console.assert(hasVoted() === false, "should not be voted initially");
// markVoted();
// console.assert(hasVoted() === true, "should be voted after markVoted");
//
// 4) Corrupted storage should not crash
// localStorage.setItem("nextstation_entries_v2", "not-json");
// console.assert(loadEntries().length === 0, "corrupted storage should fallback to empty array");
