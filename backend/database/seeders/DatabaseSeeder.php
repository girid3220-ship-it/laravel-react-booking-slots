<?php

namespace Database\Seeders;

use App\Models\Booking;
use App\Models\Service;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $admin = User::create([
            'name' => 'Deepak Giri',
            'email' => 'admin@slotsync.dev',
            'role' => 'admin',
            'password' => Hash::make('password123'),
        ]);

        $customer = User::create([
            'name' => 'Vikram Patel',
            'email' => 'customer@slotsync.dev',
            'role' => 'customer',
            'password' => Hash::make('password123'),
        ]);

        $s1 = Service::create([
            'name' => 'PrestaShop Performance Audit',
            'slug' => 'prestashop-audit',
            'duration_minutes' => 30,
            'price' => 75.00,
            'description' => 'Full profiling of slow modules, database indexes, and cache tuning.',
        ]);

        $s2 = Service::create([
            'name' => 'Laravel API Architecture Review',
            'slug' => 'laravel-api-review',
            'duration_minutes' => 45,
            'price' => 110.00,
            'description' => 'REST API security, Sanctum tokens, queue workers, and webhook design.',
        ]);

        Service::create([
            'name' => 'Odoo / Shopify Connector Deep-Dive',
            'slug' => 'erp-connector-session',
            'duration_minutes' => 60,
            'price' => 150.00,
            'description' => 'Live architecture mapping for multi-warehouse ERP order/stock sync.',
        ]);

        Booking::create([
            'booking_ref' => 'BK-0101',
            'service_id' => $s2->id,
            'user_id' => $customer->id,
            'booking_date' => now()->toDateString(),
            'start_time' => '10:30',
            'end_time' => '11:15',
            'customer_name' => $customer->name,
            'customer_email' => $customer->email,
            'notes' => 'Webhook queue throughput review',
            'status' => 'confirmed',
        ]);
    }
}
