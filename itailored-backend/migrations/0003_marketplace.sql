-- ============================================================
-- Migration 0003 — Marketplace upgrade
-- ============================================================

-- 1. Add 'admin' to the user_role enum
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'admin';

-- 2. Add 'cash' to the payment_method enum
ALTER TYPE payment_method ADD VALUE IF NOT EXISTS 'cash';

-- 3. New order statuses needed for price-negotiation flow
ALTER TYPE order_status ADD VALUE IF NOT EXISTS 'price_set';
ALTER TYPE order_status ADD VALUE IF NOT EXISTS 'payment_pending';
ALTER TYPE order_status ADD VALUE IF NOT EXISTS 'delivered';

-- 4. Extend users table with marketplace fields
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS address          TEXT,
    ADD COLUMN IF NOT EXISTS city             VARCHAR(100),
    ADD COLUMN IF NOT EXISTS latitude         DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS longitude        DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS business_description TEXT,
    ADD COLUMN IF NOT EXISTS categories       TEXT[],          -- e.g. ARRAY['wedding','casual']
    ADD COLUMN IF NOT EXISTS is_public        BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS is_active        BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS self_registered  BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS phone_verified   BOOLEAN NOT NULL DEFAULT FALSE;

-- 5. REVIEWS table
CREATE TABLE IF NOT EXISTS reviews (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    order_id    UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    customer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tailor_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    rating      SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment     TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(order_id, customer_id)   -- one review per order per customer
);
CREATE INDEX IF NOT EXISTS idx_reviews_tailor   ON reviews(tailor_id);
CREATE INDEX IF NOT EXISTS idx_reviews_customer ON reviews(customer_id);

-- 6. MY_TAILORS (watchlist) table
CREATE TABLE IF NOT EXISTS my_tailors (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    customer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tailor_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    saved_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(customer_id, tailor_id)
);
CREATE INDEX IF NOT EXISTS idx_my_tailors_customer ON my_tailors(customer_id);

-- 7. Add voice_url column to messages (optional — text-only stays text)
ALTER TABLE messages
    ADD COLUMN IF NOT EXISTS voice_url TEXT;         -- path to uploaded audio file

-- 8. Add proposed_price to orders (price negotiation — tailor proposes, customer accepts/rejects)
ALTER TABLE orders
    ADD COLUMN IF NOT EXISTS proposed_price NUMERIC(10,2);

-- 9. Add cash-clearance fields to payments
ALTER TABLE payments
    ADD COLUMN IF NOT EXISTS cleared_by_tailor BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS cleared_at        TIMESTAMPTZ;

-- 10. Add paystack columns that were missing from the original migration
ALTER TABLE payments
    ADD COLUMN IF NOT EXISTS paystack_ref    VARCHAR(150),
    ADD COLUMN IF NOT EXISTS payment_channel VARCHAR(100);

-- 10. Materialised rating helper (view — refreshed on each query)
CREATE OR REPLACE VIEW tailor_ratings AS
SELECT
    tailor_id,
    ROUND(AVG(rating)::numeric, 2)  AS avg_rating,
    COUNT(*)                         AS review_count
FROM reviews
GROUP BY tailor_id;
