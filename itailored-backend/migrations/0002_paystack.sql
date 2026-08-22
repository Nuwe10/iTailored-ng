-- Migration: add Paystack columns to payments table
-- paystack_ref: the reference sent to / returned by Paystack (idempotency)
-- payment_channel: the channel Paystack reports (card, bank, ussd, mobile_money, etc.)

-- Add paystack as a valid payment method
ALTER TYPE payment_method ADD VALUE IF NOT EXISTS 'paystack';

ALTER TABLE payments
    ADD COLUMN IF NOT EXISTS paystack_ref     VARCHAR(150),
    ADD COLUMN IF NOT EXISTS payment_channel  VARCHAR(60);

-- Index to allow fast lookup during webhook verification
CREATE INDEX IF NOT EXISTS idx_payments_paystack_ref ON payments(paystack_ref);
