//! Public, read-only Store catalog; installation remains owned by the runtime manifest.
use once_cell::sync::Lazy;
use serde::{Deserialize, Serialize};
use std::time::Duration;

static HTTP: Lazy<reqwest::Client> = Lazy::new(|| {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .expect("store catalog client")
});

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StoreCatalog {
    schema_version: u32,
    locale: String,
    products: Vec<Product>,
}
#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Product {
    slug: String,
    name: String,
    tagline: String,
    category: String,
    icon: String,
    #[serde(default)]
    tags: Vec<String>,
    #[serde(default)]
    free_plans: Vec<FreePlan>,
    #[serde(default)]
    plans: Vec<Plan>,
}
#[derive(Debug, Deserialize, Serialize)]
struct FreePlan {
    slug: String,
    name: String,
}
#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Plan {
    slug: String,
    billing_cycle: String,
    prices: Vec<Price>,
}
#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Price {
    currency: String,
    amount_minor: i64,
}

fn valid_slug(slug: &str) -> bool {
    !slug.is_empty()
        && slug.len() <= 100
        && slug
            .bytes()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
}
impl StoreCatalog {
    fn is_valid(&self, locale: &str) -> bool {
        self.schema_version == 1
            && self.locale == locale
            && self.products.len() <= 500
            && self.products.iter().all(|p| {
                valid_slug(&p.slug)
                    && p.slug != "software-manager"
                    && !p.name.trim().is_empty()
                    && p.plans.iter().all(|plan| {
                        valid_slug(&plan.slug)
                            && plan.prices.iter().all(|price| {
                                matches!(price.currency.as_str(), "CNY" | "USD")
                                    && (0..=9_007_199_254_740_991).contains(&price.amount_minor)
                            })
                    })
            })
    }
}
#[tauri::command]
pub async fn read_store_catalog(locale: String) -> Result<StoreCatalog, String> {
    if !matches!(locale.as_str(), "zh-CN" | "en") {
        return Err("catalog_invalid_locale".into());
    }
    let response = HTTP
        .get("https://store.qhkly.com/api/v1/catalog")
        .query(&[("locale", &locale)])
        .send()
        .await
        .map_err(|_| "catalog_network_error")?;
    if !response.status().is_success() {
        return Err(format!("catalog_http_{}", response.status().as_u16()));
    }
    let catalog: StoreCatalog = response
        .json()
        .await
        .map_err(|_| "catalog_invalid_response")?;
    if !catalog.is_valid(&locale) {
        return Err("catalog_invalid_response".into());
    }
    Ok(catalog)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_unsafe_product_identity_and_wrong_locale() {
        let json = r#"{"schemaVersion":1,"locale":"zh-CN","products":[{"slug":"ccdub","name":"CCDub","tagline":"AI","category":"ai","icon":"CC","plans":[{"slug":"monthly","billingCycle":"monthly","prices":[{"currency":"USD","amountMinor":999}]}]}]}"#;
        let catalog: StoreCatalog = serde_json::from_str(json).unwrap();
        assert!(catalog.is_valid("zh-CN"));
        assert!(!catalog.is_valid("en"));
        for slug in ["../account", "software-manager", "https:evil"] {
            let catalog: StoreCatalog = serde_json::from_str(&json.replace("ccdub", slug)).unwrap();
            assert!(!catalog.is_valid("zh-CN"));
        }
    }
    #[tokio::test]
    #[ignore = "Manual public production catalog probe"]
    async fn live_store_catalog() {
        let result = read_store_catalog("zh-CN".into()).await.unwrap();
        assert!(!result.products.is_empty());
        println!("Live catalog products: {}", result.products.len());
    }
}
