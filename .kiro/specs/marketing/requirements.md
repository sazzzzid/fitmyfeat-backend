# Requirements Document

## Introduction

This phase stores gym promotions and retention campaigns. The user confirmed it on 2026-11-29. No message is delivered.

## Requirements

### Requirement 1: Offers and loyalty

1. An offer and a coupon SHALL store a percent discount from 1 to 100. Redeeming a coupon SHALL NOT change a payment.
2. A referral program SHALL award a configured number of points once, when a referral is converted.
3. A reward SHALL deduct its point cost. A balance SHALL NOT go below zero.
4. A challenge SHALL have a goal and a date range. A member SHALL join it once.

### Requirement 2: Campaigns

1. WhatsApp, SMS, and email SHALL be on or off for the gym. No API key or sender secret SHALL be stored.
2. A lead campaign, member campaign, renewal run, and birthday run SHALL count the matching people and store the message with `sent: false`.
3. A disabled channel SHALL reject the campaign.
4. Existing `/gym-communications` messages SHALL stay separate.
