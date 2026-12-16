<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Booking;
use App\Models\Service;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class BookingController extends Controller
{
    private function toMinutes(string $hhmm): int
    {
        [$h, $m] = array_map('intval', explode(':', $hhmm));
        return ($h * 60) + $m;
    }

    private function toHhmm(int $minutes): string
    {
        return sprintf('%02d:%02d', intdiv($minutes, 60), $minutes % 60);
    }

    private function hasOverlap(string $date, int $startMin, int $endMin, ?int $ignoreBookingId = null): bool
    {
        $startStr = $this->toHhmm($startMin);
        $endStr = $this->toHhmm($endMin);

        return Booking::where('booking_date', $date)
            ->where('status', 'confirmed')
            ->when($ignoreBookingId, fn ($q) => $q->where('id', '!=', $ignoreBookingId))
            ->where('start_time', '<', $endStr)
            ->where('end_time', '>', $startStr)
            ->lockForUpdate()
            ->exists();
    }

    public function services(): JsonResponse
    {
        return response()->json([
            'services' => Service::where('is_active', true)->orderBy('id')->get(),
        ]);
    }

    public function slots(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'date' => ['required', 'date_format:Y-m-d'],
            'service_id' => ['required', 'exists:services,id'],
        ]);

        $service = Service::findOrFail($validated['service_id']);
        $existing = Booking::where('booking_date', $validated['date'])
            ->where('status', 'confirmed')
            ->get(['start_time', 'end_time']);

        $slots = [];
        for ($start = 9 * 60; $start + $service->duration_minutes <= 18 * 60; $start += 30) {
            $end = $start + $service->duration_minutes;
            $startStr = $this->toHhmm($start);
            $endStr = $this->toHhmm($end);

            $conflict = $existing->contains(fn ($b) => $b->start_time < $endStr && $b->end_time > $startStr);
            $slots[] = [
                'start_time' => $startStr,
                'end_time' => $endStr,
                'available' => ! $conflict,
            ];
        }

        return response()->json([
            'date' => $validated['date'],
            'service' => $service,
            'slots' => $slots,
        ]);
    }

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $query = Booking::with('service')->orderByDesc('booking_date')->orderBy('start_time');
        if (! $user->isAdmin()) {
            $query->where('user_id', $user->id);
        }

        return response()->json(['bookings' => $query->get()]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'service_id' => ['required', 'exists:services,id'],
            'booking_date' => ['required', 'date_format:Y-m-d'],
            'start_time' => ['required', 'regex:/^\d{2}:\d{2}$/'],
            'customer_name' => ['required', 'string', 'min:2', 'max:120'],
            'customer_email' => ['required', 'email'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        $service = Service::findOrFail($validated['service_id']);
        $startMin = $this->toMinutes($validated['start_time']);
        $endMin = $startMin + $service->duration_minutes;

        if ($startMin < 9 * 60 || $endMin > 18 * 60) {
            return response()->json(['message' => 'Slot must fall within 09:00 - 18:00 business hours.'], 422);
        }

        $booking = DB::transaction(function () use ($request, $validated, $service, $startMin, $endMin) {
            if ($this->hasOverlap($validated['booking_date'], $startMin, $endMin)) {
                return null;
            }

            return Booking::create([
                'booking_ref' => sprintf('BK-%04d', Booking::count() + 101),
                'service_id' => $service->id,
                'user_id' => $request->user()->id,
                'booking_date' => $validated['booking_date'],
                'start_time' => $this->toHhmm($startMin),
                'end_time' => $this->toHhmm($endMin),
                'customer_name' => $validated['customer_name'],
                'customer_email' => $validated['customer_email'],
                'notes' => $validated['notes'] ?? null,
                'status' => 'confirmed',
            ]);
        });

        if (! $booking) {
            return response()->json([
                'message' => 'This time slot overlaps an existing confirmed booking.',
            ], 409);
        }

        return response()->json([
            'booking' => $booking->load('service'),
            'message' => "Appointment {$booking->booking_ref} confirmed for {$booking->booking_date} at {$booking->start_time}.",
        ], 201);
    }

    public function reschedule(Request $request, int $id): JsonResponse
    {
        $booking = Booking::with('service')->findOrFail($id);
        $user = $request->user();

        if (! $user->isAdmin() && $booking->user_id !== $user->id) {
            return response()->json(['message' => 'Forbidden.'], 403);
        }

        if ($booking->status !== 'confirmed') {
            return response()->json(['message' => 'Cancelled bookings cannot be rescheduled.'], 422);
        }

        $validated = $request->validate([
            'booking_date' => ['required', 'date_format:Y-m-d'],
            'start_time' => ['required', 'regex:/^\d{2}:\d{2}$/'],
        ]);

        $startMin = $this->toMinutes($validated['start_time']);
        $endMin = $startMin + $booking->service->duration_minutes;

        if ($startMin < 9 * 60 || $endMin > 18 * 60) {
            return response()->json(['message' => 'Slot must fall within 09:00 - 18:00 business hours.'], 422);
        }

        $updated = DB::transaction(function () use ($booking, $validated, $startMin, $endMin) {
            if ($this->hasOverlap($validated['booking_date'], $startMin, $endMin, $booking->id)) {
                return false;
            }

            $booking->update([
                'booking_date' => $validated['booking_date'],
                'start_time' => $this->toHhmm($startMin),
                'end_time' => $this->toHhmm($endMin),
            ]);

            return true;
        });

        if (! $updated) {
            return response()->json(['message' => 'Requested reschedule slot overlaps an existing booking.'], 409);
        }

        return response()->json([
            'booking' => $booking->fresh('service'),
            'message' => "Booking {$booking->booking_ref} rescheduled to {$booking->booking_date} at {$booking->start_time}.",
        ]);
    }

    public function cancel(Request $request, int $id): JsonResponse
    {
        $booking = Booking::findOrFail($id);
        $user = $request->user();

        if (! $user->isAdmin() && $booking->user_id !== $user->id) {
            return response()->json(['message' => 'Forbidden.'], 403);
        }

        $booking->update(['status' => 'cancelled']);

        return response()->json([
            'booking' => $booking->fresh('service'),
            'message' => "Booking {$booking->booking_ref} cancelled and slot freed.",
        ]);
    }
}
