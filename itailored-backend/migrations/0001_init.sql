-- Tailoring Personal Assistant System — initial schema
-- Mirrors the ERD in Chapter 3 (USER, MEASUREMENT, ORDER, ORDER_PROGRESS,
-- WORKLOAD, PAYMENT, MESSAGE, NOTIFICATION, DESIGN_GALLERY).

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TYPE user_role AS ENUM ('tailor', 'customer');
CREATE TYPE order_status AS ENUM ('pending', 'accepted', 'declined', 'in_progress', 'ready', 'completed', 'cancelled');
CREATE TYPE production_stage AS ENUM ('order_received', 'cutting', 'designing', 'stitching', 'finishing', 'ready_for_pickup');
CREATE TYPE payment_status AS ENUM ('pending', 'successful', 'failed');
CREATE TYPE payment_method AS ENUM ('bank_transfer', 'mobile_money', 'card');
CREATE TYPE gallery_category AS ENUM ('boys', 'girls');

-- USER: both tailors and customers, distinguished by role.
-- A customer always "belongs" to the tailor who created them (their band),
-- since customer login credentials are issued by a tailor per the brief.
CREATE TABLE users (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    role            user_role NOT NULL,
    full_name       VARCHAR(150) NOT NULL,
    email           VARCHAR(150) NOT NULL UNIQUE,
    phone           VARCHAR(30),
    password_hash   TEXT NOT NULL,
    -- Tailor-only fields
    brand_name      VARCHAR(150),           -- the tailor's "band"/brand name, used to build customer passwords
    daily_capacity  INTEGER NOT NULL DEFAULT 5, -- max concurrent orders a tailor can handle (workload control)
    -- Customer-only fields
    created_by_tailor_id UUID REFERENCES users(id) ON DELETE SET NULL,
    must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_users_role ON users(role);
CREATE INDEX idx_users_created_by ON users(created_by_tailor_id);

-- MEASUREMENT: one customer -> many measurement records over time.
-- Editable by both the customer and the tailor, per the brief.
CREATE TABLE measurements (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    customer_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    chest_cm        NUMERIC(5,2),
    waist_cm        NUMERIC(5,2),
    hip_cm          NUMERIC(5,2),
    shoulder_cm     NUMERIC(5,2),
    sleeve_length_cm NUMERIC(5,2),
    trouser_length_cm NUMERIC(5,2),
    neck_cm         NUMERIC(5,2),
    notes           TEXT,
    updated_by      UUID NOT NULL REFERENCES users(id), -- who last edited it (customer or tailor)
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_measurements_customer ON measurements(customer_id);

-- DESIGN_GALLERY: belongs to a tailor; browsed by customers; boys/girls categories.
CREATE TABLE design_gallery (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tailor_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category        gallery_category NOT NULL,
    title           VARCHAR(150) NOT NULL,
    image_url       TEXT NOT NULL,
    description     TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_gallery_tailor ON design_gallery(tailor_id);
CREATE INDEX idx_gallery_category ON design_gallery(category);

-- ORDER: many-to-one with customer & tailor; references exactly one measurement;
-- optionally references a chosen gallery design.
CREATE TABLE orders (
    id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    customer_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tailor_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    measurement_id      UUID NOT NULL REFERENCES measurements(id),
    design_id           UUID REFERENCES design_gallery(id) ON DELETE SET NULL,
    garment_type        VARCHAR(100) NOT NULL,
    design_notes        TEXT,
    status              order_status NOT NULL DEFAULT 'pending',
    price                NUMERIC(10,2),
    predicted_delivery_date DATE,
    placed_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    accepted_at         TIMESTAMPTZ,
    completed_at        TIMESTAMPTZ,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_orders_customer ON orders(customer_id);
CREATE INDEX idx_orders_tailor ON orders(tailor_id);
CREATE INDEX idx_orders_status ON orders(status);

-- ORDER_PROGRESS: one order -> many progress milestones.
CREATE TABLE order_progress (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    order_id    UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    stage       production_stage NOT NULL,
    remarks     TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_progress_order ON order_progress(order_id);

-- WORKLOAD: one-to-many with tailor; snapshots of capacity utilisation over time,
-- used by the delivery-date prediction logic.
CREATE TABLE workload_snapshots (
    id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tailor_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    active_order_count  INTEGER NOT NULL,
    capacity            INTEGER NOT NULL,
    recorded_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_workload_tailor ON workload_snapshots(tailor_id);

-- PAYMENT: one order -> many payments (supports part-payment / balance settlement).
CREATE TABLE payments (
    id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    order_id            UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    amount              NUMERIC(10,2) NOT NULL,
    method              payment_method NOT NULL,
    status              payment_status NOT NULL DEFAULT 'pending',
    transaction_ref     VARCHAR(150),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_payments_order ON payments(order_id);

-- MESSAGE: structured, timestamped communication tied to an order.
CREATE TABLE messages (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    order_id    UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    sender_id   UUID NOT NULL REFERENCES users(id),
    body        TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_messages_order ON messages(order_id);

-- NOTIFICATION: system-generated alerts for order/payment/message events.
CREATE TABLE notifications (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    order_id    UUID REFERENCES orders(id) ON DELETE CASCADE,
    title       VARCHAR(150) NOT NULL,
    body        TEXT NOT NULL,
    is_read     BOOLEAN NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_notifications_user ON notifications(user_id);
