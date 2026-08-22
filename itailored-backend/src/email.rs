use crate::config::Config;

/// Sends an order/account email to a customer.
///
/// This ships in "console mode": it logs the full email to the server log
/// instead of dispatching real SMTP, so the whole app — signup, ordering,
/// password delivery — is runnable and demoable with zero external
/// credentials. To send real email, wire a provider call in here (e.g. the
/// `lettre` crate for SMTP, or an HTTP API like Resend/SendGrid/Postmark)
/// gated on `config.smtp_host` being set; the call site in `routes/orders.rs`
/// does not need to change.
pub async fn send_email(config: &Config, to: &str, subject: &str, body: &str) {
    if config.smtp_host.is_empty() {
        tracing::info!(
            "\n---- [DEV EMAIL — SMTP not configured, logging only] ----\nTo: {to}\nSubject: {subject}\n\n{body}\n----------------------------------------------------------\n"
        );
        return;
    }

    // Real SMTP dispatch would go here once SMTP_* env vars are set.
    tracing::warn!(
        "SMTP_HOST is set ({}) but no SMTP client is wired up yet — falling back to console log for: {to}",
        config.smtp_host
    );
    tracing::info!("\n---- [EMAIL — not actually sent] ----\nTo: {to}\nSubject: {subject}\n\n{body}\n--------------------------------------\n");
}

pub fn customer_welcome_email(
    customer_name: &str,
    brand_name: &str,
    password: &str,
    garment_type: &str,
    predicted_delivery_date: &str,
) -> (String, String) {
    let subject = format!("{brand_name}: your order has been received");
    let body = format!(
        "Hi {customer_name},\n\n\
        Thank you for your order with {brand_name}!\n\n\
        Order received: {garment_type}\n\
        Estimated delivery date: {predicted_delivery_date}\n\n\
        You can track your order and browse our design gallery online.\n\
        Login email: (the email you gave us)\n\
        Login password: {password}\n\n\
        Please keep this password safe. You can change it after logging in.\n\n\
        — {brand_name}"
    );
    (subject, body)
}
