# Design

## Scope

One `platform_websites` row stores the apex domain and global settings. `website_templates` is the catalog. `gym_websites` stores one row per gym: subdomain, custom domain, verification token, activation flags, published flag, and template.

Hostname and DNS instructions are computed. They are not written to a DNS host. `DnsLookup` reads TXT records with a two-second timeout. Any lookup failure is `409 Domain ownership was not verified`.

## SSL

`ssl.subdomain` is `active` only when the subdomain is active and the apex domain is set. `ssl.custom` is `none`, `pending`, or `active`. `active` means the mapping is verified and activated. It does not mean a certificate was issued.

## Routes

All require `review_gyms`.

- `GET` and `PUT /website/settings`
- `GET`, `POST /website/templates`, `PATCH` and `DELETE /website/templates/:code`
- `GET /organizations/:id/website`
- `PUT /organizations/:id/website/subdomain`
- `POST .../subdomain/activate` and `.../subdomain/deactivate`
- `PUT /organizations/:id/website/domain`
- `POST .../domain/verify`, `.../domain/activate`, and `.../domain/deactivate`
- `DELETE /organizations/:id/website/domain`
- `PATCH /organizations/:id/website` for `published` and `templateCode`

The organization read includes `hostname`, `ssl`, and `dns`.
