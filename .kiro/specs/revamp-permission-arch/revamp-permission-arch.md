# FitMyFeat – Gym-Specific Permission Architecture

**Document:** `revamp-permission-arch.md`  
**Status:** Proposed  
**Module:** Authentication & Authorization (RBAC)  
**Architecture:** Multi-Tenant SaaS

---

## 1. Introduction

### 1.1 Objective

Revamp the existing RBAC architecture to support gym-specific feature permissions managed by Super Admin while retaining the existing staff-level permission management controlled by Gym Owners.

The platform must allow Super Admin to independently enable or disable features for individual gyms without affecting other gyms.

### 1.2 Core requirements

1. Super Admin can manage permissions for a particular gym.
2. Permission changes must be isolated to the selected gym.
3. Gym A permission changes must never affect Gym B.
4. Gym Owner can manage individual staff permissions.
5. Existing staff-level `view`, `create`, and `manage` permissions must continue working.
6. All authorization decisions must be enforced by the backend.
7. Permission changes must take effect on the next API request without requiring re-login.

---

## 2. Scope

### In Scope

- Gym-specific feature permission management.
- Super Admin permission management interface.
- Gym-level permission storage.
- Backend authorization guard updates.
- Staff permission management preservation.
- Permission audit logs.
- Existing permission migration.
- Gym-level permission APIs.

### Out of Scope

- Replacing the authentication system.
- Replacing JWT/session management.
- Changing the existing staff permission model.
- Introducing a new billing or subscription system.
- Automatically changing permissions based on subscription payments.
- Introducing custom staff permission names or a new staff role hierarchy.

---

## 3. Authorization Architecture

The system must maintain three separate authorization layers.

| Layer | Managed By | Scope | Responsibility |
|---|---|---|---|
| Platform RBAC | Super Admin | Platform | Platform administration and operations |
| Gym Feature Permissions | Super Admin | Individual Gym | Controls feature availability for each gym |
| Staff Permissions | Gym Owner | Individual Staff | Controls staff capabilities |

### 3.1 Architecture Diagram

```mermaid
flowchart TD
    A["FitMyFeat Platform"]

    A --> B["Platform RBAC"]
    A --> C["Gym Feature Permissions"]
    A --> D["Staff Permissions"]

    B --> B1["Platform Roles"]
    B1 --> B2["Super Admin"]
    B1 --> B3["Platform Admin"]

    C --> C1["Gym A Permissions"]
    C --> C2["Gym B Permissions"]
    C --> C3["Gym C Permissions"]

    C1 --> E["Gym A Owner"]
    C2 --> F["Gym B Owner"]
    C3 --> G["Gym C Owner"]

    E --> H["Gym A Staff"]
    F --> I["Gym B Staff"]
    G --> J["Gym C Staff"]

    H --> K["Individual Staff Flags"]
    I --> L["Individual Staff Flags"]
    J --> M["Individual Staff Flags"]
```

---

## 4. Super Admin – Gym-Specific Permissions

### 4.1 Functional Requirements

Super Admin must have access to a Gym Permission Management section.

Super Admin should be able to:

- View all registered gyms.
- Search gyms by name or identifier.
- Open an individual gym.
- View all configurable gym features.
- Enable or disable individual permissions.
- View the current permission status.
- View permission modification history.
- Identify who modified a permission and when.

### 4.2 Permission Scope

Every gym must have its own independent permission configuration.

Example:

| Feature | Gym A | Gym B | Gym C |
|---|---|---|---|
| Manage Members | Enabled | Enabled | Disabled |
| Manage Staff | Enabled | Disabled | Enabled |
| Gym Finance | Enabled | Enabled | Disabled |
| Communications | Disabled | Enabled | Enabled |
| Gym Marketplace | Enabled | Disabled | Disabled |

Updating Gym A must not modify Gym B or Gym C.

### 4.3 Initial Permission Catalog

The following gym-level permissions should be configurable:

| Permission | Description |
|---|---|
| `create_gym` | Create a gym |
| `manage_owner_profile` | Manage owner profile |
| `manage_gym_setup` | Manage gym profile and setup |
| `view_plans` | View available plans |
| `manage_gym_subscription` | Manage gym subscription |
| `manage_members` | Manage members and membership products |
| `manage_staff` | Manage gym staff |
| `manage_gym_finance` | Access gym financial operations |
| `manage_communications` | Access communications and automation |
| `manage_gym_marketplace` | Access gym marketplace |

**Note:** `create_gym` and `manage_gym_setup` have onboarding lifecycle restrictions. Their existing business rules must remain enforced. Platform-only permissions must not become gym-level permissions.

### 4.4 Permission Update Rules

| Scenario | Expected Behaviour |
|---|---|
| Enable permission for Gym A | Only Gym A gets access |
| Disable permission for Gym A | Only Gym A loses access |
| Enable permission for Gym B | Gym A remains unchanged |
| Disable permission for Gym C | Other gyms remain unchanged |
| New gym creation | Initialize its own permission configuration |
| Permission update | Effective on the next API request |

Only Super Admin should manage these settings initially.

---

## 5. Gym Owner – Staff Permission Management

The existing staff authorization model must be preserved.

Gym Owner can create staff accounts and assign permissions using the existing three flags.

### 5.1 Staff Permission Templates

| Template | View | Create | Manage |
|---|---|---|---|
| Owner | Yes | Yes | Yes |
| Manager | Yes | Yes | No |
| Staff | Yes | No | No |

### 5.2 Individual Staff Permissions

Gym Owner must also be able to modify permissions for individual staff members.

| Permission | Description |
|---|---|
| `view` | View member and membership-product lists |
| `create` | Create members, products and assign memberships |
| `manage` | Update members, products and membership actions |

### 5.3 Important Rules

- Staff permissions are stored against individual staff records.
- Changing a template must not update existing staff members.
- Gym Owner can update individual staff permissions.
- Staff title does not grant additional permissions.
- Disabled staff members cannot access the application.
- Staff members cannot access another gym's resources.
- Staff routes continue using staff flags instead of `manage_members`.

### 5.4 Staff Authorization

```mermaid
flowchart TD
    A["Staff API Request"] --> B["Check Staff Account"]
    B --> C{"Account Enabled?"}

    C -->|No| D["403 Forbidden"]
    C -->|Yes| E["Check Gym Feature Permission"]

    E --> F{"Feature Enabled?"}
    F -->|No| D
    F -->|Yes| G["Check Individual Staff Flag"]

    G --> H{"Flag Enabled?"}
    H -->|No| D
    H -->|Yes| I["Validate Resource Ownership"]

    I --> J{"Valid Resource?"}
    J -->|No| D
    J -->|Yes| K["Allow Request"]
```

---

## 6. Database Architecture

### 6.1 New Table: `gym_feature_permissions`

This table stores Super Admin-managed gym-specific feature permissions.

| Column | Type | Description |
|---|---|---|
| `id` | UUID | Primary key |
| `gym_id` | UUID | Reference to gym |
| `permission` | VARCHAR | Permission identifier |
| `is_enabled` | BOOLEAN | Permission status |
| `created_by` | UUID | Super Admin who created the record |
| `updated_by` | UUID | Super Admin who last updated it |
| `created_at` | TIMESTAMP | Creation timestamp |
| `updated_at` | TIMESTAMP | Last update timestamp |

### 6.2 Constraints

- `gym_id` must reference an existing gym.
- `permission` must belong to the approved gym permission catalog.
- Unique constraint on `(gym_id, permission)`.
- Foreign keys must use appropriate deletion behaviour.
- No duplicate permission entries for the same gym.
- Permission updates must be transactional.

### 6.3 Existing Tables

The existing tables should remain where their responsibilities are unchanged:

| Table | Responsibility |
|---|---|
| `users` | User accounts |
| `roles` | Platform and built-in roles |
| `permissions` | Permission catalog |
| `role_permissions` | Platform role permission assignments |
| `staff` | Individual staff records and flags |
| `role_templates` | Staff permission templates |
| `audit_logs` | Platform and gym audit history |

**Architecture rule:** Gym-specific feature permissions must not be stored by modifying the shared `Gym_Owner` role permission rows.

---

## 7. Backend Authorization Logic

### 7.1 Authorization Flow

Every protected request must follow the appropriate authorization path.

```mermaid
flowchart TD
    A["Incoming Request"] --> B["Validate Session"]
    B --> C{"Authenticated?"}

    C -->|No| D["401 Unauthorized"]
    C -->|Yes| E["Identify User Type"]

    E --> F["Platform User"]
    E --> G["Gym Owner"]
    E --> H["Gym Staff"]

    F --> I["Existing Platform RBAC"]
    G --> J["Check Gym Feature Permission"]
    H --> J

    J --> K{"Feature Enabled?"}
    K -->|No| L["403 Forbidden"]
    K -->|Yes| M["Check User Authorization"]

    M --> N{"Owner or Staff?"}
    N -->|Owner| O["Validate Ownership and Business Rules"]
    N -->|Staff| P["Check Staff Flags"]

    P --> Q{"Staff Flag Enabled?"}
    Q -->|No| L
    Q -->|Yes| O

    O --> R["Execute API"]
```

### 7.2 Authorization Precedence

The backend must follow these rules:

1. Authentication is required.
2. The requested gym must be identified from the authenticated session or a validated resource relationship.
3. The gym-specific feature permission must be enabled.
4. The caller must have the required authorization.
5. Staff requests must additionally pass the individual staff permission check.
6. Gym status, ownership and resource restrictions must be validated.

### 7.3 Access Formula

For a Gym Owner:

`Access = Gym Feature Enabled AND Resource Authorization`

For Gym Staff:

`Access = Gym Feature Enabled AND Staff Flag Enabled AND Resource Authorization`

Platform authorization remains independent.

---

## 8. API Requirements

The following are proposed new API contracts. They are not existing implemented endpoints.

### 8.1 Get Gym Permissions

`GET /admin/gyms/:gymId/permissions`

**Authorization:** Super Admin.

Response:

```json
{
  "gymId": "uuid",
  "permissions": [
    {
      "permission": "manage_members",
      "enabled": true
    },
    {
      "permission": "manage_staff",
      "enabled": false
    },
    {
      "permission": "manage_gym_finance",
      "enabled": true
    }
  ]
}
```

### 8.2 Update Gym Permission

`PATCH /admin/gyms/:gymId/permissions`

Request:

```json
{
  "permission": "manage_members",
  "enabled": false
}
```

Expected behaviour:

- Update only the specified gym.
- Validate the permission against the gym permission catalog.
- Record the Super Admin who performed the change.
- Write an audit entry.
- Return the updated permission.
- Apply the change on the next request.

### 8.3 Get Gym Permission History

`GET /admin/gyms/:gymId/permissions/audit`

Returns permission modification history for the selected gym.

### 8.4 Existing Staff APIs

Preserve existing endpoints:

- `GET /staff`
- `POST /staff`
- `PATCH /staff/:id`
- `POST /staff/:id/disable`
- `POST /staff/:id/enable`
- `GET /role-templates`
- `PATCH /role-templates/:name`

Their authorization must be updated to respect the gym feature permission where applicable.

---

## 9. Audit Logging

Every Super Admin gym permission modification must be recorded.

Required information:

| Field | Description |
|---|---|
| `id` | Audit record ID |
| `gym_id` | Affected gym |
| `actor_id` | Super Admin ID |
| `action` | Permission enabled/disabled |
| `permission` | Permission identifier |
| `old_value` | Previous status |
| `new_value` | Updated status |
| `created_at` | Modification timestamp |

Audit requirements:

- Record both enable and disable actions.
- Do not allow audit history to be modified through ordinary permission APIs.
- Keep gym-specific audit history isolated.
- Platform administrators must retain access to platform audit functionality.

---

## 10. Migration Requirements

The current system uses shared `role_permissions` rows for the `Gym_Owner` role.

The new architecture must migrate to gym-specific permission records.

### Migration Steps

1. Create the `gym_feature_permissions` table.
2. Retrieve the existing gym permission catalog.
3. Retrieve the current enabled states from the `Gym_Owner` role.
4. Initialize each existing gym with its own permission records.
5. Preserve the existing enabled/disabled state during migration.
6. Update authorization guards for gym-owner and staff routes.
7. Ensure platform-role permissions remain unchanged.
8. Verify that modifying one gym does not affect another.
9. Remove obsolete Gym_Owner permission checks only after all dependent routes have been migrated and tested.

### Migration Safety

- Do not reset existing gym permissions.
- Do not modify staff flags.
- Do not modify platform role permissions.
- Migration must be repeatable or safely recoverable.
- Avoid leaving gyms with partially initialized permission records.

---

## 11. Security Requirements

- Never trust a `gymId` supplied in a request body without validating access.
- Super Admin permission-management APIs must be protected.
- Gym Owners must not modify their own gym feature permissions.
- Staff must not modify permissions.
- Gym-specific authorization must always use the correct tenant context.
- Prevent cross-gym permission access.
- Validate permission identifiers against the catalog.
- Use database transactions for permission changes.
- Do not cache permissions without reliable invalidation.
- Existing session and authentication protections must remain intact.

---

## 12. Backward Compatibility

The following existing behaviour must be preserved:

| Existing Feature | Expected Behaviour |
|---|---|
| JWT authentication | No permission data stored in JWT |
| `GET /auth/me` | Return currently effective permissions |
| Platform roles | Continue using existing role permissions |
| Platform permission groups | Continue working |
| Staff templates | Continue working |
| Individual staff flags | Continue working |
| Platform audit | Continue working |
| Gym audit | Continue working |
| Gym lifecycle restrictions | Continue working |
| Session revocation | Continue working |

The `GET /auth/me` response must be reviewed to ensure gym-specific effective permissions are returned correctly without exposing another gym's permissions.

---

## 13. Acceptance Criteria

### Super Admin

- [ ] Super Admin can view registered gyms.
- [ ] Super Admin can view individual gym permissions.
- [ ] Super Admin can enable individual gym permissions.
- [ ] Super Admin can disable individual gym permissions.
- [ ] Permission updates affect only the selected gym.
- [ ] Permission changes take effect without re-login.
- [ ] Permission changes are recorded in audit logs.

### Gym Owner

- [ ] Gym Owner can view staff.
- [ ] Gym Owner can create staff using existing templates.
- [ ] Gym Owner can update individual staff flags.
- [ ] Gym Owner cannot modify gym feature permissions.
- [ ] Existing staff permission behaviour remains intact.

### Authorization

- [ ] Disabled gym features cannot be accessed through APIs.
- [ ] Enabled gym features still require appropriate user authorization.
- [ ] Staff flags are enforced independently.
- [ ] Cross-gym access is rejected.
- [ ] Platform RBAC remains independent.
- [ ] Existing authentication behaviour remains intact.

### Multi-Tenant Isolation

- [ ] Updating Gym A never changes Gym B.
- [ ] Disabling a feature for one gym does not affect other gyms.
- [ ] All gym-specific permission records reference valid gyms.
- [ ] Permission queries always use the correct gym context.

---

## 14. Recommended Implementation Phases

| Phase | Work | Deliverable |
|---|---|---|
| 1 | Database and permission catalog | Gym-specific permission storage |
| 2 | Migration | Existing gyms initialized |
| 3 | Authorization architecture | Updated backend guards |
| 4 | Admin APIs | Gym permission management APIs |
| 5 | Super Admin UI | Gym feature management |
| 6 | Staff authorization verification | Existing staff functionality preserved |
| 7 | Audit and security | Permission audit and tenant isolation |
| 8 | Testing | Integration and regression tests |

---

## 15. Final Architecture Principles

1. **Super Admin controls gym feature availability:** Each gym has independent permission settings.
2. **Gym Owner controls staff access:** Individual staff members receive permissions through existing staff flags.
3. **No global Gym Owner permission changes:** Changing one gym's feature configuration must not affect another gym.
4. **Backend is the source of truth:** Frontend visibility is not authorization.
5. **Tenant isolation is mandatory:** Every gym-specific permission lookup must be scoped to the authenticated gym.
6. **Platform RBAC stays separate:** Platform administration permissions must not be mixed with gym feature permissions.
7. **Immediate enforcement:** Permission changes must apply on subsequent API requests.

**Expected outcome:** FitMyFeat will have centralized platform administration, independently configurable gym features, and gym-owner-managed staff authorization without coupling permissions across tenants.