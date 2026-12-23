use std::{collections::BTreeMap, str::FromStr};

use serde::Serialize;
use serde_json::{Map, Value};

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FieldErrors {
    form_errors: Vec<String>,
    field_errors: BTreeMap<&'static str, Vec<String>>,
}

pub struct Fields<'a> {
    object: &'a Map<String, Value>,
    errors: FieldErrors,
}

type Checked<T> = Result<T, Vec<String>>;

impl<'a> Fields<'a> {
    pub fn new(body: &'a Value) -> Result<Self, FieldErrors> {
        match body {
            Value::Object(object) => Ok(Self {
                object,
                errors: FieldErrors::default(),
            }),
            other => Err(FieldErrors {
                form_errors: unexpected("object", other),
                ..FieldErrors::default()
            }),
        }
    }

    pub fn optional<T>(
        &mut self,
        name: &'static str,
        check: impl FnOnce(&Value) -> Checked<T>,
    ) -> Option<T> {
        match check(self.object.get(name)?) {
            Ok(value) => Some(value),
            Err(messages) => {
                self.push(name, messages);
                None
            }
        }
    }

    pub fn nullable<T>(
        &mut self,
        name: &'static str,
        check: impl FnOnce(&Value) -> Checked<T>,
    ) -> Option<Option<T>> {
        self.optional(name, |value| match value {
            Value::Null => Ok(None),
            value => check(value).map(Some),
        })
    }

    pub fn required<T>(
        &mut self,
        name: &'static str,
        check: impl FnOnce(&Value) -> Checked<T>,
    ) -> Option<T> {
        if !self.object.contains_key(name) {
            self.push(name, vec!["Required".into()]);
        }
        self.optional(name, check)
    }

    fn push(&mut self, name: &'static str, messages: Vec<String>) {
        let errors = self.errors.field_errors.entry(name).or_default();
        errors.extend(messages);
    }

    pub fn finish<T>(self, value: Option<T>) -> Result<T, FieldErrors> {
        match value {
            Some(value) if self.errors.field_errors.is_empty() => Ok(value),
            _ => Err(self.errors),
        }
    }
}

fn type_name(value: &Value) -> &'static str {
    match value {
        Value::Null => "null",
        Value::Bool(_) => "boolean",
        Value::Number(_) => "number",
        Value::String(_) => "string",
        Value::Array(_) => "array",
        Value::Object(_) => "object",
    }
}

fn unexpected(expected: &str, received: &Value) -> Vec<String> {
    let received = type_name(received);
    vec![format!("Expected {expected}, received {received}")]
}

pub fn text(min: usize, max: usize) -> impl Fn(&Value) -> Checked<String> {
    move |value| {
        let Value::String(text) = value else {
            return Err(unexpected("string", value));
        };
        let len = text.encode_utf16().count();
        if len < min {
            return Err(vec![format!(
                "String must contain at least {min} character(s)"
            )]);
        }
        if len > max {
            return Err(vec![format!(
                "String must contain at most {max} character(s)"
            )]);
        }
        Ok(text.clone())
    }
}

pub fn url(value: &Value) -> Checked<String> {
    let text = text(0, usize::MAX)(value)?;
    match url::Url::parse(&text) {
        Ok(_) => Ok(text),
        Err(_) => Err(vec!["Invalid url".into()]),
    }
}

pub fn boolean(value: &Value) -> Checked<bool> {
    value.as_bool().ok_or_else(|| unexpected("boolean", value))
}

pub fn integer(min: i64, max: i64) -> impl Fn(&Value) -> Checked<i64> {
    move |value| {
        let Some(number) = value.as_f64() else {
            return Err(unexpected("number", value));
        };
        let whole = value.as_i64().unwrap_or(number as i64);
        let mut errors = Vec::new();
        if number.fract() != 0.0 {
            errors.push("Expected integer, received float".into());
        }
        if number < min as f64 {
            errors.push(format!("Number must be greater than or equal to {min}"));
        }
        if number > max as f64 {
            errors.push(format!("Number must be less than or equal to {max}"));
        }
        if errors.is_empty() {
            Ok(whole)
        } else {
            Err(errors)
        }
    }
}

pub fn texts(min: usize, max_len: usize) -> impl Fn(&Value) -> Checked<Vec<String>> {
    move |value| {
        let Value::Array(items) = value else {
            return Err(unexpected("array", value));
        };
        if items.len() < min {
            return Err(vec![format!(
                "Array must contain at least {min} element(s)"
            )]);
        }
        let mut valid = Vec::with_capacity(items.len());
        let mut errors = Vec::new();
        for item in items {
            match text(0, max_len)(item) {
                Ok(item) => valid.push(item),
                Err(messages) => errors.extend(messages),
            }
        }
        if errors.is_empty() {
            Ok(valid)
        } else {
            Err(errors)
        }
    }
}

pub fn one_of<T: FromStr>(values: &'static [&'static str]) -> impl Fn(&Value) -> Checked<T> {
    move |value| {
        let expected = || {
            let quoted: Vec<_> = values.iter().map(|value| format!("'{value}'")).collect();
            quoted.join(" | ")
        };
        let Value::String(text) = value else {
            return Err(unexpected(&expected(), value));
        };
        text.parse().map_err(|_| {
            let expected = expected();
            vec![format!(
                "Invalid enum value. Expected {expected}, received '{text}'"
            )]
        })
    }
}
