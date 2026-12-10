import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type {
  MarketplaceCategory,
  MarketplaceProduct,
  MarketplaceReservation,
  Gym,
} from '@prisma/client';
import { isUniqueViolation } from '../infrastructure/persistence/prisma/prisma-error.js';
import { PrismaService } from '../infrastructure/persistence/prisma/prisma.service.js';
import { MarketplaceActivityService } from './reporting/marketplace-activity.service.js';
import { assertFoodListing, PAYMENT_PROOF_PURPOSE } from './compliance/marketplace-compliance.js';
import {
  marketplaceAccess,
  subscriptionFacts,
  type MarketplaceAccess,
} from './marketplace-access.js';
import {
  availableUnits,
  holdExpiresAt,
  nextStockOnHand,
} from './inventory/marketplace-inventory.js';
import {
  branchStocks,
  lockProduct,
  lockReservation,
  reservedCount,
  STOCK_SET_PER_BRANCH,
} from './inventory/marketplace-inventory.service.js';
import {
  MEMBER_NOT_FOUND,
  memberCanReserve,
  parseMarketplaceSettings,
  parseReservationQuote,
  parseReservationRequest,
  PAYMENT_PROFILE_INACTIVE,
  reservationAmounts,
  reservationNumber,
  RESERVATION_MISMATCH,
  RESERVATION_NOT_READY,
  sameReservationRequest,
  selectedVariant,
  type ReservationRequest,
} from './reservations/marketplace-reservation.js';
import {
  CATEGORY_RESTRICTED,
  PRODUCT_AWAITING_REVIEW,
  PRODUCT_CANNOT_PUBLISH,
  PRODUCT_NOT_SELLABLE,
  PRODUCT_OUT_OF_STOCK,
  PRODUCT_PRICE_INVALID,
  PRODUCT_PROHIBITED,
  PRODUCT_SKU_USED,
  assertPricePair,
  findProhibited,
  parseCatalogCreate,
  parseCatalogPatch,
} from './catalog/marketplace-catalog.js';
import {
  ACTIVITY_BLOCKED,
  CATEGORY_INACTIVE,
  CATEGORY_NAME_USED,
  CATEGORY_NOT_FOUND,
  GYM_NOT_FOUND,
  PLATFORM_SETTING_ID,
  PRODUCT_ALREADY_PUBLISHED,
  PRODUCT_NOT_FOUND,
  PRODUCT_NOT_PUBLISHED,
  PRODUCTS_BLOCKED,
  RESERVATION_NOT_CANCELLABLE,
  RESERVATION_NOT_FOUND,
  parseId,
  parseNewCategory,
  parseOptionalId,
  parseReason,
  parseCategoryName,
} from './marketplace-rules.js';

const HISTORY_LIMIT = 100;

type Db = Prisma.TransactionClient | PrismaService;

@Injectable()
export class MarketplaceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity?: MarketplaceActivityService,
  ) {}

  async settings() {
    const row = await this.prisma.marketplaceSetting.findUnique({
      where: { id: PLATFORM_SETTING_ID },
    });
    return {
      enabled: row?.enabled ?? false,
      advancePercent: row?.advancePercent ?? 10,
    };
  }

  async updateSettings(actorId: string, body: object) {
    const values = parseMarketplaceSettings(body);
    await this.prisma.$transaction(async (tx) => {
      await tx.marketplaceSetting.upsert({
        where: { id: PLATFORM_SETTING_ID },
        create: {
          id: PLATFORM_SETTING_ID,
          enabled: values.enabled ?? false,
          advancePercent: values.advancePercent ?? 10,
        },
        update: {
          ...(values.enabled !== undefined ? { enabled: values.enabled } : {}),
          ...(values.advancePercent !== undefined ? { advancePercent: values.advancePercent } : {}),
        },
      });
      if (values.enabled !== undefined) {
        await this.record(
          tx,
          actorId,
          null,
          values.enabled ? 'platform_enabled' : 'platform_disabled',
          values.reason,
        );
      }
      if (values.advancePercent !== undefined) {
        await this.record(tx, actorId, null, 'advance_percent_updated', values.reason);
      }
    });
    return this.settings();
  }

  async listGyms() {
    const [platform, gyms, gates, subscriptions, addons] = await Promise.all([
      this.settings(),
      this.prisma.gym.findMany(),
      this.prisma.marketplaceGym.findMany(),
      this.prisma.subscription.findMany({
        include: { plan: { select: { code: true } } },
      }),
      this.prisma.marketplaceAddonSubscription.findMany(),
    ]);
    const gateByGym = new Map(gates.map((gate) => [gate.gymId, gate]));
    const subscriptionsByGym = groupBy(subscriptions, (row) => row.gymId);
    const addonsByGym = groupBy(addons, (row) => row.gymId);
    const now = new Date();
    return {
      platformEnabled: platform.enabled,
      gyms: [...gyms]
        .sort(byGymName)
        .map((gym) =>
          this.toEligibility(
            gym,
            marketplaceAccess(
              this.factsFrom(
                platform.enabled,
                gym,
                gateByGym.get(gym.id),
                subscriptionsByGym.get(gym.id) ?? [],
                now,
                addonsByGym.get(gym.id) ?? [],
              ),
            ),
          ),
        ),
    };
  }

  async getGym(gymId: string) {
    const id = parseId(gymId);
    return this.prisma.$transaction(async (tx) => this.adminGym(tx, id));
  }

  async enableGym(actorId: string, gymId: string, body: object) {
    return this.changePermission(actorId, gymId, body, 'gym_enabled', {
      permissionEnabled: true,
    });
  }

  async disableGym(actorId: string, gymId: string, body: object) {
    return this.changePermission(actorId, gymId, body, 'gym_disabled', {
      permissionEnabled: false,
    });
  }

  async grantProducts(actorId: string, gymId: string, body: object) {
    return this.changePermission(actorId, gymId, body, 'owner_permission_granted', {
      ownerPermissionGranted: true,
    });
  }

  async revokeProducts(actorId: string, gymId: string, body: object) {
    return this.changePermission(actorId, gymId, body, 'owner_permission_revoked', {
      ownerPermissionGranted: false,
    });
  }

  async suspendGym(actorId: string, gymId: string, body: object) {
    const reason = parseReason(body);
    const id = parseId(gymId);
    return this.prisma.$transaction(async (tx) => {
      await this.requireGym(tx, id);
      await tx.marketplaceGym.upsert({
        where: { gymId: id },
        create: {
          gymId: id,
          suspendedAt: new Date(),
          suspensionReason: reason,
        },
        update: { suspendedAt: new Date(), suspensionReason: reason },
      });
      await this.record(tx, actorId, id, 'marketplace_suspended', reason);
      return this.adminGym(tx, id);
    });
  }

  async restoreGym(actorId: string, gymId: string, body: object) {
    const reason = parseReason(body);
    const id = parseId(gymId);
    return this.prisma.$transaction(async (tx) => {
      await this.requireGym(tx, id);
      await tx.marketplaceGym.upsert({
        where: { gymId: id },
        create: { gymId: id, suspendedAt: null, suspensionReason: null },
        update: { suspendedAt: null, suspensionReason: null },
      });
      await this.record(tx, actorId, id, 'marketplace_restored', reason);
      return this.adminGym(tx, id);
    });
  }

  async history(gymId?: string) {
    const id = parseOptionalId(gymId);
    if (id) {
      const gym = await this.prisma.gym.findUnique({ where: { id } });
      if (!gym) {
        throw new NotFoundException(GYM_NOT_FOUND);
      }
    }
    const rows = await this.prisma.marketplaceChange.findMany({
      where: id ? { gymId: id } : undefined,
      include: { actor: { select: { email: true } } },
      orderBy: { createdAt: 'desc' },
      take: HISTORY_LIMIT,
    });
    return {
      entries: rows.map((row) => ({
        id: row.id,
        gymId: row.gymId,
        actorUserId: row.actorUserId,
        actorEmail: row.actor.email,
        action: row.action,
        reason: row.reason,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }

  async categories() {
    const rows = await this.prisma.marketplaceCategory.findMany({
      orderBy: { name: 'asc' },
    });
    return { categories: rows.map(toCategory) };
  }

  async createCategory(actorId: string, body: object) {
    const name = parseNewCategory(body);
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const created = await tx.marketplaceCategory.create({ data: { name } });
        await this.record(tx, actorId, null, 'category_created', name);
        return created;
      });
      return toCategory(row);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(CATEGORY_NAME_USED);
      }
      throw error;
    }
  }

  async updateCategory(actorId: string, categoryId: string, body: object) {
    const id = parseId(categoryId);
    const values = parseCategoryName(body);
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const existing = await tx.marketplaceCategory.findUnique({ where: { id } });
        if (!existing) {
          throw new NotFoundException(CATEGORY_NOT_FOUND);
        }
        const updated = await tx.marketplaceCategory.update({
          where: { id },
          data: values,
        });
        await this.record(tx, actorId, null, 'category_updated', updated.name);
        return updated;
      });
      return toCategory(row);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(CATEGORY_NAME_USED);
      }
      throw error;
    }
  }

  async ownerView(ownerId: string) {
    const gym = await this.ownedGym(this.prisma, ownerId);
    const access = await this.accessFor(this.prisma, gym);
    const reservations = await this.prisma.marketplaceReservation.findMany({
      where: openReservationWhere(gym.id),
      orderBy: { createdAt: 'asc' },
    });
    const products = await this.productsFor(reservations);
    return ownerBody(gym.id, access, products, reservations);
  }

  async ownerCategories(ownerId: string) {
    await this.ownedGym(this.prisma, ownerId);
    const rows = await this.prisma.marketplaceCategory.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
    });
    return { categories: rows.map(toCategory) };
  }

  async ownerProducts(ownerId: string) {
    const gym = await this.ownedGym(this.prisma, ownerId);
    const rows = await this.prisma.marketplaceProduct.findMany({
      where: { gymId: gym.id },
      orderBy: { createdAt: 'asc' },
    });
    return { products: rows.map(toProduct) };
  }

  async createProduct(ownerId: string, body: object) {
    const product = await this.prisma.$transaction(async (tx) => {
      const gym = await this.ownedGym(tx, ownerId);
      await this.requireProductManagement(tx, gym);
      const values = parseCatalogCreate(body);
      assertPricePair(values.regularPricePaise, values.sellingPricePaise, values.nonDiscounted);
      await this.requireSellableCategory(tx, values.categoryId);
      await this.assertClaims(tx, [values.name, values.brand, values.description]);
      await this.assertSkuAvailable(tx, gym.id, values.skuKey);
      try {
        const product = await tx.marketplaceProduct.create({
          data: {
            gymId: gym.id,
            categoryId: values.categoryId,
            name: values.name,
            brand: values.brand,
            description: values.description,
            sku: values.sku,
            skuKey: values.skuKey,
            regularPricePaise: values.regularPricePaise,
            sellingPricePaise: values.sellingPricePaise,
            nonDiscounted: values.nonDiscounted,
            quantity: values.quantity,
            availability: values.availability,
            pickupLocation: values.pickupLocation,
            variants: values.variants as unknown as Prisma.InputJsonValue,
            foodCompliance: values.foodCompliance,
            manufacturer: values.manufacturer,
            batchNumber: values.batchNumber,
            fssaiLicense: values.fssaiLicense,
            expiryOn: values.expiryOn,
            status: 'draft',
          },
        });
        return toProduct(product);
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ConflictException(PRODUCT_SKU_USED);
        }
        throw error;
      }
    });
    await this.activity?.event(this.prisma, {
      actorId: ownerId,
      gymId: product.gymId,
      entityType: 'product',
      entityId: product.id,
      action: 'product_created',
      reason: 'Product created',
      newValue: { name: product.name, status: product.status },
    });
    return product;
  }

  async updateProduct(ownerId: string, productId: string, body: object) {
    const id = parseId(productId);
    return this.prisma.$transaction(async (tx) => {
      const gym = await this.ownedGym(tx, ownerId);
      await this.requireProductManagement(tx, gym);
      const values = parseCatalogPatch(body);
      let product = await this.requireProduct(tx, gym.id, id);
      if (product.status === 'archived' || product.status === 'suspended') {
        throw new ConflictException(PRODUCT_CANNOT_PUBLISH);
      }
      let reservedForEdit = 0;
      if (values.quantity !== undefined) {
        await lockProduct(tx, product.id);
        product = await this.requireProduct(tx, gym.id, id);
        if ((await branchStocks(tx, product.id)).length > 0) {
          throw new ConflictException(STOCK_SET_PER_BRANCH);
        }
        reservedForEdit = await reservedCount(tx, product.id, null, new Date());
        nextStockOnHand(product.quantity, values.quantity - product.quantity, reservedForEdit);
      }
      if (values.categoryId) {
        await this.requireSellableCategory(tx, values.categoryId);
      }
      const regular = values.regularPricePaise ?? product.regularPricePaise;
      const selling = values.sellingPricePaise ?? product.sellingPricePaise;
      const nonDiscounted = values.nonDiscounted ?? product.nonDiscounted;
      if (
        values.regularPricePaise !== undefined ||
        values.sellingPricePaise !== undefined ||
        values.nonDiscounted !== undefined
      ) {
        assertPricePair(regular, selling, nonDiscounted);
      }
      await this.assertClaims(tx, [
        values.name ?? product.name,
        values.brand === undefined ? product.brand : values.brand,
        values.description === undefined ? product.description : values.description,
      ]);
      if (values.skuKey && values.skuKey !== product.skuKey) {
        await this.assertSkuAvailable(tx, gym.id, values.skuKey);
      }
      const category = await this.requireSellableCategory(tx, values.categoryId ?? product.categoryId);
      const contentChanged = values.name !== undefined || values.brand !== undefined || values.description !== undefined;
      let status = product.status;
      if (contentChanged && category.requiresApproval && (status === 'published' || status === 'approved' || status === 'paused')) {
        status = 'pending_review';
      }
      if (values.availability === false && status === 'published') {
        status = 'out_of_stock';
      }
      if (values.quantity === 0 && status === 'published') {
        status = 'out_of_stock';
      }
      if (values.availability === true && (values.quantity ?? product.quantity) > 0 && status === 'out_of_stock') {
        status = 'published';
      }
      const { variants, ...rest } = values;
      const quantityBefore = product.quantity;
      const updated = await tx.marketplaceProduct.update({
        where: { id: product.id },
        data: {
          ...rest,
          status,
          ...(variants !== undefined ? { variants: variants as unknown as Prisma.InputJsonValue } : {}),
          ...(status === 'pending_review' ? { approvedAt: null } : {}),
        },
      });
      if (values.quantity !== undefined && values.quantity !== quantityBefore) {
        await tx.marketplaceStockMovement.create({
          data: {
            gymId: gym.id,
            productId: product.id,
            action: 'correction',
            quantityBefore,
            quantityAfter: values.quantity,
            reservedBefore: reservedForEdit,
            reservedAfter: reservedForEdit,
            reason: 'Product edit',
            actorUserId: ownerId,
          },
        });
      }
      await this.activity?.event(tx, {
        actorId: ownerId,
        gymId: gym.id,
        entityType: 'product',
        entityId: updated.id,
        action: 'product_edited',
        reason: 'Product edited',
        oldValue: { name: product.name, status: product.status },
        newValue: { name: updated.name, status: updated.status },
      });
      return toProduct(updated);
    });
  }

  async publishProduct(ownerId: string, productId: string) {
    const id = parseId(productId);
    return this.prisma.$transaction(async (tx) => {
      const gym = await this.ownedGym(tx, ownerId);
      await this.requireProductManagement(tx, gym);
      const product = await this.requireProduct(tx, gym.id, id);
      await this.assertFood(tx, product, new Date());
      if (product.status === 'published') {
        throw new ConflictException(PRODUCT_ALREADY_PUBLISHED);
      }
      if (product.status === 'pending_review') {
        throw new ConflictException(PRODUCT_AWAITING_REVIEW);
      }
      if (product.status === 'archived' || product.status === 'suspended') {
        throw new ConflictException(PRODUCT_CANNOT_PUBLISH);
      }
      const category = await this.requireSellableCategory(tx, product.categoryId);
      if (product.sellingPricePaise <= 0 || product.regularPricePaise <= 0) {
        throw new BadRequestException(PRODUCT_PRICE_INVALID);
      }
      if (category.requiresApproval && product.status !== 'approved' && product.status !== 'paused' && product.status !== 'out_of_stock') {
        const updated = await tx.marketplaceProduct.update({
          where: { id: product.id },
          data: { status: 'pending_review', rejectionReason: null },
        });
        return toProduct(updated);
      }
      const updated = await tx.marketplaceProduct.update({
        where: { id: product.id },
        data: { status: 'published', approvedAt: product.approvedAt ?? new Date() },
      });
      return toProduct(updated);
    });
  }

  async pauseProduct(ownerId: string, productId: string) {
    const id = parseId(productId);
    return this.prisma.$transaction(async (tx) => {
      const gym = await this.ownedGym(tx, ownerId);
      await this.requireProductManagement(tx, gym);
      const product = await this.requireProduct(tx, gym.id, id);
      if (product.status !== 'published') {
        throw new ConflictException(PRODUCT_CANNOT_PUBLISH);
      }
      const updated = await tx.marketplaceProduct.update({
        where: { id: product.id },
        data: { status: 'paused' },
      });
      return toProduct(updated);
    });
  }

  async archiveProduct(ownerId: string, productId: string) {
    const id = parseId(productId);
    return this.prisma.$transaction(async (tx) => {
      const gym = await this.ownedGym(tx, ownerId);
      await this.requireProductManagement(tx, gym);
      const product = await this.requireProduct(tx, gym.id, id);
      if (product.status === 'archived') {
        throw new ConflictException(PRODUCT_CANNOT_PUBLISH);
      }
      const updated = await tx.marketplaceProduct.update({
        where: { id: product.id },
        data: { status: 'archived' },
      });
      return toProduct(updated);
    });
  }

  async resumeProduct(ownerId: string, productId: string) {
    const id = parseId(productId);
    return this.prisma.$transaction(async (tx) => {
      const gym = await this.ownedGym(tx, ownerId);
      await this.requireProductManagement(tx, gym);
      const product = await this.requireProduct(tx, gym.id, id);
      if (product.status !== 'paused' && product.status !== 'out_of_stock') {
        throw new ConflictException(PRODUCT_CANNOT_PUBLISH);
      }
      if (!product.availability || product.quantity <= 0) {
        throw new ConflictException(PRODUCT_OUT_OF_STOCK);
      }
      const updated = await tx.marketplaceProduct.update({
        where: { id: product.id },
        data: { status: 'published' },
      });
      return toProduct(updated);
    });
  }

  async ownerReservations(ownerId: string) {
    const gym = await this.ownedGym(this.prisma, ownerId);
    const rows = await this.prisma.marketplaceReservation.findMany({
      where: openReservationWhere(gym.id),
      orderBy: { createdAt: 'asc' },
    });
    return { reservations: rows.map(toReservation) };
  }

  async quoteReservation(ownerId: string, body: object) {
    const input = parseReservationQuote(body);
    return this.prisma.$transaction(async (tx) => {
      const gym = await this.ownedGym(tx, ownerId);
      await this.requireActivity(tx, gym);
      await this.requireMember(tx, gym.id, input.memberId);
      const product = await this.requireProduct(tx, gym.id, input.productId);
      await lockProduct(tx, product.id);
      const now = new Date();
      await this.expireHolds(tx, product.id, ownerId, now);
      const reserved = await reservedCount(tx, product.id, null, now);
      this.assertSellable(product, input.quantity, reserved);
      await this.assertFood(tx, product, now);
      selectedVariant(product.variants, input.variant);
      const priced = reservationAmounts(
        product.sellingPricePaise,
        input.quantity,
        await this.advancePercent(tx),
      );
      const snapshot = await this.paymentProfile(tx, gym.id);
      return {
        productId: product.id,
        productName: product.name,
        productSku: product.sku,
        ...priced,
        variantName: input.variant?.name ?? null,
        variantValue: input.variant?.value ?? null,
        paymentInstructions: {
          upiId: snapshot.upiId,
          beneficiaryName: snapshot.beneficiaryName,
          paymentInstruction: snapshot.paymentInstruction,
          qrAvailable: snapshot.qrStoredName != null,
        },
        seller: {
          businessName: snapshot.businessName,
          grievanceContact: snapshot.grievanceContact,
          returnPolicy: snapshot.returnPolicy,
        },
        paymentProofPurpose: PAYMENT_PROOF_PURPOSE,
      };
    });
  }

  async reservation(ownerId: string, reservationId: string) {
    const gym = await this.ownedGym(this.prisma, ownerId);
    const row = await this.requireReservation(this.prisma, gym.id, parseId(reservationId));
    return toReservation(row);
  }

  async createReservation(ownerId: string, body: object) {
    const input = parseReservationRequest(body);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const gym = await this.ownedGym(tx, ownerId);
        const replay = await this.replayReservation(tx, gym.id, input);
        if (replay) {
          return replay;
        }
        await this.requireActivity(tx, gym);
        await this.requireMember(tx, gym.id, input.memberId);
        await this.requireBranch(tx, gym.id, input.branchId);
        const product = await this.requireProduct(tx, gym.id, input.productId);
        await lockProduct(tx, product.id);
        const now = new Date();
        await this.expireHolds(tx, product.id, ownerId, now);
        const reserved = await reservedCount(tx, product.id, null, now);
        this.assertSellable(product, input.quantity, reserved);
        await this.assertBranchStock(tx, product.id, input.branchId, input.quantity, now);
        await this.assertFood(tx, product, now);
        const variant = selectedVariant(product.variants, input.variant);
        const priced = reservationAmounts(
          product.sellingPricePaise,
          input.quantity,
          await this.advancePercent(tx),
        );
        const images = await tx.marketplaceProductImage.findMany({
          where: { productId: product.id },
          orderBy: { sortOrder: 'asc' },
        });
        const snapshot = await this.paymentProfile(tx, gym.id);
        const deadline = holdExpiresAt(now);
        const reservation = await tx.marketplaceReservation.create({
          data: {
            gymId: gym.id,
            productId: product.id,
            memberId: input.memberId,
            branchId: input.branchId,
            status: 'awaiting_payment',
            paymentMethod: input.paymentMethod,
            reservationNumber: reservationNumber(),
            quantity: priced.quantity,
            totalPaise: priced.totalPaise,
            advancePercent: priced.advancePercent,
            advancePaise: priced.advancePaise,
            remainingPaise: priced.remainingPaise,
            variantName: variant?.name ?? null,
            variantValue: variant?.value ?? null,
            termsAcceptedAt: now,
            idempotencyKey: input.idempotencyKey,
            paymentDeadline: deadline,
            holdExpiresAt: deadline,
            upiId: snapshot.upiId,
            beneficiaryName: snapshot.beneficiaryName,
            paymentInstruction: snapshot.paymentInstruction,
            returnPolicy: snapshot.returnPolicy,
            grievanceContact: snapshot.grievanceContact,
            businessName: snapshot.businessName,
            qrStoredName: snapshot.qrStoredName,
            productName: product.name,
            productSku: product.sku,
            regularPricePaise: product.regularPricePaise,
            sellingPricePaise: product.sellingPricePaise,
            imageStoredNames: images.map((image) => image.storedName),
          },
        });
        await tx.marketplaceStockMovement.create({
          data: {
            gymId: gym.id,
            productId: product.id,
            branchId: input.branchId,
            reservationId: reservation.id,
            action: 'hold',
            quantityBefore: product.quantity,
            quantityAfter: product.quantity,
            reservedBefore: reserved,
            reservedAfter: reserved + priced.quantity,
            reason: 'Reservation hold',
            actorUserId: ownerId,
          },
        });
        await this.activity?.event(tx, {
          actorId: ownerId,
          gymId: gym.id,
          entityType: 'reservation',
          entityId: reservation.id,
          action: 'reservation_created',
          reason: 'Reservation created',
          newValue: { status: reservation.status, advancePaise: reservation.advancePaise },
          notify: { audience: 'owner', kind: 'reservation', title: 'New reservation' },
        });
        return toReservation(reservation);
      });
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }
      const gym = await this.ownedGym(this.prisma, ownerId);
      const existing = await this.prisma.marketplaceReservation.findUnique({
        where: { gymId_idempotencyKey: { gymId: gym.id, idempotencyKey: input.idempotencyKey } },
      });
      if (!existing || !sameReservationRequest(existing, input)) {
        throw new ConflictException(RESERVATION_MISMATCH);
      }
      return toReservation(existing);
    }
  }

  async markReady(ownerId: string, reservationId: string) {
    const id = parseId(reservationId);
    return this.prisma.$transaction(async (tx) => {
      const gym = await this.ownedGym(tx, ownerId);
      const reservation = await lockReservation(tx, await this.requireReservation(tx, gym.id, id));
      if (reservation.status !== 'payment_verified' && reservation.status !== 'paid') {
        throw new ConflictException(RESERVATION_NOT_READY);
      }
      const updated = await tx.marketplaceReservation.update({
        where: { id: reservation.id },
        data: { status: 'ready_for_pickup' },
      });
      await this.activity?.event(tx, {
        actorId: ownerId,
        gymId: gym.id,
        entityType: 'pickup',
        entityId: reservation.id,
        action: 'pickup_ready',
        reason: 'Product marked ready for pickup',
        oldValue: { status: reservation.status },
        newValue: { status: 'ready_for_pickup' },
        notify: { audience: 'owner', kind: 'pickup_pending', title: 'Product is ready for pickup' },
      });
      return toReservation(updated);
    });
  }

  async cancelReservation(ownerId: string, reservationId: string) {
    const id = parseId(reservationId);
    return this.prisma.$transaction(async (tx) => {
      const gym = await this.ownedGym(tx, ownerId);
      const reservation = await lockReservation(tx, await this.requireReservation(tx, gym.id, id));
      const cancellable = new Set([
        'reserved',
        'paid',
        'awaiting_payment',
        'payment_under_review',
        'payment_verified',
        'ready_for_pickup',
        'payment_rejected',
        'payment_mismatch',
        'reconciliation_required',
      ]);
      if (!cancellable.has(reservation.status)) {
        throw new ConflictException(RESERVATION_NOT_CANCELLABLE);
      }
      const updated = await tx.marketplaceReservation.update({
        where: { id: reservation.id },
        data: { status: 'cancelled' },
      });
      await this.releaseMovement(tx, gym.id, reservation, ownerId, 'Reservation cancellation', new Date());
      return toReservation(updated);
    });
  }

  private async changePermission(
    actorId: string,
    gymId: string,
    body: object,
    action: string,
    values: { permissionEnabled?: boolean; ownerPermissionGranted?: boolean },
  ) {
    const reason = parseReason(body);
    const id = parseId(gymId);
    return this.prisma.$transaction(async (tx) => {
      await this.requireGym(tx, id);
      await tx.marketplaceGym.upsert({
        where: { gymId: id },
        create: { gymId: id, ...values },
        update: values,
      });
      await this.record(tx, actorId, id, action, reason);
      return this.adminGym(tx, id);
    });
  }

  private async adminGym(tx: Db, gymId: string) {
    const gym = await this.requireGym(tx, gymId);
    const access = await this.accessFor(tx, gym);
    const platform = await tx.marketplaceSetting.findUnique({
      where: { id: PLATFORM_SETTING_ID },
    });
    return {
      platformEnabled: platform?.enabled ?? false,
      ...this.toEligibility(gym, access),
    };
  }

  private async accessFor(db: Db, gym: Gym): Promise<MarketplaceAccess> {
    const [setting, gate, subscriptions, addons] = await Promise.all([
      db.marketplaceSetting.findUnique({ where: { id: PLATFORM_SETTING_ID } }),
      db.marketplaceGym.findUnique({ where: { gymId: gym.id } }),
      db.subscription.findMany({
        where: { gymId: gym.id },
        include: { plan: { select: { code: true } } },
      }),
      db.marketplaceAddonSubscription.findMany({ where: { gymId: gym.id } }),
    ]);
    return marketplaceAccess(
      this.factsFrom(setting?.enabled ?? false, gym, gate, subscriptions, new Date(), addons),
    );
  }

  private factsFrom(
    platformEnabled: boolean,
    gym: Pick<Gym, 'status'>,
    gate:
      | {
          permissionEnabled: boolean;
          ownerPermissionGranted: boolean;
          suspendedAt: Date | null;
          suspensionReason: string | null;
        }
      | null
      | undefined,
    subscriptions: Parameters<typeof subscriptionFacts>[0],
    now: Date,
    addons: Parameters<typeof subscriptionFacts>[2] = [],
  ) {
    const subscription = subscriptionFacts(subscriptions, now, addons);
    return {
      platformEnabled,
      gymPermissionEnabled: gate?.permissionEnabled ?? false,
      addonActive: subscription.addonActive,
      gymStatus: gym.status,
      ownerPermissionGranted: gate?.ownerPermissionGranted ?? false,
      suspended: gate?.suspendedAt != null,
      suspensionReason: gate?.suspensionReason ?? null,
      subscriptionStatus: subscription.subscriptionStatus,
    };
  }

  private async paymentProfile(tx: Db, gymId: string) {
    const profile = await tx.marketplaceSellerProfile.findUnique({ where: { gymId } });
    if (!profile || profile.status !== 'active') {
      throw new ConflictException(PAYMENT_PROFILE_INACTIVE);
    }
    return {
      upiId: profile.upiId,
      beneficiaryName: profile.beneficiaryName,
      paymentInstruction: profile.paymentInstruction,
      qrStoredName: profile.qrStoredName,
      businessName: profile.businessName ?? null,
      returnPolicy: profile.returnPolicy ?? null,
      grievanceContact: profile.grievanceContact ?? null,
      fssaiLicense: profile.fssaiLicense ?? null,
    };
  }

  private async assertFood(
    tx: Db,
    product: {
      foodCompliance?: boolean | null;
      manufacturer?: string | null;
      fssaiLicense?: string | null;
      batchNumber?: string | null;
      expiryOn?: Date | null;
      gymId: string;
    },
    now: Date,
  ): Promise<void> {
    const profile = await tx.marketplaceSellerProfile.findUnique({ where: { gymId: product.gymId } });
    assertFoodListing(
      {
        foodCompliance: product.foodCompliance ?? false,
        manufacturer: product.manufacturer ?? null,
        fssaiLicense: product.fssaiLicense ?? null,
        batchNumber: product.batchNumber ?? null,
        expiryOn: product.expiryOn ?? null,
      },
      profile?.fssaiLicense ?? null,
      now,
    );
  }

  private async advancePercent(tx: Db): Promise<number> {
    const row = await tx.marketplaceSetting.findUnique({ where: { id: PLATFORM_SETTING_ID } });
    return row?.advancePercent ?? 10;
  }

  private async requireMember(tx: Db, gymId: string, memberId: string): Promise<void> {
    const member = await tx.member.findUnique({ where: { id: memberId } });
    if (!member) {
      throw new NotFoundException(MEMBER_NOT_FOUND);
    }
    memberCanReserve(member, gymId);
  }

  private async requireBranch(tx: Db, gymId: string, branchId: string): Promise<void> {
    const branch = await tx.gymBranch.findFirst({ where: { id: branchId, gymId } });
    if (!branch) {
      throw new NotFoundException('Gym branch was not found');
    }
  }

  private assertSellable(
    product: { status: string; availability: boolean; quantity: number },
    quantity: number,
    reserved: number,
  ): void {
    if (product.status !== 'published') {
      throw new ConflictException(product.status === 'archived' ? PRODUCT_NOT_SELLABLE : PRODUCT_NOT_PUBLISHED);
    }
    if (product.availability === false || availableUnits(product.quantity, reserved) < quantity) {
      throw new ConflictException(PRODUCT_OUT_OF_STOCK);
    }
  }

  private async assertBranchStock(
    tx: Prisma.TransactionClient,
    productId: string,
    branchId: string,
    quantity: number,
    now: Date,
  ): Promise<void> {
    const rows = await branchStocks(tx, productId);
    if (rows.length === 0) {
      return;
    }
    const row = rows.find((item) => item.branchId === branchId);
    const reserved = await reservedCount(tx, productId, branchId, now);
    if (!row || !row.availability || availableUnits(row.stockOnHand, reserved) < quantity) {
      throw new ConflictException(PRODUCT_OUT_OF_STOCK);
    }
  }

  private async replayReservation(tx: Db, gymId: string, input: ReservationRequest) {
    const existing = await tx.marketplaceReservation.findUnique({
      where: { gymId_idempotencyKey: { gymId, idempotencyKey: input.idempotencyKey } },
    });
    if (!existing) {
      return null;
    }
    if (!sameReservationRequest(existing, input)) {
      throw new ConflictException(RESERVATION_MISMATCH);
    }
    return toReservation(existing);
  }

  private async releaseMovement(
    tx: Db,
    gymId: string,
    reservation: { id: string; productId: string; branchId: string | null; quantity: number },
    actorId: string,
    reason: string,
    now: Date,
  ): Promise<void> {
    await lockProduct(tx, reservation.productId);
    const product = await tx.marketplaceProduct.findUnique({ where: { id: reservation.productId } });
    if (!product) {
      return;
    }
    const reserved = await reservedCount(tx, product.id, null, now);
    const held = reservation.quantity ?? 1;
    await tx.marketplaceStockMovement.create({
      data: {
        gymId,
        productId: product.id,
        branchId: reservation.branchId,
        reservationId: reservation.id,
        action: 'cancellation',
        quantityBefore: product.quantity,
        quantityAfter: product.quantity,
        reservedBefore: reserved + held,
        reservedAfter: reserved,
        reason,
        actorUserId: actorId,
      },
    });
  }

  private async requireSellableCategory(tx: Db, categoryId: string): Promise<MarketplaceCategory> {
    const category = await this.requireActiveCategory(tx, categoryId);
    if (category.restricted) {
      throw new ConflictException(CATEGORY_RESTRICTED);
    }
    return category;
  }

  private async assertSkuAvailable(tx: Db, gymId: string, skuKey: string): Promise<void> {
    const existing = await tx.marketplaceProduct.findFirst({ where: { gymId, skuKey } });
    if (existing) {
      throw new ConflictException(PRODUCT_SKU_USED);
    }
  }

  private async assertClaims(tx: Db, parts: Array<string | null | undefined>): Promise<void> {
    const policies = await tx.marketplaceContentPolicy.findMany({ where: { isActive: true } });
    if (findProhibited(parts, policies.map((policy) => policy.phrase))) {
      throw new BadRequestException(PRODUCT_PROHIBITED);
    }
  }

  private async expireHolds(
    tx: Db,
    productId: string,
    actorId: string,
    now: Date,
  ): Promise<void> {
    const rows = await tx.marketplaceReservation.findMany({ where: { productId } });
    for (const row of rows) {
      const deadline = row.paymentDeadline ?? row.holdExpiresAt;
      const unpaid =
        row.status === 'reserved' ||
        row.status === 'awaiting_payment' ||
        row.status === 'payment_rejected';
      if (!unpaid || !deadline || deadline.getTime() > now.getTime()) {
        continue;
      }
      await tx.marketplaceReservation.update({ where: { id: row.id }, data: { status: 'expired' } });
      const product = await tx.marketplaceProduct.findUnique({ where: { id: productId } });
      if (!product) {
        continue;
      }
      const reserved = await reservedCount(tx, productId, null, now);
      const held = row.quantity ?? 1;
      await tx.marketplaceStockMovement.create({
        data: {
          gymId: product.gymId,
          productId,
          reservationId: row.id,
          action: 'cancellation',
          quantityBefore: product.quantity,
          quantityAfter: product.quantity,
          reservedBefore: reserved + held,
          reservedAfter: reserved,
          reason: 'Reservation expired',
          actorUserId: actorId,
        },
      });
    }
  }

  private async requireActivity(tx: Db, gym: Gym): Promise<void> {
    const access = await this.accessFor(tx, gym);
    if (!access.activityAllowed) {
      throw new ConflictException(ACTIVITY_BLOCKED);
    }
  }

  private async requireProductManagement(tx: Db, gym: Gym): Promise<void> {
    const access = await this.accessFor(tx, gym);
    if (!access.productManagementAllowed) {
      throw new ConflictException(PRODUCTS_BLOCKED);
    }
  }

  private async requireGym(tx: Db, gymId: string): Promise<Gym> {
    const gym = await tx.gym.findUnique({ where: { id: gymId } });
    if (!gym) {
      throw new NotFoundException(GYM_NOT_FOUND);
    }
    return gym;
  }

  private async ownedGym(tx: Db, ownerId: string): Promise<Gym> {
    const gym = await tx.gym.findUnique({ where: { ownerId } });
    if (!gym) {
      throw new NotFoundException(GYM_NOT_FOUND);
    }
    return gym;
  }

  private async requireActiveCategory(tx: Db, categoryId: string): Promise<MarketplaceCategory> {
    const category = await tx.marketplaceCategory.findUnique({
      where: { id: categoryId },
    });
    if (!category) {
      throw new NotFoundException(CATEGORY_NOT_FOUND);
    }
    if (!category.isActive) {
      throw new ConflictException(CATEGORY_INACTIVE);
    }
    return category;
  }

  private async requireProduct(tx: Db, gymId: string, productId: string): Promise<MarketplaceProduct> {
    const product = await tx.marketplaceProduct.findUnique({ where: { id: productId } });
    if (!product || product.gymId !== gymId) {
      throw new NotFoundException(PRODUCT_NOT_FOUND);
    }
    return product;
  }

  private async requireReservation(
    tx: Db,
    gymId: string,
    reservationId: string,
  ): Promise<MarketplaceReservation> {
    const reservation = await tx.marketplaceReservation.findUnique({
      where: { id: reservationId },
    });
    if (!reservation || reservation.gymId !== gymId) {
      throw new NotFoundException(RESERVATION_NOT_FOUND);
    }
    return reservation;
  }

  private async productsFor(reservations: readonly MarketplaceReservation[]) {
    const ids = [...new Set(reservations.map((reservation) => reservation.productId))];
    if (ids.length === 0) {
      return [];
    }
    return this.prisma.marketplaceProduct.findMany({ where: { id: { in: ids } } });
  }

  private async record(
    tx: Prisma.TransactionClient,
    actorId: string,
    gymId: string | null,
    action: string,
    reason: string,
  ): Promise<void> {
    await tx.marketplaceChange.create({
      data: { actorUserId: actorId, gymId, action, reason },
    });
  }

  private toEligibility(gym: Gym, access: MarketplaceAccess) {
    return {
      gymId: gym.id,
      gymName: gym.gymName,
      gymStatus: gym.status,
      permissionEnabled: access.gymPermissionEnabled,
      ownerPermissionGranted: access.ownerPermissionGranted,
      suspended: access.suspended,
      suspensionReason: access.suspensionReason,
      addonActive: access.addonActive,
      subscriptionStatus: access.subscriptionStatus,
      activationStatus: access.activationStatus,
      activityAllowed: access.activityAllowed,
      productManagementAllowed: access.productManagementAllowed,
      accessAllowed: access.accessAllowed,
      restrictions: access.restrictions,
    };
  }
}

function ownerBody(
  gymId: string,
  access: MarketplaceAccess,
  products: readonly MarketplaceProduct[],
  reservations: readonly MarketplaceReservation[],
) {
  return {
    gymId,
    availability: access.accessAllowed,
    subscriptionStatus: access.subscriptionStatus,
    activationStatus: access.activationStatus,
    suspensionReason: access.suspensionReason,
    restrictions: access.restrictions,
    activityAllowed: access.activityAllowed,
    productManagementAllowed: access.productManagementAllowed,
    conditions: {
      platformEnabled: access.platformEnabled,
      gymPermissionEnabled: access.gymPermissionEnabled,
      addonActive: access.addonActive,
      gymStatus: access.gymStatus,
      gymActive: access.gymActive,
      ownerPermissionGranted: access.ownerPermissionGranted,
      suspended: access.suspended,
    },
    fulfilment: {
      products: products.map(toProduct),
      reservations: reservations.map(toReservation),
    },
  };
}

function toCategory(row: MarketplaceCategory) {
  return {
    id: row.id,
    name: row.name,
    isActive: row.isActive,
    requiresApproval: row.requiresApproval ?? false,
    restricted: row.restricted ?? false,
    createdAt: row.createdAt.toISOString(),
  };
}

function toProduct(row: MarketplaceProduct) {
  return {
    id: row.id,
    gymId: row.gymId,
    categoryId: row.categoryId,
    name: row.name,
    brand: row.brand ?? null,
    description: row.description ?? null,
    sku: row.sku ?? null,
    regularPricePaise: row.regularPricePaise ?? 0,
    sellingPricePaise: row.sellingPricePaise ?? 0,
    nonDiscounted: row.nonDiscounted ?? false,
    quantity: row.quantity ?? 0,
    availability: row.availability ?? true,
    pickupLocation: row.pickupLocation ?? null,
    variants: row.variants ?? [],
    foodCompliance: row.foodCompliance ?? false,
    manufacturer: row.manufacturer ?? null,
    batchNumber: row.batchNumber ?? null,
    fssaiLicense: row.fssaiLicense ?? null,
    expiryOn: row.expiryOn ? row.expiryOn.toISOString() : null,
    status: row.status,
    rejectionReason: row.rejectionReason ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toReservation(row: MarketplaceReservation) {
  const deadline = row.paymentDeadline ?? row.holdExpiresAt;
  return {
    id: row.id,
    gymId: row.gymId,
    reservationNumber: row.reservationNumber,
    memberId: row.memberId,
    productId: row.productId,
    branchId: row.branchId,
    status: row.status,
    paymentMethod: row.paymentMethod ?? 'recorded',
    quantity: row.quantity ?? 1,
    unitPricePaise: row.sellingPricePaise ?? null,
    totalPaise: row.totalPaise ?? 0,
    advancePercent: row.advancePercent ?? 10,
    advancePaise: row.advancePaise ?? 0,
    remainingPaise: row.remainingPaise ?? 0,
    variantName: row.variantName ?? null,
    variantValue: row.variantValue ?? null,
    termsAccepted: row.termsAcceptedAt != null,
    paymentDeadline: deadline ? deadline.toISOString() : null,
    upiId: row.upiId ?? null,
    beneficiaryName: row.beneficiaryName ?? null,
    paymentInstruction: row.paymentInstruction ?? null,
    returnPolicy: row.returnPolicy ?? null,
    grievanceContact: row.grievanceContact ?? null,
    businessName: row.businessName ?? null,
    qrAvailable: row.qrStoredName != null,
    escalated: row.paymentEscalatedAt != null,
    productName: row.productName ?? null,
    productSku: row.productSku ?? null,
    regularPricePaise: row.regularPricePaise ?? null,
    sellingPricePaise: row.sellingPricePaise ?? null,
    imageStoredNames: row.imageStoredNames ?? [],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function openReservationWhere(gymId: string) {
  return {
    gymId,
    status: {
      notIn: ['cancelled', 'expired', 'picked_up', 'fulfilled'] as Array<
        'cancelled' | 'expired' | 'picked_up' | 'fulfilled'
      >,
    },
  };
}

function byGymName(left: Gym, right: Gym): number {
  const byName = (left.gymName ?? '').localeCompare(right.gymName ?? '');
  if (byName !== 0) {
    return byName;
  }
  return left.id < right.id ? -1 : 1;
}

function groupBy<T>(rows: readonly T[], key: (row: T) => string): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const row of rows) {
    const id = key(row);
    const current = grouped.get(id);
    if (current) {
      current.push(row);
    } else {
      grouped.set(id, [row]);
    }
  }
  return grouped;
}
