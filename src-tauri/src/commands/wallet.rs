//! Read-only paid wallet view. Never send desktop credentials to an arbitrary origin.
use once_cell::sync::Lazy;
use serde::{Deserialize, Serialize};
use std::time::Duration;

use super::auth::read_auth_data;

const WALLET_URL: &str = "https://store.qhkly.com/api/v1/wallet/desktop";

static HTTP: Lazy<reqwest::Client> = Lazy::new(|| {
    reqwest::Client::builder()
        .user_agent("webclaw-software-manager/0.1")
        .timeout(Duration::from_secs(20))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .expect("wallet HTTP client")
});

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WalletBalance {
    currency: String,
    amount_minor: i64,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopWallet {
    balances: Vec<WalletBalance>,
    overdraft_usd: f64,
    #[serde(default)]
    prepaid_quota: Option<i64>,
}

impl DesktopWallet {
    fn is_valid(&self) -> bool {
        self.overdraft_usd.is_finite()
            && self.overdraft_usd >= 0.0
            && self.prepaid_quota.map_or(true, |q| {
                (-9_007_199_254_740_991..=9_007_199_254_740_991).contains(&q)
            })
            && self.balances.iter().all(|b| {
                b.currency.len() == 3
                    && b.currency.bytes().all(|c| c.is_ascii_uppercase())
                    && b.amount_minor >= 0
                    && b.amount_minor <= 9_007_199_254_740_991
            })
    }
}

#[tauri::command]
pub async fn read_desktop_wallet() -> Result<DesktopWallet, String> {
    let auth = read_auth_data().ok_or("wallet_login_required")?;
    let response = HTTP
        .get(WALLET_URL)
        .bearer_auth(&auth.token)
        .send()
        .await
        .map_err(|err| {
            if err.is_timeout() {
                "wallet_timeout"
            } else {
                "wallet_network_error"
            }
        })?;
    if !response.status().is_success() {
        return Err(format!("wallet_http_{}", response.status().as_u16()));
    }
    let wallet: DesktopWallet = response
        .json()
        .await
        .map_err(|_| "wallet_invalid_response")?;
    if !wallet.is_valid() {
        return Err("wallet_invalid_response".into());
    }
    if read_auth_data().map(|a| a.token) != Some(auth.token) {
        return Err("wallet_account_changed".into());
    }
    Ok(wallet)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paid_balances_are_not_mixed_with_allowance() {
        let wallet: DesktopWallet = serde_json::from_str(
            r#"{"balances":[{"currency":"USD","amountMinor":500}],"overdraftUsd":0,"allowance":{"remaining":99}}"#,
        ).unwrap();
        assert!(wallet.is_valid());
        assert_eq!(wallet.balances[0].amount_minor, 500);
    }

    #[test]
    fn authoritative_quota_is_optional_and_signed() {
        for (json, expected, valid) in [
            (r#"{"balances":[],"overdraftUsd":0}"#, None, true),
            (
                r#"{"balances":[],"overdraftUsd":0,"prepaidQuota":2500000}"#,
                Some(2500000),
                true,
            ),
            (
                r#"{"balances":[],"overdraftUsd":0.01,"prepaidQuota":-5000}"#,
                Some(-5000),
                true,
            ),
            (
                r#"{"balances":[],"overdraftUsd":0,"prepaidQuota":9007199254740992}"#,
                Some(9007199254740992),
                false,
            ),
        ] {
            let wallet: DesktopWallet = serde_json::from_str(json).unwrap();
            assert_eq!(wallet.prepaid_quota, expected);
            assert_eq!(wallet.is_valid(), valid);
        }
    }

    #[test]
    fn rejects_negative_and_malformed_balances() {
        for json in [
            r#"{"balances":[{"currency":"USD","amountMinor":-1}],"overdraftUsd":0}"#,
            r#"{"balances":[{"currency":"???","amountMinor":1}],"overdraftUsd":0}"#,
            r#"{"balances":[],"overdraftUsd":-1}"#,
        ] {
            let wallet: DesktopWallet = serde_json::from_str(json).unwrap();
            assert!(!wallet.is_valid());
        }
    }
}

#[cfg(test)]
mod live_wallet_probe {
    use super::*;
    #[tokio::test]
    #[ignore = "Manual read-only check using the current local Store session"]
    async fn current_session_wallet() {
        match read_desktop_wallet().await {
            Ok(wallet) => println!(
                "LIVE wallet authenticated; Q quota present: {}; original-currency rows: {}",
                wallet.prepaid_quota.is_some(),
                wallet.balances.len()
            ),
            Err(error) => panic!("LIVE wallet error: {}", error),
        }
    }
}
