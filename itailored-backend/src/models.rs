use bigdecimal::BigDecimal;
use chrono::{DateTime, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

// ── Enums ────────────────────────────────────────────────────────────────────

#[derive(Debug, sqlx::Type, Serialize, Deserialize, Clone, Copy, PartialEq, Eq)]
#[sqlx(type_name = "user_role", rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum UserRole {
    Tailor,
    Customer,
    Admin,
}

#[derive(Debug, sqlx::Type, Serialize, Deserialize, Clone, Copy, PartialEq, Eq)]
#[sqlx(type_name = "order_status", rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum OrderStatus {
    Pending,
    Accepted,
    Declined,
    #[sqlx(rename = "price_set")]
    #[serde(rename = "price_set")]
    PriceSet,
    #[sqlx(rename = "payment_pending")]
    #[serde(rename = "payment_pending")]
    PaymentPending,
    #[sqlx(rename = "in_progress")]
    #[serde(rename = "in_progress")]
    InProgress,
    Ready,
    Completed,
    Delivered,
    Cancelled,
}

#[derive(Debug, sqlx::Type, Serialize, Deserialize, Clone, Copy, PartialEq, Eq)]
#[sqlx(type_name = "production_stage", rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum ProductionStage {
    #[sqlx(rename = "order_received")]
    #[serde(rename = "order_received")]
    OrderReceived,
    Cutting,
    Designing,
    Stitching,
    Finishing,
    #[sqlx(rename = "ready_for_pickup")]
    #[serde(rename = "ready_for_pickup")]
    ReadyForPickup,
}

#[derive(Debug, sqlx::Type, Serialize, Deserialize, Clone, Copy, PartialEq, Eq)]
#[sqlx(type_name = "gallery_category", rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum GalleryCategory {
    Boys,
    Girls,
}

#[derive(Debug, sqlx::Type, Serialize, Deserialize, Clone, Copy, PartialEq, Eq)]
#[sqlx(type_name = "payment_method", rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum PaymentMethod {
    #[sqlx(rename = "bank_transfer")]
    #[serde(rename = "bank_transfer")]
    BankTransfer,
    #[sqlx(rename = "mobile_money")]
    #[serde(rename = "mobile_money")]
    MobileMoney,
    Card,
    Paystack,
    Cash,
}

#[derive(Debug, sqlx::Type, Serialize, Deserialize, Clone, Copy, PartialEq, Eq)]
#[sqlx(type_name = "payment_status", rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum PaymentStatus {
    Pending,
    Successful,
    Failed,
}

// ── User ─────────────────────────────────────────────────────────────────────

#[derive(Debug, FromRow, Serialize)]
pub struct User {
    pub id: Uuid,
    pub role: UserRole,
    pub full_name: String,
    pub email: String,
    pub phone: Option<String>,
    #[serde(skip_serializing)]
    pub password_hash: String,
    pub brand_name: Option<String>,
    pub daily_capacity: i32,
    pub created_by_tailor_id: Option<Uuid>,
    pub must_change_password: bool,
    // Marketplace fields
    pub address: Option<String>,
    pub city: Option<String>,
    pub latitude: Option<f64>,
    pub longitude: Option<f64>,
    pub business_description: Option<String>,
    pub categories: Option<Vec<String>>,
    pub is_public: bool,
    pub is_active: bool,
    pub self_registered: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Safe public view of a user (no password hash, no internal flags)
#[derive(Debug, Serialize)]
pub struct PublicUser {
    pub id: Uuid,
    pub role: UserRole,
    pub full_name: String,
    pub email: String,
    pub phone: Option<String>,
    pub brand_name: Option<String>,
    pub must_change_password: bool,
    pub address: Option<String>,
    pub city: Option<String>,
    pub latitude: Option<f64>,
    pub longitude: Option<f64>,
    pub business_description: Option<String>,
    pub categories: Option<Vec<String>>,
    pub is_public: bool,
    pub is_active: bool,
}

impl From<User> for PublicUser {
    fn from(u: User) -> Self {
        Self {
            id: u.id,
            role: u.role,
            full_name: u.full_name,
            email: u.email,
            phone: u.phone,
            brand_name: u.brand_name,
            must_change_password: u.must_change_password,
            address: u.address,
            city: u.city,
            latitude: u.latitude,
            longitude: u.longitude,
            business_description: u.business_description,
            categories: u.categories,
            is_public: u.is_public,
            is_active: u.is_active,
        }
    }
}

/// Tailor public profile enriched with live rating data
#[derive(Debug, Serialize)]
pub struct TailorProfile {
    #[serde(flatten)]
    pub user: PublicUser,
    pub avg_rating: Option<f64>,
    pub review_count: i64,
}

// ── Measurement ───────────────────────────────────────────────────────────────

#[derive(Debug, FromRow, Serialize)]
pub struct Measurement {
    pub id: Uuid,
    pub customer_id: Uuid,
    pub chest_cm: Option<BigDecimal>,
    pub waist_cm: Option<BigDecimal>,
    pub hip_cm: Option<BigDecimal>,
    pub shoulder_cm: Option<BigDecimal>,
    pub sleeve_length_cm: Option<BigDecimal>,
    pub trouser_length_cm: Option<BigDecimal>,
    pub neck_cm: Option<BigDecimal>,
    pub notes: Option<String>,
    pub updated_by: Uuid,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub struct MeasurementInput {
    pub chest_cm: Option<BigDecimal>,
    pub waist_cm: Option<BigDecimal>,
    pub hip_cm: Option<BigDecimal>,
    pub shoulder_cm: Option<BigDecimal>,
    pub sleeve_length_cm: Option<BigDecimal>,
    pub trouser_length_cm: Option<BigDecimal>,
    pub neck_cm: Option<BigDecimal>,
    pub notes: Option<String>,
}

// ── Design Gallery ────────────────────────────────────────────────────────────

#[derive(Debug, FromRow, Serialize)]
pub struct DesignGalleryItem {
    pub id: Uuid,
    pub tailor_id: Uuid,
    pub category: GalleryCategory,
    pub title: String,
    pub image_url: String,
    pub description: Option<String>,
    pub created_at: DateTime<Utc>,
}

/// Gallery item enriched with tailor attribution (for global gallery)
#[derive(Debug, FromRow, Serialize)]
pub struct GlobalGalleryItem {
    pub id: Uuid,
    pub tailor_id: Uuid,
    pub tailor_username: String,    // users.full_name
    pub brand_name: Option<String>, // users.brand_name
    pub category: GalleryCategory,
    pub title: String,
    pub image_url: String,
    pub description: Option<String>,
    pub created_at: DateTime<Utc>,
}

// ── Order ─────────────────────────────────────────────────────────────────────

#[derive(Debug, FromRow, Serialize)]
pub struct Order {
    pub id: Uuid,
    pub customer_id: Uuid,
    pub tailor_id: Uuid,
    pub measurement_id: Uuid,
    pub design_id: Option<Uuid>,
    pub garment_type: String,
    pub design_notes: Option<String>,
    pub status: OrderStatus,
    pub price: Option<BigDecimal>,
    /// Price proposed by tailor, awaiting customer acceptance
    pub proposed_price: Option<BigDecimal>,
    pub predicted_delivery_date: Option<NaiveDate>,
    pub placed_at: DateTime<Utc>,
    pub accepted_at: Option<DateTime<Utc>>,
    pub completed_at: Option<DateTime<Utc>>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, FromRow, Serialize)]
pub struct OrderWithCustomer {
    pub id: Uuid,
    pub customer_id: Uuid,
    pub customer_name: String,
    pub tailor_id: Uuid,
    pub measurement_id: Uuid,
    pub design_id: Option<Uuid>,
    pub garment_type: String,
    pub design_notes: Option<String>,
    pub status: OrderStatus,
    pub price: Option<BigDecimal>,
    pub proposed_price: Option<BigDecimal>,
    pub predicted_delivery_date: Option<NaiveDate>,
    pub placed_at: DateTime<Utc>,
    pub accepted_at: Option<DateTime<Utc>>,
    pub completed_at: Option<DateTime<Utc>>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, FromRow, Serialize)]
pub struct OrderProgressEntry {
    pub id: Uuid,
    pub order_id: Uuid,
    pub stage: ProductionStage,
    pub remarks: Option<String>,
    pub created_at: DateTime<Utc>,
}

// ── Message ───────────────────────────────────────────────────────────────────

#[derive(Debug, FromRow, Serialize)]
pub struct MessageEntry {
    pub id: Uuid,
    pub order_id: Uuid,
    pub sender_id: Uuid,
    pub body: String,
    pub voice_url: Option<String>,
    pub created_at: DateTime<Utc>,
}

// ── Notification ──────────────────────────────────────────────────────────────

#[derive(Debug, FromRow, Serialize)]
pub struct Notification {
    pub id: Uuid,
    pub user_id: Uuid,
    pub order_id: Option<Uuid>,
    pub title: String,
    pub body: String,
    pub is_read: bool,
    pub created_at: DateTime<Utc>,
}

// ── Payment ───────────────────────────────────────────────────────────────────

#[derive(Debug, FromRow, Serialize)]
pub struct Payment {
    pub id: Uuid,
    pub order_id: Uuid,
    pub amount: BigDecimal,
    pub method: PaymentMethod,
    pub status: PaymentStatus,
    pub transaction_ref: Option<String>,
    pub paystack_ref: Option<String>,
    pub payment_channel: Option<String>,
    pub cleared_by_tailor: bool,
    pub cleared_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

// ── Review ────────────────────────────────────────────────────────────────────

#[derive(Debug, FromRow, Serialize)]
pub struct Review {
    pub id: Uuid,
    pub order_id: Uuid,
    pub customer_id: Uuid,
    pub tailor_id: Uuid,
    pub rating: i16,
    pub comment: Option<String>,
    pub created_at: DateTime<Utc>,
}

// ── My Tailors ────────────────────────────────────────────────────────────────

#[derive(Debug, FromRow, Serialize)]
pub struct MyTailorEntry {
    pub id: Uuid,
    pub customer_id: Uuid,
    pub tailor_id: Uuid,
    pub saved_at: DateTime<Utc>,
}

// ── Analytics ─────────────────────────────────────────────────────────────────

#[derive(Debug, Serialize)]
pub struct TailorAnalytics {
    pub orders_completed: i64,
    pub avg_rating: Option<f64>,
    pub review_count: i64,
    pub avg_response_time_hours: Option<f64>,
    pub total_income: BigDecimal,
    pub income_this_month: BigDecimal,
}

// ── Income Report ─────────────────────────────────────────────────────────────

#[derive(Debug, Serialize)]
pub struct MonthlyIncomeSummary {
    pub month: String,
    pub total_income: BigDecimal,
    pub payment_count: i64,
    pub order_count: i64,
}
