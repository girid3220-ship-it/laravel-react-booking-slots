const ADMIN = { id: 1, name: "Deepak Giri", email: "admin@slotsync.dev", role: "admin" as const };
const CUSTOMER = { id: 2, name: "Vikram Patel", email: "customer@slotsync.dev", role: "customer" as const };

let currentRole: "admin" | "customer" =
  localStorage.getItem("slotsync_demo_role") === "admin" ? "admin" : "customer";

const SERVICES = [
  { id: 1, name: "PrestaShop Performance Audit", slug: "prestashop-audit", duration_minutes: 30, price: 75, description: "Profiling & SQL optimization" },
  { id: 2, name: "Laravel API Architecture Review", slug: "laravel-api-review", duration_minutes: 45, price: 110, description: "Sanctum, queues & webhooks" },
  { id: 3, name: "Odoo / Shopify Connector Deep-Dive", slug: "erp-connector-session", duration_minutes: 60, price: 150, description: "Multi-warehouse ERP sync" },
];

interface DemoBooking {
  id: number; booking_ref: string; service_id: number; user_id: number;
  booking_date: string; start_time: string; end_time: string;
  customer_name: string; customer_email: string; notes: string | null;
  status: "confirmed" | "cancelled";
  service: typeof SERVICES[number];
}

let bookings: DemoBooking[] = [
  {
    id: 1,
    booking_ref: "BK-0101",
    service_id: 2,
    user_id: 2,
    booking_date: new Date().toISOString().slice(0, 10),
    start_time: "10:30",
    end_time: "11:15",
    customer_name: CUSTOMER.name,
    customer_email: CUSTOMER.email,
    notes: "Webhook queue review",
    status: "confirmed",
    service: SERVICES[1],
  },
];

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};
const toHhmm = (mins: number) =>
  `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;

export async function handleDemoApi<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const method = (opts.method || "GET").toUpperCase();
  const body = opts.body ? (JSON.parse(String(opts.body)) as Record<string, unknown>) : {};

  if (path === "/auth/login") {
    currentRole = body.email === "admin@slotsync.dev" ? "admin" : "customer";
    localStorage.setItem("slotsync_demo_role", currentRole);
    return { user: currentRole === "admin" ? ADMIN : CUSTOMER, token: `slotsync-demo-${currentRole}` } as T;
  }
  if (path === "/auth/me") return { user: currentRole === "admin" ? ADMIN : CUSTOMER } as T;
  if (path === "/auth/logout") return { message: "Logged out." } as T;
  if (path === "/services") return { services: SERVICES } as T;

  if (path.startsWith("/slots?")) {
    const qs = new URLSearchParams(path.split("?")[1] || "");
    const date = qs.get("date") || new Date().toISOString().slice(0, 10);
    const svc = SERVICES.find((s) => s.id === Number(qs.get("service_id"))) ?? SERVICES[0];
    const active = bookings.filter((b) => b.booking_date === date && b.status === "confirmed");

    const slots = [];
    for (let s = 9 * 60; s + svc.duration_minutes <= 18 * 60; s += 30) {
      const startStr = toHhmm(s);
      const endStr = toHhmm(s + svc.duration_minutes);
      const conflict = active.some((b) => b.start_time < endStr && b.end_time > startStr);
      slots.push({ start_time: startStr, end_time: endStr, available: !conflict });
    }
    return { date, service: svc, slots } as T;
  }

  if (path === "/bookings" && method === "GET") return { bookings } as T;

  if (path === "/bookings" && method === "POST") {
    const svc = SERVICES.find((s) => s.id === Number(body.service_id)) ?? SERVICES[0];
    const date = String(body.booking_date);
    const startStr = String(body.start_time);
    const endStr = toHhmm(toMin(startStr) + svc.duration_minutes);
    const conflict = bookings.some(
      (b) => b.booking_date === date && b.status === "confirmed" && b.start_time < endStr && b.end_time > startStr
    );
    if (conflict) throw new Error("This time slot overlaps an existing confirmed booking (409).");

    const created = {
      id: Date.now(),
      booking_ref: `BK-0${102 + bookings.length}`,
      service_id: svc.id,
      user_id: currentRole === "admin" ? 1 : 2,
      booking_date: date,
      start_time: startStr,
      end_time: endStr,
      customer_name: String(body.customer_name || CUSTOMER.name),
      customer_email: String(body.customer_email || CUSTOMER.email),
      notes: null,
      status: "confirmed" as const,
      service: svc,
    };
    bookings = [created, ...bookings];
    return { booking: created, message: `Appointment ${created.booking_ref} confirmed for ${date} at ${startStr}.` } as T;
  }

  if (path.match(/^\/bookings\/\d+\/reschedule$/) && method === "PATCH") {
    const id = Number(path.split("/")[2]);
    const target = bookings.find((b) => b.id === id);
    if (!target) throw new Error("Booking not found.");
    const svc = SERVICES.find((s) => s.id === target.service_id) ?? SERVICES[0];
    const date = String(body.booking_date);
    const startStr = String(body.start_time);
    const endStr = toHhmm(toMin(startStr) + svc.duration_minutes);
    const conflict = bookings.some(
      (b) => b.id !== id && b.booking_date === date && b.status === "confirmed" && b.start_time < endStr && b.end_time > startStr
    );
    if (conflict) throw new Error("Requested reschedule slot overlaps an existing booking.");

    bookings = bookings.map((b) =>
      b.id === id ? { ...b, booking_date: date, start_time: startStr, end_time: endStr } : b
    );
    return { message: `Booking ${target.booking_ref} rescheduled to ${date} at ${startStr}.` } as T;
  }

  if (path.match(/^\/bookings\/\d+\/cancel$/) && method === "PATCH") {
    const id = Number(path.split("/")[2]);
    bookings = bookings.map((b) => (b.id === id ? { ...b, status: "cancelled" as const } : b));
    return { message: "Booking cancelled and slot freed." } as T;
  }

  return {} as T;
}
