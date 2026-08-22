use chrono::{Duration, NaiveDate, Utc};

/// Base production days per garment type — a simple, transparent stand-in for
/// the "order complexity" factor described in the delivery-prediction design.
fn base_days_for_garment(garment_type: &str) -> i64 {
    match garment_type.to_lowercase().as_str() {
        t if t.contains("shirt") => 3,
        t if t.contains("trouser") || t.contains("pants") => 3,
        t if t.contains("suit") => 10,
        t if t.contains("agbada") || t.contains("kaftan") => 7,
        t if t.contains("gown") || t.contains("dress") => 5,
        t if t.contains("skirt") => 3,
        _ => 4,
    }
}

/// Computes a predicted delivery date from garment complexity and the
/// tailor's current workload (active orders vs stated daily capacity),
/// implementing the Workload Control + Delivery Prediction modules from
/// Chapter Three (Sections 3.4.1.2 and 3.5.1).
///
/// Logic: each active order ahead of this one adds a queue delay of
/// (1 / capacity) days, on top of the garment's own base production time.
pub fn predict_delivery_date(garment_type: &str, active_orders: i64, capacity: i32) -> NaiveDate {
    let base = base_days_for_garment(garment_type);
    let capacity = capacity.max(1) as f64;
    let queue_delay_days = (active_orders as f64 / capacity).ceil() as i64;
    let total_days = base + queue_delay_days;
    (Utc::now() + Duration::days(total_days)).date_naive()
}

pub struct WorkloadReport {
    pub active_order_count: i64,
    pub capacity: i32,
    pub utilization_percent: f64,
    pub is_over_capacity: bool,
}

pub fn build_workload_report(active_order_count: i64, capacity: i32) -> WorkloadReport {
    let capacity_f = capacity.max(1) as f64;
    let utilization_percent = ((active_order_count as f64 / capacity_f) * 100.0).round();
    WorkloadReport {
        active_order_count,
        capacity,
        utilization_percent,
        is_over_capacity: active_order_count >= capacity as i64,
    }
}
