//! Checks the project's GitHub releases for a newer version.
//!
//! A `nix profile install` pins the flake to a locked commit, so plain
//! `nix profile upgrade` can never see a new release. The app therefore
//! tells the user when a newer release exists, and the README documents the
//! `--refresh` flag as well as the flake-input path that tracks tags.

use serde_json::Value;

const LATEST_RELEASE: &str = "https://api.github.com/repos/rastarr/crisp-nixos/releases/latest";

fn parse(version: &str) -> Option<(u64, u64, u64)> {
    let core = version
        .trim()
        .trim_start_matches('v')
        .split(['-', '+'])
        .next()?;
    let mut parts = core.split('.');
    Some((
        parts.next()?.parse().ok()?,
        parts.next()?.parse().ok()?,
        parts.next().unwrap_or("0").parse().ok()?,
    ))
}

/// True when `candidate` is a strictly newer x.y.z than `current`.
pub fn is_newer(candidate: &str, current: &str) -> bool {
    match (parse(candidate), parse(current)) {
        (Some(a), Some(b)) => a > b,
        _ => false,
    }
}

pub async fn latest_version(client: &reqwest::Client) -> Option<String> {
    let resp = client
        .get(LATEST_RELEASE)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let body: Value = resp.json().await.ok()?;
    let tag = body.get("tag_name")?.as_str()?;
    Some(tag.trim_start_matches('v').to_string())
}

#[cfg(test)]
mod tests {
    use super::is_newer;

    #[test]
    fn compares_semver() {
        assert!(is_newer("0.2.3", "0.2.2"));
        assert!(is_newer("0.10.0", "0.9.9"));
        assert!(!is_newer("0.2.2", "0.2.2"));
        assert!(!is_newer("0.2.1", "0.2.2"));
        assert!(!is_newer("garbage", "0.2.2"));
    }
}
