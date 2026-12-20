"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveEventAction, setActiveEventAction } from "@/app/actions/events";
import {
  EVENT_THEMES,
  EVENT_THEME_KEYS,
  type EventRecord,
  type EventTheme,
} from "@/lib/events";

interface EventsManagerClientProps {
  initialEvents: EventRecord[];
  initialActiveEventId: string | null;
}

export function EventsManagerClient({
  initialEvents,
  initialActiveEventId,
}: EventsManagerClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [events, setEvents] = useState<EventRecord[]>(initialEvents);
  const [activeEventId, setActiveEventId] = useState<string | null>(initialActiveEventId);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; message: string } | null>(null);

  // Create / Edit form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [tagline, setTagline] = useState("");
  const [theme, setTheme] = useState<EventTheme>("vsu");
  const [hasBingo, setHasBingo] = useState(false);
  const [hasRaffle, setHasRaffle] = useState(false);

  const activeEvent = activeEventId ? events.find((e) => e.id === activeEventId) ?? null : null;

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setTagline("");
    setTheme("vsu");
    setHasBingo(false);
    setHasRaffle(false);
  };

  const handleEdit = (ev: EventRecord) => {
    setEditingId(ev.id);
    setName(ev.name);
    setTagline(ev.tagline || "");
    setTheme(ev.theme);
    setHasBingo(ev.hasBingo);
    setHasRaffle(ev.hasRaffle);
    setFeedback(null);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const fd = new FormData();
    if (editingId) fd.append("id", editingId);
    fd.append("name", name);
    fd.append("tagline", tagline);
    fd.append("theme", theme);
    fd.append("hasBingo", String(hasBingo));
    fd.append("hasRaffle", String(hasRaffle));

    startTransition(async () => {
      const res = await saveEventAction(fd);
      if (!res.success || !res.event) {
        setFeedback({ type: "err", message: res.error || "Failed to save event." });
        return;
      }
      const saved = res.event;
      setEvents((prev) => {
        const exists = prev.some((ev) => ev.id === saved.id);
        if (exists) {
          return prev.map((ev) => (ev.id === saved.id ? { ...saved, postCount: ev.postCount } : ev));
        }
        return [{ ...saved, postCount: 0 }, ...prev];
      });
      setFeedback({
        type: "ok",
        message: editingId ? `Updated "${saved.name}".` : `Created "${saved.name}".`,
      });
      resetForm();
      router.refresh();
    });
  };

  const handleSwitchMode = (nextEventId: string | null, label: string) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await setActiveEventAction(nextEventId);
      if (!res.success) {
        setFeedback({ type: "err", message: res.error || "Failed to switch mode." });
        return;
      }
      setActiveEventId(nextEventId);
      setFeedback({
        type: "ok",
        message: nextEventId
          ? `Live board switched to "${label}".`
          : "Live board returned to Default Viscan Wall.",
      });
      router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="pb-5 border-b border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
            Events &amp; Wall Modes
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1">
            Toggle Viscan Wall between the everyday anonymous board and seasonal campus events.
          </p>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-mono flex items-center justify-between ${
            feedback.type === "ok"
              ? "bg-emerald-950/40 border-emerald-500/40 text-emerald-300"
              : "bg-rose-950/40 border-rose-500/40 text-rose-300"
          }`}
        >
          <span>{feedback.message}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-zinc-400 hover:text-white">
            ✕
          </button>
        </div>
      )}

      {/* Live Mode Banner */}
      <div
        className={`p-5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
          activeEvent
            ? "bg-indigo-950/20 border-indigo-500/40"
            : "bg-emerald-950/20 border-emerald-500/40"
        }`}
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full ${
                activeEvent ? "bg-indigo-400 animate-pulse" : "bg-emerald-400"
              }`}
            />
            <span className="text-xs font-mono uppercase tracking-wider text-zinc-300 font-bold">
              {activeEvent ? `Active Event: ${activeEvent.name}` : "Default Viscan Wall Active"}
            </span>
          </div>
          <p className="text-xs text-zinc-400">
            {activeEvent
              ? `New posts are automatically tagged under "${activeEvent.name}". Bingo: ${activeEvent.hasBingo ? "ON" : "OFF"} · Raffle: ${activeEvent.hasRaffle ? "ON" : "OFF"}.`
              : "Everyday VSU Forest theme is live with Photos + Anonymous Sticky Notes. Bingo and Raffle UI are hidden on /."}
          </p>
        </div>

        {activeEvent && (
          <button
            type="button"
            disabled={isPending}
            onClick={() => handleSwitchMode(null, "Default Viscan Wall")}
            className="px-4 py-2.5 min-h-[42px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-mono text-xs font-bold transition cursor-pointer shrink-0"
          >
            Switch to Default Viscan Wall
          </button>
        )}
      </div>

      {/* Create / Edit Event Form */}
      <form
        onSubmit={handleSave}
        className="p-5 rounded-2xl border border-zinc-800 bg-zinc-900/60 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-white">
            {editingId ? "Edit Event" : "Create New Event Mode"}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-mono text-zinc-400 hover:text-white cursor-pointer"
            >
              Cancel edit
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <label className="space-y-1">
            <span className="text-xs text-zinc-400 font-mono">Event Name</span>
            <input
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. VSU Valentine's 2027"
              className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-amber-400/70"
            />
          </label>

          <label className="space-y-1">
            <span className="text-xs text-zinc-400 font-mono">Tagline (optional)</span>
            <input
              type="text"
              maxLength={200}
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              placeholder="Short hero description shown when live"
              className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-amber-400/70"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <div className="space-y-1.5">
            <span className="block text-xs text-zinc-400 font-mono">Theme Palette</span>
            <div className="flex items-center gap-2">
              {EVENT_THEME_KEYS.map((tKey) => {
                const tok = EVENT_THEMES[tKey];
                const selected = theme === tKey;
                return (
                  <button
                    key={tKey}
                    type="button"
                    onClick={() => setTheme(tKey)}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-mono transition cursor-pointer ${
                      selected
                        ? "border-white bg-zinc-800 text-white"
                        : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700"
                    }`}
                  >
                    <span
                      style={{ backgroundColor: tok.accent }}
                      className="w-3 h-3 rounded-full shrink-0"
                    />
                    <span>{tok.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-300 font-mono">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={hasBingo}
                onChange={(e) => setHasBingo(e.target.checked)}
                className="accent-amber-400 h-4 w-4"
              />
              <span>Enable 3×3 Bingo</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={hasRaffle}
                onChange={(e) => setHasRaffle(e.target.checked)}
                className="accent-amber-400 h-4 w-4"
              />
              <span>Enable Raffle</span>
            </label>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={isPending || name.trim().length < 2}
            className="px-4 py-2 min-h-[40px] rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-mono text-xs font-bold transition cursor-pointer"
          >
            {isPending ? "Saving..." : editingId ? "Save Changes" : "Create Event"}
          </button>
        </div>
      </form>

      {/* Event Directory */}
      <div className="space-y-3">
        <h2 className="text-sm font-bold text-zinc-200">
          Saved Events ({events.length})
        </h2>

        {events.length === 0 ? (
          <div className="p-8 rounded-2xl border border-dashed border-zinc-800 text-center text-xs text-zinc-500 font-mono">
            No events created yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {events.map((ev) => {
              const isLive = ev.id === activeEventId;
              const tok = EVENT_THEMES[ev.theme];
              return (
                <div
                  key={ev.id}
                  className={`p-4 rounded-xl border bg-zinc-900/60 flex flex-col justify-between gap-4 ${
                    isLive ? "border-indigo-500/60" : "border-zinc-800"
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          style={{ backgroundColor: tok.accent }}
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                        />
                        <h3 className="font-bold text-white truncate">{ev.name}</h3>
                      </div>
                      <span
                        className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded border shrink-0 ${
                          isLive
                            ? "bg-indigo-500/20 text-indigo-300 border-indigo-500/40"
                            : "bg-zinc-800 text-zinc-400 border-zinc-700"
                        }`}
                      >
                        {isLive ? "Live" : "Archived"}
                      </span>
                    </div>

                    {ev.tagline && <p className="text-xs text-zinc-400">{ev.tagline}</p>}

                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-zinc-500 pt-1">
                      <span>/{ev.slug}</span>
                      <span>·</span>
                      <span>{ev.postCount ?? 0} posts</span>
                      <span>·</span>
                      <span>Bingo: {ev.hasBingo ? "ON" : "OFF"}</span>
                      <span>·</span>
                      <span>Raffle: {ev.hasRaffle ? "ON" : "OFF"}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-zinc-800">
                    <button
                      type="button"
                      onClick={() => handleEdit(ev)}
                      className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-mono font-medium transition cursor-pointer"
                    >
                      Edit
                    </button>

                    {!isLive ? (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleSwitchMode(ev.id, ev.name)}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-mono font-bold transition cursor-pointer ml-auto"
                      >
                        Activate Event
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleSwitchMode(null, "Default Viscan Wall")}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-mono font-bold transition cursor-pointer ml-auto"
                      >
                        Return to Default
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
