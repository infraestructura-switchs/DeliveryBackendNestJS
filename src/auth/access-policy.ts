import { Injectable } from '@nestjs/common'
import type { Principal, Role } from './auth.types.js'

// Only permissions supported by the migrated endpoints belong here.
const permissions = {
  'pqr.read': { roles: [1, 4, 5], scope: 'global' },
  'pqr.attend': { roles: [1, 4, 5], scope: 'global' },
  'pqr.types': { roles: [1], scope: 'global' },
  'orders.detail': { roles: [1, 4, 5], scope: 'global' },
  'templates.read': { roles: [1], scope: 'global' },
  'templates.create': { roles: [1], scope: 'global' },
  'templates.update': { roles: [1], scope: 'global' },
  'templates.delete': { roles: [1], scope: 'global' },
  'banners.read': { roles: [1], scope: 'global' },
  'banners.create': { roles: [1], scope: 'global' },
  'banners.update': { roles: [1], scope: 'global' },
  'banners.delete': { roles: [1], scope: 'global' },
  'settings.read': { roles: [1], scope: 'global' },
  'settings.update': { roles: [1], scope: 'global' },
  'payments.read': { roles: [1], scope: 'global' },
  'payments.update': { roles: [1], scope: 'global' },
  'profile.read': { roles: [1,2,3,4,5], scope: 'global' },
  'profile.update': { roles: [1,2,3,4,5], scope: 'global' },
  'systemAdmin.read': { roles: [1], scope: 'global' },
  'systemAdmin.create': { roles: [1], scope: 'global' },
  'systemAdmin.update': { roles: [1], scope: 'global' },
  'systemAdmin.delete': { roles: [1], scope: 'global' },
  'systemCoupons.read': { roles: [1], scope: 'global' },
  'systemCoupons.create': { roles: [1], scope: 'global' },
  'systemCoupons.update': { roles: [1], scope: 'global' },
  'systemHome.read': { roles: [1], scope: 'global' },
  'systemHome.create': { roles: [1], scope: 'global' },
  'systemHome.update': { roles: [1], scope: 'global' },
  'systemHome.delete': { roles: [1], scope: 'global' },
  'finance.read': { roles: [1, 4], scope: 'global' },
  'finance.validate': { roles: [1, 4], scope: 'global' },
  'reports.read': { roles: [1, 4], scope: 'global' },
  'orders.read': { roles: [1, 4], scope: 'global' },
  'orders.update': { roles: [1, 4], scope: 'global' },
  'orderRatings.read': { roles: [1], scope: 'global' },
  'riders.read': { roles: [1, 4], scope: 'global' },
  'riders.update': { roles: [1, 4], scope: 'global' },
  'riderBoxes.read': { roles: [1], scope: 'global' },
  'riderBoxes.write': { roles: [1], scope: 'global' },
  'feedback.read': { roles: [1], scope: 'global' },
  'countryCodes.read': { roles: [1], scope: 'global' },
  'countryCodes.create': { roles: [1], scope: 'global' },
  'countryCodes.update': { roles: [1], scope: 'global' },
  'countryCodes.delete': { roles: [1], scope: 'global' },
  'deliveryBoxes.read': { roles: [1], scope: 'global' },
  'deliveryBoxes.write': { roles: [1], scope: 'global' },
  'deliveryBoxTypes.read': { roles: [1], scope: 'global' },
  'deliveryBoxTypes.write': { roles: [1], scope: 'global' },
  'clients.read': { roles: [1, 4], scope: 'global' },
  'clients.update': { roles: [1, 4], scope: 'global' },
  'allies.read': { roles: [1, 2], scope: 'global' },
  'allies.write': { roles: [1], scope: 'global' },
  'catalog.read': { roles: [1, 2], scope: 'global' },
  'catalog.create': { roles: [1], scope: 'global' },
  'catalog.update': { roles: [1], scope: 'global' },
  'catalog.taxonomy.create': { roles: [1, 2], scope: 'global' },
  'catalog.taxonomy.update': { roles: [1, 2], scope: 'global' },
  'catalog.taxonomy.delete': { roles: [1, 2], scope: 'global' },
  'catalog.delete': { roles: [1], scope: 'global' },
  'timeslots.read': { roles: [1], scope: 'global' },
  'timeslots.create': { roles: [1], scope: 'global' },
  'timeslots.update': { roles: [1], scope: 'global' },
  'timeslots.delete': { roles: [1], scope: 'global' },
  'coverage.read': { roles: [1, 3], scope: 'global' },
  'coverage.create': { roles: [1, 3], scope: 'global' },
  'coverage.update': { roles: [1, 3], scope: 'global' },
  'coverage.delete': { roles: [1], scope: 'global' },
  'cityRates.read': { roles: [1, 3] as readonly Role[], scope: 'all' },
  'cityRates.create': { roles: [1, 3], scope: 'all' },
  'cityRates.update': { roles: [1, 3], scope: 'all' },
  'cityRates.delete': { roles: [1], scope: 'all' },
  'dashboard.read': { roles: [1, 4], scope: 'all' },
} as const
export type Permission = keyof typeof permissions

@Injectable()
export class AccessPolicy {
  allows(principal: Principal | undefined, permission: string, target?: { cityId?: number; recordId?: number }) {
    if (!principal || !Object.hasOwn(permissions, permission)) return false
    const rule = permissions[permission as Permission]
    // The legacy list has no city or record restriction. Individual operations are still unavailable.
    if (target !== undefined) return false
    return (rule.roles as readonly number[]).includes(principal.role)
  }
}
