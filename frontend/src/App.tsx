import React, { useCallback, useEffect, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  Clock,
  Lock,
  LogOut,
  RefreshCw,
  Shield,
  User as UserIcon,
  XCircle,
} from "lucide-react";

type Role = "admin" | "customer";

interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
}

interface ServiceItem {
  id: number;
  name: string;
  slug: string;
  duration_minutes: number;
  price: number;
  description: string;
}

interface SlotOption {
  start_time: string;
  end_time: string;
  available: boolean;
}

interface BookingItem {
  id: number;
  booking_ref: string;
  service_id: number;
  user_id: number;
  booking_date: string;
  start_time: string;
  end_time: string;
  customer_name: string;
  customer_email: string;
  notes: string | null;
  status: "confirmed" | "cancelled";
  service?: ServiceItem;
}

import { handleDemoApi } from "./demoApi";

const TOKEN_KEY = "slotsync_token";
const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === "true";

if (DEMO_MODE && !localStorage.getItem(TOKEN_KEY)) {
  localStorage.setItem(TOKEN_KEY, "slotsync-demo-customer");
}

function todayIso(): string {
  const d = new Date();
  return d.toISOString().slice(0, 10);
}

async function apiJson<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  if (DEMO_MODE) return handleDemoApi<T>(path, options);
  const headers = new Headers(options.headers || {});
  headers.set("Accept", "application/json");
  if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(`/api${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const firstErr =
      data?.errors && typeof data.errors === "object"
        ? (Object.values(data.errors).flat()[0] as string | undefined)
        : undefined;
    throw new Error(firstErr || data?.message || `Error ${res.status}`);
  }
  return data as T;
}

export default function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState<User | null>(null);
  const [email, setEmail] = useState("customer@slotsync.dev");
  const [password, setPassword] = useState("password123");
  const [authLoading, setAuthLoading] = useState(Boolean(localStorage.getItem(TOKEN_KEY)));

  const [services, setServices] = useState<ServiceItem[]>([]);
  const [selectedServiceId, setSelectedServiceId] = useState<number>(0);
  const [selectedDate, setSelectedDate] = useState<string>(todayIso());
  const [slots, setSlots] = useState<SlotOption[]>([]);
  const [selectedStart, setSelectedStart] = useState<string>("");
  const [bookings, setBookings] = useState<BookingItem[]>([]);

  const [customerName, setCustomerName] = useState("Deepak Client");
  const [customerEmail, setCustomerEmail] = useState("customer@slotsync.dev");
  const [notes, setNotes] = useState("");
  const [rescheduleId, setRescheduleId] = useState<number | null>(null);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  const notify = useCallback((ok: boolean, text: string) => setToast({ ok, text }), []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  const loadServices = useCallback(async () => {
    const res = await apiJson<{ services: ServiceItem[] }>("/services");
    setServices(res.services);
    if (res.services[0]?.id) {
      setSelectedServiceId((prev) => prev || res.services[0].id);
    }
  }, []);

  const loadSlots = useCallback(async (date: string, serviceId: number) => {
    if (!date || !serviceId) return;
    const res = await apiJson<{ slots: SlotOption[] }>(
      `/slots?date=${encodeURIComponent(date)}&service_id=${serviceId}`
    );
    setSlots(res.slots);
    setSelectedStart("");
  }, []);

  const loadBookings = useCallback(async (authToken: string) => {
    const res = await apiJson<{ bookings: BookingItem[] }>("/bookings", {}, authToken);
    setBookings(res.bookings);
  }, []);

  useEffect(() => {
    void loadServices();
  }, [loadServices]);

  useEffect(() => {
    if (selectedDate && selectedServiceId) {
      void loadSlots(selectedDate, selectedServiceId);
    }
  }, [selectedDate, selectedServiceId, loadSlots]);

  useEffect(() => {
    if (!token) {
      setAuthLoading(false);
      return;
    }
    let mounted = true;
    (async () => {
      try {
        const res = await apiJson<{ user: User }>("/auth/me", {}, token);
        if (!mounted) return;
        setUser(res.user);
        setCustomerName(res.user.name);
        setCustomerEmail(res.user.email);
      } catch {
        if (!mounted) return;
        localStorage.removeItem(TOKEN_KEY);
        setToken(null);
      } finally {
        if (mounted) setAuthLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [token]);

  useEffect(() => {
    if (token && user) {
      void loadBookings(token);
    }
  }, [token, user, loadBookings]);

  const handleLogin = async (loginEmail: string, loginPass: string) => {
    try {
      const res = await apiJson<{ user: User; token: string }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: loginEmail, password: loginPass }),
      });
      localStorage.setItem(TOKEN_KEY, res.token);
      setToken(res.token);
      setUser(res.user);
      setCustomerName(res.user.name);
      setCustomerEmail(res.user.email);
      notify(true, `Signed in as ${res.user.name}.`);
    } catch (err) {
      notify(false, err instanceof Error ? err.message : "Login failed.");
    }
  };

  const handleLogout = async () => {
    if (token) await apiJson("/auth/logout", { method: "POST" }, token).catch(() => undefined);
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUser(null);
    setBookings([]);
  };

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !selectedStart) return;
    try {
      if (rescheduleId) {
        const res = await apiJson<{ message: string }>(
          `/bookings/${rescheduleId}/reschedule`,
          {
            method: "PATCH",
            body: JSON.stringify({ booking_date: selectedDate, start_time: selectedStart }),
          },
          token
        );
        setRescheduleId(null);
        notify(true, res.message);
      } else {
        const res = await apiJson<{ message: string }>(
          "/bookings",
          {
            method: "POST",
            body: JSON.stringify({
              service_id: selectedServiceId,
              booking_date: selectedDate,
              start_time: selectedStart,
              customer_name: customerName,
              customer_email: customerEmail,
              notes,
            }),
          },
          token
        );
        setNotes("");
        notify(true, res.message);
      }
      await Promise.all([loadSlots(selectedDate, selectedServiceId), loadBookings(token)]);
    } catch (err) {
      notify(false, err instanceof Error ? err.message : "Booking failed.");
    }
  };

  const handleCancel = async (id: number) => {
    if (!token) return;
    try {
      const res = await apiJson<{ message: string }>(`/bookings/${id}/cancel`, { method: "PATCH" }, token);
      notify(true, res.message);
      await Promise.all([loadSlots(selectedDate, selectedServiceId), loadBookings(token)]);
    } catch (err) {
      notify(false, err instanceof Error ? err.message : "Unable to cancel booking.");
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center text-sm">
        Loading SlotSync...
      </div>
    );
  }

  if (!user || !token) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-6 space-y-6 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center">
              <Calendar className="w-6 h-6 text-sky-400" />
            </div>
            <div>
              <h1 className="text-xl font-semibold">SlotSync Booking</h1>
              <p className="text-xs text-slate-400">
                Row-Locked Double-Booking Prevention &amp; Slot Picker
              </p>
            </div>
          </div>

          {toast && (
            <div
              className={`rounded-lg px-3 py-2 text-xs border ${
                toast.ok
                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                  : "bg-rose-500/15 text-rose-300 border-rose-500/30"
              }`}
            >
              {toast.text}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleLogin(email, password);
            }}
            className="space-y-4"
          >
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-sm"
            />
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="w-full rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold py-2.5 text-sm cursor-pointer"
            >
              Sign In to Schedule
            </button>
          </form>

          <div className="pt-4 border-t border-slate-800 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleLogin("customer@slotsync.dev", "password123")}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 py-2 text-xs cursor-pointer"
            >
              <UserIcon className="w-3.5 h-3.5 text-sky-400" /> Demo Client
            </button>
            <button
              type="button"
              onClick={() => void handleLogin("admin@slotsync.dev", "password123")}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 py-2 text-xs cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5 text-emerald-400" /> Demo Admin
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeService = services.find((s) => s.id === selectedServiceId);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-900/70 px-6 py-3.5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center">
            <Calendar className="w-5 h-5 text-sky-400" />
          </div>
          <div>
            <h1 className="font-semibold text-base">SlotSync Appointment Scheduler</h1>
            <p className="text-xs text-slate-400">
              Overlap Guarded &bull; Transaction Row Lock &bull; Instant Reschedule
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800">
            {user.name} <span className="uppercase text-[10px] text-emerald-400">{user.role}</span>
          </span>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 px-3 py-1.5 text-xs text-slate-300 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" /> Logout
          </button>
        </div>
      </header>

      {toast && (
        <div
          className={`mx-6 mt-4 rounded-xl px-4 py-2.5 text-xs border ${
            toast.ok
              ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
              : "bg-rose-500/10 text-rose-300 border-rose-500/30"
          }`}
        >
          {toast.text}
        </div>
      )}

      <main className="max-w-7xl mx-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Interactive Slot Picker */}
        <section className="lg:col-span-7 rounded-2xl bg-slate-900/70 border border-slate-800 p-5 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">
              {rescheduleId ? `Rescheduling Booking #${rescheduleId}` : "Pick Service & Time Slot"}
            </h2>
            {rescheduleId && (
              <button
                type="button"
                onClick={() => setRescheduleId(null)}
                className="text-xs text-amber-300 hover:underline cursor-pointer"
              >
                Cancel Reschedule Mode
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {services.map((svc) => (
              <button
                key={svc.id}
                type="button"
                disabled={Boolean(rescheduleId)}
                onClick={() => setSelectedServiceId(svc.id)}
                className={`text-left rounded-xl p-3 border transition cursor-pointer ${
                  selectedServiceId === svc.id
                    ? "bg-emerald-500/10 border-emerald-500/60"
                    : "bg-slate-950 border-slate-800 hover:border-slate-700"
                }`}
              >
                <p className="text-xs font-semibold text-white">{svc.name}</p>
                <p className="text-[11px] text-sky-400 mt-1 flex items-center gap-1">
                  <Clock className="w-3 h-3" /> {svc.duration_minutes} mins &bull; ${svc.price}
                </p>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Appointment Date</label>
              <input
                type="date"
                min={todayIso()}
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs"
              />
            </div>
            {activeService && (
              <p className="text-xs text-slate-400 pt-4">
                Duration: <span className="text-slate-200 font-medium">{activeService.duration_minutes}m</span>
              </p>
            )}
          </div>

          <div>
            <p className="text-xs text-slate-400 mb-2">
              Available Time Windows (Booked overlapping ranges automatically locked)
            </p>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
              {slots.map((slot) => {
                const isSelected = selectedStart === slot.start_time;
                return (
                  <button
                    key={slot.start_time}
                    type="button"
                    disabled={!slot.available}
                    onClick={() => setSelectedStart(slot.start_time)}
                    className={`rounded-xl py-2.5 px-2 text-xs font-mono border transition flex items-center justify-center gap-1.5 ${
                      !slot.available
                        ? "bg-slate-950/60 border-slate-800/60 text-slate-600 line-through cursor-not-allowed"
                        : isSelected
                        ? "bg-emerald-500 text-slate-950 border-emerald-400 font-bold cursor-pointer"
                        : "bg-slate-950 border-slate-800 text-slate-200 hover:border-emerald-500/50 cursor-pointer"
                    }`}
                  >
                    {!slot.available && <Lock className="w-3 h-3 text-slate-600" />}
                    {slot.start_time}
                  </button>
                );
              })}
            </div>
          </div>

          <form onSubmit={handleConfirmBooking} className="pt-4 border-t border-slate-800 space-y-3">
            {!rescheduleId && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Client Name"
                  className="rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs"
                />
                <input
                  type="email"
                  required
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="Client Email"
                  className="rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs"
                />
              </div>
            )}
            <button
              type="submit"
              disabled={!selectedStart}
              className="w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-semibold py-2.5 text-sm cursor-pointer"
            >
              {selectedStart
                ? rescheduleId
                  ? `Confirm Reschedule -> ${selectedDate} at ${selectedStart}`
                  : `Book Slot (${selectedDate} at ${selectedStart})`
                : "Select an available time slot"}
            </button>
          </form>
        </section>

        {/* Right: Upcoming Bookings */}
        <section className="lg:col-span-5 rounded-2xl bg-slate-900/70 border border-slate-800 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-white">Appointments ({bookings.length})</h2>
          <div className="space-y-3 max-h-[540px] overflow-y-auto">
            {bookings.map((b) => (
              <div
                key={b.id}
                className="rounded-xl bg-slate-950 border border-slate-800 p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] text-sky-400">{b.booking_ref}</span>
                  <span
                    className={`text-[10px] uppercase px-2 py-0.5 rounded-full font-semibold inline-flex items-center gap-1 ${
                      b.status === "confirmed"
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-rose-500/15 text-rose-300"
                    }`}
                  >
                    {b.status === "confirmed" ? (
                      <CheckCircle2 className="w-3 h-3" />
                    ) : (
                      <XCircle className="w-3 h-3" />
                    )}
                    {b.status}
                  </span>
                </div>
                <p className="text-xs font-semibold text-white">
                  {b.service?.name ?? `Service #${b.service_id}`} &bull; {b.customer_name}
                </p>
                <p className="text-xs font-mono text-slate-300">
                  {b.booking_date} &bull; {b.start_time} - {b.end_time}
                </p>

                {b.status === "confirmed" && (
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setRescheduleId(b.id);
                        setSelectedServiceId(b.service_id);
                        setSelectedDate(b.booking_date);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 px-2.5 py-1 text-[11px] text-slate-200 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" /> Reschedule
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCancel(b.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 px-2.5 py-1 text-[11px] text-rose-300 cursor-pointer"
                    >
                      <XCircle className="w-3 h-3" /> Cancel
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
