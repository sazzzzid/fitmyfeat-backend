# Requirements Document

## Introduction

This phase lets a Super_Admin manage the SaaS domain, each gym's subdomain, an optional custom domain, website publication, and the template catalog. SSL status is a recorded monitoring state. This phase does not issue a certificate, change public DNS, or serve a public website.

A custom domain requires the gym's current subscription snapshot to include the `custom_domain` flag. A subdomain does not. The user confirmed this phase on 2026-11-29.

## Requirements

### Requirement 1: SaaS domain and subdomains

1. THE Gym_Platform SHALL store one apex domain, a site name, and an optional support email.
2. A gym SHALL have at most one subdomain label. The public hostname SHALL be `{subdomain}.{apex domain}`.
3. Activation SHALL require both the apex domain and the subdomain. Removal of the label SHALL require the subdomain to be inactive.
4. Reserved labels `www`, `api`, `admin`, `app`, `mail`, `static`, and `cdn` SHALL be rejected.

### Requirement 2: Custom domains

1. Mapping a custom domain SHALL require an in-effect subscription whose snapshot includes `custom_domain`.
2. THE Gym_Platform SHALL return a CNAME target and a TXT record at `_fitmyfeat.{domain}`.
3. Verification SHALL succeed only when a live TXT lookup contains that gym's token. It SHALL NOT succeed because an administrator marks it manually.
4. Activation SHALL require a successful verification. Deactivation SHALL keep the mapping. Removal SHALL clear the mapping, verification, and activation.
5. A custom domain that is the apex domain, or a name under it, SHALL be rejected.

### Requirement 3: Website status and templates

1. A gym website SHALL be `published` or unpublished, independently of domain activation.
2. THE Gym_Platform SHALL seed the templates Classic, Studio, and Compact. A Super_Admin MAY add, rename, activate, deactivate, and delete a template.
3. A template that a gym still uses SHALL NOT be deleted. An inactive template SHALL NOT be newly assigned.
4. SSL for an active subdomain SHALL be reported `active`. SSL for a custom domain SHALL be `pending` until it is verified and activated, then `active`. No certificate authority is contacted.

### Requirement 4: Access

1. Every route SHALL require `review_gyms`.
2. An archived organization SHALL NOT accept a website change.
