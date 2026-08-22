/// Paystack API wrapper
/// Docs: https://paystack.com/docs/api/
///
/// Two operations are used:
///   - initialize_transaction  → returns an authorization_url + access_code + reference
///   - verify_transaction      → confirms status, amount, channel after the popup closes

use serde::{Deserialize, Serialize};

const PAYSTACK_BASE: &str = "https://api.paystack.co";

// ── Initialize ────────────────────────────────────────────────────

#[derive(Serialize)]
pub struct InitializeRequest {
    pub email: String,
    /// Amount in the **smallest currency unit** (kobo for NGN, i.e. multiply ₦ by 100).
    pub amount: u64,
    /// A reference you generate; must be unique. We use the payment row UUID.
    pub reference: String,
    /// Optional: send back to your server after redirect flow (not needed for popup).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub callback_url: Option<String>,
    /// Optional metadata blob — we embed the order ID so we can reconcile in webhook.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub metadata: Option<serde_json::Value>,
}

#[derive(Debug, Deserialize)]
pub struct InitializeData {
    pub authorization_url: String,
    pub access_code: String,
    pub reference: String,
}

#[derive(Debug, Deserialize)]
struct PaystackResponse<T> {
    pub status: bool,
    pub message: String,
    pub data: Option<T>,
}

/// Initialise a Paystack transaction.
/// Returns `(authorization_url, access_code, reference)` on success.
pub async fn initialize_transaction(
    secret_key: &str,
    req: InitializeRequest,
) -> anyhow::Result<InitializeData> {
    let client = reqwest::Client::new();
    let resp = client
        .post(format!("{PAYSTACK_BASE}/transaction/initialize"))
        .bearer_auth(secret_key)
        .json(&req)
        .send()
        .await?;

    let body: PaystackResponse<InitializeData> = resp.json().await?;
    if !body.status {
        anyhow::bail!("Paystack init failed: {}", body.message);
    }
    body.data.ok_or_else(|| anyhow::anyhow!("Paystack returned no data"))
}

// ── Verify ────────────────────────────────────────────────────────

#[derive(Debug, Deserialize)]
pub struct VerifyData {
    pub status: String,          // "success" | "failed" | "abandoned" | "pending"
    pub reference: String,
    pub amount: u64,             // in kobo
    pub channel: String,         // "card" | "bank" | "ussd" | "qr" | "mobile_money" | "bank_transfer"
    pub currency: String,
    pub customer: VerifyCustomer,
}

#[derive(Debug, Deserialize)]
pub struct VerifyCustomer {
    pub email: String,
}

/// Verify a Paystack transaction by reference.
pub async fn verify_transaction(
    secret_key: &str,
    reference: &str,
) -> anyhow::Result<VerifyData> {
    let client = reqwest::Client::new();
    let resp = client
        .get(format!("{PAYSTACK_BASE}/transaction/verify/{reference}"))
        .bearer_auth(secret_key)
        .send()
        .await?;

    let body: PaystackResponse<VerifyData> = resp.json().await?;
    if !body.status {
        anyhow::bail!("Paystack verify failed: {}", body.message);
    }
    body.data.ok_or_else(|| anyhow::anyhow!("Paystack returned no data"))
}
