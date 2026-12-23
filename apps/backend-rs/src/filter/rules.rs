use std::collections::HashMap;

use regex::{Regex, RegexBuilder};
use tracing::warn;

use super::{normalize_domain, suffixes};
use crate::model::{PatternType, Rule, RuleType};

const REGEX_SIZE_LIMIT: usize = 1 << 20;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
struct Verdict {
    priority: i64,
    allow: bool,
}

#[derive(Default)]
struct DomainVerdicts {
    exact: Option<Verdict>,
    wildcard: Option<Verdict>,
}

#[derive(Default)]
pub struct RuleSet {
    domains: HashMap<Box<str>, DomainVerdicts>,
    regexes: Vec<(Verdict, Regex)>,
}

impl RuleSet {
    pub fn new(rules: &[Rule]) -> Self {
        let mut set = Self::default();
        for rule in rules.iter().filter(|rule| rule.enabled) {
            let verdict = Some(Verdict {
                priority: rule.priority,
                allow: rule.kind == RuleType::Allow,
            });
            let pattern = normalize_domain(&rule.pattern);
            match rule.pattern_type {
                PatternType::Exact => {
                    let entry = set.domains.entry(pattern.as_ref().into()).or_default();
                    entry.exact = entry.exact.max(verdict);
                }
                PatternType::Wildcard => {
                    let suffix = pattern.strip_prefix("*.").unwrap_or(&pattern);
                    let entry = set.domains.entry(suffix.into()).or_default();
                    entry.wildcard = entry.wildcard.max(verdict);
                }
                PatternType::Regex => {
                    let regex = RegexBuilder::new(&rule.pattern)
                        .case_insensitive(true)
                        .size_limit(REGEX_SIZE_LIMIT)
                        .build();
                    match (verdict, regex) {
                        (Some(verdict), Ok(regex)) => set.regexes.push((verdict, regex)),
                        (_, Err(err)) => {
                            warn!(pattern = rule.pattern, %err, "rule ignored: invalid regex");
                        }
                        (None, Ok(_)) => {}
                    }
                }
            }
        }
        set.regexes
            .sort_by_key(|(verdict, _)| std::cmp::Reverse(*verdict));
        set
    }

    pub fn blocks(&self, domain: &str) -> Option<bool> {
        let mut best = None;
        if !self.domains.is_empty() {
            for suffix in suffixes(domain) {
                if let Some(entry) = self.domains.get(suffix.text) {
                    best = best.max(entry.wildcard);
                    if suffix.is_covered_by_exact_entry() {
                        best = best.max(entry.exact);
                    }
                }
            }
        }
        for (verdict, regex) in &self.regexes {
            if best >= Some(*verdict) {
                break;
            }
            if regex.is_match(domain) {
                best = Some(*verdict);
                break;
            }
        }
        best.map(|verdict| !verdict.allow)
    }
}
