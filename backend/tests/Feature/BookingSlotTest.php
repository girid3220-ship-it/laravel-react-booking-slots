<?php

namespace Tests\Feature;

use App\Models\Service;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class BookingSlotTest extends TestCase
{
    use RefreshDatabase;

    public function test_double_booking_returns_409_and_cancel_frees_the_slot(): void
    {
        $this->seed();

        $login = $this->postJson('/api/auth/login', [
            'email' => 'customer@slotsync.dev',
            'password' => 'password123',
        ])->assertOk();
        $headers = ['Authorization' => 'Bearer ' . $login->json('token')];

        $service = Service::where('duration_minutes', 60)->first();
        $today = now()->toDateString();

        // Seeded booking is 10:30 - 11:15; trying 10:00 (60m -> 11:00) overlaps -> 409 Conflict
        $this->postJson('/api/bookings', [
            'service_id' => $service->id,
            'booking_date' => $today,
            'start_time' => '10:00',
            'customer_name' => 'Vikram Patel',
            'customer_email' => 'customer@slotsync.dev',
        ], $headers)->assertStatus(409);

        // Non-overlapping 14:00 (60m -> 15:00) succeeds
        $created = $this->postJson('/api/bookings', [
            'service_id' => $service->id,
            'booking_date' => $today,
            'start_time' => '14:00',
            'customer_name' => 'Vikram Patel',
            'customer_email' => 'customer@slotsync.dev',
        ], $headers)->assertCreated();

        $bookingId = $created->json('booking.id');

        // Exact duplicate 14:00 -> 409 Conflict
        $this->postJson('/api/bookings', [
            'service_id' => $service->id,
            'booking_date' => $today,
            'start_time' => '14:00',
            'customer_name' => 'Vikram Patel',
            'customer_email' => 'customer@slotsync.dev',
        ], $headers)->assertStatus(409);

        // Reschedule to 16:00 -> 200 OK
        $this->patchJson("/api/bookings/{$bookingId}/reschedule", [
            'booking_date' => $today,
            'start_time' => '16:00',
        ], $headers)
            ->assertOk()
            ->assertJsonPath('booking.start_time', '16:00');

        // Cancel booking -> frees 16:00 slot
        $this->patchJson("/api/bookings/{$bookingId}/cancel", [], $headers)
            ->assertOk()
            ->assertJsonPath('booking.status', 'cancelled');

        // Booking 16:00 again succeeds after cancellation
        $this->postJson('/api/bookings', [
            'service_id' => $service->id,
            'booking_date' => $today,
            'start_time' => '16:00',
            'customer_name' => 'Vikram Patel',
            'customer_email' => 'customer@slotsync.dev',
        ], $headers)->assertCreated();
    }
}
