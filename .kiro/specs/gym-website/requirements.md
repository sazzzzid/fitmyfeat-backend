# Requirements Document

## Introduction

This phase stores the gym's public page content. The user confirmed it on 2026-11-29. Domain mapping from the platform admin stays in place.

## Requirements

### Requirement 1: Page content

1. The owner SHALL edit a headline, introduction, about text, facilities, SEO title, and SEO description.
2. The logo and the two brand colors SHALL come from the gym profile and configuration.
3. Testimonials SHALL be limited to 20. Gallery images SHALL be PNG, JPEG, or WEBP, at most 2,000,000 bytes, and limited to 12.
4. The owner SHALL choose which trainers and which active membership plans appear.

### Requirement 2: Publishing

1. The owner SHALL choose an active template and publish or unpublish the site.
2. Custom domain mapping, verification, activation, and removal SHALL use the existing domain checks, including the `custom_domain` entitlement.
3. `GET /website-pages/:subdomain` SHALL return the page only when the subdomain is active, the gym is active, and the site is published.
4. A public trial request SHALL create a website lead and a scheduled trial. Closing enquiries or trials SHALL reject that public form. No message SHALL be sent.
